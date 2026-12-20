import { Injectable, Optional } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { issueDocumentNumber } from '../database/document-number.utils';
import { paginatedFindMany } from '../common/list-pagination.util';
import { autoPostFromRules, voidAutoPostedVoucher } from '../accounting/posting.utils';
import { allocateTenders, resolveTenders } from '../accounting/payment-account.util';
import { customerLedgerDueDelta } from '../customers/customer-credit.utils';
import { nextCustomerCreditNumber } from '../customers/customer-payment-number.util';
import { roundMoney } from '../common/line-item-search';
import { SmsService } from '../sms/sms.service';
import { zonedDateString } from '../common/tenant-time.util';
import { assertOfficeWrite, loadAssignmentScope } from './education-access';
import { educationBadRequest, educationConflict, educationNotFound } from './education-errors';
import {
    allocateFifo,
    dateOnly,
    dueOnForMonth,
    MONEY_EPSILON,
    monthlyPeriodKeys,
    OPEN_CHARGE_STATUSES,
} from './education.util';
import { AdhocChargeDto, CollectFeesDto, IssueFeesDto, ListChargesQueryDto, ListReceiptsQueryDto } from './fees.dto';

const CHARGE_INCLUDE = {
    head: true,
    student: { select: { id: true, name: true, student_number: true } },
    enrollment: {
        select: {
            id: true,
            enrollment_number: true,
            section_id: true,
            roll_no: true,
            enrolled_on: true,
            section: { select: { id: true, name: true, store_id: true, class: { select: { id: true, name: true } } } },
        },
    },
    customer: { select: { id: true, name: true, phone: true } },
    receiptLines: { select: { amount: true } },
};

type DbClient = any;

@Injectable()
export class FeesService {
    constructor(
        private readonly db: DatabaseService,
        @Optional() private readonly sms?: SmsService,
    ) {}

    private async assertOffice(ctx: TenantContext, action: string) {
        assertOfficeWrite(await loadAssignmentScope(this.db, ctx), action);
    }

    async listCharges(ctx: TenantContext, query: ListChargesQueryDto, storeId?: string) {
        await this.assertOffice(ctx, 'list education fees');
        const where: Record<string, unknown> = { tenant_id: ctx.tenantId };
        if (query.status) where.status = query.status;
        if (query.month) where.period_key = query.month;
        if (storeId) where.store_id = storeId;
        if (query.studentId) where.student_id = query.studentId;
        if (query.sectionId) {
            where.enrollment = { section_id: query.sectionId, tenant_id: ctx.tenantId };
        }
        const result = await paginatedFindMany({
            findMany: (args) => this.db.educationFeeCharge.findMany({ ...args, include: CHARGE_INCLUDE }),
            count: (args) => this.db.educationFeeCharge.count(args as any),
            where,
            orderBy: [{ due_on: 'asc' }, { charge_number: 'asc' }],
            page: query.page,
            limit: query.limit,
        });
        return {
            ...result,
            items: result.items.map((charge) => ({
                ...charge,
                due_balance: roundMoney(Number(charge.amount) - this.paidOf(charge.receiptLines)),
            })),
        };
    }

    async listReceipts(ctx: TenantContext, query: ListReceiptsQueryDto, storeId?: string) {
        await this.assertOffice(ctx, 'list education receipts');
        const where: Record<string, unknown> = { tenant_id: ctx.tenantId };
        if (query.customerId) where.customer_id = query.customerId;
        if (storeId) where.store_id = storeId;
        return paginatedFindMany({
            findMany: (args) => this.db.educationFeeReceipt.findMany({
                ...args,
                include: {
                    customer: { select: { id: true, name: true, phone: true } },
                    lines: { include: { charge: { include: { head: true, student: { select: { id: true, name: true } } } } } },
                    tenders: true,
                },
            }),
            count: (args) => this.db.educationFeeReceipt.count(args as any),
            where,
            orderBy: { received_on: 'desc' },
            page: query.page,
            limit: query.limit,
        });
    }

    async resolvePlan(tx: DbClient, tenantId: string, yearId: string, classId: string, storeId: string) {
        const campus = await tx.educationFeePlan.findFirst({
            where: { tenant_id: tenantId, academic_year_id: yearId, class_id: classId, store_id: storeId },
            include: { lines: true },
        });
        if (campus) return campus;
        return tx.educationFeePlan.findFirst({
            where: { tenant_id: tenantId, academic_year_id: yearId, class_id: classId, store_id: null },
            include: { lines: true },
        });
    }

    async scheduleForEnrollment(
        tx: DbClient,
        ctx: TenantContext,
        enrollment: {
            id: string;
            student_id: string;
            academic_year_id: string;
            enrolled_on: Date;
            section: { store_id: string; class_id: string };
        },
        student: { guardian_customer_id: string },
        year: { ends_on: Date },
        autoIssueOnce: boolean,
    ) {
        const plan = await this.resolvePlan(
            tx,
            ctx.tenantId,
            enrollment.academic_year_id,
            enrollment.section.class_id,
            enrollment.section.store_id,
        );
        if (!plan) return { planMissing: true, issued: [] as string[] };

        const issued: string[] = [];
        for (const line of plan.lines) {
            if (line.recurrence === 'ONCE') {
                const charge = await this.upsertScheduled(tx, ctx, {
                    enrollment,
                    student,
                    storeId: enrollment.section.store_id,
                    headId: line.head_id,
                    periodKey: 'ONCE',
                    dueOn: dateOnly(enrollment.enrolled_on),
                    amount: Number(line.amount),
                });
                if (autoIssueOnce && charge.status === 'SCHEDULED') {
                    await this.issueOne(tx, ctx, charge);
                    issued.push(charge.id);
                }
            } else if (line.recurrence === 'MONTHLY') {
                const keys = monthlyPeriodKeys(enrollment.enrolled_on, year.ends_on);
                for (const key of keys) {
                    await this.upsertScheduled(tx, ctx, {
                        enrollment,
                        student,
                        storeId: enrollment.section.store_id,
                        headId: line.head_id,
                        periodKey: key,
                        dueOn: dueOnForMonth(key, line.due_day ?? 1),
                        amount: Number(line.amount),
                    });
                }
            }
        }
        return { planMissing: false, issued };
    }

    async voidScheduledForEnrollment(tx: DbClient, ctx: TenantContext, enrollmentId: string) {
        await tx.educationFeeCharge.updateMany({
            where: {
                tenant_id: ctx.tenantId,
                enrollment_id: enrollmentId,
                status: 'SCHEDULED',
            },
            data: { status: 'VOID' },
        });
    }

    async issue(ctx: TenantContext, dto: IssueFeesDto) {
        await this.assertOffice(ctx, 'issue education fees');
        const through = dto.through
            ? dateOnly(dto.through)
            : dto.month
                ? dateOnly(`${dto.month}-28`)
                : dateOnly(zonedDateString(new Date(), ctx.timezone));

        return this.db.$transaction(async (tx) => {
            const enrollWhere: Record<string, unknown> = {
                tenant_id: ctx.tenantId,
                status: 'ENROLLED',
            };
            if (dto.sectionId) enrollWhere.section_id = dto.sectionId;

            const enrollments = await tx.educationEnrollment.findMany({
                where: enrollWhere,
                include: {
                    student: { select: { id: true, guardian_customer_id: true } },
                    section: { select: { store_id: true, class_id: true } },
                    academicYear: { select: { id: true, ends_on: true } },
                },
            });

            for (const enrollment of enrollments) {
                await this.scheduleForEnrollment(
                    tx,
                    ctx,
                    {
                        id: enrollment.id,
                        student_id: enrollment.student_id,
                        academic_year_id: enrollment.academic_year_id,
                        enrolled_on: enrollment.enrolled_on,
                        section: enrollment.section,
                    },
                    enrollment.student,
                    enrollment.academicYear,
                    false,
                );
            }

            const dueWhere: Record<string, unknown> = {
                tenant_id: ctx.tenantId,
                status: 'SCHEDULED',
                due_on: { lte: through },
            };
            if (dto.sectionId) {
                dueWhere.enrollment = { section_id: dto.sectionId, tenant_id: ctx.tenantId };
            }
            if (dto.month) {
                dueWhere.OR = [
                    { period_key: dto.month },
                    { period_key: 'ONCE', due_on: { lte: through } },
                ];
                delete dueWhere.due_on;
            }

            const due = await tx.educationFeeCharge.findMany({ where: dueWhere });
            const issued = [];
            for (const charge of due) {
                issued.push(await this.issueOne(tx, ctx, charge));
            }
            return { issued: issued.length, charges: issued };
        });
    }

    async createAdhoc(ctx: TenantContext, dto: AdhocChargeDto) {
        await this.assertOffice(ctx, 'create education charges');
        return this.db.$transaction(async (tx) => {
            const enrollment = await tx.educationEnrollment.findFirst({
                where: { id: dto.enrollmentId, tenant_id: ctx.tenantId },
                include: {
                    student: { select: { id: true, guardian_customer_id: true } },
                    section: { select: { store_id: true } },
                },
            });
            if (!enrollment) educationNotFound('ENROLLMENT_NOT_FOUND', 'Enrollment was not found.');
            const head = await tx.educationFeeHead.findFirst({
                where: { id: dto.headId, tenant_id: ctx.tenantId, deleted_at: null },
                select: { id: true },
            });
            if (!head) educationNotFound('HEAD_NOT_FOUND', 'Fee head was not found.');

            const chargeNumber = await issueDocumentNumber(tx, {
                tenantId: ctx.tenantId,
                docType: 'EDUCATION_FEE_CHARGE',
                storeId: enrollment.section.store_id,
            });
            const created = await tx.educationFeeCharge.create({
                data: {
                    tenant_id: ctx.tenantId,
                    charge_number: chargeNumber,
                    enrollment_id: enrollment.id,
                    student_id: enrollment.student_id,
                    customer_id: enrollment.student.guardian_customer_id,
                    store_id: enrollment.section.store_id,
                    head_id: head.id,
                    period_key: 'ADHOC:pending',
                    due_on: dateOnly(dto.dueOn),
                    amount: dto.amount,
                    status: 'SCHEDULED',
                },
            });
            const withKey = await tx.educationFeeCharge.update({
                where: { id: created.id },
                data: { period_key: `ADHOC:${created.id}` },
            });
            return this.issueOne(tx, ctx, withKey);
        });
    }

    async collect(ctx: TenantContext, dto: CollectFeesDto) {
        await this.assertOffice(ctx, 'collect education fees');
        const tendered = roundMoney(dto.tenders.reduce((sum, row) => sum + Number(row.amount), 0));
        if (tendered <= MONEY_EPSILON) educationBadRequest('COLLECT_AMOUNT', 'Enter a payment amount.');

        return this.db.$transaction(async (tx) => {
            const customer = await tx.customer.findFirst({
                where: { id: dto.customerId, tenant_id: ctx.tenantId, deleted_at: null },
            });
            if (!customer) educationNotFound('CUSTOMER_NOT_FOUND', 'Customer was not found.');

            const open = await tx.educationFeeCharge.findMany({
                where: {
                    tenant_id: ctx.tenantId,
                    customer_id: customer.id,
                    status: { in: [...OPEN_CHARGE_STATUSES] },
                },
                include: { receiptLines: { select: { amount: true } } },
            });

            const fifo = open.map((charge: any) => ({
                id: charge.id,
                remaining: roundMoney(Number(charge.amount) - this.paidOf(charge.receiptLines)),
                dueOn: charge.due_on,
                chargeNumber: charge.charge_number,
                row: charge,
            }));
            const lines = allocateFifo(fifo, tendered, dto.chargeIds);
            const allocated = roundMoney(lines.reduce((sum, line) => sum + line.amount, 0));
            if (allocated <= MONEY_EPSILON) {
                educationBadRequest('NOTHING_DUE', 'There are no matching unpaid education charges.');
            }
            if (tendered - allocated > MONEY_EPSILON) {
                educationBadRequest('COLLECT_AMOUNT', 'Payment is more than the selected charges.');
            }

            const resolved = await resolveTenders(
                tx,
                ctx.tenantId,
                dto.storeId,
                dto.tenders.map((tender) => ({
                    paymentMethodId: tender.paymentMethodId,
                    paymentMethod: '',
                    amount: tender.amount,
                })),
            );

            const receiptNumber = await issueDocumentNumber(tx, {
                tenantId: ctx.tenantId,
                docType: 'EDUCATION_FEE_RECEIPT',
                storeId: dto.storeId,
            });
            const receipt = await tx.educationFeeReceipt.create({
                data: {
                    tenant_id: ctx.tenantId,
                    receipt_number: receiptNumber,
                    customer_id: customer.id,
                    store_id: dto.storeId,
                    received_on: dateOnly(zonedDateString(new Date(), ctx.timezone)),
                    total: allocated,
                    created_by: ctx.userId,
                    lines: {
                        create: lines.map((line) => ({
                            charge_id: line.chargeId,
                            amount: line.amount,
                        })),
                    },
                    tenders: {
                        create: dto.tenders.map((tender) => ({
                            payment_method_id: tender.paymentMethodId,
                            amount: tender.amount,
                        })),
                    },
                },
                include: { lines: true, tenders: true },
            });

            const delta = customerLedgerDueDelta('PAYMENT', allocated);
            const balanceAfter = Number(customer.due_balance) + delta;
            const paymentNumber = await nextCustomerCreditNumber(ctx.tenantId, tx, 'PAYMENT');
            const cct = await tx.customerCreditTransaction.create({
                data: {
                    tenant_id: ctx.tenantId,
                    customer_id: customer.id,
                    store_id: dto.storeId,
                    type: 'PAYMENT',
                    amount: allocated,
                    balance_after: balanceAfter,
                    reference_type: 'EDUCATION_FEE_RECEIPT',
                    reference_id: receipt.id,
                    payment_number: paymentNumber,
                    payment_method_id: dto.tenders[0]?.paymentMethodId,
                    created_by: ctx.userId,
                },
            });
            await tx.customer.update({
                where: { id: customer.id },
                data: { due_balance: { increment: delta } },
            });

            const { lines: tenderLines } = allocateTenders(resolved, allocated);
            await autoPostFromRules({
                tx,
                tenantId: ctx.tenantId,
                eventType: 'customer_payment',
                conditionKey: 'payment_direction',
                conditionValue: 'receive',
                sourceModule: 'education',
                sourceType: 'education_fee_receipt',
                sourceId: cct.id,
                amount: allocated,
                description: `Education receipt ${receipt.receipt_number}`,
                referenceNumber: paymentNumber,
                storeId: dto.storeId,
                partyType: 'CUSTOMER',
                partyId: customer.id,
                ...(tenderLines.length ? { tenderLegs: { side: 'debit' as const, lines: tenderLines } } : {}),
            });

            for (const line of lines) {
                const charge = fifo.find((c) => c.id === line.chargeId)!;
                const remaining = roundMoney(charge.remaining - line.amount);
                await tx.educationFeeCharge.update({
                    where: { id: charge.id },
                    data: { status: remaining <= MONEY_EPSILON ? 'PAID' : 'PART_PAID' },
                });
            }

            return { ...receipt, payment_number: paymentNumber };
        });
    }

    async waive(ctx: TenantContext, chargeId: string) {
        await this.assertOffice(ctx, 'waive education fees');
        return this.db.$transaction(async (tx) => {
            const charge = await tx.educationFeeCharge.findFirst({
                where: { id: chargeId, tenant_id: ctx.tenantId },
                include: { receiptLines: { select: { amount: true } }, customer: true },
            });
            if (!charge) educationNotFound('CHARGE_NOT_FOUND', 'Fee charge was not found.');
            if (!OPEN_CHARGE_STATUSES.includes(charge.status as any) && charge.status !== 'ISSUED') {
                educationConflict('CHARGE_NOT_ISSUED', 'Only issued unpaid charges can be waived.');
            }
            const paid = this.paidOf(charge.receiptLines);
            const remaining = roundMoney(Number(charge.amount) - paid);
            if (remaining <= MONEY_EPSILON) {
                educationConflict('CHARGE_NOT_ISSUED', 'Nothing remains to waive.');
            }

            const neverPaid = paid <= MONEY_EPSILON && charge.status === 'ISSUED';
            if (neverPaid) {
                await voidAutoPostedVoucher(tx, ctx.tenantId, 'education_invoice', charge.id);
            }
            if (remaining > MONEY_EPSILON) {
                const delta = customerLedgerDueDelta('EDUCATION_INVOICE', -remaining);
                const balanceAfter = Number(charge.customer.due_balance) + delta;
                await tx.customer.update({
                    where: { id: charge.customer_id },
                    data: { due_balance: { increment: delta } },
                });
                await tx.customerCreditTransaction.create({
                    data: {
                        tenant_id: ctx.tenantId,
                        customer_id: charge.customer_id,
                        store_id: charge.store_id,
                        type: 'EDUCATION_INVOICE',
                        amount: -remaining,
                        balance_after: balanceAfter,
                        reference_type: 'EDUCATION_FEE_CHARGE',
                        reference_id: charge.id,
                        notes: 'WAIVED',
                        created_by: ctx.userId,
                    },
                });
            }
            return tx.educationFeeCharge.update({
                where: { id: charge.id },
                data: { status: 'WAIVED' },
            });
        });
    }

    async dueSms(ctx: TenantContext, chargeIds: string[]) {
        await this.assertOffice(ctx, 'send education due SMS');
        const charges = await this.db.educationFeeCharge.findMany({
            where: {
                tenant_id: ctx.tenantId,
                id: { in: chargeIds },
                status: { in: [...OPEN_CHARGE_STATUSES] },
            },
            include: {
                customer: { select: { id: true, name: true, phone: true } },
                head: { select: { name: true } },
                student: { select: { name: true } },
            },
        });
        let sent = 0;
        for (const charge of charges) {
            const phone = charge.customer?.phone;
            if (!phone || !this.sms) continue;
            try {
                const result = await this.sms.sendSms(
                    phone,
                    `ERP71: ${charge.student.name} — ${charge.head.name} ${charge.charge_number} due ৳${Number(charge.amount).toFixed(2)}.`,
                    { tenantId: ctx.tenantId, purpose: 'Education fee due' },
                );
                if (result.sent) sent += 1;
            } catch {
                // best-effort
            }
        }
        return { sent, attempted: charges.length };
    }

    private paidOf(lines: Array<{ amount: unknown }>): number {
        return roundMoney(lines.reduce((sum, line) => sum + Number(line.amount), 0));
    }

    private async upsertScheduled(
        tx: DbClient,
        ctx: TenantContext,
        input: {
            enrollment: { id: string; student_id: string };
            student: { guardian_customer_id: string };
            storeId: string;
            headId: string;
            periodKey: string;
            dueOn: Date;
            amount: number;
        },
    ) {
        const existing = await tx.educationFeeCharge.findFirst({
            where: {
                tenant_id: ctx.tenantId,
                enrollment_id: input.enrollment.id,
                head_id: input.headId,
                period_key: input.periodKey,
            },
        });
        if (existing) {
            if (existing.status === 'SCHEDULED') {
                return tx.educationFeeCharge.update({
                    where: { id: existing.id },
                    data: { amount: input.amount, due_on: input.dueOn },
                });
            }
            return existing;
        }
        const chargeNumber = await issueDocumentNumber(tx, {
            tenantId: ctx.tenantId,
            docType: 'EDUCATION_FEE_CHARGE',
            storeId: input.storeId,
        });
        return tx.educationFeeCharge.create({
            data: {
                tenant_id: ctx.tenantId,
                charge_number: chargeNumber,
                enrollment_id: input.enrollment.id,
                student_id: input.enrollment.student_id,
                customer_id: input.student.guardian_customer_id,
                store_id: input.storeId,
                head_id: input.headId,
                period_key: input.periodKey,
                due_on: input.dueOn,
                amount: input.amount,
                status: 'SCHEDULED',
            },
        });
    }

    private async issueOne(tx: DbClient, ctx: TenantContext, charge: any) {
        if (charge.status !== 'SCHEDULED') return charge;
        const amount = Number(charge.amount);
        let voucherId: string | null = null;
        if (amount > MONEY_EPSILON) {
            const customer = await tx.customer.findFirst({
                where: { id: charge.customer_id, tenant_id: ctx.tenantId },
            });
            if (!customer) educationNotFound('CUSTOMER_NOT_FOUND', 'Guardian was not found.');
            const delta = customerLedgerDueDelta('EDUCATION_INVOICE', amount);
            const balanceAfter = Number(customer.due_balance) + delta;
            await tx.customer.update({
                where: { id: customer.id },
                data: { due_balance: { increment: delta } },
            });
            await tx.customerCreditTransaction.create({
                data: {
                    tenant_id: ctx.tenantId,
                    customer_id: customer.id,
                    store_id: charge.store_id,
                    type: 'EDUCATION_INVOICE',
                    amount,
                    balance_after: balanceAfter,
                    reference_type: 'EDUCATION_FEE_CHARGE',
                    reference_id: charge.id,
                    created_by: ctx.userId,
                },
            });
            const posting = await autoPostFromRules({
                tx,
                tenantId: ctx.tenantId,
                eventType: 'education_invoice',
                conditionKey: 'payment_mode',
                conditionValue: 'credit',
                sourceModule: 'education',
                sourceType: 'education_fee_charge',
                sourceId: charge.id,
                amount,
                description: `Education fee ${charge.charge_number}`,
                referenceNumber: charge.charge_number,
                storeId: charge.store_id,
                partyType: 'CUSTOMER',
                partyId: customer.id,
            });
            voucherId = posting.voucherId ?? null;
        }
        return tx.educationFeeCharge.update({
            where: { id: charge.id },
            data: {
                status: 'ISSUED',
                issued_at: new Date(),
                ...(voucherId ? { voucher_id: voucherId } : {}),
            },
        });
    }
}
