import { Test, TestingModule } from '@nestjs/testing';
import { PlanEntitlementsService } from '../subscription-plans/plan-entitlements.service';
import { ProductsService } from './products.service';
import { DatabaseService } from '../database/database.service';
import { RedisService } from '../cache/redis.service';
import { PriceListsService } from '../price-lists/price-lists.service';
import { NotFoundException } from '@nestjs/common';

describe('ProductsService', () => {
  let service: ProductsService;
  let db: any;
  let tx: any;
  let redis: any;

  beforeEach(async () => {
    tx = {
      store: {
        findFirst: jest.fn().mockResolvedValue({ id: 'store-1', tenant_id: 'tenant-1', name: 'Main Store' }),
      },
      warehouse: {
        findFirst: jest.fn().mockResolvedValue({ id: 'warehouse-1', store_id: 'store-1', tenant_id: 'tenant-1', is_default: true, is_active: true }),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
      },
      inventoryMovement: {
        create: jest.fn(),
      },
      inventorySettings: {
        findUnique: jest.fn().mockResolvedValue({ default_product_warehouse_id: 'warehouse-1' }),
      },
      productGroup: {
        findFirst: jest.fn(),
      },
      productSubgroup: {
        findFirst: jest.fn(),
      },
      product: {
        create: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn().mockResolvedValue({ type: 'GOODS' }),
      },
      // Every stock movement maintains the weighted-average cost pool.
      // findUnique resolving null is the no-basis-yet case, which is what
      // a fresh product in a unit test actually looks like.
      productCost: {
          findUnique: jest.fn().mockResolvedValue(null),
          findMany: jest.fn().mockResolvedValue([]),
          upsert: jest.fn().mockResolvedValue({}),
      },
      productStock: {
        create: jest.fn(),
        upsert: jest.fn().mockResolvedValue({ id: 'stock-1', quantity: 50 }),
        updateMany: jest.fn(),
        findUnique: jest.fn(),
      },
    };

    db = {
      $transaction: jest.fn().mockImplementation((cb) => cb(tx)),
      $queryRaw: jest.fn(),
      product: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
        update: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      saleItem: { findMany: jest.fn().mockResolvedValue([]) },
      purchaseItem: { findMany: jest.fn().mockResolvedValue([]) },
      inventorySettings: { findUnique: jest.fn().mockResolvedValue(null) },
    };

    redis = { get: jest.fn().mockResolvedValue(null), set: jest.fn(), invalidatePattern: jest.fn() };

    const priceLists = { addProductToAllActiveLists: jest.fn().mockResolvedValue(undefined) };
    const planEntitlements = {
      assertProductQuota: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: DatabaseService, useValue: db },
        { provide: RedisService, useValue: redis },
        { provide: PriceListsService, useValue: priceLists },
        { provide: PlanEntitlementsService, useValue: planEntitlements },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
  });

  describe('create()', () => {
    it('should create a product with initial stock', async () => {
      const product = { id: 'prod-1', name: 'Coffee', sku: 'CF-001', price: 10 };
      tx.product.create.mockResolvedValue(product);
      tx.product.findFirst.mockResolvedValue({ id: 'prod-1', name: 'Coffee', sku: 'CF-001', price: 10, reorder_level: 8, safety_stock: 3, lead_time_days: 5, stocks: [] });

      const result = await service.create('tenant-1', {
        name: 'Coffee',
        sku: 'CF-001',
        price: 10,
        warrantyEnabled: true,
        warrantyDurationDays: 365,
        initialStock: 50,
        reorderLevel: 8,
        safetyStock: 3,
        leadTimeDays: 5,
      });

      expect(tx.product.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenant_id: 'tenant-1',
          name: 'Coffee',
          price: 10,
          warranty_enabled: true,
          warranty_duration_days: 365,
          reorder_level: 8,
          safety_stock: 3,
          lead_time_days: 5,
        }),
        include: expect.any(Object),
      });
      expect(tx.productStock.upsert).toHaveBeenCalled();
      expect(tx.inventoryMovement.create).toHaveBeenCalled();
      expect(result.id).toBe('prod-1');
    });

    it('should create a product without initial stock', async () => {
      const product = { id: 'prod-2', name: 'Tea', sku: 'T-001', price: 5 };
      tx.product.create.mockResolvedValue(product);
      tx.product.findFirst.mockResolvedValue({ id: 'prod-2', name: 'Tea', sku: 'T-001', price: 5, stocks: [] });

      const result = await service.create('tenant-1', {
        name: 'Tea',
        sku: 'T-001',
        price: 5,
      });

      expect(tx.product.create).toHaveBeenCalled();
      expect(tx.productStock.upsert).not.toHaveBeenCalled();
      expect(result.id).toBe('prod-2');
    });

    it('stamps opening stock with the cost entered, never the selling price', async () => {
      tx.product.create.mockResolvedValue({ id: 'prod-1', name: 'Coffee', price: 10 });
      tx.product.findFirst.mockResolvedValue({ id: 'prod-1', stocks: [] });

      await service.create('tenant-1', { name: 'Coffee', price: 10, cost: 6.5, initialStock: 50 });

      expect(tx.productCost.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ create: expect.objectContaining({ avg_cost: 6.5, qty_on_hand: 50 }) }),
      );
    });

    it('holds a cost entered without opening stock as an opening cost', async () => {
      // Used to be dropped: the product then sold uncosted until its first bill.
      tx.product.create.mockResolvedValue({ id: 'prod-3', name: 'Sugar', price: 120 });
      tx.product.findFirst
        .mockResolvedValueOnce({ id: 'prod-3', name: 'Sugar', type: 'GOODS' })
        .mockResolvedValue({ id: 'prod-3', stocks: [] });
      tx.productStock.aggregate = jest.fn().mockResolvedValue({ _sum: { quantity: null } });
      tx.productCostAdjustment = { create: jest.fn().mockResolvedValue({}) };

      await service.create('tenant-1', { name: 'Sugar', price: 120, cost: 95 }, 'user-1');

      expect(tx.productCostAdjustment.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenant_id: 'tenant-1',
          product_id: 'prod-3',
          reason: 'OPENING_COST',
          new_cost: 95,
          qty_on_hand: 0,
          created_by: 'user-1',
        }),
      });
    });

    it('records no cost for a service', async () => {
      tx.product.create.mockResolvedValue({ id: 'prod-4', name: 'Binding', price: 50 });
      tx.product.findFirst.mockResolvedValue({ id: 'prod-4', stocks: [] });
      tx.productCostAdjustment = { create: jest.fn() };

      await service.create('tenant-1', { name: 'Binding', price: 50, cost: 20, type: 'SERVICE' as any });

      expect(tx.productCostAdjustment.create).not.toHaveBeenCalled();
      expect(tx.productCost.upsert).not.toHaveBeenCalled();
    });
  });

  describe('importFromCsv()', () => {
    beforeEach(() => {
      db.product.findFirst.mockResolvedValue(null);
      tx.product.create.mockResolvedValue({ id: 'prod-csv', name: 'Lentils' });
      tx.productCostAdjustment = { create: jest.fn().mockResolvedValue({}) };
      tx.productStock.aggregate = jest.fn().mockResolvedValue({ _sum: { quantity: 0 } });
    });

    it('leaves opening stock uncosted when the row has no cost_price, rather than costing it at retail', async () => {
      await service.importFromCsv('tenant-1', [{ name: 'Lentils', selling_price: 140, stock_quantity: 20 }]);

      expect(tx.inventoryMovement.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ movement_type: 'INITIAL_STOCK', quantity_delta: 20, unit_cost: null }),
      });
      expect(tx.productCost.upsert).not.toHaveBeenCalled();
    });

    it('costs opening stock at the row\'s cost_price', async () => {
      await service.importFromCsv('tenant-1', [{ name: 'Lentils', selling_price: 140, cost_price: 110, stock_quantity: 20 }]);

      expect(tx.inventoryMovement.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ movement_type: 'INITIAL_STOCK', unit_cost: 110 }),
      });
    });

    it('records a cost_price on a row with no stock as an opening cost', async () => {
      tx.product.findFirst.mockResolvedValue({ id: 'prod-csv', name: 'Lentils', type: 'GOODS' });

      const result = await service.importFromCsv(
        'tenant-1',
        [{ name: 'Lentils', selling_price: 140, cost_price: 110 }],
        'user-1',
      );

      expect(result.errors).toEqual([]);
      expect(tx.productCostAdjustment.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ reason: 'OPENING_COST', new_cost: 110, created_by: 'user-1', note: 'Imported from CSV' }),
      });
    });

    it('treats a blank or zero cost_price as unknown', async () => {
      await service.importFromCsv('tenant-1', [
        { name: 'Lentils', selling_price: 140, cost_price: '' as any },
        { name: 'Oil', selling_price: 200, cost_price: 0 },
      ]);

      expect(tx.productCostAdjustment.create).not.toHaveBeenCalled();
    });
  });

  describe('findAll()', () => {
    it('should return paginated products for the tenant', async () => {
      const items = [
        { id: 'p1', name: 'A', stocks: [] },
        { id: 'p2', name: 'B', stocks: [] },
      ];
      db.product.findMany.mockResolvedValue(items);
      db.product.count.mockResolvedValue(2);

      const result = await service.findAll('tenant-1');

      expect(db.product.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ tenant_id: 'tenant-1', deleted_at: null }),
          orderBy: { name: 'asc' },
          skip: 0,
          take: 20,
        }),
      );
      expect(result.items).toHaveLength(2);
      expect(result.total).toBe(2);
    });

    it('should report the database total, not the size of the page returned', async () => {
      db.product.findMany.mockResolvedValue([{ id: 'p1', name: 'A', stocks: [] }]);
      db.product.count.mockResolvedValue(4213);

      const result = await service.findAll('tenant-1', { timezone: 'Asia/Dhaka', page: 1, limit: 20 });

      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(4213);
      expect(result.pages).toBe(211);
    });

    it('should search name and sku server-side', async () => {
      db.product.findMany.mockResolvedValue([]);
      db.product.count.mockResolvedValue(0);

      await service.findAll('tenant-1', { timezone: 'Asia/Dhaka', search: 'rice' });

      expect(db.product.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: [
              { name: { contains: 'rice', mode: 'insensitive' } },
              { sku: { contains: 'rice', mode: 'insensitive' } },
            ],
          }),
        }),
      );
    });

    it('should narrow by the table column filters, and cache each filtered slice apart', async () => {
      db.product.findMany.mockResolvedValue([]);
      db.product.count.mockResolvedValue(0);

      await service.findAll('tenant-1', {
        timezone: 'Asia/Dhaka',
        columnFilters: { group: 'grocer', price: '120', stock: '4' },
      });

      const where = db.product.findMany.mock.calls[0][0].where;
      expect(where.AND).toEqual(expect.arrayContaining([
        { group: { name: { contains: 'grocer', mode: 'insensitive' } } },
        { price: 120 },
      ]));
      expect(db.product.count).toHaveBeenCalledWith({ where });
      // The unfiltered page must not be served from the cache for a filtered one.
      expect(redis.get.mock.calls[0][0]).toContain('"columnFilters":{"group":"grocer"');
    });

    it('should translate stock status into a default-warehouse stock filter', async () => {
      db.product.findMany.mockResolvedValue([]);
      db.product.count.mockResolvedValue(0);

      // OUT uses `none` so a product with no stock row at all still counts as out of stock.
      await service.findAll('tenant-1', { timezone: 'Asia/Dhaka', stockStatus: 'OUT' });
      expect(db.product.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            stocks: { none: { warehouse: { is_default: true }, quantity: { gt: 0 } } },
          }),
        }),
      );

      await service.findAll('tenant-1', { timezone: 'Asia/Dhaka', stockStatus: 'LOW' });
      expect(db.product.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            stocks: { some: { warehouse: { is_default: true }, quantity: { gt: 0, lte: 10 } } },
          }),
        }),
      );

      await service.findAll('tenant-1', { timezone: 'Asia/Dhaka', stockStatus: 'IN' });
      expect(db.product.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            stocks: { some: { warehouse: { is_default: true }, quantity: { gt: 10 } } },
          }),
        }),
      );
    });

    it('should ignore a sort key that is not allowlisted', async () => {
      db.product.findMany.mockResolvedValue([]);
      db.product.count.mockResolvedValue(0);

      await service.findAll('tenant-1', { timezone: 'Asia/Dhaka', sortBy: 'price', sortDir: 'desc' });
      expect(db.product.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ orderBy: { price: 'desc' } }),
      );

      await service.findAll('tenant-1', { timezone: 'Asia/Dhaka', sortBy: 'no_such_column', sortDir: 'desc' });
      expect(db.product.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ orderBy: { name: 'asc' } }),
      );
    });

    it('should filter created_at to the inclusive Dhaka day range', async () => {
      db.product.findMany.mockResolvedValue([]);
      db.product.count.mockResolvedValue(0);

      await service.findAll('tenant-1', { timezone: 'Asia/Dhaka', createdFrom: '2026-08-19', createdTo: '2026-08-19' });

      expect(db.product.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            created_at: {
              gte: new Date('2026-08-18T18:00:00.000Z'),
              lte: new Date('2026-08-19T17:59:59.999Z'),
            },
          }),
        }),
      );
    });
  });

  describe('countLowStock()', () => {
    it('returns the aggregate count, not a walked catalog', async () => {
      db.$queryRaw.mockResolvedValue([{ count: BigInt(7) }]);

      const result = await service.countLowStock('tenant-1');

      expect(result).toEqual({ count: 7 });
      // One aggregate, and no page walk behind it.
      expect(db.$queryRaw).toHaveBeenCalledTimes(1);
      expect(db.product.findMany).not.toHaveBeenCalled();
    });

    it('coerces the bigint COUNT() to a JSON-safe number', async () => {
      db.$queryRaw.mockResolvedValue([{ count: BigInt(3) }]);

      const result = await service.countLowStock('tenant-1');

      // A bigint here would throw on JSON.stringify when Nest serialises it.
      expect(typeof result.count).toBe('number');
      expect(() => JSON.stringify(result)).not.toThrow();
    });

    it('reads zero when the tenant has no low-stock products', async () => {
      db.$queryRaw.mockResolvedValue([{ count: BigInt(0) }]);

      expect(await service.countLowStock('tenant-1')).toEqual({ count: 0 });
    });

    it('survives an empty result set', async () => {
      db.$queryRaw.mockResolvedValue([]);

      expect(await service.countLowStock('tenant-1')).toEqual({ count: 0 });
    });

    it('falls back to the tenant default reorder level', async () => {
      db.inventorySettings.findUnique.mockResolvedValue({ default_reorder_level: 25 });
      db.$queryRaw.mockResolvedValue([{ count: BigInt(1) }]);

      await service.countLowStock('tenant-1');

      // The default is interpolated as a bound parameter, so it lands in the
      // values array rather than the SQL text.
      const params = db.$queryRaw.mock.calls[0].slice(1);
      expect(params).toContain(25);
    });

    it('scopes the count to the tenant', async () => {
      db.$queryRaw.mockResolvedValue([{ count: BigInt(0) }]);

      await service.countLowStock('tenant-1');

      const params = db.$queryRaw.mock.calls[0].slice(1);
      expect(params).toContain('tenant-1');
    });

    it('serves a cached count without querying', async () => {
      redis.get.mockResolvedValue({ count: 4 });

      const result = await service.countLowStock('tenant-1');

      expect(result).toEqual({ count: 4 });
      expect(db.$queryRaw).not.toHaveBeenCalled();
    });

    it("counts only the branch's warehouses, under a branch-specific cache key", async () => {
      db.$queryRaw.mockResolvedValue([{ count: BigInt(2) }]);

      await service.countLowStock('tenant-1', 'store-1');

      // The branch clause is a nested Prisma.sql fragment, bound as parameters.
      const fragment = db.$queryRaw.mock.calls[0].slice(1).find((param: any) => Array.isArray(param?.values));
      expect(fragment.values).toContain('store-1');
      expect(redis.get).toHaveBeenCalledWith('products:tenant-1:low-stock-count:store-1');
      expect(redis.set).toHaveBeenCalledWith('products:tenant-1:low-stock-count:store-1', { count: 2 }, expect.any(Number));
    });

    it('caches the computed count', async () => {
      db.$queryRaw.mockResolvedValue([{ count: BigInt(2) }]);

      await service.countLowStock('tenant-1');

      expect(redis.set).toHaveBeenCalledWith(
        'products:tenant-1:low-stock-count',
        { count: 2 },
        expect.any(Number),
      );
    });
  });

  describe('findOne()', () => {
    it('should return a single product', async () => {
      db.product.findFirst.mockResolvedValue({ id: 'p1', stocks: [] });

      const result = await service.findOne('tenant-1', 'p1');

      expect(result.id).toBe('p1');
    });

    it('should throw NotFoundException when product not found', async () => {
      db.product.findFirst.mockResolvedValue(null);

      await expect(service.findOne('tenant-1', 'missing')).rejects.toThrow(NotFoundException);
    });
  });

  describe('update()', () => {
    it('should update a product by tenant and id', async () => {
      db.product.findFirst.mockResolvedValue({ id: 'p1', tenant_id: 'tenant-1', name: 'Old', stocks: [] });
      db.product.update.mockResolvedValue({ id: 'p1', tenant_id: 'tenant-1', name: 'Updated', stocks: [] });

      const result = await service.update('tenant-1', 'p1', { name: 'Updated' });

      expect(db.product.update).toHaveBeenCalledWith({
        where: { id: 'p1' },
        data: expect.objectContaining({ name: 'Updated' }),
        include: expect.any(Object),
      });
      expect(result.name).toBe('Updated');
    });

    it('should update warranty fields when provided', async () => {
      db.product.findFirst.mockResolvedValue({ id: 'p1', tenant_id: 'tenant-1', name: 'Old', stocks: [] });
      db.product.update.mockResolvedValue({
        id: 'p1',
        tenant_id: 'tenant-1',
        name: 'Old',
        warranty_enabled: true,
        warranty_duration_days: 730,
        stocks: [],
      });

      await service.update('tenant-1', 'p1', {
        warrantyEnabled: true,
        warrantyDurationDays: 730,
      });

      expect(db.product.update).toHaveBeenCalledWith({
        where: { id: 'p1' },
        data: expect.objectContaining({
          warranty_enabled: true,
          warranty_duration_days: 730,
        }),
        include: expect.any(Object),
      });
    });
  });

  describe('remove()', () => {
    it('should soft-delete a product by setting deleted_at', async () => {
      db.product.findFirst.mockResolvedValue({ id: 'p1', tenant_id: 'tenant-1', deleted_at: null });
      db.product.update.mockResolvedValue({ id: 'p1', tenant_id: 'tenant-1', deleted_at: new Date() });

      await service.remove('tenant-1', 'p1');

      expect(db.product.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'p1' },
          data: expect.objectContaining({ deleted_at: expect.any(Date) }),
        }),
      );
    });
  });

  describe('searchByQuantitySold()', () => {
    /** Rebuild the tagged-template SQL the service sent, including nested fragments. */
    function sqlOf(call: any[]): string {
      const flatten = (v: any): string => {
        if (v == null) return '';
        if (typeof v === 'object' && Array.isArray(v.strings)) {
          return v.strings.map((s: string, i: number) => s + flatten(v.values?.[i])).join('');
        }
        return String(v);
      };
      const first = call[0];
      const values = call.slice(1);
      if (Array.isArray(first) && typeof first[0] === 'string') {
        return first.map((s: string, i: number) => s + flatten(values[i])).join('');
      }
      return flatten(first);
    }

    it('handles BigInt qty_sold from the raw SUM without throwing and keeps the SQL order', async () => {
      // Postgres SUM()/COALESCE returns bigint, which Prisma $queryRaw surfaces as JS BigInt.
      // SQL already ranked by qty_sold; findMany returns rows in a different order.
      db.$queryRaw.mockResolvedValue([
        { id: 'p2', qty_sold: BigInt(12) },
        { id: 'p1', qty_sold: BigInt(5) },
      ]);
      db.product.findMany.mockResolvedValue([
        { id: 'p1', name: 'Rice' },
        { id: 'p2', name: 'Oil' },
      ]);

      const result = await service.searchByQuantitySold('tenant-1', 'ri', 20);

      expect(result).toHaveLength(2);
      // qty_sold must be a plain number (not BigInt) and follow the SQL ranking.
      expect(typeof result[0].qty_sold).toBe('number');
      expect(result[0].id).toBe('p2');
      expect(result[0].qty_sold).toBe(12);
      expect(result[1].qty_sold).toBe(5);
    });

    it('matches each typed word on its own, with LIKE wildcards escaped', async () => {
      db.$queryRaw.mockResolvedValue([]);

      await service.searchByQuantitySold('tenant-1', '  Rice   5_kg% ', 20);

      // Words out of order or spaced differently must still find the product,
      // so each word is its own bound pattern rather than one phrase.
      const values = db.$queryRaw.mock.calls[0].slice(1).flatMap((v: any) => v?.values ?? [v]);
      expect(values).toEqual(expect.arrayContaining(['%rice%', '%5!_kg!%%']));
      expect(values).not.toContain('%rice   5_kg%%');
    });

    it('joins SaleItem only when ranking by quantity sold', async () => {
      db.$queryRaw.mockResolvedValue([]);

      await service.searchByQuantitySold('tenant-1', 'rice', 20);
      expect(sqlOf(db.$queryRaw.mock.calls[0])).toContain('SaleItem');

      db.$queryRaw.mockClear();
      await service.searchByQuantitySold('tenant-1', 'rice', 20, 'sku');
      expect(sqlOf(db.$queryRaw.mock.calls[0])).not.toContain('SaleItem');
      expect(sqlOf(db.$queryRaw.mock.calls[0])).toContain('p.sku ASC NULLS LAST');

      db.$queryRaw.mockClear();
      await service.searchByQuantitySold('tenant-1', 'rice', 20, 'name');
      expect(sqlOf(db.$queryRaw.mock.calls[0])).not.toContain('SaleItem');
      expect(sqlOf(db.$queryRaw.mock.calls[0])).toContain('p.name ASC');
    });

    it('keeps the SKU order from SQL even when findMany returns a different sequence', async () => {
      db.$queryRaw.mockResolvedValue([
        { id: 'p-a', qty_sold: 0 },
        { id: 'p-b', qty_sold: 0 },
      ]);
      db.product.findMany.mockResolvedValue([
        { id: 'p-b', name: 'Beta', sku: 'B-1' },
        { id: 'p-a', name: 'Alpha', sku: 'A-1' },
      ]);

      const result = await service.searchByQuantitySold('tenant-1', '', 20, 'sku');

      expect(result.map((p: any) => p.id)).toEqual(['p-a', 'p-b']);
    });

    it('treats an unknown sort as quantity sold', async () => {
      db.$queryRaw.mockResolvedValue([]);

      await service.searchByQuantitySold('tenant-1', 'rice', 20, 'nope');

      expect(sqlOf(db.$queryRaw.mock.calls[0])).toContain('SaleItem');
      expect(sqlOf(db.$queryRaw.mock.calls[0])).toContain('qty_sold DESC');
    });
  });

  describe('getRateHistory()', () => {
    const saleItem = (over: any = {}) => ({
      quantity: 2,
      price_at_sale: '100.00',
      sale: {
        id: 'sale-1',
        serial_number: 'S-1',
        reference_number: null,
        sale_date: new Date('2026-08-12T00:00:00.000Z'),
        customer_id: 'cus-1',
        customer: { name: 'Rahim Traders' },
        ...over,
      },
    });

    beforeEach(() => {
      db.product.findFirst.mockResolvedValue({ id: 'prod-1', name: 'Rice', stocks: [] });
    });

    it('validates ownership without fetching the full product include', async () => {
      await service.getRateHistory('tenant-1', 'prod-1', { type: 'sale' });

      // This runs on every staged product; pulling stocks joined to warehouses
      // only to discard them would make the hint the most expensive thing on
      // the screen.
      expect(db.product.findFirst).toHaveBeenCalledWith({
        where: { id: 'prod-1', tenant_id: 'tenant-1', deleted_at: null },
        select: { id: true },
      });
    });

    it('refuses a product belonging to another tenant', async () => {
      db.product.findFirst.mockResolvedValue(null);

      await expect(
        service.getRateHistory('tenant-1', 'prod-x', { type: 'sale' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(db.saleItem.findMany).not.toHaveBeenCalled();
    });

    it('excludes parked drafts — they moved no stock and took no money', async () => {
      await service.getRateHistory('tenant-1', 'prod-1', { type: 'sale' });

      expect(db.saleItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            product_id: 'prod-1',
            sale: { tenant_id: 'tenant-1', status: 'COMPLETED' },
          }),
          take: 5,
        }),
      );
    });

    it('queries only the "everyone" section when no party is selected', async () => {
      await service.getRateHistory('tenant-1', 'prod-1', { type: 'sale' });

      expect(db.saleItem.findMany).toHaveBeenCalledTimes(1);
    });

    it('splits the selected customer off, keeping walk-ins in the other section', async () => {
      await service.getRateHistory('tenant-1', 'prod-1', { type: 'sale', partyId: 'cus-1' });

      const [partyCall, otherCall] = db.saleItem.findMany.mock.calls;
      expect(partyCall[0].where.sale).toMatchObject({ customer_id: 'cus-1' });
      // `{ not: id }` alone would drop NULLs, hiding every walk-in sale the
      // moment a customer is picked.
      expect(otherCall[0].where.sale.OR).toEqual([
        { customer_id: null },
        { customer_id: { not: 'cus-1' } },
      ]);
    });

    it('summarises across both sections and caps the limit', async () => {
      db.saleItem.findMany
        .mockResolvedValueOnce([saleItem({ }), ])
        .mockResolvedValueOnce([
          { ...saleItem({ id: 'sale-2', customer_id: 'cus-2', customer: { name: 'Karim Store' } }), price_at_sale: '130.00' },
        ]);

      const result = await service.getRateHistory('tenant-1', 'prod-1', {
        type: 'sale',
        partyId: 'cus-1',
        limit: 999,
      });

      expect(db.saleItem.findMany.mock.calls[0][0].take).toBe(20);
      expect(result.forParty).toHaveLength(1);
      expect(result.recent).toHaveLength(1);
      expect(result.summary).toMatchObject({ minRate: 100, maxRate: 130, avgRate: 115 });
    });

    it('reads purchases off the purchase side, ordered newest first', async () => {
      await service.getRateHistory('tenant-1', 'prod-1', { type: 'purchase', partyId: 'sup-1' });

      expect(db.saleItem.findMany).not.toHaveBeenCalled();
      const [partyCall, otherCall] = db.purchaseItem.findMany.mock.calls;
      expect(partyCall[0].where.purchase).toMatchObject({ tenant_id: 'tenant-1', supplier_id: 'sup-1' });
      expect(partyCall[0].orderBy).toEqual({ purchase: { purchase_date: 'desc' } });
      expect(otherCall[0].where.purchase.OR).toEqual([
        { supplier_id: null },
        { supplier_id: { not: 'sup-1' } },
      ]);
    });
  });
});
