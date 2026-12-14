import { BadRequestException, HttpException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { BillsService } from './bills.service';

const autoPostFromRules = jest.fn().mockResolvedValue({ postingStatus: 'posted', voucherId: 'v-1' });
const voidAutoPostedVoucher = jest.fn().mockResolvedValue(undefined);
const issueDocumentNumber = jest.fn().mockResolvedValue('SB-00001');
const nextCustomerCreditNumber = jest.fn().mockResolvedValue('CPY-00001');
const resolveTenders = jest.fn();
const allocateTenders = jest.fn((tenders: Array<{ amount: number }>, amount: number) => ({
    lines: tenders.map((t) => ({ ...t, amount })),
    rest: [],
}));

jest.mock('../accounting/posting.utils', () => ({
    autoPostFromRules: (...args: unknown[]) => autoPostFromRules(...args),
    voidAutoPostedVoucher: (...args: unknown[]) => voidAutoPostedVoucher(...args),
}));
jest.mock('../database/document-number.utils', () => ({
    issueDocumentNumber: (...args: unknown[]) => issueDocumentNumber(...args),
}));
jest.mock('../customers/customer-payment-number.util', () => ({
    nextCustomerCreditNumber: (...args: unknown[]) => nextCustomerCreditNumber(...args),
}));
jest.mock('../accounting/payment-account.util', () => ({
    resolveTenders: (...args: unknown[]) => resolveTenders(...args),
    allocateTenders: (...args: unknown[]) => allocateTenders(...args),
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
    userId: 'user-sc',
    userRole: 'CASHIER',
    timezone: 'Asia/Dhaka',
    employeeId: 'emp-sc',
};

describe('BillsService', () => {
    let service: BillsService;
    let db: any;
    let tx: any;

    beforeEach(async () => {
        jest.clearAllMocks();
        resolveTenders.mockResolvedValue([
            { paymentMethodId: 'pm-cash', paymentMethod: 'Cash', amount: 700, accountId: 'acct-cash', mode: 'cash' },
        ]);
        tx = {
            serviceWorkOrder: { findFirst: jest.fn(), update: jest.fn() },
            serviceBill: {
                findFirst: jest.fn().mockResolvedValue(null),
                create: jest.fn(async ({ data }: any) => ({
                    id: 'bill-1',
                    ...data,
                    lines: data.lines?.create ?? [],
                })),
                update: jest.fn(async ({ data }: any) => ({ id: 'bill-1', ...data })),
            },
            serviceBillLine: {
                deleteMany: jest.fn(),
                createMany: jest.fn(),
                findFirst: jest.fn().mockResolvedValue(null),
                findMany: jest.fn().mockResolvedValue([]),
                create: jest.fn(async ({ data }: any) => ({ id: 'ln-adj', ...data })),
                update: jest.fn(async ({ data }: any) => ({ id: 'ln-adj', ...data })),
            },
            serviceChargeRate: {
                findMany: jest.fn().mockResolvedValue([
                    { kind: 'VISIT', amount: 100, is_active: true },
                    { kind: 'LABOUR_HOME', amount: 200, is_active: true },
                ]),
            },
            serviceSpareIssue: { findMany: jest.fn() },
            customer: {
                findFirst: jest.fn().mockResolvedValue({
                    id: 'cust-1',
                    due_balance: 0,
                    credit_limit: 100000,
                    store_id: 'store-sc',
                    name: 'Rahim',
                    customer_group_id: null,
                }),
                update: jest.fn(),
            },
            customerGroup: { findFirst: jest.fn() },
            priceListItem: { findMany: jest.fn().mockResolvedValue([]) },
            product: { findMany: jest.fn().mockResolvedValue([]) },
            customerCreditTransaction: { create: jest.fn().mockResolvedValue({ id: 'cct-1' }) },
            userStorePermission: {
                findFirst: jest.fn().mockImplementation(async ({ where }: { where: { permission: string } }) => {
                    if (where.permission === 'MANAGE_SERVICE_BILL') return { id: 'g' };
                    return null;
                }),
            },
        };
        db = {
            $transaction: jest.fn(async (fn: any) => fn(tx)),
            serviceBill: tx.serviceBill,
            serviceWorkOrder: tx.serviceWorkOrder,
            userStorePermission: tx.userStorePermission,
        };

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                BillsService,
                { provide: DatabaseService, useValue: db },
            ],
        }).compile();
        service = module.get(BillsService);
    });

    function stubWo(overrides: Record<string, unknown> = {}) {
        const wo = {
            id: 'wo-1',
            tenant_id: TENANT,
            store_id: 'store-sc',
            status: 'IN_PROGRESS',
            warranty_mode: 'NON_WARRANTY',
            diagnosed_at: new Date(),
            spares_seq: 0,
            customer_object_id: 'obj-1',
            customerObject: {
                customer_id: 'cust-1',
                customer: {
                    id: 'cust-1',
                    due_balance: 0,
                    credit_limit: 100000,
                    store_id: 'store-sc',
                    name: 'Rahim',
                    customer_group_id: null,
                },
            },
            spareIssues: [{
                lines: [
                    { product_id: 'prod-pcb', quantity: 1, role: 'CONSUMED', product: { id: 'prod-pcb', name: 'PCB', price: 400 } },
                ],
            }],
            ...overrides,
        };
        tx.serviceWorkOrder.findFirst.mockResolvedValue(wo);
        return wo;
    }

    it('warranty estimate auto-confirms total 0 and does not post or bump due', async () => {
        stubWo({ warranty_mode: 'WARRANTY', spareIssues: [] });
        const bill = await service.estimate(ctx, 'wo-1');
        expect(Number(bill.total)).toBe(0);
        expect(bill.status).toBe('CONFIRMED');
        expect(autoPostFromRules).not.toHaveBeenCalled();
        expect(tx.customer.update).not.toHaveBeenCalled();
        expect(tx.customerCreditTransaction.create).not.toHaveBeenCalled();
    });

    it('non-warranty confirm raises due and posts a credit service_invoice', async () => {
        stubWo();
        tx.serviceBill.findFirst
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce({
                id: 'bill-1',
                tenant_id: TENANT,
                work_order_id: 'wo-1',
                store_id: 'store-sc',
                status: 'ESTIMATED',
                total: 700,
                paid: 0,
                estimated_at: new Date(),
                spares_seq_at_estimate: 0,
            });
        await service.estimate(ctx, 'wo-1');
        const confirmed = await service.confirm(ctx, 'wo-1');
        expect(tx.customer.update).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: 'cust-1' },
            data: expect.objectContaining({ due_balance: { increment: 700 } }),
        }));
        expect(tx.customerCreditTransaction.create).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                type: 'SERVICE_INVOICE',
                amount: 700,
                reference_type: 'SERVICE_BILL',
                reference_id: 'bill-1',
            }),
        }));
        expect(autoPostFromRules).toHaveBeenCalledWith(expect.objectContaining({
            eventType: 'service_invoice',
            conditionKey: 'payment_mode',
            conditionValue: 'credit',
            amount: 700,
            partyType: 'CUSTOMER',
            partyId: 'cust-1',
        }));
        expect(confirmed.status).toBe('CONFIRMED');
    });

    it('collect lowers due and marks COLLECTED when paid covers total', async () => {
        stubWo();
        tx.serviceBill.findFirst.mockResolvedValue({
            id: 'bill-1',
            tenant_id: TENANT,
            work_order_id: 'wo-1',
            store_id: 'store-sc',
            status: 'CONFIRMED',
            total: 700,
            paid: 0,
            bill_number: 'SB-00001',
        });
        tx.customer.findFirst.mockResolvedValue({
            id: 'cust-1',
            due_balance: 700,
            credit_limit: 100000,
            store_id: 'store-sc',
            name: 'Rahim',
        });
        const collected = await service.collect(ctx, 'wo-1', {
            tenders: [{ paymentMethodId: 'pm-cash', amount: 700 }],
        });
        expect(tx.customer.update).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ due_balance: { increment: -700 } }),
        }));
        expect(autoPostFromRules).toHaveBeenCalledWith(expect.objectContaining({
            eventType: 'customer_payment',
            conditionKey: 'payment_direction',
            conditionValue: 'receive',
        }));
        expect(collected.status).toBe('COLLECTED');
    });

    it('partial collect leaves the bill CONFIRMED', async () => {
        stubWo();
        resolveTenders.mockResolvedValue([
            { paymentMethodId: 'pm-cash', paymentMethod: 'Cash', amount: 200, accountId: 'acct-cash', mode: 'cash' },
        ]);
        tx.serviceBill.findFirst.mockResolvedValue({
            id: 'bill-1',
            tenant_id: TENANT,
            work_order_id: 'wo-1',
            store_id: 'store-sc',
            status: 'CONFIRMED',
            total: 700,
            paid: 0,
            bill_number: 'SB-00001',
        });
        tx.customer.findFirst.mockResolvedValue({
            id: 'cust-1',
            due_balance: 700,
            store_id: 'store-sc',
            name: 'Rahim',
        });
        const partial = await service.collect(ctx, 'wo-1', {
            tenders: [{ paymentMethodId: 'pm-cash', amount: 200 }],
        });
        expect(partial.status).toBe('CONFIRMED');
        expect(Number(partial.paid)).toBe(200);
    });

    it('VOID voids the voucher and reverses due', async () => {
        stubWo();
        tx.serviceBill.findFirst.mockResolvedValue({
            id: 'bill-1',
            tenant_id: TENANT,
            work_order_id: 'wo-1',
            store_id: 'store-sc',
            status: 'CONFIRMED',
            total: 700,
            paid: 0,
        });
        tx.customer.findFirst.mockResolvedValue({
            id: 'cust-1',
            due_balance: 700,
            store_id: 'store-sc',
            name: 'Rahim',
        });
        const voided = await service.voidBill(ctx, 'wo-1');
        expect(voidAutoPostedVoucher).toHaveBeenCalledWith(tx, TENANT, 'service_invoice', 'bill-1');
        expect(tx.customer.update).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ due_balance: { increment: -700 } }),
        }));
        expect(tx.customerCreditTransaction.create).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                type: 'SERVICE_INVOICE',
                amount: -700,
            }),
        }));
        expect(voided.status).toBe('VOID');
    });

    it('refuses VOID of a COLLECTED bill', async () => {
        stubWo();
        tx.serviceBill.findFirst.mockResolvedValue({
            id: 'bill-1',
            status: 'COLLECTED',
            total: 700,
            paid: 700,
            work_order_id: 'wo-1',
            store_id: 'store-sc',
        });
        const err = await service.voidBill(ctx, 'wo-1').catch((e: unknown) => e);
        expect(err).toBeInstanceOf(BadRequestException);
        expect(codeOf(err)).toBe('BILL_NOT_CONFIRMED');
        expect(voidAutoPostedVoucher).not.toHaveBeenCalled();
    });

    it('refuses confirm after a spare without re-estimate as BILL_STALE', async () => {
        stubWo({ spares_seq: 1 });
        tx.serviceBill.findFirst.mockResolvedValue({
            id: 'bill-1',
            tenant_id: TENANT,
            work_order_id: 'wo-1',
            store_id: 'store-sc',
            status: 'ESTIMATED',
            total: 700,
            paid: 0,
            estimated_at: new Date(),
            spares_seq_at_estimate: 0,
        });
        const err = await service.confirm(ctx, 'wo-1').catch((e: unknown) => e);
        expect(err).toBeInstanceOf(BadRequestException);
        expect(codeOf(err)).toBe('BILL_STALE');
        expect(autoPostFromRules).not.toHaveBeenCalled();
    });

    it('refuses VOID of a partly collected CONFIRMED bill', async () => {
        stubWo();
        tx.serviceBill.findFirst.mockResolvedValue({
            id: 'bill-1',
            status: 'CONFIRMED',
            total: 700,
            paid: 200,
            work_order_id: 'wo-1',
            store_id: 'store-sc',
        });
        const err = await service.voidBill(ctx, 'wo-1').catch((e: unknown) => e);
        expect(err).toBeInstanceOf(BadRequestException);
        expect(codeOf(err)).toBe('BILL_ALREADY_COLLECTED');
        expect(voidAutoPostedVoucher).not.toHaveBeenCalled();
    });

    it('adds one ADJUSTMENT line on an ESTIMATED bill and rebuilds the total', async () => {
        stubWo();
        tx.serviceBill.findFirst.mockResolvedValue({
            id: 'bill-1',
            status: 'ESTIMATED',
            total: 700,
            paid: 0,
            work_order_id: 'wo-1',
            store_id: 'store-sc',
        });
        tx.serviceBillLine.findMany.mockResolvedValue([
            { kind: 'SPARE', line_total: 400 },
            { kind: 'VISIT', line_total: 100 },
            { kind: 'LABOUR', line_total: 200 },
            { kind: 'ADJUSTMENT', line_total: -100 },
        ]);
        const bill = await service.adjust(ctx, 'wo-1', { amount: -100, description: 'Walk-in waiver' });
        expect(tx.serviceBillLine.create).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                bill_id: 'bill-1',
                kind: 'ADJUSTMENT',
                unit_price: -100,
                line_total: -100,
            }),
        }));
        expect(bill.total).toBe(600);
        expect(bill.status).toBe('ESTIMATED');
    });

    it('maps an over-limit confirm to CREDIT_LIMIT', async () => {
        stubWo();
        tx.customer.findFirst.mockResolvedValue({
            id: 'cust-1',
            due_balance: 0,
            credit_limit: 100,
            store_id: 'store-sc',
            name: 'Rahim',
        });
        tx.serviceBill.findFirst.mockResolvedValue({
            id: 'bill-1',
            tenant_id: TENANT,
            work_order_id: 'wo-1',
            store_id: 'store-sc',
            status: 'ESTIMATED',
            total: 700,
            paid: 0,
            spares_seq_at_estimate: 0,
        });
        const err = await service.confirm(ctx, 'wo-1').catch((e: unknown) => e);
        expect(err).toBeInstanceOf(BadRequestException);
        expect(codeOf(err)).toBe('CREDIT_LIMIT');
        expect(autoPostFromRules).not.toHaveBeenCalled();
    });
});
