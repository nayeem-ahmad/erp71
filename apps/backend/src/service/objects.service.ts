import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { issueDocumentNumber } from '../database/document-number.utils';
import { paginatedFindMany } from '../common/list-pagination.util';
import { serviceConflict, serviceNotFound } from './service-errors';
import { CreateCustomerObjectDto, ListObjectsQueryDto } from './objects.dto';

const OBJECT_INCLUDE = {
    customer: { select: { id: true, name: true, phone: true } },
    product: { select: { id: true, name: true, sku: true } },
    store: { select: { id: true, name: true } },
};

@Injectable()
export class ObjectsService {
    constructor(private readonly db: DatabaseService) {}

    async findAll(ctx: TenantContext, query: ListObjectsQueryDto) {
        const where: Record<string, unknown> = { tenant_id: ctx.tenantId };
        if (query.customerId) where.customer_id = query.customerId;
        if (query.search?.trim()) {
            const q = query.search.trim();
            where.OR = [
                { serial_number: { contains: q, mode: 'insensitive' } },
                { object_number: { contains: q, mode: 'insensitive' } },
            ];
        }
        return paginatedFindMany({
            findMany: (args) => this.db.customerObject.findMany({ ...args, include: OBJECT_INCLUDE }),
            count: (args) => this.db.customerObject.count(args as any),
            where,
            orderBy: { created_at: 'desc' },
            page: query.page,
            limit: query.limit,
        });
    }

    async lookup(ctx: TenantContext, serial: string) {
        const row = await this.db.customerObject.findFirst({
            where: { tenant_id: ctx.tenantId, serial_number: serial.trim() },
            include: {
                ...OBJECT_INCLUDE,
                workOrders: {
                    orderBy: { created_at: 'desc' },
                    take: 5,
                    select: { id: true, work_order_number: true, status: true, created_at: true },
                },
            },
        });
        if (!row) serviceNotFound('OBJECT_NOT_FOUND', 'No installed object matches that serial.');
        return row;
    }

    async findOne(ctx: TenantContext, id: string) {
        const row = await this.db.customerObject.findFirst({
            where: { id, tenant_id: ctx.tenantId },
            include: {
                ...OBJECT_INCLUDE,
                workOrders: {
                    orderBy: { created_at: 'desc' },
                    include: {
                        photos: true,
                        spareIssues: { include: { lines: true } },
                        bills: true,
                    },
                },
            },
        });
        if (!row) serviceNotFound('OBJECT_NOT_FOUND', 'Customer object was not found.');
        return row;
    }

    async create(ctx: TenantContext, dto: CreateCustomerObjectDto) {
        const serialNumber = dto.serialNumber.trim();
        return this.db.$transaction(async (tx) => {
            const duplicate = await tx.customerObject.findFirst({
                where: { tenant_id: ctx.tenantId, serial_number: serialNumber },
                select: { id: true },
            });
            if (duplicate) {
                serviceConflict('DUPLICATE_SERIAL', 'An object with this serial already exists.');
            }
            const customer = await tx.customer.findFirst({
                where: { id: dto.customerId, tenant_id: ctx.tenantId },
                select: { id: true },
            });
            if (!customer) serviceNotFound('CUSTOMER_NOT_FOUND', 'Customer was not found.');
            const product = await tx.product.findFirst({
                where: { id: dto.productId, tenant_id: ctx.tenantId },
                select: { id: true },
            });
            if (!product) serviceNotFound('PRODUCT_NOT_FOUND', 'Product was not found.');

            const productSerial = await tx.productSerial.findFirst({
                where: {
                    tenant_id: ctx.tenantId,
                    product_id: dto.productId,
                    serial_number: serialNumber,
                },
                select: { id: true, sold_at: true },
            });
            const storeId = dto.storeId ?? ctx.storeId ?? null;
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
            return tx.customerObject.create({
                data: {
                    tenant_id: ctx.tenantId,
                    object_number: objectNumber,
                    customer_id: dto.customerId,
                    product_id: dto.productId,
                    serial_number: serialNumber,
                    product_serial_id: productSerial?.id ?? null,
                    sold_at: dto.soldAt ? new Date(dto.soldAt) : productSerial?.sold_at ?? null,
                    production_date: dto.productionDate ? new Date(dto.productionDate) : null,
                    warranty_source: productSerial?.sold_at ? 'SALE' : dto.soldAt ? 'REGISTRATION' : 'UNKNOWN',
                    status: 'WITH_CUSTOMER',
                    store_id: storeId,
                    notes: dto.notes ?? null,
                },
                include: OBJECT_INCLUDE,
            });
        });
    }
}
