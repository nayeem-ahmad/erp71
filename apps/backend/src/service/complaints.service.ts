import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { issueDocumentNumber } from '../database/document-number.utils';
import { paginatedFindMany } from '../common/list-pagination.util';
import { serviceBadRequest, serviceConflict, serviceNotFound } from './service-errors';
import { IN_FLIGHT_WO_STATUSES } from './service-transitions';
import { CreateComplaintDto, ListComplaintsQueryDto } from './complaints.dto';

const CONCERN_KINDS = new Set(['SERVICE_CENTER', 'BOTH']);

const COMPLAINT_INCLUDE = {
    customer: { select: { id: true, name: true, phone: true } },
    customerObject: {
        include: { product: { select: { id: true, name: true, sku: true } } },
    },
    workOrder: true,
    store: { select: { id: true, name: true } },
    symptom: true,
};

@Injectable()
export class ComplaintsService {
    constructor(private readonly db: DatabaseService) {}

    async create(ctx: TenantContext, dto: CreateComplaintDto) {
        const tenantId = ctx.tenantId;
        const registeringId = dto.storeId ?? ctx.storeId;
        if (!registeringId) {
            serviceBadRequest('STORE_REQUIRED', 'A registering store is required.');
        }

        return this.db.$transaction(async (tx) => {
            const registering = await tx.store.findFirst({
                where: { id: registeringId, tenant_id: tenantId },
                select: { id: true, tenant_id: true, service_kind: true, name: true },
            });
            if (!registering) serviceNotFound('STORE_NOT_FOUND', 'Registering store was not found.');

            let concernStoreId = dto.concernStoreId;
            if (!concernStoreId) {
                if (CONCERN_KINDS.has(registering.service_kind)) {
                    concernStoreId = registering.id;
                } else {
                    serviceBadRequest(
                        'CONCERN_SC_REQUIRED',
                        'A sales till must pick a concern service centre.',
                    );
                }
            }

            const concern = concernStoreId === registering.id
                ? registering
                : await tx.store.findFirst({
                    where: { id: concernStoreId, tenant_id: tenantId },
                    select: { id: true, tenant_id: true, service_kind: true, name: true },
                });
            if (!concern) serviceNotFound('STORE_NOT_FOUND', 'Concern service centre was not found.');
            if (!CONCERN_KINDS.has(concern.service_kind)) {
                serviceBadRequest('INVALID_CONCERN_SC', 'Concern store must be a service centre.');
            }

            const customer = await tx.customer.findFirst({
                where: { id: dto.customerId, tenant_id: tenantId },
                select: { id: true },
            });
            if (!customer) serviceNotFound('CUSTOMER_NOT_FOUND', 'Customer was not found.');

            const product = await tx.product.findFirst({
                where: { id: dto.productId, tenant_id: tenantId },
                select: { id: true },
            });
            if (!product) serviceNotFound('PRODUCT_NOT_FOUND', 'Product was not found.');

            const serialNumber = dto.serialNumber.trim();
            const existingObject = await tx.customerObject.findFirst({
                where: { tenant_id: tenantId, serial_number: serialNumber },
            });

            if (existingObject) {
                const openJob = await tx.serviceWorkOrder.findFirst({
                    where: {
                        tenant_id: tenantId,
                        customer_object_id: existingObject.id,
                        status: { in: [...IN_FLIGHT_WO_STATUSES] },
                    },
                    select: { id: true, status: true },
                });
                if (openJob) {
                    serviceConflict(
                        'OBJECT_HAS_OPEN_JOB',
                        'This serial already has an open job.',
                        { workOrderId: openJob.id },
                    );
                }
            } else {
                await tx.serviceWorkOrder.findFirst({
                    where: {
                        tenant_id: tenantId,
                        status: { in: [...IN_FLIGHT_WO_STATUSES] },
                        customerObject: { serial_number: serialNumber },
                    },
                    select: { id: true },
                });
            }

            const productSerial = await tx.productSerial.findFirst({
                where: {
                    tenant_id: tenantId,
                    product_id: dto.productId,
                    serial_number: serialNumber,
                },
                select: { id: true, sold_at: true },
            });

            const soldAt = dto.soldAt ? new Date(dto.soldAt) : productSerial?.sold_at ?? null;
            const warrantySource = productSerial?.sold_at
                ? 'SALE'
                : dto.soldAt
                    ? 'REGISTRATION'
                    : 'UNKNOWN';

            let customerObject = existingObject;
            if (!customerObject) {
                const objectNumber = await issueDocumentNumber(tx, {
                    tenantId,
                    docType: 'CUSTOMER_OBJECT',
                    storeId: concern.id,
                    isTaken: async (candidate) => Boolean(
                        await tx.customerObject.findFirst({
                            where: { tenant_id: tenantId, object_number: candidate },
                            select: { id: true },
                        }),
                    ),
                });
                customerObject = await tx.customerObject.create({
                    data: {
                        tenant_id: tenantId,
                        object_number: objectNumber,
                        customer_id: dto.customerId,
                        product_id: dto.productId,
                        serial_number: serialNumber,
                        product_serial_id: productSerial?.id ?? null,
                        production_date: dto.productionDate ? new Date(dto.productionDate) : null,
                        sold_at: soldAt,
                        warranty_source: warrantySource,
                        status: 'WITH_CUSTOMER',
                        store_id: concern.id,
                    },
                });
            } else {
                await tx.customerObject.update({
                    where: { id: customerObject.id },
                    data: { store_id: concern.id },
                });
            }

            const complaintNumber = await issueDocumentNumber(tx, {
                tenantId,
                docType: 'SERVICE_COMPLAINT',
                storeId: registering.id,
                isTaken: async (candidate) => Boolean(
                    await tx.serviceComplaint.findFirst({
                        where: { tenant_id: tenantId, complaint_number: candidate },
                        select: { id: true },
                    }),
                ),
            });
            const complaint = await tx.serviceComplaint.create({
                data: {
                    tenant_id: tenantId,
                    store_id: registering.id,
                    complaint_number: complaintNumber,
                    channel: dto.channel,
                    customer_id: dto.customerId,
                    customer_object_id: customerObject.id,
                    symptom_id: dto.symptomId ?? null,
                    description: dto.description ?? null,
                    service_type: 'HOME',
                    goods_class: 'WHITE',
                    status: 'LINKED',
                    created_by: ctx.userId,
                },
                include: COMPLAINT_INCLUDE,
            });

            const workOrderNumber = await issueDocumentNumber(tx, {
                tenantId,
                docType: 'SERVICE_WORK_ORDER',
                storeId: concern.id,
                isTaken: async (candidate) => Boolean(
                    await tx.serviceWorkOrder.findFirst({
                        where: { tenant_id: tenantId, work_order_number: candidate },
                        select: { id: true },
                    }),
                ),
            });
            let workOrder;
            try {
                workOrder = await tx.serviceWorkOrder.create({
                    data: {
                        tenant_id: tenantId,
                        store_id: concern.id,
                        work_order_number: workOrderNumber,
                        complaint_id: complaint.id,
                        customer_object_id: customerObject.id,
                        symptom_id: dto.symptomId ?? null,
                        status: 'OPEN',
                        appointment_at: dto.appointmentAt ? new Date(dto.appointmentAt) : null,
                        created_by: ctx.userId,
                    },
                });
            } catch (err: any) {
                if (isOpenJobUniqueViolation(err)) {
                    const openJob = await tx.serviceWorkOrder.findFirst({
                        where: {
                            tenant_id: tenantId,
                            customer_object_id: customerObject.id,
                            status: { in: [...IN_FLIGHT_WO_STATUSES] },
                        },
                        select: { id: true },
                    });
                    serviceConflict(
                        'OBJECT_HAS_OPEN_JOB',
                        'This serial already has an open job.',
                        { workOrderId: openJob?.id },
                    );
                }
                throw err;
            }

            return { complaint, workOrder, customerObject };
        });
    }

    async findAll(ctx: TenantContext, query: ListComplaintsQueryDto, storeId?: string) {
        const where: Record<string, unknown> = { tenant_id: ctx.tenantId };
        if (storeId) where.store_id = storeId;
        if (query.status) where.status = query.status;
        if (query.from || query.to) {
            where.created_at = {
                ...(query.from ? { gte: new Date(query.from) } : {}),
                ...(query.to ? { lte: new Date(query.to) } : {}),
            };
        }
        if (query.search?.trim()) {
            const q = query.search.trim();
            where.OR = [
                { complaint_number: { contains: q, mode: 'insensitive' } },
                { description: { contains: q, mode: 'insensitive' } },
                { customerObject: { serial_number: { contains: q, mode: 'insensitive' } } },
            ];
        }
        return paginatedFindMany({
            findMany: (args) => this.db.serviceComplaint.findMany({
                ...args,
                include: COMPLAINT_INCLUDE,
            }),
            count: (args) => this.db.serviceComplaint.count(args as any),
            where,
            orderBy: { created_at: 'desc' },
            page: query.page,
            limit: query.limit,
        });
    }

    async findOne(ctx: TenantContext, id: string) {
        const row = await this.db.serviceComplaint.findFirst({
            where: { id, tenant_id: ctx.tenantId },
            include: COMPLAINT_INCLUDE,
        });
        if (!row) serviceNotFound('COMPLAINT_NOT_FOUND', 'Complaint was not found.');
        return row;
    }
}

function isOpenJobUniqueViolation(err: { code?: string; meta?: { target?: unknown } } | null | undefined): boolean {
    if (err?.code !== 'P2002') return false;
    const target = err.meta?.target;
    const hay = Array.isArray(target) ? target.join(',') : String(target ?? '');
    return hay.includes('customer_object_id') || hay.includes('one_open_per_object');
}
