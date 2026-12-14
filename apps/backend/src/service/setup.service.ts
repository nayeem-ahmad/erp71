import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { issueDocumentNumber } from '../database/document-number.utils';
import { serviceBadRequest, serviceConflict, serviceNotFound } from './service-errors';
import { CreateSymptomDto, ObjectImportRow, UpdateSymptomDto } from './setup.dto';

const CHARGE_KINDS = new Set(['VISIT', 'LABOUR_HOME']);
const WARRANTY_SOURCES = new Set(['SALE', 'REGISTRATION', 'UNKNOWN']);

const OBJECT_INCLUDE = {
    customer: { select: { id: true, name: true, phone: true } },
    product: { select: { id: true, name: true, sku: true } },
    store: { select: { id: true, name: true } },
};

function cell(row: ObjectImportRow, ...keys: string[]): string {
    for (const key of keys) {
        const value = row[key];
        if (value == null) continue;
        const text = String(value).trim();
        if (text) return text;
    }
    return '';
}

@Injectable()
export class SetupService {
    constructor(private readonly db: DatabaseService) {}

    async importObjects(ctx: TenantContext, rows: ObjectImportRow[]) {
        const skipped: Array<{ row: number; code: string }> = [];
        let created = 0;
        for (let index = 0; index < rows.length; index++) {
            const row = rows[index] ?? {};
            const serial = cell(row, 'serial', 'serialNumber', 'serial_number');
            const phone = cell(row, 'phone', 'customerPhone', 'customer_phone');
            const sku = cell(row, 'sku', 'productSku', 'product_sku');
            const code = await this.importOne(ctx, {
                serial,
                phone,
                sku,
                soldAt: cell(row, 'sold_at', 'soldAt'),
                productionDate: cell(row, 'production_date', 'productionDate'),
                warrantySource: cell(row, 'warranty_source', 'warrantySource'),
            });
            if (code) skipped.push({ row: index + 1, code });
            else created += 1;
        }
        return { created, skipped };
    }

    async listChargeRates(ctx: TenantContext) {
        return this.db.serviceChargeRate.findMany({
            where: { tenant_id: ctx.tenantId },
            orderBy: { kind: 'asc' },
        });
    }

    async upsertChargeRate(ctx: TenantContext, kind: string, amount: number) {
        if (!CHARGE_KINDS.has(kind)) {
            serviceBadRequest('CHARGE_KIND_INVALID', 'Charge kind must be VISIT or LABOUR_HOME.');
        }
        const existing = await this.db.serviceChargeRate.findFirst({
            where: { tenant_id: ctx.tenantId, kind },
        });
        if (existing) {
            return this.db.serviceChargeRate.update({
                where: { id: existing.id },
                data: { amount, is_active: true },
            });
        }
        return this.db.serviceChargeRate.create({
            data: {
                tenant_id: ctx.tenantId,
                kind,
                amount,
                is_active: true,
            },
        });
    }

    async listSymptoms(ctx: TenantContext) {
        return this.db.serviceSymptom.findMany({
            where: { tenant_id: ctx.tenantId },
            orderBy: [{ sort_order: 'asc' }, { label: 'asc' }],
        });
    }

    async createSymptom(ctx: TenantContext, dto: CreateSymptomDto) {
        const code = dto.code.trim().toUpperCase();
        const duplicate = await this.db.serviceSymptom.findFirst({
            where: { tenant_id: ctx.tenantId, code },
            select: { id: true },
        });
        if (duplicate) serviceConflict('SYMPTOM_EXISTS', 'A symptom with this code already exists.');
        return this.db.serviceSymptom.create({
            data: {
                tenant_id: ctx.tenantId,
                code,
                label: dto.label.trim(),
                goods_class: dto.goodsClass?.trim() || 'WHITE',
                sort_order: dto.sortOrder ?? 0,
                is_active: true,
            },
        });
    }

    async updateSymptom(ctx: TenantContext, id: string, dto: UpdateSymptomDto) {
        const row = await this.db.serviceSymptom.findFirst({
            where: { id, tenant_id: ctx.tenantId },
        });
        if (!row) serviceNotFound('SYMPTOM_NOT_FOUND', 'Symptom was not found.');
        return this.db.serviceSymptom.update({
            where: { id: row.id },
            data: {
                ...(dto.label != null ? { label: dto.label.trim() } : {}),
                ...(dto.isActive != null ? { is_active: dto.isActive } : {}),
                ...(dto.sortOrder != null ? { sort_order: dto.sortOrder } : {}),
                ...(dto.goodsClass != null ? { goods_class: dto.goodsClass.trim() || 'WHITE' } : {}),
            },
        });
    }

    async createBag(ctx: TenantContext, employeeId: string) {
        const employee = await this.db.employee.findFirst({
            where: { id: employeeId, tenant_id: ctx.tenantId, deleted_at: null },
            select: { id: true, name: true, employee_code: true, store_id: true },
        });
        if (!employee) serviceNotFound('EMPLOYEE_NOT_FOUND', 'Technician was not found.');
        const existing = await this.db.warehouse.findFirst({
            where: {
                tenant_id: ctx.tenantId,
                employee_id: employee.id,
                location_kind: 'TECHNICIAN_BAG',
            },
        });
        if (existing) return existing;
        const storeId = employee.store_id ?? ctx.storeId;
        if (!storeId) serviceBadRequest('STORE_REQUIRED', 'The technician needs a home branch before a bag can be created.');
        const name = `${employee.name} bag`.trim();
        const code = await this.nextBagCode(ctx.tenantId, employee.employee_code);
        return this.db.warehouse.create({
            data: {
                tenant_id: ctx.tenantId,
                store_id: storeId,
                name,
                code,
                is_default: false,
                is_active: true,
                location_kind: 'TECHNICIAN_BAG',
                employee_id: employee.id,
            },
        });
    }

    private async importOne(
        ctx: TenantContext,
        row: {
            serial: string;
            phone: string;
            sku: string;
            soldAt: string;
            productionDate: string;
            warrantySource: string;
        },
    ): Promise<string | null> {
        if (!row.serial) return 'DUPLICATE_SERIAL';
        const duplicate = await this.db.customerObject.findFirst({
            where: { tenant_id: ctx.tenantId, serial_number: row.serial },
            select: { id: true },
        });
        if (duplicate) return 'DUPLICATE_SERIAL';

        const customer = row.phone
            ? await this.db.customer.findFirst({
                where: { tenant_id: ctx.tenantId, phone: row.phone },
                select: { id: true },
            })
            : null;
        if (!customer) return 'CUSTOMER_NOT_FOUND';

        const product = row.sku
            ? await this.db.product.findFirst({
                where: { tenant_id: ctx.tenantId, sku: row.sku },
                select: { id: true },
            })
            : null;
        if (!product) return 'PRODUCT_NOT_FOUND';

        await this.db.$transaction(async (tx) => {
            const productSerial = await tx.productSerial.findFirst({
                where: {
                    tenant_id: ctx.tenantId,
                    product_id: product.id,
                    serial_number: row.serial,
                },
                select: { id: true, sold_at: true },
            });
            const storeId = ctx.storeId ?? null;
            const objectNumber = await issueDocumentNumber(tx, {
                tenantId: ctx.tenantId,
                docType: 'CUSTOMER_OBJECT',
                storeId: storeId ?? ctx.storeId ?? '',
                isTaken: async (candidate) => Boolean(
                    await tx.customerObject.findFirst({
                        where: { tenant_id: ctx.tenantId, object_number: candidate },
                        select: { id: true },
                    }),
                ),
            });
            const soldAt = row.soldAt ? new Date(row.soldAt) : productSerial?.sold_at ?? null;
            const source = WARRANTY_SOURCES.has(row.warrantySource)
                ? row.warrantySource
                : productSerial?.sold_at
                    ? 'SALE'
                    : soldAt
                        ? 'REGISTRATION'
                        : 'UNKNOWN';
            await tx.customerObject.create({
                data: {
                    tenant_id: ctx.tenantId,
                    object_number: objectNumber,
                    customer_id: customer.id,
                    product_id: product.id,
                    serial_number: row.serial,
                    product_serial_id: productSerial?.id ?? null,
                    sold_at: soldAt,
                    production_date: row.productionDate ? new Date(row.productionDate) : null,
                    warranty_source: source,
                    status: 'WITH_CUSTOMER',
                    store_id: storeId,
                },
                include: OBJECT_INCLUDE,
            });
        });
        return null;
    }

    private async nextBagCode(tenantId: string, employeeCode: string) {
        const prefix = `BAG-${(employeeCode || 'TECH').toUpperCase().replace(/[^A-Z0-9]+/g, '-')}`.slice(0, 20);
        const rows = await this.db.warehouse.findMany({
            where: { tenant_id: tenantId, code: { startsWith: prefix } },
            select: { code: true },
        });
        const taken = new Set(rows.map((row: { code: string }) => row.code));
        if (!taken.has(prefix)) return prefix;
        for (let suffix = 2; ; suffix++) {
            const candidate = `${prefix}-${suffix}`;
            if (!taken.has(candidate)) return candidate;
        }
    }
}
