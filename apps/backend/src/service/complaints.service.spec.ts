import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, HttpException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { issueDocumentNumber } from '../database/document-number.utils';
import { ComplaintsService } from './complaints.service';
import { WorkOrdersService } from './work-orders.service';

jest.mock('../database/document-number.utils', () => ({
    ...jest.requireActual('../database/document-number.utils'),
    issueDocumentNumber: jest.fn(async (_tx: unknown, params: { docType: string }) => {
        if (params.docType === 'SERVICE_COMPLAINT') return 'CMP-00001';
        if (params.docType === 'SERVICE_WORK_ORDER') return 'WO-00001';
        if (params.docType === 'CUSTOMER_OBJECT') return 'CO-00001';
        return 'X-00001';
    }),
}));

function codeOf(err: unknown): string | undefined {
    const res = (err as HttpException).getResponse?.();
    if (res && typeof res === 'object' && 'code' in res) {
        return (res as { code: string }).code;
    }
    return undefined;
}

const TENANT = 'tenant-1';
const OTHER_TENANT = 'tenant-other';

const ctx: TenantContext = {
    tenantId: TENANT,
    storeId: 'store-sales',
    userId: 'user-1',
    userRole: 'CASHIER',
    timezone: 'Asia/Dhaka',
    employeeId: 'emp-clerk',
};

const createBody = {
    storeId: 'store-sales',
    concernStoreId: 'store-sc',
    channel: 'PHONE' as const,
    customerId: 'cust-1',
    serialNumber: 'SN-100',
    productId: 'prod-1',
};

describe('ComplaintsService', () => {
    let service: ComplaintsService;
    let workOrders: WorkOrdersService;
    let db: any;
    let tx: any;

    beforeEach(async () => {
        jest.clearAllMocks();

        tx = {
            store: { findFirst: jest.fn() },
            customer: { findFirst: jest.fn() },
            product: { findFirst: jest.fn() },
            customerObject: {
                findFirst: jest.fn(),
                create: jest.fn(),
                update: jest.fn(),
            },
            productSerial: { findFirst: jest.fn() },
            serviceWorkOrder: {
                findFirst: jest.fn(),
                findMany: jest.fn(),
                create: jest.fn(),
                update: jest.fn(),
                count: jest.fn(),
            },
            serviceComplaint: {
                findFirst: jest.fn(),
                findMany: jest.fn(),
                create: jest.fn(),
                count: jest.fn(),
            },
            serviceSpareIssue: { count: jest.fn() },
            employee: { findFirst: jest.fn() },
            userStorePermission: { findFirst: jest.fn() },
            userTenant: { findFirst: jest.fn() },
        };

        db = {
            $transaction: jest.fn().mockImplementation((callback: (t: typeof tx) => unknown) => callback(tx)),
            store: tx.store,
            customer: tx.customer,
            product: tx.product,
            customerObject: tx.customerObject,
            productSerial: tx.productSerial,
            serviceWorkOrder: tx.serviceWorkOrder,
            serviceComplaint: tx.serviceComplaint,
            employee: tx.employee,
            userStorePermission: tx.userStorePermission,
        };

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                ComplaintsService,
                WorkOrdersService,
                { provide: DatabaseService, useValue: db },
            ],
        }).compile();

        service = module.get(ComplaintsService);
        workOrders = module.get(WorkOrdersService);
    });

    function stubHappyLookups(opts?: { existingObject?: Record<string, unknown> | null; openJob?: Record<string, unknown> | null }) {
        tx.store.findFirst.mockImplementation(async ({ where }: { where: { id: string } }) => {
            if (where.id === 'store-sales') {
                return { id: 'store-sales', tenant_id: TENANT, service_kind: 'SALES', name: 'Till' };
            }
            if (where.id === 'store-sc') {
                return { id: 'store-sc', tenant_id: TENANT, service_kind: 'SERVICE_CENTER', name: 'SC' };
            }
            return null;
        });
        tx.customer.findFirst.mockResolvedValue({ id: 'cust-1', tenant_id: TENANT });
        tx.product.findFirst.mockResolvedValue({ id: 'prod-1', tenant_id: TENANT });
        tx.customerObject.findFirst.mockResolvedValue(opts?.existingObject ?? null);
        tx.serviceWorkOrder.findFirst.mockResolvedValue(opts?.openJob ?? null);
        tx.productSerial.findFirst.mockResolvedValue(null);
        tx.customerObject.create.mockResolvedValue({
            id: 'obj-new',
            tenant_id: TENANT,
            serial_number: 'SN-100',
            object_number: 'CO-00001',
        });
        tx.serviceComplaint.create.mockResolvedValue({
            id: 'cmp-1',
            complaint_number: 'CMP-00001',
            status: 'LINKED',
            tenant_id: TENANT,
        });
        tx.serviceWorkOrder.create.mockResolvedValue({
            id: 'wo-1',
            work_order_number: 'WO-00001',
            status: 'OPEN',
            tenant_id: TENANT,
        });
    }

    it('reuses an existing customer object by serial instead of creating a second one', async () => {
        stubHappyLookups({
            existingObject: {
                id: 'obj-existing',
                tenant_id: TENANT,
                serial_number: 'SN-100',
                object_number: 'CO-00009',
                customer_id: 'cust-1',
                product_id: 'prod-1',
            },
        });

        const result = await service.create(ctx, createBody);

        expect(tx.customerObject.create).not.toHaveBeenCalled();
        expect(tx.serviceComplaint.create).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                tenant_id: TENANT,
                customer_object_id: 'obj-existing',
                status: 'LINKED',
            }),
        }));
        expect(tx.serviceWorkOrder.create).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                tenant_id: TENANT,
                customer_object_id: 'obj-existing',
                store_id: 'store-sc',
                status: 'OPEN',
            }),
        }));
        expect(issueDocumentNumber).toHaveBeenCalledWith(tx, expect.objectContaining({
            tenantId: TENANT,
            docType: 'SERVICE_COMPLAINT',
        }));
        expect(issueDocumentNumber).toHaveBeenCalledWith(tx, expect.objectContaining({
            tenantId: TENANT,
            docType: 'SERVICE_WORK_ORDER',
        }));
        expect((issueDocumentNumber as jest.Mock).mock.calls.every(
            (call) => call[1].docType !== 'CUSTOMER_OBJECT',
        )).toBe(true);
        expect(result.workOrder.id).toBe('wo-1');
    });

    it('returns OBJECT_HAS_OPEN_JOB when the serial already has an in-flight work order', async () => {
        stubHappyLookups({
            existingObject: {
                id: 'obj-existing',
                tenant_id: TENANT,
                serial_number: 'SN-100',
            },
            openJob: { id: 'wo-open', status: 'ASSIGNED', customer_object_id: 'obj-existing' },
        });

        const err = await service.create(ctx, createBody).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(ConflictException);
        expect(codeOf(err)).toBe('OBJECT_HAS_OPEN_JOB');
        expect((err as ConflictException).getResponse()).toMatchObject({ workOrderId: 'wo-open' });
        expect(tx.serviceComplaint.create).not.toHaveBeenCalled();
    });

    it('maps a unique-violation on work-order create to OBJECT_HAS_OPEN_JOB', async () => {
        stubHappyLookups({
            existingObject: {
                id: 'obj-existing',
                tenant_id: TENANT,
                serial_number: 'SN-100',
            },
        });
        tx.serviceWorkOrder.create.mockRejectedValue(
            Object.assign(new Error('unique'), {
                code: 'P2002',
                meta: { target: ['tenant_id', 'customer_object_id'] },
            }),
        );
        const err = await service.create(ctx, createBody).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(ConflictException);
        expect(codeOf(err)).toBe('OBJECT_HAS_OPEN_JOB');
    });

    it('returns CONCERN_SC_REQUIRED when a sales-only till omits concernStoreId', async () => {
        tx.store.findFirst.mockResolvedValue({
            id: 'store-sales',
            tenant_id: TENANT,
            service_kind: 'SALES',
            name: 'Till',
        });

        const err = await service.create(ctx, {
            ...createBody,
            concernStoreId: undefined,
        }).catch((e: unknown) => e);

        expect(err).toBeInstanceOf(BadRequestException);
        expect(codeOf(err)).toBe('CONCERN_SC_REQUIRED');
        expect(tx.serviceComplaint.create).not.toHaveBeenCalled();
    });

    it('scopes every findFirst to the caller tenant', async () => {
        stubHappyLookups();
        await service.create(ctx, createBody);

        const findFirstMocks = [
            tx.store.findFirst,
            tx.customer.findFirst,
            tx.product.findFirst,
            tx.customerObject.findFirst,
            tx.productSerial.findFirst,
            tx.serviceWorkOrder.findFirst,
        ];
        for (const mockFn of findFirstMocks) {
            expect(mockFn).toHaveBeenCalled();
            for (const [args] of mockFn.mock.calls) {
                expect(args.where).toEqual(expect.objectContaining({ tenant_id: TENANT }));
                expect(args.where.tenant_id).not.toBe(OTHER_TENANT);
            }
        }
    });

    it('refuses assign when the technician has no login', async () => {
        tx.serviceWorkOrder.findFirst.mockResolvedValue({
            id: 'wo-1',
            tenant_id: TENANT,
            store_id: 'store-sc',
            status: 'OPEN',
            customer_object_id: 'obj-1',
        });
        tx.employee.findFirst.mockResolvedValue({
            id: 'emp-tech',
            tenant_id: TENANT,
            status: 'ACTIVE',
            user_id: null,
            name: 'No Login',
            phone: '01700000000',
        });

        const ownerCtx: TenantContext = { ...ctx, userRole: 'OWNER' };
        const err = await workOrders.assign(ownerCtx, 'wo-1', { technicianEmployeeId: 'emp-tech' }).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(BadRequestException);
        expect(codeOf(err)).toBe('TECH_HAS_NO_LOGIN');
        expect(tx.serviceWorkOrder.update).not.toHaveBeenCalled();
    });
});
