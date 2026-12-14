import { BadRequestException, HttpException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { SparesService } from './spares.service';

const applyInventoryMovement = jest.fn().mockResolvedValue(0);
const resolveProductCosts = jest.fn();
const assertWarehouseBelongsToTenant = jest.fn();

jest.mock('../database/inventory.utils', () => ({
    applyInventoryMovement: (...args: unknown[]) => applyInventoryMovement(...args),
    assertWarehouseBelongsToTenant: (...args: unknown[]) => assertWarehouseBelongsToTenant(...args),
}));
jest.mock('../database/product-cost.utils', () => ({
    resolveProductCosts: (...args: unknown[]) => resolveProductCosts(...args),
    costBehaviourFor: jest.fn((type: string) => (type === 'SERVICE_ISSUE_RETURN' ? 'REVALUE' : 'QUANTITY_ONLY')),
}));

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
    userId: 'user-tech',
    userRole: 'CASHIER',
    timezone: 'Asia/Dhaka',
    employeeId: 'emp-tech',
};

describe('SparesService', () => {
    let service: SparesService;
    let db: any;
    let tx: any;

    beforeEach(async () => {
        jest.clearAllMocks();
        resolveProductCosts.mockResolvedValue(new Map([['prod-pcb', 120]]));
        assertWarehouseBelongsToTenant.mockResolvedValue({
            id: 'wh-bag',
            tenant_id: TENANT,
            store_id: 'store-sc',
            location_kind: 'TECHNICIAN_BAG',
            employee_id: 'emp-tech',
            is_active: true,
        });
        tx = {
            serviceWorkOrder: {
                findFirst: jest.fn(),
                update: jest.fn().mockResolvedValue({}),
            },
            serviceSpareIssue: {
                create: jest.fn(async ({ data }: any) => ({
                    id: 'iss-1',
                    warehouse_id: data.warehouse_id,
                    lines: data.lines.create,
                })),
                findFirst: jest.fn(),
                update: jest.fn(),
            },
            serviceSpareIssueLine: { create: jest.fn() },
            serviceBill: { findFirst: jest.fn().mockResolvedValue(null) },
            warehouse: { findFirst: jest.fn() },
            userStorePermission: {
                findFirst: jest.fn().mockImplementation(async ({ where }: { where: { permission: string } }) => {
                    if (where.permission === 'ISSUE_SERVICE_SPARE' || where.permission === 'SERVICE_TECH') {
                        return { id: 'g' };
                    }
                    return null;
                }),
            },
        };
        db = {
            $transaction: jest.fn(async (fn: any) => fn(tx)),
            serviceWorkOrder: tx.serviceWorkOrder,
            serviceSpareIssue: tx.serviceSpareIssue,
            userStorePermission: tx.userStorePermission,
        };

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                SparesService,
                { provide: DatabaseService, useValue: db },
            ],
        }).compile();
        service = module.get(SparesService);
    });

    function stubDiagnosedWo(overrides: Record<string, unknown> = {}) {
        const wo = {
            id: 'wo-1',
            tenant_id: TENANT,
            store_id: 'store-sc',
            status: 'IN_PROGRESS',
            diagnosed_at: new Date(),
            warranty_mode: 'NON_WARRANTY',
            technician_employee_id: 'emp-tech',
            spares_seq: 0,
            ...overrides,
        };
        tx.serviceWorkOrder.findFirst.mockResolvedValue(wo);
        return wo;
    }

    it('issues a spare from the technician bag and decrements stock', async () => {
        stubDiagnosedWo();
        await service.issue(ctx, 'wo-1', {
            warehouseId: 'wh-bag',
            lines: [{ productId: 'prod-pcb', quantity: 1 }],
        });
        expect(applyInventoryMovement).toHaveBeenCalledWith(tx, expect.objectContaining({
            tenantId: TENANT,
            productId: 'prod-pcb',
            warehouseId: 'wh-bag',
            quantityDelta: -1,
            movementType: 'SERVICE_ISSUE',
            referenceType: 'SERVICE_WO',
            referenceId: 'wo-1',
        }));
        expect(tx.serviceSpareIssue.create).toHaveBeenCalled();
    });

    it('refuses another technician bag with NOT_BAG_OWNER', async () => {
        stubDiagnosedWo();
        assertWarehouseBelongsToTenant.mockResolvedValue({
            id: 'wh-other',
            tenant_id: TENANT,
            location_kind: 'TECHNICIAN_BAG',
            employee_id: 'emp-other',
            is_active: true,
        });
        const err = await service.issue(ctx, 'wo-1', {
            warehouseId: 'wh-other',
            lines: [{ productId: 'prod-pcb', quantity: 1 }],
        }).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(BadRequestException);
        expect(codeOf(err)).toBe('NOT_BAG_OWNER');
        expect(applyInventoryMovement).not.toHaveBeenCalled();
    });

    it('returns a spare at the snapshotted unit cost with SERVICE_ISSUE_RETURN', async () => {
        stubDiagnosedWo();
        tx.serviceSpareIssue.findFirst.mockResolvedValue({
            id: 'iss-1',
            tenant_id: TENANT,
            work_order_id: 'wo-1',
            warehouse_id: 'wh-bag',
            lines: [
                { id: 'ln-1', product_id: 'prod-pcb', quantity: 1, unit_cost: 120, role: 'CONSUMED' },
            ],
        });
        await service.returnIssue(ctx, 'wo-1', 'iss-1', {
            lines: [{ productId: 'prod-pcb', quantity: 1 }],
        });
        expect(applyInventoryMovement).toHaveBeenCalledWith(tx, expect.objectContaining({
            movementType: 'SERVICE_ISSUE_RETURN',
            quantityDelta: 1,
            unitCost: 120,
            referenceType: 'SERVICE_WO',
            referenceId: 'wo-1',
        }));
    });

    it('refuses the first spare before diagnosis', async () => {
        stubDiagnosedWo({ diagnosed_at: null, warranty_mode: null });
        const err = await service.issue(ctx, 'wo-1', {
            warehouseId: 'wh-bag',
            lines: [{ productId: 'prod-pcb', quantity: 1 }],
        }).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(BadRequestException);
        expect(codeOf(err)).toBe('DIAGNOSIS_REQUIRED');
        expect(applyInventoryMovement).not.toHaveBeenCalled();
    });

    it('refuses a spare issue after the bill is CONFIRMED', async () => {
        stubDiagnosedWo();
        tx.serviceBill.findFirst.mockResolvedValue({ id: 'bill-1', status: 'CONFIRMED' });
        const err = await service.issue(ctx, 'wo-1', {
            warehouseId: 'wh-bag',
            lines: [{ productId: 'prod-pcb', quantity: 1 }],
        }).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(BadRequestException);
        expect(codeOf(err)).toBe('BILL_ALREADY_CONFIRMED');
        expect(applyInventoryMovement).not.toHaveBeenCalled();
    });

    it('maps short stock to STOCK_INSUFFICIENT', async () => {
        stubDiagnosedWo();
        applyInventoryMovement.mockRejectedValueOnce(
            new BadRequestException('Insufficient stock for product "PCB"'),
        );
        const err = await service.issue(ctx, 'wo-1', {
            warehouseId: 'wh-bag',
            lines: [{ productId: 'prod-pcb', quantity: 1 }],
        }).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(BadRequestException);
        expect(codeOf(err)).toBe('STOCK_INSUFFICIENT');
    });
});
