import { Test, TestingModule } from '@nestjs/testing';
import { CustomersService } from './customers.service';
import { DatabaseService } from '../database/database.service';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { EncryptionService } from '../common/encryption.service';
import { SmsService } from '../sms/sms.service';
import { CustomerPaymentDirectionDto } from './customer.dto';
import { customerInBranchesWhere } from './customer-visibility';
import { availableAt } from '../payment-methods/payment-method-branches';

async function flushSideEffects() {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

jest.mock('@erp71/database', () => {
  const actual = jest.requireActual('@erp71/database');
  return {
    ...actual,
    ensureCustomerPaymentPostingSetup: jest.fn().mockResolvedValue(undefined),
  };
});

// Default to 'skipped', not 'posted'. A mock that always reports success is why
// nobody noticed customer payments posted nothing for want of an AR account.
jest.mock('../accounting/posting.utils', () => ({
  autoPostFromRules: jest.fn().mockResolvedValue({ postingStatus: 'skipped' }),
  voidAutoPostedVoucher: jest.fn().mockResolvedValue(undefined),
  assertFiscalPeriodOpen: jest.fn().mockResolvedValue(undefined),
}));

describe('CustomersService', () => {
  let service: CustomersService;
  let db: any;
  let sms: { sendCustomerPaymentNotice: jest.Mock };
  let encryption: { encrypt: jest.Mock; decrypt: jest.Mock };

  beforeEach(async () => {
    encryption = {
      encrypt: jest.fn((value: string) => value),
      decrypt: jest.fn((value: string) => value),
    };

    db = {
      customer: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
      },
      customerGroup: {
        findFirst: jest.fn(),
      },
      // The employee a customer's sales rep is checked against.
      employee: {
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
      customerCreditTransaction: {
        count: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: null } }),
      },
      postingEvent: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      paymentMethod: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      store: {
        findFirst: jest.fn().mockResolvedValue({ id: 'store-1' }),
        findMany: jest.fn().mockResolvedValue([
          { id: 'store-1', name: 'Main', code: 'S1' },
          { id: 'branch-a', name: 'Branch A', code: 'A' },
          { id: 'branch-b', name: 'Branch B', code: 'B' },
        ]),
      },
      sale: {
        count: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
      },
      educationFeeCharge: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      tenant: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      // The serial series: one past the highest number under the prefix.
      $queryRaw: jest.fn().mockResolvedValue([{ next: '1' }]),
      $transaction: jest.fn(),
    };

    sms = { sendCustomerPaymentNotice: jest.fn().mockResolvedValue({ sent: true }) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CustomersService,
        { provide: DatabaseService, useValue: db },
        { provide: EncryptionService, useValue: encryption },
        { provide: SmsService, useValue: sms },
      ],
    }).compile();

    service = module.get<CustomersService>(CustomersService);
  });

  it('should allow creation of new customer if phone unique', async () => {
      db.customer.findUnique.mockResolvedValue(null);
      db.customer.findFirst.mockResolvedValue(null);
      db.customer.create.mockResolvedValue({ id: 'cust-1' });

      const res = await service.create('tenant-1', {
          name: 'Nayeem', phone: '+123', email: '', address: ''
      }, { storeId: 'store-1' });
      expect(res.id).toEqual('cust-1');
  });

  // A member limited to some branches sees only those branches' customers —
  // see customer-visibility.ts. `null` is the whole tenant.
  describe('branch scope', () => {
    const SCOPE = ['branch-a'];
    const inScope = { AND: [customerInBranchesWhere(SCOPE)] };

    beforeEach(() => {
      db.store.findFirst = jest.fn().mockResolvedValue({ id: 'branch-a' });
    });

    it('lists only the scoped customers, keeping the search OR intact', async () => {
      db.customer.findMany.mockResolvedValue([]);
      db.customer.count.mockResolvedValue(0);

      await service.findAll('tenant-1', { timezone: 'Asia/Dhaka', search: 'rahim', scope: SCOPE });

      const where = db.customer.findMany.mock.calls[0][0].where;
      expect(where).toMatchObject({ tenant_id: 'tenant-1', deleted_at: null, ...inScope });
      expect(where.OR).toHaveLength(4);
      expect(db.customer.count).toHaveBeenCalledWith({ where });
    });

    it('lists every customer when unscoped, as before', async () => {
      db.customer.findMany.mockResolvedValue([]);
      db.customer.count.mockResolvedValue(0);

      await service.findAll('tenant-1', { timezone: 'Asia/Dhaka' });

      expect(db.customer.findMany.mock.calls[0][0].where.AND).toBeUndefined();
    });

    // The table's advanced filters, applied before the page is cut so the
    // matches are not scattered across pages and the total counts only them.
    it('narrows the query by the table column filters, count included', async () => {
      db.customer.findMany.mockResolvedValue([]);
      db.customer.count.mockResolvedValue(0);

      await service.findAll('tenant-1', {
        timezone: 'Asia/Dhaka',
        search: 'rahim',
        filters: { name: '0171', group: 'whole', customer_type: 'org', due_balance: '1,500' },
      });

      const where = db.customer.findMany.mock.calls[0][0].where;
      expect(where.OR).toHaveLength(4);
      expect(where.AND).toEqual([
        { OR: [{ name: { contains: '0171', mode: 'insensitive' } }, { phone: { contains: '0171', mode: 'insensitive' } }] },
        { customerGroup: { name: { contains: 'whole', mode: 'insensitive' } } },
        { customer_type: { in: ['ORGANIZATION'] } },
        { due_balance: 1500 },
      ]);
      expect(db.customer.count).toHaveBeenCalledWith({ where });
    });

    it('shows a scoped customer with only the sales at the member\'s branches', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'cust-1', nid: null });

      await service.findOne('tenant-1', 'cust-1', SCOPE);

      const args = db.customer.findFirst.mock.calls[0][0];
      expect(args.where).toMatchObject({ id: 'cust-1', ...inScope });
      expect(args.include.sales.where).toEqual({ store_id: { in: SCOPE } });
    });

    it('answers 404 for a customer outside the scope', async () => {
      db.customer.findFirst.mockResolvedValue(null);

      await expect(service.findOne('tenant-1', 'cust-other', SCOPE)).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.getCreditLedger('tenant-1', 'cust-other', {}, SCOPE)).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.recordCreditPayment('tenant-1', 'cust-other', 'user-1', { amount: 100 } as any, 'branch-a', SCOPE),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(db.$transaction).not.toHaveBeenCalled();
    });

    it('limits purchase history to the member\'s branches', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
      db.sale.count.mockResolvedValue(0);
      db.sale.findMany.mockResolvedValue([]);

      await service.getPurchaseHistory('tenant-1', 'cust-1', {}, SCOPE);

      expect(db.customer.findFirst.mock.calls[0][0].where).toMatchObject(inScope);
      expect(db.sale.findMany.mock.calls[0][0].where).toEqual({ customer_id: 'cust-1', store_id: { in: SCOPE } });
    });

    it('scopes credit rows through their customer', async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([]);
      db.customerCreditTransaction.count.mockResolvedValue(0);

      await service.listCreditPayments('tenant-1', { timezone: 'Asia/Dhaka', scope: SCOPE } as any);
      await service.getDueAgingReport('tenant-1', SCOPE);

      for (const [args] of db.customerCreditTransaction.findMany.mock.calls) {
        expect(args.where.customer).toEqual(customerInBranchesWhere(SCOPE));
      }
    });

    it('adds a customer at the request\'s branch', async () => {
      db.customer.findUnique.mockResolvedValue(null);
      db.customer.findFirst.mockResolvedValue(null);
      db.customer.create.mockResolvedValue({ id: 'cust-1' });

      await service.create('tenant-1', { name: 'Rahim', phone: '01711000001' } as any, { storeId: 'branch-a' });

      expect(db.customer.create.mock.calls[0][0].data).toMatchObject({ store_id: 'branch-a' });
    });

    it('says a clashing phone is another branch\'s customer when the caller cannot see them', async () => {
      db.customer.findUnique.mockResolvedValue({ id: 'cust-other', deleted_at: null });
      db.customer.count.mockResolvedValue(0);

      await expect(
        service.create('tenant-1', { name: 'Rahim', phone: '01711000001' } as any, { scope: SCOPE }),
      ).rejects.toThrow(/customer of another branch/);
    });

    it('keeps the plain duplicate message for a customer the caller can see', async () => {
      db.customer.findUnique.mockResolvedValue({ id: 'cust-1', deleted_at: null });
      db.customer.count.mockResolvedValue(1);

      await expect(
        service.create('tenant-1', { name: 'Rahim', phone: '01711000001' } as any, { scope: SCOPE }),
      ).rejects.toThrow('A customer with this phone number already exists.');
    });

    it('refuses a branch change from a member who cannot see every branch', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'cust-1', store_id: 'branch-a', phone: null });

      await expect(
        service.update('tenant-1', 'cust-1', { store_id: 'branch-b' }, { scope: SCOPE, canSetBranch: false }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(db.customer.update).not.toHaveBeenCalled();
    });

    it('lets a limited member save the form with the branch unchanged', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'cust-1', store_id: 'branch-a', phone: null });
      db.store.findFirst.mockResolvedValue({ id: 'branch-a' });
      db.customer.update.mockResolvedValue({ id: 'cust-1', nid: null });

      await service.update('tenant-1', 'cust-1', { name: 'Rahim', store_id: 'branch-a' }, { scope: SCOPE, canSetBranch: false });

      expect(db.customer.update).toHaveBeenCalled();
    });

    it('moves a customer to another branch of the tenant, but never to no branch', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'cust-1', store_id: 'branch-a', phone: null });
      db.store.findFirst.mockResolvedValue({ id: 'branch-b' });
      db.customer.update.mockResolvedValue({ id: 'cust-1', nid: null });

      await service.update('tenant-1', 'cust-1', { store_id: 'branch-b' }, { canSetBranch: true });
      expect(db.store.findFirst).toHaveBeenCalledWith({ where: { id: 'branch-b', tenant_id: 'tenant-1' }, select: { id: true } });
      expect(db.customer.update.mock.calls[0][0].data).toMatchObject({ store_id: 'branch-b' });

      await expect(service.update('tenant-1', 'cust-1', { store_id: null }, { canSetBranch: true }))
        .rejects.toThrow('A customer must belong to a branch.');
    });

    it('adds a customer to the branch the form names, if it is one of the caller\'s', async () => {
      db.customer.findUnique.mockResolvedValue(null);
      db.customer.findFirst.mockResolvedValue(null);
      db.customer.create.mockResolvedValue({ id: 'cust-1' });

      await service.create('tenant-1', { name: 'Rahim', store_id: 'branch-a' } as any, { storeId: 'branch-b', scope: SCOPE });
      expect(db.customer.create.mock.calls[0][0].data).toMatchObject({ store_id: 'branch-a' });

      db.store.findFirst.mockResolvedValue({ id: 'branch-b' });
      await expect(service.create('tenant-1', { name: 'Karim', store_id: 'branch-b' } as any, { scope: SCOPE }))
        .rejects.toBeInstanceOf(ForbiddenException);
    });

    it('will not add a customer with no branch at all', async () => {
      db.customer.findUnique.mockResolvedValue(null);

      await expect(service.create('tenant-1', { name: 'Rahim' } as any, {}))
        .rejects.toThrow('Choose the branch this customer belongs to.');
      expect(db.customer.create).not.toHaveBeenCalled();
    });

    it('imports a row to the branch its own column names, else to the file\'s', async () => {
      db.customer.findUnique.mockResolvedValue(null);
      db.customer.findFirst.mockResolvedValue(null);
      db.customerGroup.findFirst.mockResolvedValue(null);
      db.customer.create.mockResolvedValue({});

      const result = await service.importRows(
        'tenant-1',
        [{ name: 'Own', branch: 'a' }, { name: 'File' }, { name: 'Nowhere', branch: 'Sylhet' }],
        'skip',
        'store-1',
        null,
      );

      expect(db.customer.create.mock.calls.map(([args]: any[]) => args.data.store_id)).toEqual(['branch-a', 'store-1']);
      expect(result.created).toBe(2);
      expect(result.errors).toEqual([expect.stringMatching(/unknown branch "Sylhet"/)]);
    });

    it('rejects a branch from another tenant', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'cust-1', store_id: null, phone: null });
      db.store.findFirst.mockResolvedValue(null);

      await expect(
        service.update('tenant-1', 'cust-1', { store_id: 'branch-x' }, { canSetBranch: true }),
      ).rejects.toThrow('Branch not found.');
    });

    it('imports new rows at the request\'s branch and will not upsert another branch\'s customer', async () => {
      db.customer.findFirst.mockResolvedValue(null);
      db.customerGroup.findFirst.mockResolvedValue(null);
      db.customer.create.mockResolvedValue({});
      db.customer.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'cust-other' });
      db.customer.count.mockResolvedValue(0);

      const result = await service.importRows(
        'tenant-1',
        [{ name: 'New', phone: '01711000001' }, { name: 'Theirs', phone: '01711000002' }],
        'upsert',
        'branch-a',
        SCOPE,
      );

      expect(db.customer.create.mock.calls[0][0].data).toMatchObject({ store_id: 'branch-a' });
      expect(db.customer.update).not.toHaveBeenCalled();
      expect(result.created).toBe(1);
      expect(result.errors).toEqual([expect.stringMatching(/^Row \d+: matches a customer of another branch/)]);
    });
  });

  describe('sales rep', () => {
    it('saves the employee who looks after the customer, once checked against this tenant', async () => {
      db.customer.findUnique.mockResolvedValue(null);
      db.customer.findFirst.mockResolvedValue(null);
      db.employee.findFirst.mockResolvedValue({ id: 'emp-rafiq' });
      db.customer.create.mockResolvedValue({ id: 'cust-1', sales_rep_id: 'emp-rafiq' });

      await service.create('tenant-1', { name: 'Osman Surgical', sales_rep_id: 'emp-rafiq' } as any, { storeId: 'store-1' });

      expect(db.customer.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ sales_rep_id: 'emp-rafiq' }),
          include: expect.objectContaining({ salesRep: { select: { id: true, name: true } } }),
        }),
      );
    });

    it('refuses an employee from another workspace', async () => {
      db.customer.findUnique.mockResolvedValue(null);
      db.employee.findFirst.mockResolvedValue(null);

      await expect(
        service.create('tenant-1', { name: 'Osman Surgical', sales_rep_id: 'emp-elsewhere' } as any, { storeId: 'store-1' }),
      ).rejects.toThrow(BadRequestException);
      expect(db.customer.create).not.toHaveBeenCalled();
    });

    it('clears the rep on update when told null, and leaves it alone when not mentioned', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'c1', phone: null, customer_code: 'CUST-1' });
      db.customer.update.mockResolvedValue({ id: 'c1' });

      await service.update('tenant-1', 'c1', { sales_rep_id: null } as any);
      expect(db.customer.update.mock.calls[0][0].data).toEqual(expect.objectContaining({ sales_rep_id: null }));

      await service.update('tenant-1', 'c1', { name: 'Renamed' } as any);
      expect(db.customer.update.mock.calls[1][0].data).not.toHaveProperty('sales_rep_id');
    });
  });

  it('should throw Error when phone matches existing customer', async () => {
      db.customer.findUnique.mockResolvedValue({ id: 'existing-cust' });
      
      await expect(service.create('tenant-1', { name: 'Oops', phone: '+123' } as any, { storeId: 'store-1' })).rejects.toThrow(BadRequestException);
  });

  it('findAll() should return all customers', async () => {
    db.customer.findMany.mockResolvedValue([{ id: 'c1' }]);
    db.customer.count.mockResolvedValue(1);
    const res = await service.findAll('t1');
    expect(res.items).toHaveLength(1);
    expect(res.total).toBe(1);
  });

  // The list's "Last sale" column: one query for the page, newest sale first.
  describe('findAll() last sale', () => {
    const sqlOf = (call: any[]) => (call[0] as TemplateStringsArray).join('?');

    it('attaches each customer\'s latest sale, null when they have none', async () => {
      db.customer.findMany.mockResolvedValue([{ id: 'c1' }, { id: 'c2' }]);
      db.customer.count.mockResolvedValue(2);
      const saleDate = new Date('2026-11-01T10:00:00.000Z');
      db.$queryRaw.mockResolvedValueOnce([
        { id: 's9', customer_id: 'c1', serial_number: 'INV-9', reference_number: null, sale_date: saleDate, total_amount: '1250.50' },
      ]);

      const res = await service.findAll('t1', { timezone: 'Asia/Dhaka' });

      expect(res.items[0].last_sale).toEqual({
        id: 's9', serial_number: 'INV-9', reference_number: null, sale_date: saleDate, total_amount: 1250.5,
      });
      expect(res.items[1].last_sale).toBeNull();
      const sql = sqlOf(db.$queryRaw.mock.calls[0]);
      expect(sql).toContain('DISTINCT ON (customer_id)');
      expect(sql).toContain("NOT IN ('CANCELLED', 'DRAFT')");
      expect(sql).toContain('ORDER BY customer_id, sale_date DESC');
    });

    it('skips the lookup on an empty page', async () => {
      db.customer.findMany.mockResolvedValue([]);
      db.customer.count.mockResolvedValue(0);

      await service.findAll('t1', { timezone: 'Asia/Dhaka' });

      expect(db.$queryRaw).not.toHaveBeenCalled();
    });

    it('counts only the sales at a limited member\'s branches', async () => {
      db.customer.findMany.mockResolvedValue([{ id: 'c1' }]);
      db.customer.count.mockResolvedValue(1);
      db.$queryRaw.mockResolvedValueOnce([]);

      await service.findAll('t1', { timezone: 'Asia/Dhaka', scope: ['branch-a'] });

      const [, ...values] = db.$queryRaw.mock.calls[0];
      const flat = JSON.stringify(values);
      expect(flat).toContain('branch-a');
      expect(flat).toContain('store_id IN');
    });

    it('orders the page by last sale date, never-sold last when newest first', async () => {
      const older = new Date('2026-01-01T00:00:00.000Z');
      const newer = new Date('2026-11-01T00:00:00.000Z');
      db.customer.findMany.mockImplementation((args: { select?: { id?: true }; include?: unknown }) => {
        if (args.select?.id && !args.include) {
          return Promise.resolve([{ id: 'c-none' }, { id: 'c-old' }, { id: 'c-new' }]);
        }
        return Promise.resolve([{ id: 'c-old' }, { id: 'c-new' }]);
      });
      db.customer.count.mockResolvedValue(3);
      db.$queryRaw.mockResolvedValueOnce([
        { id: 's-old', customer_id: 'c-old', serial_number: 'INV-1', reference_number: null, sale_date: older, total_amount: '10' },
        { id: 's-new', customer_id: 'c-new', serial_number: 'INV-2', reference_number: null, sale_date: newer, total_amount: '20' },
      ]);

      const res = await service.findAll('t1', {
        timezone: 'Asia/Dhaka',
        sortBy: 'last_sale_date',
        sortDir: 'desc',
        page: 1,
        limit: 2,
      });

      expect(res.items.map((row: { id: string }) => row.id)).toEqual(['c-new', 'c-old']);
      expect(res.total).toBe(3);
      expect(db.customer.findMany).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ where: { id: { in: ['c-new', 'c-old'] } } }),
      );
    });

    it('puts customers with no sale first when last sale date is oldest first', async () => {
      const older = new Date('2026-01-01T00:00:00.000Z');
      db.customer.findMany.mockImplementation((args: { select?: { id?: true }; include?: unknown }) => {
        if (args.select?.id && !args.include) {
          return Promise.resolve([{ id: 'c-old' }, { id: 'c-none' }]);
        }
        return Promise.resolve([{ id: 'c-old' }, { id: 'c-none' }]);
      });
      db.customer.count.mockResolvedValue(2);
      db.$queryRaw.mockResolvedValueOnce([
        { id: 's-old', customer_id: 'c-old', serial_number: 'INV-1', reference_number: null, sale_date: older, total_amount: '10' },
      ]);

      const res = await service.findAll('t1', {
        timezone: 'Asia/Dhaka',
        sortBy: 'last_sale_date',
        sortDir: 'asc',
      });

      expect(res.items.map((row: { id: string }) => row.id)).toEqual(['c-none', 'c-old']);
    });
  });

  it('findAll() should filter created_at to the inclusive Dhaka day range', async () => {
    db.customer.findMany.mockResolvedValue([]);
    db.customer.count.mockResolvedValue(0);

    await service.findAll('t1', { timezone: 'Asia/Dhaka', createdFrom: '2026-08-19', createdTo: '2026-08-19' });

    expect(db.customer.findMany).toHaveBeenCalledWith(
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

  it('findOne() should return details', async () => {
    db.customer.findFirst.mockResolvedValue({ id: 'c1' });
    const res = await service.findOne('t1', 'c1');
    expect(res.id).toEqual('c1');
  });

  it('findOne() should throw if not found', async () => {
    db.customer.findFirst.mockResolvedValue(null);
    await expect(service.findOne('t1', 'fake')).rejects.toThrow(NotFoundException);
  });

  describe('getPurchaseHistory()', () => {
    it('returns paginated purchase history', async () => {
      db.customer.findFirst.mockResolvedValue({
        id: 'c1',
      });
      db.sale.count.mockResolvedValue(2);
      db.sale.findMany.mockResolvedValue([
        {
          id: 's1', total_amount: 1000, sale_date: new Date('2026-04-01'),
          items: [
            { id: 'i1', product_id: 'p1', quantity: 2, price_at_sale: 300, product: { name: 'Widget' } },
            { id: 'i2', product_id: 'p2', quantity: 1, price_at_sale: 400, product: { name: 'Gadget' } },
          ],
        },
        {
          id: 's2', total_amount: 500, sale_date: new Date('2026-03-01'),
          items: [
            { id: 'i3', product_id: 'p1', quantity: 3, price_at_sale: 100, product: { name: 'Widget' } },
          ],
        },
      ]);

      const result = await service.getPurchaseHistory('t1', 'c1');

      expect(db.sale.count).toHaveBeenCalledWith({ where: { customer_id: 'c1' } });
      expect(db.sale.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ orderBy: { sale_date: 'desc' } }),
      );
      expect(result.total).toBe(2);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
      expect(result.totalPages).toBe(1);
      expect(result.data).toHaveLength(2);
      expect(result.data[0].items[0].product.name).toBe('Widget');
    });

    it('filters by sale_date (not created_at) when a date range is given', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'c1' });
      db.sale.count.mockResolvedValue(0);
      db.sale.findMany.mockResolvedValue([]);

      await service.getPurchaseHistory('t1', 'c1', { from: '2026-06-01', to: '2026-06-30' });

      const countArgs = db.sale.count.mock.calls[0][0];
      expect(countArgs.where.sale_date.gte).toEqual(new Date('2026-06-01'));
      expect(countArgs.where.sale_date.lte).toEqual(new Date('2026-06-30'));
      expect(countArgs.where.created_at).toBeUndefined();

      const findArgs = db.sale.findMany.mock.calls[0][0];
      expect(findArgs.orderBy).toEqual({ sale_date: 'desc' });
    });

    it('returns an empty page when customer has no sales', async () => {
      db.customer.findFirst.mockResolvedValue({
        id: 'c2',
      });
      db.sale.count.mockResolvedValue(0);
      db.sale.findMany.mockResolvedValue([]);

      const result = await service.getPurchaseHistory('t1', 'c2');

      expect(result.total).toBe(0);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
      expect(result.totalPages).toBe(0);
      expect(result.data).toEqual([]);
    });

    it('throws NotFoundException when customer does not exist', async () => {
      db.customer.findFirst.mockResolvedValue(null);
      await expect(service.getPurchaseHistory('t1', 'nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('getSegmentStats()', () => {
    it('counts only customers that have not been deleted, as the list beside it does', async () => {
      db.customer.findMany.mockResolvedValue([
        { segment_category: 'VIP' },
        { segment_category: null },
      ]);

      const stats = await service.getSegmentStats('tenant-1');

      expect(db.customer.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ tenant_id: 'tenant-1', deleted_at: null }) }),
      );
      expect(stats.total).toBe(2);
      expect(stats.breakdown).toEqual(expect.arrayContaining([
        { segment: 'VIP', count: 1, percentage: 50 },
        { segment: 'Regular', count: 1, percentage: 50 },
      ]));
    });
  });

  describe('getAnalytics()', () => {
    it('computes last purchase date and days-since from sale_date, not created_at', async () => {
      db.customer.findFirst.mockResolvedValue({
        id: 'c1', name: 'Alice', total_spent: 5000, created_at: new Date('2025-01-01'),
        segment_category: 'Regular', loyalty_points: 10, due_balance: 0,
      });
      db.sale.count.mockResolvedValue(3);
      const saleDate = new Date(Date.now() - 5 * 86_400_000);
      db.sale.findFirst.mockResolvedValue({ sale_date: saleDate, total_amount: 1000 });

      const result = await service.getAnalytics('t1', 'c1');

      expect(db.sale.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { sale_date: 'desc' },
          select: { sale_date: true, total_amount: true },
        }),
      );
      expect(result.last_purchase_date).toEqual(saleDate);
      expect(result.days_since_last_purchase).toBe(5);
    });

    it('returns null last_purchase_date when customer has no sales', async () => {
      db.customer.findFirst.mockResolvedValue({
        id: 'c2', name: 'Bob', total_spent: 0, created_at: new Date('2025-01-01'),
        segment_category: 'New', loyalty_points: 0, due_balance: 0,
      });
      db.sale.count.mockResolvedValue(0);
      db.sale.findFirst.mockResolvedValue(null);

      const result = await service.getAnalytics('t1', 'c2');

      expect(result.last_purchase_date).toBeNull();
      expect(result.days_since_last_purchase).toBeNull();
    });
  });

  describe('getCreditLedger()', () => {
    it('returns opening balance from last transaction before period', async () => {
      db.customer.findFirst.mockResolvedValue({
        id: 'c1',
        name: 'Alice',
        phone: '+1',
        due_balance: 500,
        credit_limit: null,
        credit_enabled: true,
      });
      db.customerCreditTransaction.findFirst.mockResolvedValue({ balance_after: 300 });
      db.customerCreditTransaction.findMany.mockResolvedValue([
        {
          id: 'tx-1',
          type: 'PAYMENT',
          amount: 100,
          balance_after: 200,
          created_at: new Date('2026-06-10'),
          creator: { id: 'u1', name: 'Bob' },
        },
      ]);
      db.customerCreditTransaction.count.mockResolvedValue(1);

      const result = await service.getCreditLedger('tenant-1', 'c1', {
        from: '2026-06-01',
        to: '2026-06-30',
      });

      expect(result.opening_balance).toBe(300);
      expect(result.closing_balance).toBe(200);
      expect(result.transactions[0].balance_before).toBe(300);
    });
  });

  describe('listCreditPayments()', () => {
    it('returns paginated PAYMENT transactions with filters', async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([
        {
          id: 'pay-1',
          payment_number: 'CPY-00001',
          type: 'PAYMENT',
          amount: 500,
          customer: { id: 'c1', name: 'Alice' },
          creator: { id: 'u1', name: 'Cashier' },
        },
      ]);
      db.customerCreditTransaction.count.mockResolvedValue(1);

      const result = await service.listCreditPayments('tenant-1', { timezone: 'Asia/Dhaka',
        page: 1,
        limit: 20,
        customerId: 'c1',
        from: '2026-06-01',
        to: '2026-06-30',
        search: 'CPY',
      });

      expect(db.customerCreditTransaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenant_id: 'tenant-1',
            type: { in: ['PAYMENT', 'PAYOUT'] },
            customer_id: 'c1',
          }),
          orderBy: { created_at: 'desc' },
        }),
      );
      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.items[0].payment_number).toBe('CPY-00001');
    });

    it('includes payments created later on the "to" date (end-of-day inclusive)', async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([]);
      db.customerCreditTransaction.count.mockResolvedValue(0);

      await service.listCreditPayments('tenant-1', { timezone: 'Asia/Dhaka',
        page: 1,
        limit: 20,
        to: '2026-06-24',
      });

      const call = db.customerCreditTransaction.findMany.mock.calls[0][0];
      expect(call.where.created_at).toEqual({
        lte: new Date('2026-06-24T17:59:59.999Z'),
      });
    });
  });

  describe('recordCreditPayment()', () => {
    it('refuses a generic payment while education charges are open', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 1000 });
      db.educationFeeCharge.findFirst.mockResolvedValue({ id: 'chg-1' });

      await expect(service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 250 }))
        .rejects.toBeInstanceOf(ConflictException);
      try {
        await service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 250 });
      } catch (err) {
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'PAY_VIA_EDUCATION',
          message: 'Collect this customer on Education fees.',
        });
      }
      expect(db.$transaction).not.toHaveBeenCalled();
    });

    it('generates payment_number and records payment in a transaction', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 1000 });
      db.$queryRaw.mockResolvedValue([{ next: '3' }]);
      db.customerCreditTransaction.create.mockResolvedValue({
        id: 'pay-3',
        payment_number: 'CPY-00003',
        type: 'PAYMENT',
        amount: 250,
      });
      db.customer.update.mockResolvedValue({ id: 'c1', due_balance: 750 });
      db.$transaction.mockImplementation(async (cb: any) => cb(db));

      const result = await service.recordCreditPayment('tenant-1', 'c1', 'user-1', {
        amount: 250,
        notes: 'Partial payment',
      });

      expect(db.$queryRaw.mock.calls[0][0].values).toEqual(expect.arrayContaining(['tenant-1', 'CPY-%']));
      expect(db.customerCreditTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            payment_number: 'CPY-00003',
            type: 'PAYMENT',
            amount: 250,
            balance_after: 750,
          }),
        }),
      );
      expect(db.customer.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { due_balance: 750 },
      });
      expect(result.payment_number).toBe('CPY-00003');
    });

    it('texts the customer when a payment is received and SMS is on', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 1000 });
      db.$queryRaw.mockResolvedValue([{ next: '3' }]);
      db.customerCreditTransaction.create.mockResolvedValue({
        id: 'pay-3',
        payment_number: 'CPY-00003',
        type: 'PAYMENT',
        amount: 250,
        balance_after: 750,
        customer: { id: 'c1', name: 'Alice', phone: '01712345678', customer_code: 'C1' },
      });
      db.tenant.findUnique.mockResolvedValue({
        name: 'Rahim Store',
        sms_enabled: true,
        sms_on_credit_payment: true,
      });
      db.$transaction.mockImplementation(async (cb: any) => cb(db));

      await service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 250 });
      await flushSideEffects();

      expect(sms.sendCustomerPaymentNotice).toHaveBeenCalledWith({
        phone: '01712345678',
        customerName: 'Alice',
        shopName: 'Rahim Store',
        amount: 250,
        paymentNumber: 'CPY-00003',
        balanceAfter: 750,
        tenantId: 'tenant-1',
      });
    });

    it('does not text when the switch is off, the number is missing, or the shop paid the customer', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 1000 });
      db.$queryRaw.mockResolvedValue([{ next: '3' }]);
      db.customerCreditTransaction.create.mockResolvedValue({
        id: 'pay-3',
        payment_number: 'CPY-00003',
        type: 'PAYMENT',
        amount: 250,
        balance_after: 750,
        customer: { id: 'c1', name: 'Alice', phone: '01712345678' },
      });
      db.tenant.findUnique.mockResolvedValue({
        name: 'Rahim Store',
        sms_enabled: true,
        sms_on_credit_payment: false,
      });
      db.$transaction.mockImplementation(async (cb: any) => cb(db));

      await service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 250 });
      await flushSideEffects();
      expect(sms.sendCustomerPaymentNotice).not.toHaveBeenCalled();

      db.tenant.findUnique.mockResolvedValue({
        name: 'Rahim Store',
        sms_enabled: false,
        sms_on_credit_payment: true,
      });
      await service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 250 });
      await flushSideEffects();
      expect(sms.sendCustomerPaymentNotice).not.toHaveBeenCalled();

      db.tenant.findUnique.mockResolvedValue({
        name: 'Rahim Store',
        sms_enabled: true,
        sms_on_credit_payment: true,
      });
      db.customerCreditTransaction.create.mockResolvedValue({
        id: 'payout-1',
        payment_number: 'CPO-00001',
        type: 'PAYOUT',
        amount: 100,
        balance_after: 1100,
        customer: { id: 'c1', name: 'Alice', phone: '01712345678' },
      });
      await service.recordCreditPayment('tenant-1', 'c1', 'user-1', {
        amount: 100,
        direction: CustomerPaymentDirectionDto.PAY,
      });
      await flushSideEffects();
      expect(sms.sendCustomerPaymentNotice).not.toHaveBeenCalled();
    });

    it('starts at CPY-00001 when no prior payments exist', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 500 });
      db.customerCreditTransaction.findFirst.mockResolvedValue(null);
      db.customerCreditTransaction.create.mockResolvedValue({
        id: 'pay-1',
        payment_number: 'CPY-00001',
      });
      db.$transaction.mockImplementation(async (cb: any) => cb(db));

      const result = await service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 100 });

      expect(db.customerCreditTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ payment_number: 'CPY-00001' }),
        }),
      );
      expect(result.payment_number).toBe('CPY-00001');
    });

    it('allows receive when due is zero (creates customer advance)', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 0 });
      db.customerCreditTransaction.findFirst.mockResolvedValue(null);
      db.customerCreditTransaction.create.mockResolvedValue({
        id: 'pay-adv',
        payment_number: 'CPY-00001',
        type: 'PAYMENT',
        amount: 500,
      });
      db.$transaction.mockImplementation(async (cb: any) => cb(db));

      await service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 500 });

      expect(db.customer.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { due_balance: -500 },
      });
    });

    it('records payout and increases due balance', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 200 });
      db.customerCreditTransaction.findFirst.mockResolvedValue(null);
      db.customerCreditTransaction.create.mockResolvedValue({
        id: 'payout-1',
        payment_number: 'CPO-00001',
        type: 'PAYOUT',
        amount: 100,
      });
      db.$transaction.mockImplementation(async (cb: any) => cb(db));

      const result = await service.recordCreditPayment('tenant-1', 'c1', 'user-1', {
        amount: 100,
        direction: CustomerPaymentDirectionDto.PAY,
      });

      expect(db.customerCreditTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            payment_number: 'CPO-00001',
            type: 'PAYOUT',
            balance_after: 300,
          }),
        }),
      );
      expect(result.payment_number).toBe('CPO-00001');
    });
  });

  describe('updateCreditPayment()', () => {
    const existingPayment = {
      id: 'pay-1',
      tenant_id: 'tenant-1',
      customer_id: 'c1',
      type: 'PAYMENT',
      amount: 200,
      payment_number: 'CPY-00001',
      notes: 'Old note',
      customer: { id: 'c1', name: 'Alice', phone: '+1', customer_code: 'CUST-00001', due_balance: 800 },
      creator: { id: 'user-1', name: 'Bob' },
    };

    it('reverses old balance, voids voucher, updates and reposts', async () => {
      db.customerCreditTransaction.findFirst.mockResolvedValue(existingPayment);
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 800 });
      db.customerCreditTransaction.update.mockResolvedValue({
        ...existingPayment,
        amount: 300,
        balance_after: 700,
      });
      db.$transaction.mockImplementation(async (cb: any) => cb(db));

      const { voidAutoPostedVoucher, autoPostFromRules } = require('../accounting/posting.utils');

      await service.updateCreditPayment('tenant-1', 'pay-1', { amount: 300 });

      expect(voidAutoPostedVoucher).toHaveBeenCalledWith(db, 'tenant-1', 'customer_payment', 'pay-1');
      expect(db.customer.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { due_balance: 700 },
      });
      expect(autoPostFromRules).toHaveBeenCalled();
    });

    it('throws when payment not found', async () => {
      db.customerCreditTransaction.findFirst.mockResolvedValue(null);
      await expect(service.updateCreditPayment('tenant-1', 'missing', { amount: 100 }))
        .rejects.toThrow(NotFoundException);
    });
  });

  // The tender a payment was taken by: kept on the row, and its ledger account
  // takes the cash leg instead of Cash in Hand.
  describe('payment method', () => {
    const posting = () => require('../accounting/posting.utils');
    const bkash = { id: 'pm-bkash', name: 'bKash', account_id: 'acc-bkash' };

    beforeEach(() => {
      posting().autoPostFromRules.mockClear();
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 1000, store_id: 'store-1' });
      db.customerCreditTransaction.create.mockResolvedValue({ id: 'pay-1', payment_number: 'CPY-00001' });
      db.$transaction.mockImplementation(async (cb: any) => cb(db));
    });

    const cashLeg = () => posting().autoPostFromRules.mock.calls
      .map((c: any[]) => c[0])
      .find((input: any) => input.conditionValue !== 'discount');

    it('keeps the method on a receipt and debits its account', async () => {
      db.paymentMethod.findFirst.mockResolvedValue(bkash);

      await service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 400, paymentMethodId: 'pm-bkash' });

      // Checked at the customer's branch, not the caller's.
      expect(db.paymentMethod.findFirst.mock.calls[0][0].where).toEqual({ id: 'pm-bkash', tenant_id: 'tenant-1', ...availableAt(['store-1']) });
      expect(db.customerCreditTransaction.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ payment_method_id: 'pm-bkash', payment_method_name: 'bKash' }),
      }));
      expect(cashLeg()).toEqual(expect.objectContaining({ conditionValue: 'receive', overrideDebitAccountId: 'acc-bkash' }));
      expect(cashLeg().overrideCreditAccountId).toBeUndefined();
    });

    it('credits the method\'s account on a refund paid out', async () => {
      db.paymentMethod.findFirst.mockResolvedValue({ id: 'pm-cash', name: 'Cash', account_id: 'acc-drawer' });

      await service.recordCreditPayment('tenant-1', 'c1', 'user-1', {
        amount: 100,
        direction: CustomerPaymentDirectionDto.PAY,
        paymentMethodId: 'pm-cash',
      });

      expect(cashLeg()).toEqual(expect.objectContaining({ conditionValue: 'pay', overrideCreditAccountId: 'acc-drawer' }));
      expect(cashLeg().overrideDebitAccountId).toBeUndefined();
    });

    it('leaves the discount leg on its own rule', async () => {
      db.paymentMethod.findFirst.mockResolvedValue(bkash);

      await service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 990, discount: 10, paymentMethodId: 'pm-bkash' });

      const discountLeg = posting().autoPostFromRules.mock.calls
        .map((c: any[]) => c[0])
        .find((input: any) => input.conditionValue === 'discount');
      expect(discountLeg.overrideDebitAccountId).toBeUndefined();
      expect(discountLeg.overrideCreditAccountId).toBeUndefined();
    });

    it('keeps the rule\'s Cash in Hand when the method has no account', async () => {
      db.paymentMethod.findFirst.mockResolvedValue({ id: 'pm-nagad', name: 'Nagad', account_id: null });

      await service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 100, paymentMethodId: 'pm-nagad' });

      expect(db.customerCreditTransaction.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ payment_method_name: 'Nagad' }),
      }));
      expect(cashLeg().overrideDebitAccountId).toBeUndefined();
    });

    it('refuses a method that is not this tenant\'s active one, before writing anything', async () => {
      db.paymentMethod.findFirst.mockResolvedValue(null);

      await expect(service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 100, paymentMethodId: 'pm-foreign' }))
        .rejects.toThrow(BadRequestException);
      expect(db.customerCreditTransaction.create).not.toHaveBeenCalled();
    });

    it("recording a payment on another branch's method → 400", async () => {
      db.paymentMethod.findFirst.mockResolvedValue(null);

      await expect(service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 100, paymentMethodId: 'pm-other-branch' }))
        .rejects.toThrow("That payment method isn't available at this branch.");
      expect(db.paymentMethod.findFirst.mock.calls[0][0].where).toEqual(
        expect.objectContaining({ id: 'pm-other-branch', ...availableAt(['store-1']) }),
      );
      expect(db.customerCreditTransaction.create).not.toHaveBeenCalled();
    });

    it('records no method and overrides nothing when none is sent', async () => {
      await service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 100 });

      expect(db.paymentMethod.findFirst).not.toHaveBeenCalled();
      expect(db.customerCreditTransaction.create.mock.calls[0][0].data.payment_method_id).toBeUndefined();
      expect(cashLeg().overrideDebitAccountId).toBeUndefined();
    });

    describe('on an edit', () => {
      const stored = {
        id: 'pay-1', tenant_id: 'tenant-1', customer_id: 'c1', type: 'PAYMENT', amount: 200,
        discount_amount: 0, payment_number: 'CPY-00001', notes: null, created_at: new Date('2026-10-01T05:00:00Z'),
        payment_method_id: 'pm-bkash', payment_method_name: 'bKash', store_id: 'store-2',
      };

      beforeEach(() => {
        db.customerCreditTransaction.findFirst.mockResolvedValue(stored);
        db.customerCreditTransaction.update.mockResolvedValue({ ...stored });
      });

      it('switches to a new method and reposts to its account', async () => {
        db.paymentMethod.findFirst.mockResolvedValue({ id: 'pm-bank', name: 'City Bank', account_id: 'acc-bank' });

        await service.updateCreditPayment('tenant-1', 'pay-1', { paymentMethodId: 'pm-bank' });

        // A new method is checked at the payment's own branch.
        expect(db.paymentMethod.findFirst.mock.calls[0][0].where).toEqual({ id: 'pm-bank', tenant_id: 'tenant-1', ...availableAt(['store-2']) });
        expect(db.customerCreditTransaction.update).toHaveBeenCalledWith(expect.objectContaining({
          data: expect.objectContaining({ payment_method_id: 'pm-bank', payment_method_name: 'City Bank' }),
        }));
        expect(cashLeg()).toEqual(expect.objectContaining({ overrideDebitAccountId: 'acc-bank' }));
      });

      it("refuses switching to another branch's method", async () => {
        db.paymentMethod.findFirst.mockResolvedValue(null);

        await expect(service.updateCreditPayment('tenant-1', 'pay-1', { paymentMethodId: 'pm-other-branch' }))
          .rejects.toThrow("That payment method isn't available at this branch.");
        expect(db.customerCreditTransaction.update).not.toHaveBeenCalled();
      });

      it('does not branch-check the stored method when it is sent back unchanged', async () => {
        db.paymentMethod.findFirst.mockResolvedValue({ account_id: 'acc-bkash-2' });

        await service.updateCreditPayment('tenant-1', 'pay-1', { paymentMethodId: 'pm-bkash', amount: 250 });

        expect(db.paymentMethod.findFirst.mock.calls[0][0].where).toEqual({ id: 'pm-bkash', tenant_id: 'tenant-1' });
        expect(cashLeg()).toEqual(expect.objectContaining({ overrideDebitAccountId: 'acc-bkash-2' }));
      });

      it('keeps the stored method and reposts to its current account', async () => {
        db.paymentMethod.findFirst.mockResolvedValue({ account_id: 'acc-bkash-2' });

        await service.updateCreditPayment('tenant-1', 'pay-1', { amount: 250 });

        expect(db.paymentMethod.findFirst.mock.calls[0][0].where).toEqual({ id: 'pm-bkash', tenant_id: 'tenant-1' });
        expect(db.customerCreditTransaction.update.mock.calls[0][0].data.payment_method_id).toBeUndefined();
        expect(cashLeg()).toEqual(expect.objectContaining({ overrideDebitAccountId: 'acc-bkash-2' }));
      });
    });
  });

  // A payment belongs to its customer's branch, whichever header branch the
  // person recording it is on; its voucher posts there too.
  describe('payment branch', () => {
    const posting = () => require('../accounting/posting.utils');

    beforeEach(() => {
      posting().autoPostFromRules.mockClear();
      db.$transaction.mockImplementation(async (cb: any) => cb(db));
    });

    it('records the payment and posts its voucher under the customer\'s branch, not the header', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 1000, store_id: 'branch-a' });
      db.customerCreditTransaction.create.mockResolvedValue({ id: 'pay-1', payment_number: 'CPY-00001' });

      await service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 100 }, 'header-branch');

      expect(db.customerCreditTransaction.create.mock.calls[0][0].data.store_id).toBe('branch-a');
      expect(posting().autoPostFromRules.mock.calls[0][0].storeId).toBe('branch-a');
    });

    it('reposts an edited payment under the branch it was recorded at', async () => {
      db.customerCreditTransaction.findFirst.mockResolvedValue({
        id: 'pay-1', customer_id: 'c1', type: 'PAYMENT', amount: 200, discount_amount: 0, store_id: 'branch-a',
        payment_number: 'CPY-00001', notes: null, created_at: new Date('2026-10-01T05:00:00Z'),
      });
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 800 });
      db.customerCreditTransaction.update.mockResolvedValue({ id: 'pay-1' });

      await service.updateCreditPayment('tenant-1', 'pay-1', { amount: 250 }, 'header-branch');

      expect(posting().autoPostFromRules.mock.calls[0][0].storeId).toBe('branch-a');
    });

    it('lists only the payments of the branch the page shows', async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([]);
      db.customerCreditTransaction.count.mockResolvedValue(0);

      await service.listCreditPayments('tenant-1', { timezone: 'Asia/Dhaka', branch: 'branch-a' } as any);

      expect(db.customerCreditTransaction.findMany.mock.calls[0][0].where.store_id).toBe('branch-a');
    });
  });

  describe('deleteCreditPayment()', () => {
    const existingPayment = {
      id: 'pay-2',
      tenant_id: 'tenant-1',
      customer_id: 'c1',
      type: 'PAYOUT',
      amount: 150,
      payment_number: 'CPO-00002',
      customer: { id: 'c1', name: 'Alice', due_balance: 350 },
      creator: { id: 'user-1', name: 'Bob' },
    };

    it('reverses balance effect, voids voucher, and deletes transaction', async () => {
      db.customerCreditTransaction.findFirst.mockResolvedValue(existingPayment);
      db.customer.findFirst.mockResolvedValue({ id: 'c1', due_balance: 350 });
      db.$transaction.mockImplementation(async (cb: any) => cb(db));

      const { voidAutoPostedVoucher } = require('../accounting/posting.utils');

      const result = await service.deleteCreditPayment('tenant-1', 'pay-2');

      expect(voidAutoPostedVoucher).toHaveBeenCalledWith(db, 'tenant-1', 'customer_payment', 'pay-2');
      expect(db.customerCreditTransaction.delete).toHaveBeenCalledWith({ where: { id: 'pay-2' } });
      expect(db.customer.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { due_balance: 200 },
      });
      expect(result.deleted).toBe(true);
    });
  });

  describe('payment date', () => {
    const posting = () => require('../accounting/posting.utils');
    const existing = {
      id: 'pay-1', tenant_id: 'tenant-1', customer_id: 'c1', type: 'PAYMENT',
      amount: 200, discount_amount: 0, payment_number: 'CPY-00001', notes: null,
      created_at: new Date('2026-08-15T04:00:00Z'),
      customer: { id: 'c1', name: 'Alice' }, creator: null,
    };

    beforeEach(() => {
      posting().autoPostFromRules.mockClear();
      db.$transaction.mockImplementation(async (cb: any) => cb(db));
      db.customerCreditTransaction.findFirst.mockResolvedValue(null);
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 1000 });
      db.customerCreditTransaction.create.mockResolvedValue({ id: 'pay-x', payment_number: 'CPY-00001' });
    });

    it('records a backdated payment at the picked time, read in the tenant zone, and dates its voucher to match', async () => {
      await service.recordCreditPayment(
        'tenant-1', 'c1', 'user-1', { amount: 100, date: '2026-10-01T09:30' }, undefined, null, 'Asia/Dhaka',
      );

      const picked = new Date('2026-10-01T03:30:00Z');
      expect(db.customerCreditTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ created_at: picked }) }),
      );
      expect(posting().autoPostFromRules.mock.calls[0][0].date).toEqual(picked);
    });

    it('stamps the row and the voucher with the same instant when no date is given', async () => {
      await service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 100 });

      const stamped = db.customerCreditTransaction.create.mock.calls[0][0].data.created_at;
      expect(stamped).toBeInstanceOf(Date);
      expect(posting().autoPostFromRules.mock.calls[0][0].date).toBe(stamped);
    });

    it('refuses a payment dated in the future', async () => {
      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      await expect(service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 100, date: tomorrow }))
        .rejects.toThrow('Payment date cannot be in the future');
      expect(db.customerCreditTransaction.create).not.toHaveBeenCalled();
    });

    it('update keeps the payment on its own date when reposting', async () => {
      db.customerCreditTransaction.findFirst.mockResolvedValue(existing);
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 800 });
      db.customerCreditTransaction.update.mockResolvedValue(existing);

      await service.updateCreditPayment('tenant-1', 'pay-1', { amount: 300 });

      expect(db.customerCreditTransaction.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ created_at: existing.created_at }) }),
      );
      expect(posting().autoPostFromRules.mock.calls[0][0].date).toEqual(existing.created_at);
    });

    it('update moves the payment and its voucher to a new date', async () => {
      db.customerCreditTransaction.findFirst.mockResolvedValue(existing);
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 800 });
      db.customerCreditTransaction.update.mockResolvedValue(existing);

      await service.updateCreditPayment(
        'tenant-1', 'pay-1', { date: '2026-08-10T18:00:00+06:00' }, undefined, null, 'Asia/Dhaka',
      );

      const moved = new Date('2026-08-10T12:00:00Z');
      expect(db.customerCreditTransaction.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ created_at: moved }) }),
      );
      expect(posting().autoPostFromRules.mock.calls[0][0].date).toEqual(moved);
    });
  });

  describe('payment serial', () => {
    const posting = () => require('../accounting/posting.utils');
    const existing = {
      id: 'pay-1', tenant_id: 'tenant-1', customer_id: 'c1', type: 'PAYMENT',
      amount: 200, discount_amount: 0, payment_number: 'CPY-00001', notes: null,
      created_at: new Date('2026-08-15T04:00:00Z'),
      customer: { id: 'c1', name: 'Alice' }, creator: null,
    };

    beforeEach(() => {
      posting().autoPostFromRules.mockClear();
      db.$transaction.mockImplementation(async (cb: any) => cb(db));
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 1000 });
      db.customerCreditTransaction.findFirst.mockResolvedValue(null);
      db.customerCreditTransaction.create.mockResolvedValue({ id: 'pay-x' });
    });

    it('records a typed serial as given, and does not draw from the series', async () => {
      await service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 100, paymentNumber: '  MR-0457 ' });

      expect(db.customerCreditTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ payment_number: 'MR-0457' }) }),
      );
      expect(db.$queryRaw).not.toHaveBeenCalled();
      expect(posting().autoPostFromRules.mock.calls[0][0].referenceNumber).toBe('MR-0457');
    });

    it('numbers a payment left blank from the series', async () => {
      db.$queryRaw.mockResolvedValue([{ next: '8' }]);

      await service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 100, paymentNumber: '' });

      expect(db.customerCreditTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ payment_number: 'CPY-00008' }) }),
      );
    });

    it('refuses a typed serial another payment already carries', async () => {
      db.customerCreditTransaction.findFirst.mockResolvedValue({ id: 'pay-other' });

      await expect(service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 100, paymentNumber: 'CPY-00004' }))
        .rejects.toThrow(new ConflictException('Serial CPY-00004 is already used by another payment.'));
      expect(db.customerCreditTransaction.create).not.toHaveBeenCalled();
    });

    it('catches a re-spelling of a taken serial by writing it the way the series does', async () => {
      db.customerCreditTransaction.findFirst.mockImplementation(async ({ where }: any) =>
        (where.payment_number === 'CPY-00004' ? { id: 'pay-other' } : null));

      await expect(service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 100, paymentNumber: 'cpy-4' }))
        .rejects.toThrow(new ConflictException('Serial CPY-00004 is already used by another payment.'));
      expect(db.customerCreditTransaction.create).not.toHaveBeenCalled();
    });

    it('refuses a typed serial ahead of the series, which would skip numbers for good', async () => {
      db.$queryRaw.mockResolvedValue([{ next: '12' }]);

      await expect(service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 100, paymentNumber: 'CPY-000125' }))
        .rejects.toThrow(BadRequestException);
      expect(db.customerCreditTransaction.create).not.toHaveBeenCalled();
    });

    it('update refuses a rename ahead of the series', async () => {
      db.customerCreditTransaction.findFirst
        .mockResolvedValueOnce(existing) // the payment itself
        .mockResolvedValueOnce(null); // nobody else holds the new serial
      db.$queryRaw.mockResolvedValue([{ next: '2' }]);

      await expect(service.updateCreditPayment('tenant-1', 'pay-1', { paymentNumber: 'CPY-00090' }))
        .rejects.toThrow(BadRequestException);
      expect(db.customerCreditTransaction.update).not.toHaveBeenCalled();
    });

    it('turns a unique-index race into the same plain conflict', async () => {
      db.customerCreditTransaction.create.mockRejectedValue(
        Object.assign(new Error('Unique constraint failed'), { code: 'P2002', meta: { target: ['tenant_id', 'payment_number'] } }),
      );

      await expect(service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 100, paymentNumber: 'MR-1' }))
        .rejects.toThrow(ConflictException);
    });

    it('update renames the serial, checking it against every other row, and reposts under it', async () => {
      db.customerCreditTransaction.findFirst
        .mockResolvedValueOnce(existing) // the payment itself
        .mockResolvedValueOnce(null); // nobody else holds the new serial
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 800 });
      db.customerCreditTransaction.update.mockResolvedValue(existing);

      await service.updateCreditPayment('tenant-1', 'pay-1', { paymentNumber: 'MR-0457' });

      expect(db.customerCreditTransaction.findFirst).toHaveBeenLastCalledWith({
        where: { tenant_id: 'tenant-1', payment_number: 'MR-0457', id: { not: 'pay-1' } },
        select: { id: true },
      });
      expect(db.customerCreditTransaction.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ payment_number: 'MR-0457' }) }),
      );
      expect(posting().autoPostFromRules.mock.calls[0][0].referenceNumber).toBe('MR-0457');
    });

    it('update keeps the serial when none is sent', async () => {
      db.customerCreditTransaction.findFirst.mockResolvedValueOnce(existing);
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 800 });
      db.customerCreditTransaction.update.mockResolvedValue(existing);

      await service.updateCreditPayment('tenant-1', 'pay-1', { amount: 300 });

      expect(db.customerCreditTransaction.findFirst).toHaveBeenCalledTimes(1);
      expect(db.customerCreditTransaction.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ payment_number: 'CPY-00001' }) }),
      );
    });

    it('previews the next serial in the series the direction draws from', async () => {
      db.$queryRaw.mockResolvedValue([{ next: '3' }]);

      await expect(service.getNextPaymentNumber('tenant-1', CustomerPaymentDirectionDto.PAY))
        .resolves.toEqual({ payment_number: 'CPO-00003' });
      expect(db.$queryRaw.mock.calls[0][0].values).toEqual(expect.arrayContaining(['tenant-1', 'CPO-%']));
    });
  });

  describe('payment discount', () => {
    const posting = () => require('../accounting/posting.utils');

    beforeEach(() => {
      posting().autoPostFromRules.mockClear();
      posting().voidAutoPostedVoucher.mockClear();
      db.$transaction.mockImplementation(async (cb: any) => cb(db));
      db.customerCreditTransaction.findFirst.mockResolvedValue(null);
    });

    it('settles amount + discount and posts the discount as its own leg', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 10003 });
      db.customerCreditTransaction.create.mockResolvedValue({ id: 'pay-d', payment_number: 'CPY-00001', created_at: new Date() });

      await service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 10000, discount: 3 });

      expect(db.customerCreditTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ amount: 10000, discount_amount: 3, balance_after: 0 }),
        }),
      );
      expect(db.customer.update).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { due_balance: 0 } });

      const calls = posting().autoPostFromRules.mock.calls.map((c: any[]) => c[0]);
      expect(calls).toHaveLength(2);
      expect(calls[0]).toMatchObject({ eventType: 'customer_payment', conditionValue: 'receive', amount: 10000 });
      expect(calls[0].legKey).toBeUndefined();
      expect(calls[1]).toMatchObject({
        eventType: 'customer_payment',
        conditionKey: 'payment_direction',
        conditionValue: 'discount',
        legKey: 'discount',
        sourceId: 'pay-d',
        amount: 3,
        partyType: 'CUSTOMER',
        partyId: 'c1',
      });
    });

    it('posts no discount leg when there is no discount', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 500 });
      db.customerCreditTransaction.create.mockResolvedValue({ id: 'pay-n', payment_number: 'CPY-00001' });

      await service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 100 });

      expect(posting().autoPostFromRules).toHaveBeenCalledTimes(1);
      expect(db.customerCreditTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ discount_amount: 0 }) }),
      );
    });

    it('allows a discount-only settlement and posts no cash leg', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 3 });
      db.customerCreditTransaction.create.mockResolvedValue({ id: 'pay-z', payment_number: 'CPY-00001' });

      await service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 0, discount: 3 });

      const calls = posting().autoPostFromRules.mock.calls.map((c: any[]) => c[0]);
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({ conditionValue: 'discount', legKey: 'discount', amount: 3 });
      expect(db.customer.update).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { due_balance: 0 } });
    });

    it('rejects a payment with neither money nor discount', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 100 });
      await expect(service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 0 }))
        .rejects.toThrow(BadRequestException);
    });

    it('rejects a discount on a payout', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 100 });
      await expect(service.recordCreditPayment('tenant-1', 'c1', 'user-1', {
        amount: 50, discount: 1, direction: CustomerPaymentDirectionDto.PAY,
      })).rejects.toThrow(BadRequestException);
    });

    it('rejects a discount larger than what is left after the payment', async () => {
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 100 });
      await expect(service.recordCreditPayment('tenant-1', 'c1', 'user-1', { amount: 95, discount: 6 }))
        .rejects.toThrow(BadRequestException);
    });

    it('update reverses the old discount, voids both legs and reposts both', async () => {
      const existing = {
        id: 'pay-1', tenant_id: 'tenant-1', customer_id: 'c1', type: 'PAYMENT',
        amount: 200, discount_amount: 5, payment_number: 'CPY-00001', notes: null,
        customer: { id: 'c1', name: 'Alice' }, creator: null,
      };
      db.customerCreditTransaction.findFirst.mockResolvedValue(existing);
      // Due after the original payment: 1000 - 200 - 5
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 795 });
      db.customerCreditTransaction.update.mockResolvedValue({ ...existing, amount: 300, discount_amount: 2 });

      await service.updateCreditPayment('tenant-1', 'pay-1', { amount: 300, discount: 2 });

      expect(posting().voidAutoPostedVoucher).toHaveBeenCalledWith(db, 'tenant-1', 'customer_payment', 'pay-1');
      expect(posting().voidAutoPostedVoucher).toHaveBeenCalledWith(db, 'tenant-1', 'customer_payment', 'pay-1', 'discount');
      expect(db.customerCreditTransaction.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ amount: 300, discount_amount: 2, balance_after: 698 }) }),
      );
      expect(db.customer.update).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { due_balance: 698 } });
      const calls = posting().autoPostFromRules.mock.calls.map((c: any[]) => c[0]);
      expect(calls.map((c: any) => c.legKey)).toEqual([undefined, 'discount']);
      expect(calls[1].amount).toBe(2);
    });

    it('update keeps the existing discount when the request omits it', async () => {
      const existing = {
        id: 'pay-1', tenant_id: 'tenant-1', customer_id: 'c1', type: 'PAYMENT',
        amount: 200, discount_amount: 5, payment_number: 'CPY-00001', notes: null,
        customer: { id: 'c1', name: 'Alice' }, creator: null,
      };
      db.customerCreditTransaction.findFirst.mockResolvedValue(existing);
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice', due_balance: 795 });
      db.customerCreditTransaction.update.mockResolvedValue(existing);

      await service.updateCreditPayment('tenant-1', 'pay-1', { notes: 'x' });

      expect(db.customer.update).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { due_balance: 795 } });
    });

    it('delete reverses amount + discount and voids both legs', async () => {
      db.customerCreditTransaction.findFirst.mockResolvedValue({
        id: 'pay-1', tenant_id: 'tenant-1', customer_id: 'c1', type: 'PAYMENT',
        amount: 200, discount_amount: 5, customer: { id: 'c1' }, creator: null,
      });
      db.customer.findFirst.mockResolvedValue({ id: 'c1', due_balance: 795 });

      await service.deleteCreditPayment('tenant-1', 'pay-1');

      expect(posting().voidAutoPostedVoucher).toHaveBeenCalledWith(db, 'tenant-1', 'customer_payment', 'pay-1', 'discount');
      expect(db.customer.update).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { due_balance: 1000 } });
    });

    it('enrichment keeps the cash voucher and the discount voucher apart', async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([{ id: 'pay-1', type: 'PAYMENT' }]);
      db.customerCreditTransaction.count.mockResolvedValue(1);
      db.postingEvent.findMany.mockResolvedValue([
        { source_id: 'pay-1', idempotency_key: 'tenant-1:customer_payment:pay-1', voucher: { id: 'v1', voucher_number: 'CR-1' } },
        { source_id: 'pay-1', idempotency_key: 'tenant-1:customer_payment:pay-1:discount', voucher: { id: 'v2', voucher_number: 'JV-1' } },
      ]);

      const res = await service.listCreditPayments('tenant-1', { timezone: 'Asia/Dhaka' } as any);

      expect(res.items[0]).toMatchObject({
        accounting_voucher_number: 'CR-1',
        discount_voucher_number: 'JV-1',
      });
    });
  });

  // ─── importRows ─────────────────────────────────────────────────────────────

  describe('importRows', () => {
    const tenantId = 'tenant-1';

    it('creates new customer', async () => {
      db.customer.findUnique.mockResolvedValue(null);
      db.customer.findFirst.mockResolvedValue(null); // generateCustomerCode
      db.customerGroup.findFirst.mockResolvedValue(null);
      db.customer.create.mockResolvedValue({});

      const result = await service.importRows(
        tenantId,
        [{ name: 'Alice', phone: '01711000001' }],
        'skip', 'store-1',
      );

      expect(result).toEqual({ created: 1, updated: 0, skipped: 0, errors: [] });
      expect(db.customer.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenant_id: tenantId,
            name: 'Alice',
            phone: '01711000001',
          }),
        }),
      );
    });

    it('skips duplicate (by phone) when mode is skip', async () => {
      db.customer.findUnique.mockResolvedValue({ id: 'cust-1' });
      db.customer.create.mockResolvedValue({});

      const result = await service.importRows(
        tenantId,
        [{ name: 'Alice', phone: '01711000001' }],
        'skip', 'store-1',
      );

      expect(result).toEqual({ created: 0, updated: 0, skipped: 1, errors: [] });
      expect(db.customer.create).not.toHaveBeenCalled();
    });

    it('updates duplicate (by phone) when mode is upsert', async () => {
      db.customer.findUnique.mockResolvedValue({ id: 'cust-1' });
      db.customerGroup.findFirst.mockResolvedValue(null);
      db.customer.update.mockResolvedValue({});

      const result = await service.importRows(
        tenantId,
        [{ name: 'Alice Updated', phone: '01711000001' }],
        'upsert', 'store-1',
      );

      expect(result).toEqual({ created: 0, updated: 1, skipped: 0, errors: [] });
      expect(db.customer.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'cust-1' } }),
      );
    });

    it('errors on missing required name field', async () => {
      const result = await service.importRows(
        tenantId,
        [{ phone: '01711000002' }],
        'skip', 'store-1',
      );

      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toMatch(/Row 2.*name/);
      expect(db.customer.create).not.toHaveBeenCalled();
    });

    it('continues on DB error and processes remaining rows', async () => {
      db.customer.findUnique.mockResolvedValue(null);
      db.customer.findFirst.mockResolvedValue(null);
      db.customerGroup.findFirst.mockResolvedValue(null);
      db.customer.create
        .mockRejectedValueOnce(new Error('DB error'))
        .mockResolvedValueOnce({});

      const result = await service.importRows(
        tenantId,
        [
          { name: 'Alice', phone: '01711000001' },
          { name: 'Bob', phone: '01711000002' },
        ],
        'skip', 'store-1',
      );

      expect(result.created).toBe(1);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toMatch(/Row 2.*DB error/);
    });

    it('sets customer_group_id to null when group name is not found', async () => {
      db.customer.findUnique.mockResolvedValue(null);
      db.customer.findFirst.mockResolvedValue(null); // generateCustomerCode
      db.customerGroup.findFirst.mockResolvedValue(null); // group not found
      db.customer.create.mockResolvedValue({});

      const result = await service.importRows(
        tenantId,
        [{ name: 'Alice', phone: '01711000001', customer_group_name: 'NonExistentGroup' }],
        'skip', 'store-1',
      );

      expect(result).toEqual({ created: 1, updated: 0, skipped: 0, errors: [] });
      expect(db.customer.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            customer_group_id: null,
          }),
        }),
      );
    });

    // Regression: Customer.phone used to be NOT NULL while the import wizard
    // advertised Phone as optional, so every phone-less row died on a raw
    // "Argument `phone` is missing" Prisma dump and nothing imported.
    it('imports a row with no phone', async () => {
      db.customer.findUnique.mockResolvedValue(null);
      db.customer.findFirst.mockResolvedValue(null);
      db.customerGroup.findFirst.mockResolvedValue(null);
      db.customer.create.mockResolvedValue({});

      const result = await service.importRows(
        tenantId,
        [{ name: 'Corner Shop', owner_name: 'Rahim Mia' }],
        'skip', 'store-1',
      );

      expect(result).toEqual({ created: 1, updated: 0, skipped: 0, errors: [] });
      expect(db.customer.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            name: 'Corner Shop',
            owner_name: 'Rahim Mia',
            phone: null,
          }),
        }),
      );
    });

    it('imports the remaining rows when one row fails', async () => {
      db.customer.findUnique.mockResolvedValue(null);
      db.customer.findFirst.mockResolvedValue(null);
      db.customerGroup.findFirst.mockResolvedValue(null);
      db.customer.create
        .mockResolvedValueOnce({})
        .mockRejectedValueOnce(Object.assign(new Error('boom'), { code: 'P2002', meta: { target: ['tenant_id', 'phone'] } }))
        .mockResolvedValueOnce({});

      const result = await service.importRows(
        tenantId,
        [
          { name: 'Alice', phone: '01711000001' },
          { name: 'Bob', phone: '01711000002' },
          { name: 'Carol', phone: '01711000003' },
        ],
        'skip', 'store-1',
      );

      expect(result.created).toBe(2);
      expect(result.errors).toEqual(['Row 3: duplicate value for tenant_id, phone']);
    });

    it('uses the customer code from the file and matches duplicates on it', async () => {
      db.customer.findUnique.mockResolvedValue(null);
      db.customerGroup.findFirst.mockResolvedValue(null);
      db.customer.create.mockResolvedValue({});

      const result = await service.importRows(
        tenantId,
        [{ customer_code: 'SHOP-42', name: 'Corner Shop' }],
        'skip', 'store-1',
      );

      expect(result.created).toBe(1);
      expect(db.customer.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenant_id_customer_code: { tenant_id: tenantId, customer_code: 'SHOP-42' } },
        }),
      );
      expect(db.customer.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ customer_code: 'SHOP-42' }),
        }),
      );
      // An explicit code must not consume a number from the CUST- series.
      expect(db.customer.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('customer code allocation', () => {
    const tenantId = 'tenant-1';

    it('ignores hand-entered codes when generating the next CUST- number', async () => {
      db.customer.findUnique.mockResolvedValue(null);
      db.customer.findFirst.mockResolvedValue({ customer_code: 'CUST-00007' });
      db.customer.create.mockResolvedValue({ nid: null });

      await service.create(tenantId, { name: 'Alice', phone: '01711000001' } as any, { storeId: 'store-1' });

      expect(db.customer.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenant_id: tenantId, customer_code: { startsWith: 'CUST-' } },
        }),
      );
      expect(db.customer.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ customer_code: 'CUST-00008' }),
        }),
      );
    });

    it('rejects a customer code that is already taken', async () => {
      db.customer.findUnique.mockImplementation(({ where }: any) =>
        Promise.resolve(where.tenant_id_customer_code ? { id: 'cust-9' } : null),
      );

      await expect(
        service.create(tenantId, { name: 'Alice', customer_code: 'SHOP-42' } as any, { storeId: 'store-1' }),
      ).rejects.toThrow(BadRequestException);
      expect(db.customer.create).not.toHaveBeenCalled();
    });

    it('retries generation when a concurrent create takes the code', async () => {
      db.customer.findUnique.mockResolvedValue(null);
      db.customer.findFirst
        .mockResolvedValueOnce({ customer_code: 'CUST-00007' })
        .mockResolvedValueOnce({ customer_code: 'CUST-00008' });
      db.customer.create
        .mockRejectedValueOnce(Object.assign(new Error('conflict'), { code: 'P2002', meta: { target: ['tenant_id', 'customer_code'] } }))
        .mockResolvedValueOnce({ nid: null });

      await service.create(tenantId, { name: 'Alice', phone: '01711000001' } as any, { storeId: 'store-1' });

      expect(db.customer.create).toHaveBeenCalledTimes(2);
      expect(db.customer.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ customer_code: 'CUST-00009' }),
        }),
      );
    });

    it('does not check for a duplicate phone when no phone is given', async () => {
      db.customer.findUnique.mockResolvedValue(null);
      db.customer.findFirst.mockResolvedValue(null);
      db.customer.create.mockResolvedValue({ nid: null });

      await service.create(tenantId, { name: 'Corner Shop', owner_name: 'Rahim Mia' } as any, { storeId: 'store-1' });

      expect(db.customer.findUnique).not.toHaveBeenCalled();
      expect(db.customer.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ name: 'Corner Shop', owner_name: 'Rahim Mia' }),
        }),
      );
    });
  });

  describe('writeOffDebt()', () => {
    const { autoPostFromRules } = jest.requireMock('../accounting/posting.utils');

    const owing = (due: number, extra: Record<string, unknown> = {}) => ({
      id: 'c1',
      name: 'Alice Corp',
      due_balance: due,
      credit_enabled: true,
      ...extra,
    });

    beforeEach(() => {
      db.$transaction.mockImplementation(async (cb: any) => cb(db));
      db.customerCreditTransaction.findFirst.mockResolvedValue(null);
      db.customerCreditTransaction.create.mockResolvedValue({
        id: 'wo-1',
        payment_number: 'CWO-00001',
        type: 'WRITE_OFF',
        amount: 3000,
      });
      autoPostFromRules.mockResolvedValue({ postingStatus: 'skipped' });
    });

    const dto = {
      amount: 3000,
      reason: 'UNTRACEABLE' as any,
      notes: 'Shop closed, phone dead since March.',
    };

    it('settles the due on the ledger and posts the expense in one transaction', async () => {
      db.customer.findFirst.mockResolvedValue(owing(10_000));

      const result = await service.writeOffDebt('tenant-1', 'c1', 'user-1', dto);

      expect(db.customerCreditTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: 'WRITE_OFF',
            amount: 3000,
            balance_after: 7000,
            payment_number: 'CWO-00001',
            reference_type: 'BAD_DEBT',
            reference_id: 'UNTRACEABLE',
            notes: 'Shop closed, phone dead since March.',
          }),
        }),
      );
      expect(autoPostFromRules).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'bad_debt_write_off',
          conditionKey: 'none',
          sourceModule: 'customers',
          sourceId: 'wo-1',
          amount: 3000,
          partyType: 'CUSTOMER',
          partyId: 'c1',
        }),
      );
      expect(result.payment_number).toBe('CWO-00001');
    });

    it('uses its own CWO- series rather than the payment one', async () => {
      db.customer.findFirst.mockResolvedValue(owing(5000));

      await service.writeOffDebt('tenant-1', 'c1', 'user-1', dto);

      expect(db.$queryRaw.mock.calls[0][0].values).toEqual(expect.arrayContaining(['tenant-1', 'CWO-%']));
    });

    // Writing a debt off drops due_balance, and assertCustomerCreditForSale
    // gates credit sales on that figure — so without this the customer gets
    // their whole limit back the moment they fail to pay.
    it('stops the customer buying on credit by default', async () => {
      db.customer.findFirst.mockResolvedValue(owing(3000));

      await service.writeOffDebt('tenant-1', 'c1', 'user-1', dto);

      expect(db.customer.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { due_balance: 0, credit_enabled: false },
      });
    });

    it('leaves credit alone when the caller opts out', async () => {
      db.customer.findFirst.mockResolvedValue(owing(3000));

      await service.writeOffDebt('tenant-1', 'c1', 'user-1', { ...dto, disableCredit: false });

      expect(db.customer.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { due_balance: 0 },
      });
    });

    it('writes off part of a debt, leaving the rest owing', async () => {
      db.customer.findFirst.mockResolvedValue(owing(10_000));

      await service.writeOffDebt('tenant-1', 'c1', 'user-1', { ...dto, amount: 2500 });

      expect(db.customerCreditTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ amount: 2500, balance_after: 7500 }),
        }),
      );
    });

    // Would conjure a credit balance out of nothing and overstate the expense.
    it('refuses to write off more than is owed', async () => {
      db.customer.findFirst.mockResolvedValue(owing(1000));

      await expect(
        service.writeOffDebt('tenant-1', 'c1', 'user-1', { ...dto, amount: 5000 }),
      ).rejects.toThrow(BadRequestException);
      expect(db.customerCreditTransaction.create).not.toHaveBeenCalled();
    });

    it('refuses when the customer owes nothing at all', async () => {
      db.customer.findFirst.mockResolvedValue(owing(0));

      await expect(service.writeOffDebt('tenant-1', 'c1', 'user-1', dto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects a non-positive amount', async () => {
      db.customer.findFirst.mockResolvedValue(owing(5000));

      await expect(
        service.writeOffDebt('tenant-1', 'c1', 'user-1', { ...dto, amount: 0 }),
      ).rejects.toThrow(BadRequestException);
    });

    it('404s on a customer that is not this tenant\'s', async () => {
      db.customer.findFirst.mockResolvedValue(null);

      await expect(service.writeOffDebt('tenant-1', 'nope', 'user-1', dto)).rejects.toThrow(
        NotFoundException,
      );
    });

    // Backdating lets a write-off land in the period it belongs to; the
    // fiscal-period lock inside autoPostFromRules is what refuses a closed one.
    it('posts on the given date and stamps the row with it', async () => {
      db.customer.findFirst.mockResolvedValue(owing(5000));

      await service.writeOffDebt('tenant-1', 'c1', 'user-1', { ...dto, date: '2026-06-30' });

      const posted = autoPostFromRules.mock.calls.at(-1)[0];
      expect(posted.date).toEqual(new Date('2026-06-30'));
      expect(db.customerCreditTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ created_at: new Date('2026-06-30') }),
        }),
      );
    });
  });

  describe('reverseWriteOff()', () => {
    const { voidAutoPostedVoucher } = jest.requireMock('../accounting/posting.utils');

    beforeEach(() => {
      db.$transaction.mockImplementation(async (cb: any) => cb(db));
      voidAutoPostedVoucher.mockResolvedValue(undefined);
    });

    it('deletes the voucher, drops the row and puts the debt back', async () => {
      db.customerCreditTransaction.findFirst.mockResolvedValue({
        id: 'wo-1',
        customer_id: 'c1',
        amount: 3000,
      });
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice Corp', due_balance: 7000 });

      const result = await service.reverseWriteOff('tenant-1', 'wo-1');

      expect(voidAutoPostedVoucher).toHaveBeenCalledWith(
        db,
        'tenant-1',
        'bad_debt_write_off',
        'wo-1',
      );
      expect(db.customerCreditTransaction.delete).toHaveBeenCalledWith({ where: { id: 'wo-1' } });
      expect(db.customer.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { due_balance: 10_000 },
      });
      expect(result).toEqual({ reversed: true, id: 'wo-1', due_balance: 10_000 });
    });

    // Re-enabling credit stays a deliberate act on the customer's record: the
    // write-off may have turned it off, or an owner may have done so
    // independently, and this row cannot tell the two apart.
    it('does not hand the customer their credit back', async () => {
      db.customerCreditTransaction.findFirst.mockResolvedValue({
        id: 'wo-1',
        customer_id: 'c1',
        amount: 500,
      });
      db.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Alice Corp', due_balance: 0 });

      await service.reverseWriteOff('tenant-1', 'wo-1');

      expect(db.customer.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { due_balance: 500 },
      });
    });

    it('only ever finds WRITE_OFF rows, so a payment id cannot be reversed here', async () => {
      db.customerCreditTransaction.findFirst.mockResolvedValue(null);

      await expect(service.reverseWriteOff('tenant-1', 'pay-1')).rejects.toThrow(NotFoundException);
      expect(db.customerCreditTransaction.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ type: 'WRITE_OFF' }),
        }),
      );
    });
  });

  describe('getDueAgingReport', () => {
    const DAY_MS = 24 * 60 * 60 * 1000;
    const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);
    const alice = { id: 'cust-1', name: 'Alice Corp', phone: '01700000001' };
    const bob = { id: 'cust-2', name: 'Bob Traders', phone: '01700000002' };

    const row = (type: string, amount: number, days: number, customer = alice) => ({
      customer_id: customer.id,
      type,
      amount,
      created_at: daysAgo(days),
    });

    // The customer records the report looks up for whoever still owes.
    const details = (customer: { id: string; name: string; phone: string }, over: Record<string, unknown> = {}) => ({
      ...customer,
      customer_code: `CODE-${customer.id}`,
      store: { id: 'branch-a', name: 'Branch A' },
      salesRep: { id: 'emp-1', name: 'Karim' },
      customerGroup: { id: 'grp-1', name: 'Wholesale' },
      territory: { id: 'ter-1', name: 'Mirpur' },
      ...over,
    });

    beforeEach(() => {
      const directory = [details(alice), details(bob)];
      db.customer.findMany.mockImplementation(({ where }: any) =>
        Promise.resolve(directory.filter((c) => where.id.in.includes(c.id))));
    });

    // The bug: the report read CREDIT_SALE rows and nothing else, so a customer
    // who had paid every taka still showed the whole year's credit sales as due.
    it('drops a customer who has paid every credit sale off the report', async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([
        row('CREDIT_SALE', 40000, 300),
        row('CREDIT_SALE', 60000, 120),
        row('PAYMENT', 100000, 30),
      ]);

      await expect(service.getDueAgingReport('tenant-1')).resolves.toMatchObject({ rows: [] });
    });

    it('reads every transaction type, not just credit sales', async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([]);

      await service.getDueAgingReport('tenant-1');

      const where = db.customerCreditTransaction.findMany.mock.calls[0][0].where;
      expect(where).toEqual({ tenant_id: 'tenant-1' });
      expect(where.type).toBeUndefined();
    });

    it('ages what is left after a part-payment, in the old charge\'s bucket', async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([
        row('CREDIT_SALE', 10000, 120),
        row('PAYMENT', 4000, 10),
      ]);

      const { rows: [result] } = await service.getDueAgingReport('tenant-1');

      expect(result.total).toBe(6000);
      expect(result.bucket_90_plus).toBe(6000);
      expect(result.bucket_0_30).toBe(0);
    });

    it('applies a payment to the oldest sale first', async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([
        row('CREDIT_SALE', 5000, 200),
        row('CREDIT_SALE', 3000, 5),
        row('PAYMENT', 5000, 1),
      ]);

      const { rows: [result] } = await service.getDueAgingReport('tenant-1');

      expect(result.bucket_90_plus).toBe(0);
      expect(result.bucket_0_30).toBe(3000);
      expect(result.total).toBe(3000);
    });

    it('counts a PAYOUT as a new charge, aged from the day it was paid out', async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([
        row('PAYOUT', 2500, 45),
      ]);

      const { rows: [result] } = await service.getDueAgingReport('tenant-1');

      expect(result.bucket_31_60).toBe(2500);
      expect(result.total).toBe(2500);
    });

    it('lets a sales-return ADJUSTMENT reduce the due it was raised against', async () => {
      // sales-returns.service writes a NEGATIVE amount on an ADJUSTMENT row.
      db.customerCreditTransaction.findMany.mockResolvedValue([
        row('CREDIT_SALE', 7000, 100),
        row('ADJUSTMENT', -2000, 20),
      ]);

      const { rows: [result] } = await service.getDueAgingReport('tenant-1');

      expect(result.total).toBe(5000);
      expect(result.bucket_90_plus).toBe(5000);
    });

    it('keeps each customer on its own FIFO queue', async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([
        row('CREDIT_SALE', 1000, 200),
        row('PAYMENT', 1000, 5),
        row('CREDIT_SALE', 4000, 200, bob),
      ]);

      const { rows } = await service.getDueAgingReport('tenant-1');

      // Alice is square; Bob's payment is not hers to spend.
      expect(rows).toHaveLength(1);
      expect(rows[0].customer.id).toBe('cust-2');
      expect(rows[0].total).toBe(4000);
    });

    it('omits a customer who is in credit rather than showing a negative due', async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([
        row('CREDIT_SALE', 1000, 60),
        row('PAYMENT', 2500, 5),
      ]);

      await expect(service.getDueAgingReport('tenant-1')).resolves.toMatchObject({ rows: [] });
    });

    it('keeps the four buckets summing to the total it reports', async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([
        row('CREDIT_SALE', 12000, 365),
        row('PAYMENT', 4000, 300),
        row('CREDIT_SALE', 7000, 200),
        row('CREDIT_SALE', 5500, 80),
        row('PAYMENT', 9000, 70),
        row('CREDIT_SALE', 2500, 20),
      ]);

      const { rows: [result] } = await service.getDueAgingReport('tenant-1');

      const summed = result.bucket_0_30 + result.bucket_31_60 + result.bucket_61_90 + result.bucket_90_plus;
      expect(Math.round(summed * 100) / 100).toBe(result.total);
      expect(result.total).toBe(14000);
    });

    it("carries each customer's branch, sales rep, group and territory, so the page can filter on them", async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([
        row('CREDIT_SALE', 4000, 10),
        row('CREDIT_SALE', 2500, 10, bob),
      ]);
      db.customer.findMany.mockResolvedValue([
        details(alice),
        details(bob, { salesRep: null, customerGroup: null, territory: null }),
      ]);

      const { rows } = await service.getDueAgingReport('tenant-1');

      // Looked up once, for the customers who owe, not joined onto every ledger row.
      expect(db.customer.findMany).toHaveBeenCalledTimes(1);
      expect(db.customer.findMany.mock.calls[0][0].where).toEqual({ tenant_id: 'tenant-1', id: { in: ['cust-1', 'cust-2'] } });
      const byId = Object.fromEntries(rows.map((r: any) => [r.customer.id, r]));
      expect(byId['cust-1']).toMatchObject({
        customer: { id: 'cust-1', name: 'Alice Corp', phone: '01700000001', customer_code: 'CODE-cust-1' },
        store: { id: 'branch-a', name: 'Branch A' },
        sales_rep: { id: 'emp-1', name: 'Karim' },
        customer_group: { id: 'grp-1', name: 'Wholesale' },
        territory: { id: 'ter-1', name: 'Mirpur' },
      });
      expect(byId['cust-2']).toMatchObject({ sales_rep: null, customer_group: null, territory: null });
    });

    it('does not look customers up when nobody owes anything', async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([
        row('CREDIT_SALE', 1000, 60),
        row('PAYMENT', 1000, 5),
      ]);

      await service.getDueAgingReport('tenant-1');

      expect(db.customer.findMany).not.toHaveBeenCalled();
    });

    it('lists the largest dues first', async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([
        row('CREDIT_SALE', 1000, 10),
        row('CREDIT_SALE', 9000, 10, bob),
      ]);

      const { rows } = await service.getDueAgingReport('tenant-1');

      expect(rows.map((r: any) => r.customer.id)).toEqual(['cust-2', 'cust-1']);
    });

    it("names the customer's last payment, and how much it was", async () => {
      const paid = row('PAYMENT', 1500, 47);
      db.customerCreditTransaction.findMany.mockResolvedValue([
        row('CREDIT_SALE', 9000, 120),
        row('PAYMENT', 2000, 90),
        paid,
        // A write-off settles a due but is not money in: not a payment.
        row('WRITE_OFF', 500, 3),
      ]);

      const { rows: [result] } = await service.getDueAgingReport('tenant-1');

      expect(result.last_payment).toEqual({ date: paid.created_at, amount: 1500, days_ago: 47 });
    });

    it('has no last payment for a customer who has never paid', async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([row('CREDIT_SALE', 9000, 120)]);

      const { rows: [result] } = await service.getDueAgingReport('tenant-1');

      expect(result.last_payment).toBeNull();
    });

    it("names the caller's own employee record, so the page can offer their customers", async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([]);
      db.employee.findFirst.mockResolvedValue({ id: 'emp-1', name: 'Karim' });

      const result = await service.getDueAgingReport('tenant-1', null, { userId: 'user-1' });

      expect(db.employee.findFirst).toHaveBeenCalledWith(expect.objectContaining({
        where: { tenant_id: 'tenant-1', user_id: 'user-1', deleted_at: null },
      }));
      expect(result.me).toEqual({ id: 'emp-1', name: 'Karim' });
    });

    it('does not look an employee up without a user', async () => {
      db.customerCreditTransaction.findMany.mockResolvedValue([]);

      await expect(service.getDueAgingReport('tenant-1')).resolves.toMatchObject({ me: null });
      expect(db.employee.findFirst).not.toHaveBeenCalled();
    });

    describe('as of a past date', () => {
      // 30 Sep 2026 in Dhaka (UTC+6) ends at 17:59:59.999 UTC.
      const SEP_30_END = new Date('2026-09-30T17:59:59.999Z');
      const before = (days: number) => new Date(SEP_30_END.getTime() - days * DAY_MS);

      it("reads only the ledger up to the end of that day in the tenant's zone", async () => {
        db.customerCreditTransaction.findMany.mockResolvedValue([]);

        await service.getDueAgingReport('tenant-1', null, { asOf: '2026-09-30', timezone: 'Asia/Dhaka' });

        expect(db.customerCreditTransaction.findMany.mock.calls[0][0].where).toEqual({
          tenant_id: 'tenant-1',
          created_at: { lte: SEP_30_END },
        });
      });

      it('ages each charge from that day, not from today', async () => {
        db.customerCreditTransaction.findMany.mockResolvedValue([
          { customer_id: alice.id, type: 'CREDIT_SALE', amount: 3000, created_at: before(10) },
          { customer_id: alice.id, type: 'CREDIT_SALE', amount: 2000, created_at: before(45) },
        ]);

        const { rows: [result] } = await service.getDueAgingReport('tenant-1', null, { asOf: '2026-09-30', timezone: 'Asia/Dhaka' });

        expect(result.bucket_0_30).toBe(3000);
        expect(result.bucket_31_60).toBe(2000);
      });

      it('counts the days since the last payment from that day', async () => {
        db.customerCreditTransaction.findMany.mockResolvedValue([
          { customer_id: alice.id, type: 'CREDIT_SALE', amount: 3000, created_at: before(40) },
          { customer_id: alice.id, type: 'PAYMENT', amount: 1000, created_at: before(12) },
        ]);

        const { rows: [result] } = await service.getDueAgingReport('tenant-1', null, { asOf: '2026-09-30', timezone: 'Asia/Dhaka' });

        expect(result.last_payment.days_ago).toBe(12);
      });

      it('ignores a date that is not a calendar day', async () => {
        db.customerCreditTransaction.findMany.mockResolvedValue([]);

        await service.getDueAgingReport('tenant-1', null, { asOf: 'yesterday', timezone: 'Asia/Dhaka' });

        expect(db.customerCreditTransaction.findMany.mock.calls[0][0].where).toEqual({ tenant_id: 'tenant-1' });
      });
    });
  });

  describe('getDuesSummary', () => {
    const customer = (over: Record<string, unknown> = {}) => ({
      id: 'cust-1',
      name: 'Rahim Traders',
      customer_code: 'CUST-00001',
      phone: '01700000001',
      due_balance: { toString: () => '1500.50' },
      store: { id: 'branch-a', name: 'Branch A' },
      salesRep: { id: 'emp-1', name: 'Karim' },
      ...over,
    });

    it('lists every customer in scope with their current due as a number', async () => {
      db.customer.findMany.mockResolvedValue([
        customer(),
        customer({ id: 'cust-2', name: 'Square', due_balance: 0, salesRep: null }),
        customer({ id: 'cust-3', name: 'Paid ahead', due_balance: -200 }),
      ]);

      const result = await service.getDuesSummary('tenant-1', 'user-1', ['branch-a']);

      const args = db.customer.findMany.mock.calls[0][0];
      expect(args.where).toEqual({
        tenant_id: 'tenant-1',
        deleted_at: null,
        AND: [customerInBranchesWhere(['branch-a'])],
      });
      // Zero and in-credit customers are listed too: "all customers".
      expect(result.rows.map((r: any) => [r.id, r.due_balance])).toEqual([
        ['cust-1', 1500.5],
        ['cust-2', 0],
        ['cust-3', -200],
      ]);
      expect(result.rows[0]).toMatchObject({
        name: 'Rahim Traders',
        customer_code: 'CUST-00001',
        phone: '01700000001',
        store: { id: 'branch-a', name: 'Branch A' },
        sales_rep: { id: 'emp-1', name: 'Karim' },
      });
      expect(result.rows[1].sales_rep).toBeNull();
    });

    it('lists the whole tenant when unscoped', async () => {
      db.customer.findMany.mockResolvedValue([]);

      await service.getDuesSummary('tenant-1', 'user-1', null);

      expect(db.customer.findMany.mock.calls[0][0].where).toEqual({ tenant_id: 'tenant-1', deleted_at: null });
    });

    it("names the caller's own employee record, so the page can offer their customers", async () => {
      db.customer.findMany.mockResolvedValue([]);
      db.employee.findFirst.mockResolvedValue({ id: 'emp-1', name: 'Karim' });

      const result = await service.getDuesSummary('tenant-1', 'user-1', null);

      expect(db.employee.findFirst).toHaveBeenCalledWith(expect.objectContaining({
        where: { tenant_id: 'tenant-1', user_id: 'user-1', deleted_at: null },
      }));
      expect(result.me).toEqual({ id: 'emp-1', name: 'Karim' });
    });

    it('has no "me" for a login linked to no employee', async () => {
      db.customer.findMany.mockResolvedValue([]);
      db.employee.findFirst.mockResolvedValue(null);

      await expect(service.getDuesSummary('tenant-1', 'user-1', null)).resolves.toMatchObject({ me: null });
    });

    it('does not look an employee up without a user', async () => {
      db.customer.findMany.mockResolvedValue([]);

      await expect(service.getDuesSummary('tenant-1', undefined, null)).resolves.toMatchObject({ me: null });
      expect(db.employee.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('ensureCustomerPaymentPostingSetup — Accounts Receivable dependency', () => {
      it('is provisioned by the default template', async () => {
          // Regression: the template had no 'Accounts Receivable' account, so
          // ensureCustomerPaymentPostingSetup returned early, no customer_payment
          // rules were ever created, and every payment silently posted nothing.
          const { DEFAULT_ACCOUNTING_TEMPLATE } = jest.requireActual('@erp71/database');
          const names = DEFAULT_ACCOUNTING_TEMPLATE.flatMap((g: any) =>
              g.subgroups.flatMap((s: any) => s.accounts.map((a: any) => a.name)),
          );
          expect(names).toContain('Accounts Receivable');
      });
  });
});
