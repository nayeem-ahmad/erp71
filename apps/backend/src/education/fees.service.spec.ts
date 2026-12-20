import { HttpException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { FeesService } from './fees.service';
import * as credit from '../customers/customer-credit.utils';

const autoPostFromRules = jest.fn().mockResolvedValue({ postingStatus: 'posted', voucherId: 'v-1' });
const voidAutoPostedVoucher = jest.fn().mockResolvedValue(undefined);
const issueDocumentNumber = jest.fn().mockResolvedValue('FCH-00001');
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
    allocateTenders: (tenders: unknown, amount: number) => allocateTenders(tenders as any, amount),
}));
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

const TENANT = 'tenant-1';
const ctx: TenantContext = {
    tenantId: TENANT,
    storeId: 'campus-a',
    userId: 'user-1',
    userRole: 'OWNER',
    timezone: 'Asia/Dhaka',
};

describe('FeesService', () => {
    let service: FeesService;
    let db: any;
    let creditSpy: jest.SpyInstance;

    beforeEach(async () => {
        jest.clearAllMocks();
        creditSpy = jest.spyOn(credit, 'assertCustomerCreditForSale');
        resolveTenders.mockResolvedValue([
            { paymentMethodId: 'pm-cash', paymentMethod: 'Cash', amount: 100, accountId: 'acct-cash', mode: 'cash' },
        ]);
        db = {
            $transaction: jest.fn(async (fn: any) => fn(db)),
            educationEnrollment: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn() },
            educationFeePlan: { findFirst: jest.fn().mockResolvedValue(null) },
            educationFeeCharge: {
                findMany: jest.fn().mockResolvedValue([]),
                findFirst: jest.fn(),
                create: jest.fn(async ({ data }: any) => ({ id: 'chg-1', status: 'SCHEDULED', ...data })),
                update: jest.fn(async ({ data, where }: any) => ({ id: where?.id ?? 'chg-1', ...data })),
                updateMany: jest.fn(),
            },
            educationFeeReceipt: {
                create: jest.fn(async ({ data }: any) => ({
                    id: 'rcpt-1',
                    receipt_number: 'FRC-1',
                    ...data,
                    lines: data.lines?.create ?? [],
                    tenders: data.tenders?.create ?? [],
                })),
            },
            customer: {
                findFirst: jest.fn().mockResolvedValue({
                    id: 'cust-1',
                    due_balance: 0,
                    name: 'Rahim',
                    store_id: 'campus-a',
                }),
                update: jest.fn(),
            },
            customerCreditTransaction: { create: jest.fn().mockResolvedValue({ id: 'cct-1' }) },
            educationFeeHead: { findFirst: jest.fn().mockResolvedValue({ id: 'head-1' }) },
        };
        const module: TestingModule = await Test.createTestingModule({
            providers: [FeesService, { provide: DatabaseService, useValue: db }],
        }).compile();
        service = module.get(FeesService);
    });

    afterEach(() => creditSpy.mockRestore());

    it('issues a charge with education_invoice credit and raises due', async () => {
        db.educationEnrollment.findMany.mockResolvedValue([]);
        db.educationFeeCharge.findMany.mockResolvedValue([
            {
                id: 'chg-1',
                status: 'SCHEDULED',
                amount: 500,
                customer_id: 'cust-1',
                store_id: 'campus-a',
                charge_number: 'FCH-1',
            },
        ]);
        await service.issue(ctx, {});
        expect(db.customer.update).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ due_balance: { increment: 500 } }),
        }));
        expect(db.customerCreditTransaction.create).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ type: 'EDUCATION_INVOICE', amount: 500 }),
        }));
        expect(autoPostFromRules).toHaveBeenCalledWith(expect.objectContaining({
            eventType: 'education_invoice',
            conditionKey: 'payment_mode',
            conditionValue: 'credit',
            sourceModule: 'education',
            sourceType: 'education_fee_charge',
            amount: 500,
            partyType: 'CUSTOMER',
        }));
        expect(credit.assertCustomerCreditForSale).not.toHaveBeenCalled();
    });

    it('collects with customer_payment and lowers due', async () => {
        db.educationFeeCharge.findMany.mockResolvedValue([
            {
                id: 'chg-1',
                amount: 500,
                due_on: new Date('2026-04-01'),
                charge_number: 'FCH-1',
                status: 'ISSUED',
                receiptLines: [],
            },
        ]);
        await service.collect(ctx, {
            customerId: 'cust-1',
            storeId: 'campus-a',
            tenders: [{ paymentMethodId: 'pm-cash', amount: 200 }],
        });
        expect(db.customer.update).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ due_balance: { increment: -200 } }),
        }));
        expect(autoPostFromRules).toHaveBeenCalledWith(expect.objectContaining({
            eventType: 'customer_payment',
            conditionKey: 'payment_direction',
            conditionValue: 'receive',
            sourceModule: 'education',
        }));
        expect(db.educationFeeCharge.update).toHaveBeenCalledWith(expect.objectContaining({
            data: { status: 'PART_PAID' },
        }));
    });

    it('FIFO-allocates across sibling charges and honours a ticked subset', async () => {
        db.educationFeeCharge.findMany.mockResolvedValue([
            {
                id: 'c-b',
                amount: 300,
                due_on: new Date('2026-05-01'),
                charge_number: 'FCH-2',
                status: 'ISSUED',
                receiptLines: [],
            },
            {
                id: 'c-a',
                amount: 100,
                due_on: new Date('2026-04-01'),
                charge_number: 'FCH-1',
                status: 'ISSUED',
                receiptLines: [],
            },
        ]);
        await service.collect(ctx, {
            customerId: 'cust-1',
            storeId: 'campus-a',
            tenders: [{ paymentMethodId: 'pm-cash', amount: 150 }],
        });
        const lines = db.educationFeeReceipt.create.mock.calls[0][0].data.lines.create;
        expect(lines).toEqual([
            { charge_id: 'c-a', amount: 100 },
            { charge_id: 'c-b', amount: 50 },
        ]);

        db.educationFeeReceipt.create.mockClear();
        await service.collect(ctx, {
            customerId: 'cust-1',
            storeId: 'campus-a',
            tenders: [{ paymentMethodId: 'pm-cash', amount: 100 }],
            chargeIds: ['c-b'],
        });
        expect(db.educationFeeReceipt.create.mock.calls[0][0].data.lines.create).toEqual([
            { charge_id: 'c-b', amount: 100 },
        ]);
    });

    it('creates MONTHLY keys from enrolled_on and upserts the plan on issue', async () => {
        const enrollment = {
            id: 'enr-1',
            student_id: 'stu-1',
            academic_year_id: 'year-1',
            enrolled_on: new Date('2026-04-10'),
            section: { store_id: 'campus-a', class_id: 'class-7' },
            student: { id: 'stu-1', guardian_customer_id: 'cust-1' },
            academicYear: { id: 'year-1', ends_on: new Date('2026-06-30') },
        };
        db.educationEnrollment.findMany.mockResolvedValue([enrollment]);
        db.educationFeePlan.findFirst
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce({
                id: 'plan-1',
                lines: [{
                    head_id: 'head-tui',
                    amount: 1000,
                    recurrence: 'MONTHLY',
                    due_day: 10,
                }],
            });
        db.educationFeeCharge.findFirst.mockResolvedValue(null);
        db.educationFeeCharge.findMany.mockResolvedValue([]);

        await service.issue(ctx, { sectionId: 'sec-1' });

        const keys = db.educationFeeCharge.create.mock.calls.map((c: any) => c[0].data.period_key);
        expect(keys).toEqual(['2026-04', '2026-05', '2026-06']);
        expect(keys).not.toContain('2026-03');
        expect(db.educationFeePlan.findFirst).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({ tenant_id: TENANT }),
        }));
    });

    it('VOIDs SCHEDULED charges on leave', async () => {
        await service.voidScheduledForEnrollment(db, ctx, 'enr-1');
        expect(db.educationFeeCharge.updateMany).toHaveBeenCalledWith({
            where: { tenant_id: TENANT, enrollment_id: 'enr-1', status: 'SCHEDULED' },
            data: { status: 'VOID' },
        });
    });

    it('scopes charge lookups with tenant_id', async () => {
        db.educationFeeCharge.findFirst.mockResolvedValue(null);
        try {
            await service.waive(ctx, 'missing');
        } catch (err) {
            expect(codeOf(err)).toBe('CHARGE_NOT_FOUND');
        }
        expect(db.educationFeeCharge.findFirst).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({ id: 'missing', tenant_id: TENANT }),
        }));
    });
});
