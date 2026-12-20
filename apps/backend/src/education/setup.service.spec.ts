import { HttpException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { SetupService } from './setup.service';

jest.mock('./education-access', () => ({
    loadAssignmentScope: jest.fn().mockResolvedValue({
        scoped: false,
        employeeId: null,
        classTeacherSectionIds: [],
        offeringIds: [],
        sectionIds: [],
    }),
    assertOfficeWrite: jest.fn(),
}));

function codeOf(err: unknown): string | undefined {
    const res = (err as HttpException).getResponse?.();
    if (res && typeof res === 'object' && 'code' in res) return (res as { code: string }).code;
    return undefined;
}

const ctx: TenantContext = {
    tenantId: 'tenant-1',
    storeId: 'store-1',
    userId: 'user-1',
    userRole: 'OWNER',
    timezone: 'Asia/Dhaka',
};

describe('SetupService', () => {
    let service: SetupService;
    let db: any;

    beforeEach(async () => {
        db = {
            educationFeeHead: {
                findFirst: jest.fn(),
                create: jest.fn(),
                update: jest.fn(),
                delete: jest.fn(),
                findMany: jest.fn(),
            },
            educationGradeScale: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn() },
            $transaction: jest.fn(async (fn: any) => fn(db)),
        };
        const module: TestingModule = await Test.createTestingModule({
            providers: [SetupService, { provide: DatabaseService, useValue: db }],
        }).compile();
        service = module.get(SetupService);
    });

    it('cannot hard-delete a fee head that has a plan line or charge', async () => {
        db.educationFeeHead.findFirst.mockResolvedValue({
            id: 'head-1',
            tenant_id: 'tenant-1',
            _count: { planLines: 1, charges: 0 },
        });
        try {
            await service.deleteFeeHead(ctx, 'head-1');
        } catch (err) {
            expect(codeOf(err)).toBe('HEAD_IN_USE');
        }
        expect(db.educationFeeHead.delete).not.toHaveBeenCalled();
    });

    it('hard-deletes an unused fee head', async () => {
        db.educationFeeHead.findFirst.mockResolvedValue({
            id: 'head-1',
            tenant_id: 'tenant-1',
            _count: { planLines: 0, charges: 0 },
        });
        await service.deleteFeeHead(ctx, 'head-1');
        expect(db.educationFeeHead.delete).toHaveBeenCalledWith({ where: { id: 'head-1' } });
    });

    it('revives a deactivated head of the same name', async () => {
        db.educationFeeHead.findFirst.mockResolvedValue({
            id: 'head-1',
            name: 'Tuition Fee',
            is_active: false,
            deleted_at: new Date(),
            code: 'TUI',
            sort_order: 0,
        });
        db.educationFeeHead.update.mockResolvedValue({ id: 'head-1', is_active: true });
        await service.createFeeHead(ctx, { name: 'Tuition Fee' });
        expect(db.educationFeeHead.update).toHaveBeenCalled();
        expect(db.educationFeeHead.create).not.toHaveBeenCalled();
    });

    it('looks up fee heads with tenant_id', async () => {
        db.educationFeeHead.findFirst.mockResolvedValue({
            id: 'head-1',
            tenant_id: 'tenant-1',
            deleted_at: null,
        });
        db.educationFeeHead.update.mockResolvedValue({ id: 'head-1' });
        await service.updateFeeHead(ctx, 'head-1', { isActive: false });
        expect(db.educationFeeHead.findFirst).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({ id: 'head-1', tenant_id: 'tenant-1' }),
        }));
    });
});
