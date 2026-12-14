import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, HttpException } from '@nestjs/common';
import { createHash } from 'crypto';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { WorkOrdersService } from './work-orders.service';

function codeOf(err: unknown): string | undefined {
    const res = (err as HttpException).getResponse?.();
    if (res && typeof res === 'object' && 'code' in res) {
        return (res as { code: string }).code;
    }
    return undefined;
}

const TENANT = 'tenant-1';
const ctx: TenantContext = {
    tenantId: TENANT,
    storeId: 'store-sc',
    userId: 'user-1',
    userRole: 'OWNER',
    timezone: 'Asia/Dhaka',
    employeeId: 'emp-tech',
};

const soldAt = new Date('2026-11-14T00:00:00.000Z');

describe('WorkOrdersService diagnose and ack', () => {
    let service: WorkOrdersService;
    let db: any;

    beforeEach(async () => {
        jest.clearAllMocks();
        db = {
            serviceWorkOrder: {
                findFirst: jest.fn(),
                update: jest.fn(),
            },
            customerObject: { update: jest.fn() },
            serviceSpareIssue: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
            servicePhoto: { findMany: jest.fn().mockResolvedValue([]) },
            serviceBill: { findFirst: jest.fn().mockResolvedValue(null) },
            userStorePermission: {
                findFirst: jest.fn().mockResolvedValue({ id: 'g' }),
                findMany: jest.fn().mockResolvedValue([]),
            },
            userTenant: { findFirst: jest.fn() },
            tenantUser: { findMany: jest.fn().mockResolvedValue([]) },
            employee: { findFirst: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
            warehouse: { findMany: jest.fn().mockResolvedValue([]) },
            $transaction: jest.fn(),
        };
        db.$transaction.mockImplementation(async (arg: unknown) => {
            if (typeof arg === 'function') return (arg as (tx: typeof db) => unknown)(db);
            if (Array.isArray(arg)) return Promise.all(arg);
            return arg;
        });

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                WorkOrdersService,
                { provide: DatabaseService, useValue: db },
            ],
        }).compile();
        service = module.get(WorkOrdersService);
    });

    function stubInProgressWo(overrides: Record<string, unknown> = {}) {
        const wo = {
            id: 'wo-1',
            tenant_id: TENANT,
            store_id: 'store-sc',
            status: 'IN_PROGRESS',
            customer_object_id: 'obj-1',
            technician_employee_id: 'emp-tech',
            complaint: { customer: { phone: '01700000000' } },
            customerObject: {
                id: 'obj-1',
                sold_at: soldAt,
                product: { warranty_enabled: true, warranty_duration_days: 365 },
            },
            ...overrides,
        };
        db.serviceWorkOrder.findFirst.mockResolvedValue(wo);
        db.serviceWorkOrder.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
            ...wo,
            ...data,
        }));
        return wo;
    }

    it('computes WARRANTY when sold_at is in range, warranty is enabled, and there is no physical damage', async () => {
        stubInProgressWo();
        const result = await service.diagnose(ctx, 'wo-1', {
            symptomId: 'sym-1',
            physicalDamage: false,
            warrantyMode: 'NON_WARRANTY',
        });
        expect(result.warranty_mode).toBe('WARRANTY');
        expect(db.serviceWorkOrder.update).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                warranty_mode: 'WARRANTY',
                physical_damage: false,
                symptom_id: 'sym-1',
            }),
        }));
    });

    it('increments OTP attempts on a mismatch', async () => {
        const hash = createHash('sha256').update(`${TENANT}:wo-1:111111`).digest('hex');
        stubInProgressWo({
            delivery_otp_hash: hash,
            delivery_otp_expires_at: new Date(Date.now() + 5 * 60_000),
            delivery_otp_attempts: 1,
        });
        const err = await service.ack(ctx, 'wo-1', { otp: '000000' }).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(BadRequestException);
        expect(codeOf(err)).toBe('OTP_INVALID');
        expect(db.serviceWorkOrder.update).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ delivery_otp_attempts: 2 }),
        }));
    });

    it('refuses close when the diagnosis photo is missing', async () => {
        stubInProgressWo({
            warranty_mode: 'WARRANTY',
            acked_at: new Date(),
            photos: [{ step: 'DELIVERY' }],
            bills: [{ status: 'CONFIRMED', total: 0 }],
        });
        const err = await service.close(ctx, 'wo-1').catch((e: unknown) => e);
        expect(err).toBeInstanceOf(BadRequestException);
        expect(codeOf(err)).toBe('PHOTO_STEP_MISSING');
    });

    it('refuses close when delivery is not acknowledged', async () => {
        stubInProgressWo({
            warranty_mode: 'WARRANTY',
            acked_at: null,
            photos: [{ step: 'DIAGNOSIS' }, { step: 'DELIVERY' }],
            bills: [{ status: 'CONFIRMED', total: 0 }],
        });
        const err = await service.close(ctx, 'wo-1').catch((e: unknown) => e);
        expect(err).toBeInstanceOf(BadRequestException);
        expect(codeOf(err)).toBe('ACK_REQUIRED');
    });

    it('refuses close of a non-warranty job whose bill is not collected', async () => {
        stubInProgressWo({
            warranty_mode: 'NON_WARRANTY',
            acked_at: new Date(),
            photos: [{ step: 'DIAGNOSIS' }, { step: 'DELIVERY' }],
            bills: [{ status: 'CONFIRMED', total: 700 }],
        });
        const err = await service.close(ctx, 'wo-1').catch((e: unknown) => e);
        expect(err).toBeInstanceOf(BadRequestException);
        expect(codeOf(err)).toBe('BILL_NOT_COLLECTED');
    });

    it('auto-estimates a zero warranty bill and closes the job', async () => {
        stubInProgressWo({
            warranty_mode: 'WARRANTY',
            acked_at: new Date(),
            photos: [{ step: 'DIAGNOSIS' }, { step: 'DELIVERY' }],
            bills: [],
        });
        const bills = { estimate: jest.fn().mockResolvedValue({ status: 'CONFIRMED', total: 0 }) };
        (service as any).bills = bills;
        const result = await service.close(ctx, 'wo-1');
        expect(bills.estimate).toHaveBeenCalled();
        expect(result.status).toBe('CLOSED');
        expect(db.customerObject.update).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ status: 'WITH_CUSTOMER' }),
        }));
        expect(db.$transaction).toHaveBeenCalled();
    });

    it('refuses a technician reading another technician’s job', async () => {
        const techCtx = { ...ctx, userRole: 'CASHIER' as const, employeeId: 'emp-tech', userId: 'user-tech' };
        db.userStorePermission.findFirst.mockImplementation(async ({ where }: { where: { permission: string } }) => {
            if (where.permission === 'SERVICE_TECH') return { id: 'g-tech' };
            return null;
        });
        db.serviceWorkOrder.findFirst.mockResolvedValue({
            id: 'wo-other',
            tenant_id: TENANT,
            store_id: 'store-sc',
            technician_employee_id: 'emp-other',
            status: 'IN_PROGRESS',
            photos: [],
            spareIssues: [],
        });
        const err = await service.findOne(techCtx, 'wo-other').catch((e: unknown) => e);
        expect(codeOf(err)).toBe('WO_NOT_ASSIGNED');
    });

    it('lists active technicians who hold SERVICE_TECH at the store', async () => {
        db.userStorePermission.findMany.mockResolvedValue([{ user_id: 'user-tech' }]);
        db.employee.findMany.mockResolvedValue([
            { id: 'emp-tech', name: 'Karim', phone: '0171', employee_code: 'E1' },
        ]);
        const rows = await service.listTechnicians(ctx, 'store-sc');
        expect(rows).toEqual([
            expect.objectContaining({ id: 'emp-tech', name: 'Karim' }),
        ]);
        expect(db.employee.findMany).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({
                tenant_id: TENANT,
                status: 'ACTIVE',
                user_id: { in: ['user-tech'] },
            }),
        }));
    });
});
