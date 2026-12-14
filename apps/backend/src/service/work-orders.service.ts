import { Injectable, Optional } from '@nestjs/common';
import { createHash, randomInt } from 'crypto';
import { StorePermission } from '@erp71/shared-types';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { paginatedFindMany } from '../common/list-pagination.util';
import { zonedTodayWindow } from '../common/tenant-time.util';
import { SmsService } from '../sms/sms.service';
import { serviceBadRequest, serviceForbidden, serviceNotFound } from './service-errors';
import { assertTransition } from './service-transitions';
import { assertOwnJobIfTechOnly, hasPermissionAtStore, isServiceTechOnly } from './service-access';
import { computeWarrantyMode } from './service-warranty';
import { PhotosService } from './photos.service';
import { BillsService } from './bills.service';
import {
    AckWorkOrderDto,
    AssignWorkOrderDto,
    CancelWorkOrderDto,
    DiagnoseWorkOrderDto,
    ListWorkOrdersQueryDto,
} from './work-orders.dto';

export interface ServiceHubSummary {
    open: number;
    assigned: number;
    inProgress: number;
    awaitingBill: number;
    closedToday: number;
}

const WO_INCLUDE = {
    complaint: {
        include: {
            customer: { select: { id: true, name: true, phone: true } },
            store: { select: { id: true, name: true } },
        },
    },
    customerObject: {
        include: {
            customer: { select: { id: true, name: true, phone: true } },
            product: { select: { id: true, name: true, sku: true } },
        },
    },
    technician: { select: { id: true, name: true, phone: true, employee_code: true } },
    store: { select: { id: true, name: true } },
    symptom: true,
    bills: true,
};

@Injectable()
export class WorkOrdersService {
    constructor(
        private readonly db: DatabaseService,
        @Optional() private readonly sms?: SmsService,
        @Optional() private readonly photos?: PhotosService,
        @Optional() private readonly bills?: BillsService,
    ) {}

    async findAll(ctx: TenantContext, query: ListWorkOrdersQueryDto, storeId?: string) {
        const forceMine = query.mine === true || await isServiceTechOnly(this.db, ctx);
        const where: Record<string, unknown> = { tenant_id: ctx.tenantId };
        if (forceMine) {
            where.technician_employee_id = ctx.employeeId ?? '__none__';
        } else if (storeId) {
            where.store_id = storeId;
        }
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
                { work_order_number: { contains: q, mode: 'insensitive' } },
                { complaint: { complaint_number: { contains: q, mode: 'insensitive' } } },
                { customerObject: { serial_number: { contains: q, mode: 'insensitive' } } },
            ];
        }
        return paginatedFindMany({
            findMany: (args) => this.db.serviceWorkOrder.findMany({ ...args, include: WO_INCLUDE }),
            count: (args) => this.db.serviceWorkOrder.count(args as any),
            where,
            orderBy: { created_at: 'desc' },
            page: query.page,
            limit: query.limit,
        });
    }

    async findOne(ctx: TenantContext, id: string) {
        const row = await this.db.serviceWorkOrder.findFirst({
            where: { id, tenant_id: ctx.tenantId },
            include: {
                ...WO_INCLUDE,
                photos: { orderBy: { captured_at: 'asc' } },
                spareIssues: {
                    include: {
                        lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
                        warehouse: { select: { id: true, name: true, location_kind: true } },
                    },
                    orderBy: { created_at: 'asc' },
                },
            },
        });
        if (!row) serviceNotFound('WORK_ORDER_NOT_FOUND', 'Work order was not found.');
        await assertOwnJobIfTechOnly(this.db, ctx, row);
        const spareWarehouses = await this.db.warehouse.findMany({
            where: {
                tenant_id: ctx.tenantId,
                is_active: true,
                location_kind: { in: ['SERVICE_CENTER', 'TECHNICIAN_BAG', 'GENERAL'] },
                OR: [
                    { store_id: row.store_id },
                    ...(row.technician_employee_id ? [{ employee_id: row.technician_employee_id }] : []),
                ],
            },
            select: { id: true, name: true, location_kind: true, employee_id: true, store_id: true },
            orderBy: { name: 'asc' },
        });
        return { ...row, spareWarehouses };
    }

    async summary(ctx: TenantContext, storeId?: string): Promise<ServiceHubSummary> {
        const base: Record<string, unknown> = { tenant_id: ctx.tenantId };
        if (storeId) base.store_id = storeId;
        const today = zonedTodayWindow(ctx.timezone);
        const [open, assigned, inProgress, awaitingBill, closedToday] = await Promise.all([
            this.db.serviceWorkOrder.count({ where: { ...base, status: 'OPEN' } }),
            this.db.serviceWorkOrder.count({ where: { ...base, status: 'ASSIGNED' } }),
            this.db.serviceWorkOrder.count({ where: { ...base, status: 'IN_PROGRESS' } }),
            this.db.serviceWorkOrder.count({
                where: {
                    ...base,
                    status: 'IN_PROGRESS',
                    bills: { none: { status: { in: ['CONFIRMED', 'COLLECTED'] } } },
                },
            }),
            this.db.serviceWorkOrder.count({
                where: {
                    ...base,
                    status: 'CLOSED',
                    closed_at: { gte: today.gte, lt: today.lt },
                },
            }),
        ]);
        return { open, assigned, inProgress, awaitingBill, closedToday };
    }

    async listTechnicians(ctx: TenantContext, storeId: string) {
        const grants = await this.db.userStorePermission.findMany({
            where: {
                tenant_id: ctx.tenantId,
                store_id: storeId,
                permission: 'SERVICE_TECH' as StorePermission,
            },
            select: { user_id: true },
        });
        const userIds = [...new Set(grants.map((grant: { user_id: string }) => grant.user_id))];
        if (!userIds.length) return [];
        return this.db.employee.findMany({
            where: {
                tenant_id: ctx.tenantId,
                status: 'ACTIVE',
                user_id: { in: userIds },
            },
            select: { id: true, name: true, phone: true, employee_code: true },
            orderBy: { name: 'asc' },
        });
    }

    async assign(ctx: TenantContext, id: string, dto: AssignWorkOrderDto) {
        const wo = await this.requireWo(ctx, id);
        assertTransition(wo.status as 'OPEN', 'assign');

        const canAssign = await hasPermissionAtStore(
            this.db,
            ctx,
            wo.store_id,
            StorePermission.ASSIGN_SERVICE_JOB,
        );
        if (!canAssign) {
            serviceForbidden('ASSIGN_FORBIDDEN', 'Assign requires ASSIGN_SERVICE_JOB on the concern service centre.');
        }

        const employee = await this.db.employee.findFirst({
            where: { id: dto.technicianEmployeeId, tenant_id: ctx.tenantId },
        });
        if (!employee) serviceNotFound('EMPLOYEE_NOT_FOUND', 'Technician was not found.');
        if (!employee.user_id) {
            serviceBadRequest('TECH_HAS_NO_LOGIN', 'This technician has no login and cannot be assigned.');
        }
        if (employee.status !== 'ACTIVE') {
            serviceBadRequest('TECH_INACTIVE', 'Only an active technician can be assigned.');
        }

        const member = await this.db.tenantUser.findFirst({
            where: { tenant_id: ctx.tenantId, user_id: employee.user_id },
            select: { role: true },
        });
        const isOwner = member?.role === 'OWNER';
        if (!isOwner) {
            const techGrant = await this.db.userStorePermission.findFirst({
                where: {
                    user_id: employee.user_id,
                    store_id: wo.store_id,
                    tenant_id: ctx.tenantId,
                    permission: StorePermission.SERVICE_TECH as any,
                },
                select: { id: true },
            });
            if (!techGrant) {
                serviceBadRequest('TECH_NOT_AT_STORE', 'Technician must hold SERVICE_TECH at the concern service centre.');
            }
        }

        const appointmentAt = dto.appointmentAt ? new Date(dto.appointmentAt) : wo.appointment_at;
        const updated = await this.db.serviceWorkOrder.update({
            where: { id: wo.id },
            data: {
                status: 'ASSIGNED',
                technician_employee_id: employee.id,
                appointment_at: appointmentAt,
            },
            include: WO_INCLUDE,
        });

        if (appointmentAt && employee.phone && this.sms) {
            try {
                await this.sms.sendSms(
                    employee.phone,
                    `ERP71: job ${wo.work_order_number} assigned. Appointment ${appointmentAt.toISOString()}.`,
                    { tenantId: ctx.tenantId, purpose: 'Service job assignment' },
                );
            } catch {
                // best-effort: assignment already saved
            }
        }

        return updated;
    }

    async start(ctx: TenantContext, id: string) {
        const wo = await this.requireWo(ctx, id);
        assertTransition(wo.status as 'ASSIGNED', 'start');

        const isAssignedTech = Boolean(ctx.employeeId) && ctx.employeeId === wo.technician_employee_id;
        const canAssign = await hasPermissionAtStore(
            this.db,
            ctx,
            wo.store_id,
            StorePermission.ASSIGN_SERVICE_JOB,
        );
        if (!isAssignedTech && !canAssign) {
            serviceForbidden('START_FORBIDDEN', 'Only the assigned technician or SC staff can start this job.');
        }

        const [updated] = await this.db.$transaction([
            this.db.serviceWorkOrder.update({
                where: { id: wo.id },
                data: { status: 'IN_PROGRESS', started_at: new Date() },
                include: WO_INCLUDE,
            }),
            this.db.customerObject.update({
                where: { id: wo.customer_object_id },
                data: { status: 'WITH_TECHNICIAN' },
            }),
        ]);
        return updated;
    }

    async cancel(ctx: TenantContext, id: string, dto: CancelWorkOrderDto) {
        const wo = await this.requireWo(ctx, id);
        assertTransition(wo.status as 'OPEN', 'cancel');

        const spareCount = await this.db.serviceSpareIssue.count({
            where: { tenant_id: ctx.tenantId, work_order_id: wo.id },
        });
        if (spareCount > 0) {
            serviceBadRequest('CANCEL_NOT_ALLOWED', 'A job with issued spares cannot be cancelled.');
        }

        const [updated] = await this.db.$transaction([
            this.db.serviceWorkOrder.update({
                where: { id: wo.id },
                data: {
                    status: 'CLOSED',
                    close_reason: 'CANCELLED',
                    closed_at: new Date(),
                },
                include: WO_INCLUDE,
            }),
            this.db.customerObject.update({
                where: { id: wo.customer_object_id },
                data: { status: 'WITH_CUSTOMER' },
            }),
        ]);
        if (dto.note) {
            await this.db.serviceComplaint.update({
                where: { id: wo.complaint_id },
                data: { description: wo.complaint?.description
                    ? `${wo.complaint.description}\n${dto.note}`
                    : dto.note },
            }).catch(() => undefined);
        }
        return updated;
    }

    async diagnose(ctx: TenantContext, id: string, dto: DiagnoseWorkOrderDto) {
        const wo = await this.db.serviceWorkOrder.findFirst({
            where: { id, tenant_id: ctx.tenantId },
            include: {
                customerObject: { include: { product: true } },
            },
        });
        if (!wo) serviceNotFound('WORK_ORDER_NOT_FOUND', 'Work order was not found.');
        await assertOwnJobIfTechOnly(this.db, ctx, wo);
        assertTransition(wo.status as 'IN_PROGRESS', 'diagnose');

        const spareCount = await this.db.serviceSpareIssue.count({
            where: { tenant_id: ctx.tenantId, work_order_id: wo.id },
        });
        if (spareCount > 0) {
            serviceBadRequest('SPARE_ALREADY_ISSUED', 'Warranty cannot be re-diagnosed after a spare has been issued.');
        }

        let soldAt = wo.customerObject?.sold_at ?? null;
        if (dto.soldAt) {
            soldAt = new Date(dto.soldAt);
            await this.db.customerObject.update({
                where: { id: wo.customer_object_id },
                data: { sold_at: soldAt, warranty_source: wo.customerObject?.sold_at ? undefined : 'REGISTRATION' },
            });
        }

        const warrantyMode = computeWarrantyMode({
            soldAt,
            warrantyEnabled: wo.customerObject?.product?.warranty_enabled,
            warrantyDurationDays: wo.customerObject?.product?.warranty_duration_days,
            physicalDamage: dto.physicalDamage,
        });

        return this.db.serviceWorkOrder.update({
            where: { id: wo.id },
            data: {
                symptom_id: dto.symptomId,
                physical_damage: dto.physicalDamage,
                warranty_mode: warrantyMode,
                diagnosed_at: new Date(),
            },
            include: WO_INCLUDE,
        });
    }

    async ack(
        ctx: TenantContext,
        id: string,
        dto: AckWorkOrderDto,
        file?: { buffer: Buffer; originalname?: string; mimetype?: string },
    ) {
        const wo = await this.db.serviceWorkOrder.findFirst({
            where: { id, tenant_id: ctx.tenantId },
            include: {
                complaint: { include: { customer: { select: { phone: true } } } },
                customerObject: { include: { customer: { select: { phone: true } } } },
            },
        });
        if (!wo) serviceNotFound('WORK_ORDER_NOT_FOUND', 'Work order was not found.');
        await assertOwnJobIfTechOnly(this.db, ctx, wo);
        assertTransition(wo.status as 'IN_PROGRESS', 'ackDelivery');

        if (file?.buffer?.byteLength && this.photos) {
            await this.photos.create(ctx, wo.id, { step: 'DELIVERY_SIGN', captureSource: 'CAMERA' }, file);
            return this.db.serviceWorkOrder.update({
                where: { id: wo.id },
                data: { acked_at: new Date() },
                include: WO_INCLUDE,
            });
        }

        if (dto.otp) {
            if (!wo.delivery_otp_hash || !wo.delivery_otp_expires_at) {
                serviceBadRequest('OTP_INVALID', 'No delivery code is pending.');
            }
            if (wo.delivery_otp_expires_at.getTime() < Date.now()) {
                serviceBadRequest('OTP_EXPIRED', 'That delivery code has expired. Send a new one.');
            }
            if (wo.delivery_otp_attempts >= 5) {
                serviceBadRequest('OTP_EXPIRED', 'Too many attempts. Send a new delivery code.');
            }
            const incoming = createHash('sha256').update(`${ctx.tenantId}:${wo.id}:${dto.otp.trim()}`).digest('hex');
            if (incoming !== wo.delivery_otp_hash) {
                await this.db.serviceWorkOrder.update({
                    where: { id: wo.id },
                    data: { delivery_otp_attempts: wo.delivery_otp_attempts + 1 },
                });
                serviceBadRequest('OTP_INVALID', 'That delivery code is not correct.');
            }
            return this.db.serviceWorkOrder.update({
                where: { id: wo.id },
                data: {
                    acked_at: new Date(),
                    delivery_otp_hash: null,
                    delivery_otp_expires_at: null,
                },
                include: WO_INCLUDE,
            });
        }

        const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
        const hash = createHash('sha256').update(`${ctx.tenantId}:${wo.id}:${code}`).digest('hex');
        const expires = new Date(Date.now() + 10 * 60_000);
        const updated = await this.db.serviceWorkOrder.update({
            where: { id: wo.id },
            data: {
                delivery_otp_hash: hash,
                delivery_otp_expires_at: expires,
                delivery_otp_attempts: 0,
            },
            include: WO_INCLUDE,
        });
        const phone = wo.complaint?.customer?.phone || wo.customerObject?.customer?.phone;
        if (phone && this.sms) {
            try {
                await this.sms.sendSms(
                    phone,
                    `ERP71: delivery code for ${wo.work_order_number} is ${code}. Valid 10 minutes.`,
                    { tenantId: ctx.tenantId, purpose: 'Service delivery OTP' },
                );
            } catch {
                // best-effort: code is already stored
            }
        }
        return { ...updated, otpSent: Boolean(phone) };
    }

    async close(ctx: TenantContext, id: string) {
        const wo = await this.db.serviceWorkOrder.findFirst({
            where: { id, tenant_id: ctx.tenantId },
            include: {
                photos: true,
                spareIssues: { include: { lines: true } },
                bills: true,
            },
        });
        if (!wo) serviceNotFound('WORK_ORDER_NOT_FOUND', 'Work order was not found.');
        assertTransition(wo.status as 'IN_PROGRESS', 'close');

        const canClose = await hasPermissionAtStore(
            this.db,
            ctx,
            wo.store_id,
            'CLOSE_SERVICE_JOB' as StorePermission,
        );
        if (!canClose) {
            serviceForbidden('CLOSE_FORBIDDEN', 'Closing a job requires CLOSE_SERVICE_JOB.');
        }

        const steps = new Set((wo.photos ?? []).map((photo: { step: string }) => photo.step));
        if (!steps.has('DIAGNOSIS')) {
            serviceBadRequest('PHOTO_STEP_MISSING', 'Capture a diagnosis photo before closing.', { step: 'DIAGNOSIS' });
        }
        const netSpares = (wo.spareIssues ?? []).reduce((sum: number, issue: { lines: Array<{ quantity: number; role: string }> }) => {
            return sum + issue.lines.reduce((lineSum, line) => (
                lineSum + (line.role === 'RETURNED' ? -line.quantity : line.quantity)
            ), 0);
        }, 0);
        if (netSpares > 0) {
            if (!steps.has('OLD_SPARE')) {
                serviceBadRequest('PHOTO_STEP_MISSING', 'Capture the old spare photo before closing.', { step: 'OLD_SPARE' });
            }
            if (!steps.has('NEW_SPARE')) {
                serviceBadRequest('PHOTO_STEP_MISSING', 'Capture the new spare photo before closing.', { step: 'NEW_SPARE' });
            }
        }
        if (!steps.has('DELIVERY')) {
            serviceBadRequest('PHOTO_STEP_MISSING', 'Capture a delivery photo before closing.', { step: 'DELIVERY' });
        }
        if (!wo.acked_at && !steps.has('DELIVERY_SIGN')) {
            serviceBadRequest('ACK_REQUIRED', 'Record a delivery signature or OTP before closing.');
        }

        const activeBill = (wo.bills ?? []).find((bill: { status: string }) => bill.status !== 'VOID');
        if (wo.warranty_mode === 'WARRANTY') {
            if (!activeBill && this.bills) {
                await this.bills.estimate(ctx, wo.id);
            } else if (!activeBill || activeBill.status !== 'CONFIRMED' || Number(activeBill.total) > 0.005) {
                serviceBadRequest('BILL_NOT_COLLECTED', 'Warranty jobs need a confirmed zero bill before close.');
            }
        } else {
            const total = Number(activeBill?.total ?? 0);
            const collected = activeBill?.status === 'COLLECTED'
                || (activeBill?.status === 'CONFIRMED' && total <= 0.005);
            if (!collected) {
                serviceBadRequest('BILL_NOT_COLLECTED', 'Collect the bill before closing this job.');
            }
        }

        const [updated] = await this.db.$transaction([
            this.db.serviceWorkOrder.update({
                where: { id: wo.id },
                data: { status: 'CLOSED', closed_at: new Date() },
                include: WO_INCLUDE,
            }),
            this.db.customerObject.update({
                where: { id: wo.customer_object_id },
                data: { status: 'WITH_CUSTOMER' },
            }),
        ]);
        return updated;
    }

    private async requireWo(ctx: TenantContext, id: string) {
        const wo = await this.db.serviceWorkOrder.findFirst({
            where: { id, tenant_id: ctx.tenantId },
            include: { complaint: true },
        });
        if (!wo) serviceNotFound('WORK_ORDER_NOT_FOUND', 'Work order was not found.');
        return wo;
    }
}
