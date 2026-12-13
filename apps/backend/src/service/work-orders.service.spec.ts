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
            serviceSpareIssue: { count: jest.fn().mockResolvedValue(0) },
            userStorePermission: { findFirst: jest.fn().mockResolvedValue({ id: 'g' }) },
            userTenant: { findFirst: jest.fn() },
            employee: { findFirst: jest.fn() },
            $transaction: jest.fn(),
        };
        db.$transaction.mockImplementation(async (arg: unknown) => {
            if (typeof arg === 'function') return (arg as (tx: typeof db) => unknown)(db);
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
});
