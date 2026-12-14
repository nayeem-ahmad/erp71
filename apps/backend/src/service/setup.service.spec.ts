import { Test, TestingModule } from '@nestjs/testing';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { SetupService } from './setup.service';

const TENANT = 'tenant-1';
const ctx: TenantContext = {
    tenantId: TENANT,
    storeId: 'store-sc',
    userId: 'user-1',
    userRole: 'OWNER',
    timezone: 'Asia/Dhaka',
    employeeId: 'emp-1',
};

describe('SetupService', () => {
    let service: SetupService;
    let db: any;

    beforeEach(async () => {
        jest.clearAllMocks();
        db = {
            customerObject: { findFirst: jest.fn(), create: jest.fn() },
            customer: { findFirst: jest.fn() },
            product: { findFirst: jest.fn() },
            serviceChargeRate: {
                findFirst: jest.fn(),
                create: jest.fn(),
                update: jest.fn(),
                findMany: jest.fn(),
            },
            serviceSymptom: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
            warehouse: { findFirst: jest.fn(), create: jest.fn() },
            employee: { findFirst: jest.fn() },
            $transaction: jest.fn(async (fn: any) => fn(db)),
        };
        const module: TestingModule = await Test.createTestingModule({
            providers: [
                SetupService,
                { provide: DatabaseService, useValue: db },
            ],
        }).compile();
        service = module.get(SetupService);
    });

    it('skips an object import row whose serial already exists', async () => {
        db.customerObject.findFirst.mockResolvedValue({ id: 'obj-1' });
        const result = await service.importObjects(ctx, [
            { serial: 'SN-1', phone: '01700000000', sku: 'PCB' },
        ]);
        expect(result.created).toBe(0);
        expect(result.skipped[0].code).toBe('DUPLICATE_SERIAL');
        expect(db.customerObject.create).not.toHaveBeenCalled();
    });

    it('skips an object import row whose phone is unknown', async () => {
        db.customerObject.findFirst.mockResolvedValue(null);
        db.customer.findFirst.mockResolvedValue(null);
        db.product.findFirst.mockResolvedValue({ id: 'prod-1', sku: 'PCB' });
        const result = await service.importObjects(ctx, [
            { serial: 'SN-2', phone: '01999999999', sku: 'PCB' },
        ]);
        expect(result.created).toBe(0);
        expect(result.skipped[0].code).toBe('CUSTOMER_NOT_FOUND');
    });

    it('skips an object import row whose sku is unknown', async () => {
        db.customerObject.findFirst.mockResolvedValue(null);
        db.customer.findFirst.mockResolvedValue({ id: 'cust-1', phone: '01700000000' });
        db.product.findFirst.mockResolvedValue(null);
        const result = await service.importObjects(ctx, [
            { serial: 'SN-3', phone: '01700000000', sku: 'NOPE' },
        ]);
        expect(result.created).toBe(0);
        expect(result.skipped[0].code).toBe('PRODUCT_NOT_FOUND');
    });

    it('upserts a charge rate so each kind stays unique', async () => {
        db.serviceChargeRate.findFirst.mockResolvedValue({ id: 'rate-visit', kind: 'VISIT', amount: 100 });
        db.serviceChargeRate.update.mockResolvedValue({ id: 'rate-visit', kind: 'VISIT', amount: 150 });
        const result = await service.upsertChargeRate(ctx, 'VISIT', 150);
        expect(db.serviceChargeRate.create).not.toHaveBeenCalled();
        expect(db.serviceChargeRate.update).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: 'rate-visit' },
            data: expect.objectContaining({ amount: 150, is_active: true }),
        }));
        expect(result.amount).toBe(150);
    });
});
