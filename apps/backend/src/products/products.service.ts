import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DatabaseService } from '../database/database.service';
import { CreateProductDto, MergeProductDto, ProductTypeDto, UpdateProductDto } from './product.dto';
import { commitMerge, parseTakeFields, planMerge, throwIfBlocked } from './products.merge';
import { CsvProductRow } from './import-products.dto';
import { applyInventoryMovement, assertWarehouseBelongsToTenant, ensureDefaultWarehouse } from '../database/inventory.utils';
import { recordCostAdjustment } from '../database/product-cost.utils';
import { paginate, PaginatedResult, cursorPaginate, CursorPaginatedResult } from '../common/pagination.dto';
import { RedisService } from '../cache/redis.service';
import { PriceListsService } from '../price-lists/price-lists.service';
import { PlanEntitlementsService } from '../subscription-plans/plan-entitlements.service';
import { resolveOrderBy, SortableMap } from '../common/sort.util';
import {
    applyColumnFilters,
    type ColumnFilters,
    containsInsensitive,
    type FilterableMap,
    numberEquals,
} from '../common/column-filter.util';
import { createdAtRange } from '../common/created-range.util';
import {
    clampRateHistoryLimit,
    mapPurchaseItemToRateRow,
    mapSaleItemToRateRow,
    summariseRates,
    type RateHistory,
    type RateHistoryType,
} from './rate-history';
import { ACTIVE_PURCHASE } from '../purchases/purchase-status';
import { assignProductToFamily, removeProductFromFamily } from '../product-families/family-membership';

const CACHE_TTL = 60; // seconds

/**
 * Columns of the products table that take an advanced filter, by the table's
 * column id. Stock, its value and status, and the warranty label are worked out
 * per row, so they take none — the stock-status picker covers status.
 */
const PRODUCT_FILTERABLE: FilterableMap<Prisma.ProductWhereInput> = {
    name: (v) => ({ name: containsInsensitive(v) }),
    sku: (v) => ({ sku: containsInsensitive(v) }),
    price: numberEquals('price'),
    group: (v) => ({ group: { name: containsInsensitive(v) } }),
    subgroup: (v) => ({ subgroup: { name: containsInsensitive(v) } }),
};

const PRODUCT_SORTABLE: SortableMap = {
    name: (dir) => ({ name: dir }),
    sku: (dir) => ({ sku: dir }),
    price: (dir) => ({ price: dir }),
    created_at: (dir) => ({ created_at: dir }),
    group: (dir) => ({ group: { name: dir } }),
    subgroup: (dir) => ({ subgroup: { name: dir } }),
};
const PRODUCT_DEFAULT_ORDER = { name: 'asc' as const };

const PRODUCT_SEARCH_SORTS = ['sku', 'name', 'qty_sold'] as const;
export type ProductSearchSort = (typeof PRODUCT_SEARCH_SORTS)[number];

function resolveProductSearchSort(sortBy?: string): ProductSearchSort {
    return PRODUCT_SEARCH_SORTS.includes(sortBy as ProductSearchSort)
        ? (sortBy as ProductSearchSort)
        : 'qty_sold';
}

/** At or below this default-warehouse quantity a product reads as LOW rather than IN stock. */
export const LOW_STOCK_THRESHOLD = 10;

@Injectable()
export class ProductsService {
    constructor(
        private db: DatabaseService,
        private redis: RedisService,
        private priceListsService: PriceListsService,
        private planEntitlements: PlanEntitlementsService,
    ) { }

    async create(tenantId: string, dto: CreateProductDto, userId?: string) {
        await this.planEntitlements.assertProductQuota(tenantId);
        const result = await this.db.$transaction(async (tx) => {
            const productId = await this.createInTransaction(tx, tenantId, dto, userId);
            return tx.product.findFirst({
                where: { id: productId, tenant_id: tenantId },
                include: this.productInclude(),
            });
        });

        await this.priceListsService.addProductToAllActiveLists(tenantId, result!.id);
        await this.redis.invalidatePattern(`products:${tenantId}:`);
        return result;
    }

    /**
     * Several products created all-or-nothing, each exactly as `create` would
     * make it (opening stock, opening cost, price lists). `then` runs inside the
     * same transaction with the new ids, so a caller can attach them to
     * something — the variant generator groups them into a family — and have a
     * failure there undo the products too. The plan quota is checked for the
     * whole batch up front, not one product at a time.
     */
    async createMany<T>(
        tenantId: string,
        dtos: CreateProductDto[],
        userId: string | undefined,
        then: (tx: Prisma.TransactionClient, productIds: string[]) => Promise<T>,
    ): Promise<{ productIds: string[]; result: T }> {
        await this.planEntitlements.assertProductQuota(tenantId, dtos.length);
        const { productIds, result } = await this.db.$transaction(
            async (tx) => {
                const ids: string[] = [];
                for (const dto of dtos) {
                    ids.push(await this.createInTransaction(tx, tenantId, dto, userId));
                }
                return { productIds: ids, result: await then(tx, ids) };
            },
            // A size run times a colour run is a few dozen products, each with
            // its own stock movement — more than the default 5s allows.
            { timeout: 60_000 },
        );

        for (const productId of productIds) {
            await this.priceListsService.addProductToAllActiveLists(tenantId, productId);
        }
        await this.redis.invalidatePattern(`products:${tenantId}:`);
        return { productIds, result };
    }

    /** The body of `create`, inside a transaction the caller owns. Returns the new id. */
    private async createInTransaction(
        tx: Prisma.TransactionClient,
        tenantId: string,
        dto: CreateProductDto,
        userId?: string,
    ): Promise<string> {
        const categoryIds = await this.validateCategorySelection(tx, tenantId, dto.groupId, dto.subgroupId);
        if (dto.brandId) {
            await this.validateBrand(tx, tenantId, dto.brandId);
        }
        const product = await tx.product.create({
            data: {
                tenant_id: tenantId,
                name: dto.name,
                sku: dto.sku || null,
                type: dto.type ?? 'GOODS',
                price: dto.price,
                is_featured: dto.isFeatured ?? false,
                description: dto.description || null,
                images_gallery: dto.images_gallery ?? [],
                warranty_enabled: dto.warrantyEnabled ?? false,
                warranty_duration_days: dto.warrantyDurationDays ?? null,
                reorder_level: dto.reorderLevel ?? null,
                safety_stock: dto.safetyStock ?? null,
                lead_time_days: dto.leadTimeDays ?? null,
                image_url: dto.image_url,
                unit_type: dto.unitType ?? 'none',
                // Null, not 0: an unset rate inherits the workspace
                // default, while an explicit 0 is a zero-rated supply.
                vat_rate: dto.vatRate ?? null,
                sd_rate: dto.sdRate ?? null,
                brand_id: dto.brandId ?? null,
                group_id: categoryIds.groupId,
                subgroup_id: categoryIds.subgroupId,
            },
            include: this.productInclude(),
        });

        if (dto.type !== ProductTypeDto.SERVICE && (dto.initialStock ?? 0) > 0) {
            const settings = await tx.inventorySettings.findUnique({
                where: { tenant_id: tenantId },
            });
            const warehouse = settings?.default_product_warehouse_id
                ? await assertWarehouseBelongsToTenant(tx, tenantId, settings.default_product_warehouse_id)
                : await ensureDefaultWarehouse(tx, tenantId);
            await applyInventoryMovement(tx, {
                tenantId,
                productId: product.id,
                warehouseId: warehouse.id,
                quantityDelta: dto.initialStock ?? 0,
                movementType: 'INITIAL_STOCK',
                referenceType: 'PRODUCT',
                referenceId: product.id,
                // Opening stock seeds the weighted-average pool, so this has
                // to be what the goods cost. It used to pass dto.price — the
                // *selling* price — which started every new product's
                // average at retail and reported its first sales at zero
                // margin. Omitted when unknown: no basis beats a wrong one.
                unitCost: dto.cost,
            });
        } else if (dto.type !== ProductTypeDto.SERVICE && (dto.cost ?? 0) > 0) {
            // A cost and no opening stock still means something: it is what
            // the product is expected to cost, and it used to be dropped on
            // the floor — the product sold uncosted until its first bill.
            // Held as an opening cost against nothing on hand, so the first
            // real receipt replaces it outright rather than blending with it.
            await recordCostAdjustment(tx, {
                tenantId,
                productId: product.id,
                newCost: dto.cost!,
                note: 'Entered with the product',
                userId,
            });
        }

        if (dto.variant) {
            await assignProductToFamily(tx, tenantId, product.id, dto.variant);
        }

        return product.id;
    }

    async findAll(
        tenantId: string,
        filters?: {
            groupId?: string;
            subgroupId?: string;
            uncategorized?: boolean;
            /** Only products in no storefront variant group — the "add products" search. */
            ungrouped?: boolean;
            search?: string;
            stockStatus?: string;
            page?: number;
            limit?: number;
            sortBy?: string;
            sortDir?: string;
            createdFrom?: string;
            createdTo?: string;
            /** IANA zone the calendar-day bounds above are measured in. */
            timezone: string;
            /** The table's advanced column filters — see PRODUCT_FILTERABLE. Part of the cache key below. */
            columnFilters?: ColumnFilters;
        },
    ): Promise<PaginatedResult<any>> {
        const page = filters?.page ?? 1;
        const limit = Math.min(filters?.limit ?? 20, 100);
        const skip = (page - 1) * limit;

        const cacheKey = `products:${tenantId}:offset:${JSON.stringify({ page, limit, ...filters })}`;
        const cached = await this.redis.get<PaginatedResult<any>>(cacheKey);
        if (cached) return cached;

        const where = applyColumnFilters(this.buildWhere(tenantId, filters), filters?.columnFilters, PRODUCT_FILTERABLE);

        const [items, total] = await Promise.all([
            this.db.product.findMany({
                where,
                include: this.productInclude(),
                orderBy: resolveOrderBy(filters?.sortBy, filters?.sortDir, PRODUCT_SORTABLE, PRODUCT_DEFAULT_ORDER),
                skip,
                take: limit,
            }),
            this.db.product.count({ where }),
        ]);

        const result = paginate(items, total, page, limit);
        await this.redis.set(cacheKey, result, CACHE_TTL);
        return result;
    }

    async findAllCursor(
        tenantId: string,
        filters?: { groupId?: string; subgroupId?: string; uncategorized?: boolean; cursor?: string; limit?: number },
    ): Promise<CursorPaginatedResult<any>> {
        const limit = Math.min(filters?.limit ?? 20, 100);

        const cacheKey = `products:${tenantId}:cursor:${JSON.stringify({ limit, cursor: filters?.cursor, ...filters })}`;
        const cached = await this.redis.get<CursorPaginatedResult<any>>(cacheKey);
        if (cached) return cached;

        const where = this.buildWhere(tenantId, filters);

        // Fetch limit+1 to detect whether a next page exists
        const items = await this.db.product.findMany({
            where,
            include: this.productInclude(),
            orderBy: { name: 'asc' },
            take: limit + 1,
            ...(filters?.cursor ? { cursor: { id: filters.cursor }, skip: 1 } : {}),
        });

        const result = cursorPaginate(items, limit);
        await this.redis.set(cacheKey, result, CACHE_TTL);
        return result;
    }

    /**
     * How many products have fallen to or below their reorder level.
     *
     * The dashboard's low-stock tile wants one integer, and used to get it by
     * walking every page of `/products` and counting client-side. This answers
     * the same question in one aggregate.
     *
     * On-hand is summed across every warehouse and compared against the
     * product's own `reorder_level`, falling back to the tenant's
     * `default_reorder_level` — the same rule the Inventory dashboard's
     * low-stock panel applies, which is where the tile links. A product with no
     * stock rows at all counts as zero on hand, so `COALESCE` rather than an
     * inner join.
     *
     * Raw SQL because the sum spans warehouses: Prisma's `stocks: { some: … }`
     * can only test one stock row at a time, which is why `stockStatusWhere`
     * reads the default warehouse alone and cannot be reused here.
     *
     * Cached under the same `products:<tenant>:` prefix the product lists use,
     * so editing a product clears it. Nothing invalidates on stock movement
     * though — a sale can leave this count up to CACHE_TTL stale. That is the
     * same bound the cached product lists already carry, and a minute-old
     * reorder figure is worth the round trip it saves.
     */
    /**
     * `storeId` counts stock in that branch's warehouses only (a product with
     * none there counts as zero on hand); omitted, every warehouse.
     */
    async countLowStock(tenantId: string, storeId?: string): Promise<{ count: number }> {
        const cacheKey = storeId ? `products:${tenantId}:low-stock-count:${storeId}` : `products:${tenantId}:low-stock-count`;
        const cached = await this.redis.get<{ count: number }>(cacheKey);
        if (cached) return cached;

        const settings = await this.db.inventorySettings.findUnique({
            where: { tenant_id: tenantId },
            select: { default_reorder_level: true },
        });
        const defaultReorderLevel = settings?.default_reorder_level ?? LOW_STOCK_THRESHOLD;

        const branchStock = storeId
            ? Prisma.sql`AND ps.warehouse_id IN (SELECT id FROM "Warehouse" WHERE tenant_id = ${tenantId} AND store_id = ${storeId})`
            : Prisma.empty;

        const rows = await this.db.$queryRaw<{ count: bigint }[]>`
            SELECT COUNT(*) AS count
            FROM (
                SELECT p.id
                FROM "Product" p
                LEFT JOIN "ProductStock" ps
                    ON ps.product_id = p.id AND ps.tenant_id = ${tenantId} ${branchStock}
                WHERE p.tenant_id = ${tenantId}
                  AND p.deleted_at IS NULL
                GROUP BY p.id, p.reorder_level
                HAVING COALESCE(SUM(ps.quantity), 0)
                    <= COALESCE(p.reorder_level, ${defaultReorderLevel})
            ) low
        `;

        // COUNT() comes back as bigint, which does not survive JSON.
        const result = { count: Number(rows[0]?.count ?? 0) };
        await this.redis.set(cacheKey, result, CACHE_TTL);
        return result;
    }

    async findOne(tenantId: string, id: string) {
        const product = await this.db.product.findFirst({
            where: { id, tenant_id: tenantId, deleted_at: null },
            include: this.productInclude(),
        });

        if (!product) {
            throw new NotFoundException('Product not found');
        }

        return product;
    }

    /**
     * The last few rates this product actually traded at, for the sale and
     * purchase entry screens.
     *
     * Split into the selected party's own rows and everyone else's rather than
     * one merged list: "what did I quote *this* customer last time" is the
     * question being asked, and a merged list buries it. The two sections are
     * disjoint, so the caller renders them back to back without de-duplicating.
     *
     * Tenant-wide, not store-scoped — a rate is a rate, and a shopkeeper
     * comparing branches is exactly who this is for.
     */
    async getRateHistory(
        tenantId: string,
        productId: string,
        opts: { type: RateHistoryType; partyId?: string; limit?: number },
    ): Promise<RateHistory> {
        // 404s when the product is another tenant's, which is also what keeps
        // this endpoint from being a cross-tenant probe. Deliberately not
        // `findOne` — this runs on every product an operator stages, and the
        // full include (stocks joined to warehouses, brand, group, subgroup)
        // would be fetched only to be thrown away.
        const owned = await this.db.product.findFirst({
            where: { id: productId, tenant_id: tenantId, deleted_at: null },
            select: { id: true },
        });
        if (!owned) throw new NotFoundException('Product not found');

        const take = clampRateHistoryLimit(opts.limit);
        const partyId = opts.partyId || undefined;

        const { forParty, recent } = opts.type === 'purchase'
            ? await this.purchaseRateHistory(tenantId, productId, partyId, take)
            : await this.saleRateHistory(tenantId, productId, partyId, take);

        return {
            type: opts.type,
            forParty,
            recent,
            summary: summariseRates([...forParty, ...recent]),
        };
    }

    private async saleRateHistory(
        tenantId: string,
        productId: string,
        partyId: string | undefined,
        take: number,
    ) {
        // Drafts are parked, not traded: they moved no stock and took no money,
        // so their line prices are not evidence of anything.
        const base = {
            product_id: productId,
            sale: { tenant_id: tenantId, status: 'COMPLETED' as const },
        };
        const query = {
            include: {
                sale: { select: { id: true, serial_number: true, reference_number: true, sale_date: true, customer_id: true, customer: { select: { name: true } } } },
            },
            orderBy: { sale: { sale_date: 'desc' as const } },
            take,
        };

        const [partyItems, otherItems] = await Promise.all([
            partyId
                ? this.db.saleItem.findMany({ where: { ...base, sale: { ...base.sale, customer_id: partyId } }, ...query })
                : Promise.resolve([]),
            this.db.saleItem.findMany({
                // Explicit OR rather than `{ not: partyId }`: SQL's `<>` drops
                // NULLs, which would hide every walk-in sale the moment a
                // customer is selected.
                where: partyId
                    ? { ...base, sale: { ...base.sale, OR: [{ customer_id: null }, { customer_id: { not: partyId } }] } }
                    : base,
                ...query,
            }),
        ]);

        return {
            forParty: partyItems.map(mapSaleItemToRateRow),
            recent: otherItems.map(mapSaleItemToRateRow),
        };
    }

    private async purchaseRateHistory(
        tenantId: string,
        productId: string,
        partyId: string | undefined,
        take: number,
    ) {
        // A cancelled bill's rate is not a rate we paid, so it must not be
        // offered back to the operator deciding today's.
        const base = { product_id: productId, purchase: { tenant_id: tenantId, ...ACTIVE_PURCHASE } };
        const query = {
            include: {
                purchase: { select: { id: true, purchase_number: true, reference_number: true, purchase_date: true, created_at: true, supplier_id: true, supplier: { select: { name: true } } } },
            },
            orderBy: { purchase: { purchase_date: 'desc' as const } },
            take,
        };

        const [partyItems, otherItems] = await Promise.all([
            partyId
                ? this.db.purchaseItem.findMany({ where: { ...base, purchase: { ...base.purchase, supplier_id: partyId } }, ...query })
                : Promise.resolve([]),
            this.db.purchaseItem.findMany({
                // See the sale side: `<>` would drop supplier-less purchases.
                where: partyId
                    ? { ...base, purchase: { ...base.purchase, OR: [{ supplier_id: null }, { supplier_id: { not: partyId } }] } }
                    : base,
                ...query,
            }),
        ]);

        return {
            forParty: partyItems.map(mapPurchaseItemToRateRow),
            recent: otherItems.map(mapPurchaseItemToRateRow),
        };
    }

    async update(tenantId: string, id: string, dto: UpdateProductDto) {
        await this.findOne(tenantId, id);

        const categoryIds = await this.validateCategorySelection(txLike(this.db), tenantId, dto.groupId, dto.subgroupId);
        if (dto.brandId !== undefined && dto.brandId !== null) {
            await this.validateBrand(txLike(this.db), tenantId, dto.brandId);
        }

        const data = {
            ...(dto.name !== undefined ? { name: dto.name } : {}),
            ...(dto.sku !== undefined ? { sku: dto.sku || null } : {}),
            ...(dto.type !== undefined ? { type: dto.type } : {}),
            ...(dto.price !== undefined ? { price: dto.price } : {}),
            ...(dto.isFeatured !== undefined ? { is_featured: dto.isFeatured } : {}),
            ...(dto.description !== undefined ? { description: dto.description || null } : {}),
            ...(dto.images_gallery !== undefined ? { images_gallery: dto.images_gallery } : {}),
            ...(dto.warrantyEnabled !== undefined ? { warranty_enabled: dto.warrantyEnabled } : {}),
            ...(dto.warrantyDurationDays !== undefined
                ? { warranty_duration_days: dto.warrantyDurationDays }
                : {}),
            ...(dto.reorderLevel !== undefined ? { reorder_level: dto.reorderLevel } : {}),
            ...(dto.safetyStock !== undefined ? { safety_stock: dto.safetyStock } : {}),
            ...(dto.leadTimeDays !== undefined ? { lead_time_days: dto.leadTimeDays } : {}),
            ...(dto.image_url !== undefined ? { image_url: dto.image_url || null } : {}),
            ...(dto.unitType !== undefined ? { unit_type: dto.unitType } : {}),
            ...(dto.vatRate !== undefined ? { vat_rate: dto.vatRate } : {}),
            ...(dto.sdRate !== undefined ? { sd_rate: dto.sdRate } : {}),
            ...(dto.brandId !== undefined ? { brand_id: dto.brandId || null } : {}),
            ...(dto.groupId !== undefined ? { group_id: categoryIds.groupId } : {}),
            ...(dto.subgroupId !== undefined ? { subgroup_id: categoryIds.subgroupId } : {}),
        };

        // Grouping as a storefront variant rides the same save, all or nothing:
        // a refused size must not leave the rest of the edit half-applied.
        const result = dto.variant || dto.leaveVariantGroup
            ? await this.db.$transaction(async (tx) => {
                  await tx.product.update({ where: { id }, data });
                  if (dto.variant) await assignProductToFamily(tx, tenantId, id, dto.variant);
                  else await removeProductFromFamily(tx, tenantId, id);
                  return tx.product.findFirst({ where: { id, tenant_id: tenantId }, include: this.productInclude() });
              })
            : await this.db.product.update({
                  where: { id },
                  data,
                  include: this.productInclude(),
              });

        await this.redis.invalidatePattern(`products:${tenantId}:`);
        return result;
    }

    async remove(tenantId: string, id: string) {
        const product = await this.db.product.findFirst({ where: { id, tenant_id: tenantId, deleted_at: null } });
        if (!product) throw new NotFoundException('Product not found');
        const result = await this.db.product.update({
            where: { id },
            data: { deleted_at: new Date() },
        });
        await this.redis.invalidatePattern(`products:${tenantId}:`);
        return result;
    }

    async importFromCsv(
        tenantId: string,
        rows: CsvProductRow[],
        userId?: string,
    ): Promise<{ created: number; skipped: number; errors: string[] }> {
        let created = 0;
        let skipped = 0;
        const errors: string[] = [];

        if (rows.length > 0) {
            await this.planEntitlements.assertProductQuota(tenantId, rows.length);
        }

        // Fetch inventory settings once for the whole import
        const settings = await this.db.inventorySettings.findUnique({
            where: { tenant_id: tenantId },
        });

        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            const rowLabel = `Row ${i + 2}`; // +2 because row 1 is the header

            try {
                if (!row.name || String(row.name).trim() === '') {
                    errors.push(`${rowLabel}: missing required field "name"`);
                    continue;
                }

                const name = String(row.name).trim();
                const sku = row.sku ? String(row.sku).trim() || null : null;

                // If SKU is provided, attempt upsert (skip if product already exists)
                if (sku) {
                    const existing = await this.db.product.findFirst({
                        where: { tenant_id: tenantId, sku, deleted_at: null },
                    });
                    if (existing) {
                        skipped++;
                        continue;
                    }
                }

                const price = Number(row.selling_price) || 0;
                const initialStock = Number(row.stock_quantity) || 0;
                const cost = parseCsvCost(row.cost_price);

                let createdProductId: string | null = null;
                await this.db.$transaction(async (tx) => {
                    const product = await tx.product.create({
                        data: {
                            tenant_id: tenantId,
                            name,
                            sku,
                            price,
                            reorder_level: row.reorder_point != null ? Number(row.reorder_point) : null,
                            unit_type: row.unit ? String(row.unit).trim() : 'none',
                        },
                    });
                    createdProductId = product.id;

                    if (initialStock > 0) {
                        const warehouse = settings?.default_product_warehouse_id
                            ? await assertWarehouseBelongsToTenant(tx, tenantId, settings.default_product_warehouse_id)
                            : await ensureDefaultWarehouse(tx, tenantId);

                        await applyInventoryMovement(tx, {
                            tenantId,
                            productId: product.id,
                            warehouseId: warehouse.id,
                            quantityDelta: initialStock,
                            movementType: 'INITIAL_STOCK',
                            referenceType: 'PRODUCT',
                            referenceId: product.id,
                            // No fallback to the selling price. It used to stand in
                            // for a missing cost_price, which started the product's
                            // average at retail and reported every early sale at
                            // zero margin — the same bug the create path had.
                            unitCost: cost,
                        });
                    } else if (cost !== undefined) {
                        await recordCostAdjustment(tx, {
                            tenantId,
                            productId: product.id,
                            newCost: cost,
                            note: 'Imported from CSV',
                            userId,
                        });
                    }
                });

                if (createdProductId) {
                    await this.priceListsService.addProductToAllActiveLists(tenantId, createdProductId);
                }

                created++;
            } catch (err: any) {
                errors.push(`${rowLabel}: ${err?.message ?? 'unknown error'}`);
            }
        }

        await this.redis.invalidatePattern(`products:${tenantId}:`);
        return { created, skipped, errors };
    }

    private buildWhere(
        tenantId: string,
        filters?: {
            groupId?: string;
            subgroupId?: string;
            uncategorized?: boolean;
            ungrouped?: boolean;
            search?: string;
            stockStatus?: string;
            createdFrom?: string;
            createdTo?: string;
            /** IANA zone the calendar-day bounds above are measured in. Only
             *  consulted when there are bounds, so the cursor path may omit it. */
            timezone?: string;
        },
    ) {
        const created = createdAtRange(filters?.createdFrom, filters?.createdTo, filters?.timezone);
        return {
            tenant_id: tenantId,
            deleted_at: null,
            ...(created ? { created_at: created } : {}),
            ...(filters?.ungrouped ? { family_id: null } : {}),
            ...(filters?.uncategorized
                ? { group_id: null, subgroup_id: null }
                : {
                      ...(filters?.groupId ? { group_id: filters.groupId } : {}),
                      ...(filters?.subgroupId ? { subgroup_id: filters.subgroupId } : {}),
                  }),
            ...(filters?.search
                ? {
                      OR: [
                          { name: { contains: filters.search, mode: 'insensitive' as const } },
                          { sku: { contains: filters.search, mode: 'insensitive' as const } },
                      ],
                  }
                : {}),
            ...this.stockStatusWhere(filters?.stockStatus),
        };
    }

    /**
     * Server-side equivalent of the products table's IN/LOW/OUT badge.
     *
     * The badge reads `stocks[0]`, and `productInclude()` orders stocks by
     * `warehouse.is_default desc` — so it is the default warehouse's quantity, not the
     * sum across warehouses. This mirrors that exactly so a filter preset and the badge
     * next to it can never disagree. OUT deliberately uses `none` rather than
     * `some { quantity: 0 }` so a product with no stock row at all still counts as out.
     */
    private stockStatusWhere(stockStatus?: string) {
        const defaultWarehouse = { warehouse: { is_default: true } };
        switch (stockStatus) {
            case 'OUT':
                return { stocks: { none: { ...defaultWarehouse, quantity: { gt: 0 } } } };
            case 'LOW':
                return { stocks: { some: { ...defaultWarehouse, quantity: { gt: 0, lte: LOW_STOCK_THRESHOLD } } } };
            case 'IN':
                return { stocks: { some: { ...defaultWarehouse, quantity: { gt: LOW_STOCK_THRESHOLD } } } };
            default:
                return {};
        }
    }

    private async validateCategorySelection(db: any, tenantId: string, groupId?: string, subgroupId?: string) {
        let resolvedGroupId = groupId;
        let resolvedSubgroupId = subgroupId;

        if (resolvedGroupId) {
            const group = await db.productGroup.findFirst({ where: { id: resolvedGroupId, tenant_id: tenantId } });
            if (!group) {
                throw new BadRequestException('Product group not found for this tenant.');
            }
        }

        if (resolvedSubgroupId) {
            const subgroup = await db.productSubgroup.findFirst({
                where: { id: resolvedSubgroupId, tenant_id: tenantId },
            });

            if (!subgroup) {
                throw new BadRequestException('Product subgroup not found for this tenant.');
            }

            if (resolvedGroupId && subgroup.group_id !== resolvedGroupId) {
                throw new BadRequestException('Selected subgroup does not belong to the selected group.');
            }

            if (!resolvedGroupId) {
                resolvedGroupId = subgroup.group_id;
            }
        }

        return { groupId: resolvedGroupId ?? null, subgroupId: resolvedSubgroupId ?? null };
    }

    async searchByQuantitySold(
        tenantId: string,
        query: string,
        limit: number = 20,
        sortBy?: string,
    ): Promise<any[]> {
        // Every word typed must appear in the name or SKU, in any order — so
        // "rice 5kg" finds "Miniket Rice 5KG". Matching the whole phrase as one
        // substring missed a product the moment the words were out of order
        // or separated by anything other than one space. LIKE wildcards in
        // the input are escaped so they match literally.
        const terms = query
            .toLowerCase()
            .split(/\s+/)
            .filter(Boolean)
            .map((term) => `%${term.replace(/[!%_]/g, (c) => `!${c}`)}%`);
        const termFilter = terms.length
            ? Prisma.join(
                  terms.map(
                      (term) => Prisma.sql`(LOWER(p.name) LIKE ${term} ESCAPE '!' OR LOWER(COALESCE(p.sku, '')) LIKE ${term} ESCAPE '!')`,
                  ),
                  ' AND ',
              )
            : Prisma.sql`TRUE`;

        const sort = resolveProductSearchSort(sortBy);
        const bySold = sort === 'qty_sold';
        // The SaleItem join is only needed to rank by quantity sold. SKU/name
        // sorts skip it so a keystroke does not scan every sale line.
        const soldJoin = bySold
            ? Prisma.sql`
                LEFT JOIN "SaleItem" si ON p.id = si.product_id
                LEFT JOIN "Sale" s ON si.sale_id = s.id AND s.tenant_id = ${tenantId}
              `
            : Prisma.sql``;
        const qtyExpr = bySold
            ? Prisma.sql`COALESCE(SUM(si.quantity), 0)`
            : Prisma.sql`0`;
        const groupBy = bySold
            ? Prisma.sql`GROUP BY p.id, p.name, p.sku, p.price, p.unit_type, p.brand_id, p.group_id, p.subgroup_id`
            : Prisma.sql``;
        const orderBy =
            sort === 'sku' ? Prisma.sql`p.sku ASC NULLS LAST, p.name ASC`
            : sort === 'name' ? Prisma.sql`p.name ASC, p.sku ASC NULLS LAST`
            : Prisma.sql`qty_sold DESC, p.name ASC`;

        const results = await this.db.$queryRaw`
            SELECT
                p.id,
                p.name,
                p.sku,
                p.price,
                p.unit_type,
                p.brand_id,
                p.group_id,
                p.subgroup_id,
                ${qtyExpr} as qty_sold
            FROM "Product" p
            ${soldJoin}
            WHERE p.tenant_id = ${tenantId}
            AND p.deleted_at IS NULL
            AND ${termFilter}
            ${groupBy}
            ORDER BY ${orderBy}
            LIMIT ${limit}
        `;

        // Fetch full product details with includes
        const productIds = (results as any[]).map(r => r.id);
        if (productIds.length === 0) return [];

        const products = await this.db.product.findMany({
            where: { id: { in: productIds } },
            include: this.productInclude(),
        });

        // Add qty_sold to products. The raw SUM()/COALESCE comes back as a
        // BigInt; coerce to a plain number so arithmetic doesn't throw.
        // findMany does not keep the SQL order, so walk productIds.
        const byId = new Map(products.map((p) => [p.id, p]));
        const qtySoldMap = new Map((results as any[]).map(r => [r.id, Number(r.qty_sold ?? 0)]));
        return productIds.flatMap((id) => {
            const product = byId.get(id);
            if (!product) return [];
            return [{ ...product, qty_sold: qtySoldMap.get(id) ?? 0 }];
        });
    }

    async previewMerge(tenantId: string, sourceId: string, targetId: string) {
        const plan = await planMerge(this.db, tenantId, sourceId, targetId);
        throwIfBlocked(plan, 'preview');
        return plan;
    }

    async mergeProduct(tenantId: string, sourceId: string, dto: MergeProductDto) {
        return commitMerge(this.db, this.redis, tenantId, sourceId, {
            targetId: dto.targetId,
            takeFields: parseTakeFields(dto.takeFields ?? []),
        });
    }

    private productInclude() {
        return {
            brand: true,
            group: true,
            // Shown on the products list and the edit form, so staff can see a
            // product is a storefront variant and open its family.
            family: { select: { id: true, name: true, option_names: true } },
            subgroup: {
                include: { group: true },
            },
            stocks: {
                include: { warehouse: true },
                orderBy: [{ warehouse: { is_default: 'desc' as const } }, { warehouse: { name: 'asc' as const } }],
            },
        };
    }

    private async validateBrand(db: any, tenantId: string, brandId: string) {
        const brand = await db.brand.findFirst({ where: { id: brandId, tenant_id: tenantId, deleted_at: null } });
        if (!brand) {
            throw new BadRequestException('Brand not found for this tenant.');
        }
    }
}

/**
 * A CSV cell's cost, or undefined when it says nothing usable. Blank, zero,
 * negative and non-numeric all read as "not known": a zero would seed the pool
 * as free stock, which is a claim, where an empty cell is an absence.
 */
function parseCsvCost(value: unknown): number | undefined {
    if (value === null || value === undefined || String(value).trim() === '') return undefined;
    const cost = Number(value);
    return Number.isFinite(cost) && cost > 0 ? cost : undefined;
}

function txLike(db: DatabaseService) {
    return db as any;
}
