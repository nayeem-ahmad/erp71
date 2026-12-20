import { Injectable, BadRequestException, ConflictException, ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import { SmsService } from '../sms/sms.service';
import { Prisma } from '@prisma/client';
import { checkedSalesRepId, listSalesReps, SALES_REP_SELECT } from './sales-rep.util';
import { DatabaseService } from '../database/database.service';
import { EncryptionService } from '../common/encryption.service';
import { autoPostFromRules, voidAutoPostedVoucher } from '../accounting/posting.utils';
import { cashLegOverride, resolveCreditPaymentMethod, storedPaymentMethodAccountId } from '../accounting/payment-account.util';
import { buildPartyLedger } from '../accounting/party-ledger.util';
import { enrichCustomerLedgerWithSales } from './customer-ledger-sales.util';
import { ageBalance, ageInDays, type AgingEntry } from '../accounting/aging.utils';
import {
    CreateCustomerDto,
    UpdateCustomerDto,
    RecordCreditPaymentDto,
    UpdateCreditPaymentDto,
    ListCustomerCreditPaymentsQueryDto,
    CustomerPaymentDirectionDto,
    WriteOffCustomerDebtDto,
    ListCustomerWriteOffsQueryDto,
} from './customer.dto';
import { paginate, PaginatedResult } from '../common/pagination.dto';
import { runImport, ImportResult } from '../common/import.util';
import { resolveOrderBy, SortableMap } from '../common/sort.util';
import { createdAtRange } from '../common/created-range.util';
import { zonedDateString, zonedDayRange, zonedDayStart } from '../common/tenant-time.util';
import { customerListWhere, type CustomerListFilters, type CustomerListSummary } from './customer-list-filters';
import {
    assertNotAheadOfSeries,
    assertSerialFree,
    canonicalSerial,
    isSerialConflict,
    resolvePaymentDate,
    serialTaken,
    typedSerial,
} from '../common/credit-payment-entry.util';
import { customerLedgerDueDelta } from './customer-credit.utils';
import { CREDIT_TRANSACTION_PREFIXES, CUSTOMER_PAYMENT_DISCOUNT_LEG, nextCustomerCreditNumber } from './customer-payment-number.util';
import { type CustomerScope, customerInBranchesWhere, customerScopeWhere, saleScopeWhere } from './customer-visibility';

/** The numbered series a typed payment serial may fall in (receipts, payouts, write-offs). */
const SERIAL_SERIES = Object.values(CREDIT_TRANSACTION_PREFIXES);

const CUSTOMER_SORTABLE: SortableMap = {
    name: (dir) => ({ name: dir }),
    customer_code: (dir) => ({ customer_code: dir }),
    phone: (dir) => ({ phone: dir }),
    owner_name: (dir) => ({ owner_name: dir }),
    created_at: (dir) => ({ created_at: dir }),
    customerGroup: (dir) => ({ customerGroup: { name: dir } }),
    territory: (dir) => ({ territory: { name: dir } }),
    segment_category: (dir) => ({ segment_category: dir }),
    last_contacted_at: (dir) => ({ last_contacted_at: dir }),
    customer_type: (dir) => ({ customer_type: dir }),
    loyalty_points: (dir) => ({ loyalty_points: dir }),
    due_balance: (dir) => ({ due_balance: dir }),
};
const CUSTOMER_DEFAULT_ORDER = { created_at: 'desc' as const };
/** Not a Customer column — findAll sorts this from each row's last_sale. */
const LAST_SALE_DATE_SORT = 'last_sale_date';

const CUSTOMER_LIST_INCLUDE = {
    customerGroup: true,
    territory: true,
    salesRep: { select: SALES_REP_SELECT },
    store: { select: { id: true, name: true } },
} as const;

/** Amounts below this are rounding dust, not money. Matches customer-credit.utils. */
/** A customer's most recent sale, as the customer list shows it. */
export interface CustomerLastSale {
    id: string;
    serial_number: string;
    reference_number: string | null;
    sale_date: Date;
    total_amount: number;
}

const AMOUNT_EPSILON = 0.005;

const DISCOUNT_LEG = CUSTOMER_PAYMENT_DISCOUNT_LEG;

import { makeImportBranchResolver } from '../common/import-branch.util';
@Injectable()
export class CustomersService {
    private readonly logger = new Logger(CustomersService.name);

    constructor(
        private db: DatabaseService,
        private encryption: EncryptionService,
        private smsService: SmsService,
    ) {}

    private encryptNid(value: string | undefined | null): string | undefined {
        if (value == null) return undefined;
        return this.encryption.encrypt(value);
    }

    private decryptNid(value: string | undefined | null): string | undefined {
        if (value == null) return undefined;
        return this.encryption.decrypt(value);
    }

    private decryptCustomer<T extends { nid?: string | null }>(customer: T): T {
        return { ...customer, nid: this.decryptNid(customer.nid) };
    }

    /**
     * Next code in the auto-generated `CUST-#####` series. Scoped to that prefix so
     * hand-entered codes (`SHOP-12`, `A/114`) sit alongside the series without
     * derailing it.
     */
    private async generateCustomerCode(tenantId: string): Promise<string> {
        const last = await this.db.customer.findFirst({
            where: { tenant_id: tenantId, customer_code: { startsWith: 'CUST-' } },
            orderBy: { customer_code: 'desc' },
            select: { customer_code: true },
        });

        if (!last) return 'CUST-00001';

        const match = last.customer_code.match(/CUST-(\d+)/);
        const nextNum = match ? parseInt(match[1], 10) + 1 : 1;
        return `CUST-${String(nextNum).padStart(5, '0')}`;
    }

    private isCustomerCodeConflict(err: any): boolean {
        const target = err?.meta?.target;
        const fields = Array.isArray(target) ? target : [target];
        return err?.code === 'P2002' && fields.includes('customer_code');
    }

    /**
     * Runs `create` with a customer code. An explicit code is used as-is (and must
     * be free); otherwise the next generated code is tried, retrying on the unique
     * collision that concurrent creates can produce.
     */
    private async withCustomerCode<T>(
        tenantId: string,
        explicitCode: string | null | undefined,
        create: (customerCode: string) => Promise<T>,
    ): Promise<T> {
        const code = explicitCode?.trim();
        if (code) {
            const taken = await this.db.customer.findUnique({
                where: { tenant_id_customer_code: { tenant_id: tenantId, customer_code: code } },
                select: { id: true },
            });
            if (taken) {
                throw new BadRequestException(`Customer code "${code}" is already in use.`);
            }
            return create(code);
        }

        for (let attempt = 0; attempt < 5; attempt++) {
            try {
                return await create(await this.generateCustomerCode(tenantId));
            } catch (err: any) {
                if (!this.isCustomerCodeConflict(err)) throw err;
            }
        }
        throw new BadRequestException('Could not allocate a unique customer code. Please try again.');
    }

    private dueDelta(type: 'PAYMENT' | 'PAYOUT', amount: number, discount = 0): number {
        return customerLedgerDueDelta(type, amount, discount);
    }

    /**
     * A payment may carry a discount — the remainder the shop lets the customer
     * off — but only on money coming in, and never more than what the payment
     * leaves due: a discount that pushed the customer into credit would be the
     * shop handing out store credit and booking it as an expense.
     */
    private assertPaymentSplit(type: 'PAYMENT' | 'PAYOUT', amount: number, discount: number, dueBefore: number) {
        if (amount < 0 || discount < 0) throw new BadRequestException('Amount and discount cannot be negative');
        if (type === 'PAYOUT') {
            if (discount > AMOUNT_EPSILON) {
                throw new BadRequestException('A discount can only be given on a payment received from the customer.');
            }
            if (amount < AMOUNT_EPSILON) throw new BadRequestException('Amount must be positive');
            return;
        }
        if (amount + discount < AMOUNT_EPSILON) {
            throw new BadRequestException('Enter an amount received, a discount, or both.');
        }
        const leftAfterPayment = Math.max(0, dueBefore - amount);
        if (discount - leftAfterPayment > AMOUNT_EPSILON) {
            throw new BadRequestException(
                `Discount of ৳${discount.toFixed(2)} is more than the ৳${leftAfterPayment.toFixed(2)} still due after this payment.`,
            );
        }
    }

    /**
     * Posts a payment's vouchers: the money on the keyless cash leg, the
     * discount as its own JOURNAL voucher (Dr Discount Allowed / Cr AR) on
     * legKey 'discount'. Two vouchers rather than one three-line entry so the
     * cash voucher stays pure cash and the discount stays a rule a tenant can
     * repoint. A discount-only settlement posts no cash voucher at all.
     */
    private async postPaymentLegs(
        tx: any,
        input: {
            tenantId: string;
            customerId: string;
            customerName: string;
            paymentId: string;
            paymentNumber: string;
            type: 'PAYMENT' | 'PAYOUT';
            amount: number;
            discount: number;
            /** The payment's own date; the vouchers are dated to match it. */
            date?: Date;
            storeId?: string;
            /** The payment method's ledger account; the rule's Cash in Hand when unset. */
            cashAccountId?: string;
        },
    ) {
        const isPayout = input.type === 'PAYOUT';
        const common = {
            tx,
            tenantId: input.tenantId,
            eventType: 'customer_payment' as const,
            conditionKey: 'payment_direction' as const,
            sourceModule: 'customers',
            sourceId: input.paymentId,
            referenceNumber: input.paymentNumber,
            date: input.date,
            storeId: input.storeId,
            partyType: 'CUSTOMER' as const,
            partyId: input.customerId,
        };

        const cash = input.amount > AMOUNT_EPSILON
            ? await autoPostFromRules({
                ...common,
                conditionValue: this.directionFromType(input.type),
                sourceType: isPayout ? 'customer_payout' : 'customer_payment',
                amount: input.amount,
                ...cashLegOverride(isPayout ? 'out' : 'in', input.cashAccountId),
                description: isPayout
                    ? `Customer payout — ${input.customerName}`
                    : `Customer payment — ${input.customerName}`,
            })
            : null;

        const discount = input.discount > AMOUNT_EPSILON
            ? await autoPostFromRules({
                ...common,
                conditionValue: 'discount',
                legKey: DISCOUNT_LEG,
                sourceType: 'customer_payment_discount',
                amount: input.discount,
                description: `Discount allowed — ${input.customerName}`,
            })
            : null;

        const primary = cash ?? discount;
        return {
            posting_status: primary?.postingStatus ?? 'skipped',
            voucher_id: primary?.voucherId ?? null,
            voucher_number: primary?.voucherNumber ?? null,
            discount_voucher_id: discount?.voucherId ?? null,
            discount_voucher_number: discount?.voucherNumber ?? null,
        };
    }

    /** Takes back both of a payment's vouchers. Either may be absent. */
    private async voidPaymentLegs(tx: any, tenantId: string, paymentId: string) {
        await voidAutoPostedVoucher(tx, tenantId, 'customer_payment', paymentId);
        await voidAutoPostedVoucher(tx, tenantId, 'customer_payment', paymentId, DISCOUNT_LEG);
    }

    private directionFromType(type: string): CustomerPaymentDirectionDto {
        return type === 'PAYOUT' ? CustomerPaymentDirectionDto.PAY : CustomerPaymentDirectionDto.RECEIVE;
    }

    private typeFromDirection(direction: CustomerPaymentDirectionDto): 'PAYMENT' | 'PAYOUT' {
        return direction === CustomerPaymentDirectionDto.PAY ? 'PAYOUT' : 'PAYMENT';
    }

    private async enrichPaymentsWithVouchers(
        tenantId: string,
        items: any[],
        eventType: 'customer_payment' | 'bad_debt_write_off' = 'customer_payment',
    ) {
        if (items.length === 0) return items;

        const events = await this.db.postingEvent.findMany({
            where: {
                tenant_id: tenantId,
                source_module: 'customers',
                source_id: { in: items.map((item) => item.id) },
                event_type: eventType,
            },
            include: { voucher: { select: { id: true, voucher_number: true } } },
        });

        // A payment with a discount has two events on the same source id; the
        // discount one is told apart by its leg suffix.
        const isDiscountLeg = (event: { idempotency_key?: string | null }) =>
            !!event.idempotency_key?.endsWith(`:${DISCOUNT_LEG}`);
        const voucherByPaymentId = new Map(
            events.filter((event) => !isDiscountLeg(event)).map((event) => [event.source_id, event.voucher]),
        );
        const discountVoucherByPaymentId = new Map(
            events.filter(isDiscountLeg).map((event) => [event.source_id, event.voucher]),
        );

        return items.map((item) => {
            const voucher = voucherByPaymentId.get(item.id);
            const discountVoucher = discountVoucherByPaymentId.get(item.id);
            return {
                ...item,
                voucher_id: voucher?.id ?? null,
                accounting_voucher_number: voucher?.voucher_number ?? null,
                discount_voucher_id: discountVoucher?.id ?? null,
                discount_voucher_number: discountVoucher?.voucher_number ?? null,
            };
        });
    }

    private async findCreditPaymentOrThrow(tenantId: string, paymentId: string, scope: CustomerScope = null) {
        const payment = await this.db.customerCreditTransaction.findFirst({
            where: {
                id: paymentId,
                tenant_id: tenantId,
                type: { in: ['PAYMENT', 'PAYOUT'] },
                ...this.creditRowScopeWhere(scope),
            },
            include: {
                customer: { select: { id: true, name: true, phone: true, customer_code: true, due_balance: true } },
                creator: { select: { id: true, name: true } },
                store: { select: { id: true, name: true, address: true } },
            },
        });
        if (!payment) throw new NotFoundException('Customer payment not found');
        return payment;
    }

    /** A credit row's customer must be in scope — see `customer-visibility.ts`. */
    private creditRowScopeWhere(scope: CustomerScope) {
        return scope ? { customer: customerInBranchesWhere(scope) } : {};
    }

    /**
     * The branch a new customer is added at: named, a branch of this tenant,
     * and — for a member limited to some branches — one of theirs.
     */
    private async branchForNewCustomer(tenantId: string, storeId: string | null | undefined, scope: CustomerScope) {
        if (!storeId) throw new BadRequestException('Choose the branch this customer belongs to.');
        await this.checkedStoreId(tenantId, storeId);
        if (scope && !scope.includes(storeId)) {
            throw new ForbiddenException('You can only add customers to your own branches.');
        }
        return storeId;
    }

    /** `store_id` as an edit names it: a branch of this tenant, or null. */
    private async checkedStoreId(tenantId: string, storeId: string | null | undefined) {
        if (storeId === undefined || storeId === null) return storeId;
        const store = await this.db.store.findFirst({
            where: { id: storeId, tenant_id: tenantId },
            select: { id: true },
        });
        if (!store) throw new BadRequestException('Branch not found.');
        return storeId;
    }

    private async generatePaymentNumber(
        tenantId: string,
        tx: any,
        txType: 'PAYMENT' | 'PAYOUT' | 'WRITE_OFF',
    ): Promise<string> {
        return nextCustomerCreditNumber(tenantId, tx, txType);
    }

    /**
     * The customer belongs to `dto.store_id`, or to `opts.storeId` — the
     * request's header branch — when the form names none. Either way it must
     * be a branch of this tenant the caller may use (`opts.scope`; null is
     * every branch). `opts.scope` also decides the message for a phone number
     * held by a customer outside it, since the caller cannot find that
     * customer to pick them.
     */
    async create(
        tenantId: string,
        dto: CreateCustomerDto,
        opts: { storeId?: string; scope?: CustomerScope } = {},
    ) {
        if (dto.phone) {
            const existing = await this.db.customer.findUnique({
                where: {
                    tenant_id_phone: {
                        tenant_id: tenantId,
                        phone: dto.phone,
                    }
                }
            });

            if (existing) {
                const seen = !opts.scope || existing.deleted_at
                    || (await this.db.customer.count({
                        where: { id: existing.id, ...customerScopeWhere(opts.scope) },
                    })) > 0;
                throw new BadRequestException(seen
                    ? 'A customer with this phone number already exists.'
                    : 'This phone number belongs to a customer of another branch. An owner can move them to your branch.');
            }
        }

        const { nid, customer_code: requestedCode, sales_rep_id, store_id: requestedStoreId, ...rest } = dto;
        const storeId = await this.branchForNewCustomer(tenantId, requestedStoreId ?? opts.storeId, opts.scope ?? null);
        const salesRepId = await checkedSalesRepId(this.db, tenantId, sales_rep_id);
        const record = await this.withCustomerCode(tenantId, requestedCode, (customer_code) =>
            this.db.customer.create({
                data: {
                    tenant_id: tenantId,
                    customer_code,
                    ...rest,
                    store_id: storeId,
                    ...(salesRepId !== undefined ? { sales_rep_id: salesRepId } : {}),
                    ...(nid != null ? { nid: this.encryptNid(nid) } : {}),
                },
                include: {
                    customerGroup: true,
                    territory: true,
                    salesRep: { select: SALES_REP_SELECT },
                }
            }),
        );
        return this.decryptCustomer(record);
    }

    /** The employees a customer's sales rep can be picked from — see `listSalesReps`. */
    salesReps(tenantId: string, storeId?: string) {
        return listSalesReps(this.db, tenantId, storeId);
    }

    async findAll(
        tenantId: string,
        opts?: Partial<CustomerListFilters> & {
            page?: number;
            limit?: number;
            sortBy?: string;
            sortDir?: string;
        },
    ): Promise<PaginatedResult<any>> {
        const page = opts?.page ?? 1;
        const limit = Math.min(opts?.limit ?? 20, 100);
        const skip = (page - 1) * limit;

        const filtered = customerListWhere(tenantId, { ...opts, timezone: opts?.timezone as string });
        const scope = opts?.scope ?? null;

        if (opts?.sortBy === LAST_SALE_DATE_SORT) {
            return this.findAllByLastSaleDate(tenantId, filtered, {
                page,
                limit,
                skip,
                sortDir: opts.sortDir,
                scope,
            });
        }

        const [items, total] = await Promise.all([
            this.db.customer.findMany({
                where: filtered,
                // The rep travels with the customer so the sale screen can
                // credit the sale to them on picking the customer.
                include: CUSTOMER_LIST_INCLUDE,
                orderBy: resolveOrderBy(opts?.sortBy, opts?.sortDir, CUSTOMER_SORTABLE, CUSTOMER_DEFAULT_ORDER),
                skip,
                take: limit,
            }),
            this.db.customer.count({ where: filtered }),
        ]);

        const lastSales = await this.lastSalesFor(tenantId, items.map(c => c.id), scope);
        return paginate(
            items.map(c => ({ ...this.decryptCustomer(c), last_sale: lastSales.get(c.id) ?? null })),
            total,
            page,
            limit,
        );
    }

    /**
     * Last sale date is computed from Sale, so Prisma cannot orderBy it. Load
     * matching ids, rank them by the same last-sale query the list column uses,
     * then fetch the page in that order. Never-sold sorts as the oldest date.
     */
    private async findAllByLastSaleDate(
        tenantId: string,
        filtered: Prisma.CustomerWhereInput,
        opts: { page: number; limit: number; skip: number; sortDir?: string; scope: CustomerScope },
    ) {
        const [matching, total] = await Promise.all([
            this.db.customer.findMany({ where: filtered, select: { id: true } }),
            this.db.customer.count({ where: filtered }),
        ]);
        const lastSales = await this.lastSalesFor(tenantId, matching.map((c) => c.id), opts.scope);
        const dir = opts.sortDir === 'desc' ? -1 : 1;
        const saleTime = (id: string) => lastSales.get(id)?.sale_date?.getTime() ?? 0;
        const pageIds = matching
            .map((c) => c.id)
            .sort((a, b) => {
                const diff = (saleTime(a) - saleTime(b)) * dir;
                if (diff !== 0) return diff;
                return a < b ? -dir : a > b ? dir : 0;
            })
            .slice(opts.skip, opts.skip + opts.limit);
        if (pageIds.length === 0) {
            return paginate([], total, opts.page, opts.limit);
        }
        const items = await this.db.customer.findMany({
            where: { id: { in: pageIds } },
            include: CUSTOMER_LIST_INCLUDE,
        });
        const byId = new Map(items.map((c) => [c.id, c]));
        const ordered = pageIds.map((id) => byId.get(id)).filter((c): c is (typeof items)[number] => Boolean(c));
        return paginate(
            ordered.map((c) => ({ ...this.decryptCustomer(c), last_sale: lastSales.get(c.id) ?? null })),
            total,
            opts.page,
            opts.limit,
        );
    }

    /**
     * The stats strip above the customers list, over exactly the customers the
     * list matches: how many, how many joined this month, who owes and how
     * much, what they have spent, and the VIP / at-risk split the segmentation
     * keeps. A negative due is an advance the shop holds, not money owed to
     * it, so the receivable sums only what customers owe.
     */
    async listSummary(tenantId: string, opts: CustomerListFilters, now: Date = new Date()): Promise<CustomerListSummary> {
        const where = customerListWhere(tenantId, opts);
        const monthStart = zonedDayStart(`${zonedDateString(now, opts.timezone).slice(0, 8)}01`, opts.timezone) as Date;
        const owing: Prisma.CustomerWhereInput = { AND: [where, { due_balance: { gt: AMOUNT_EPSILON } }] };
        const [all, fresh, due, segments] = await Promise.all([
            this.db.customer.aggregate({ where, _count: { _all: true }, _sum: { total_spent: true } }),
            this.db.customer.count({ where: { AND: [where, { created_at: { gte: monthStart } }] } }),
            this.db.customer.aggregate({ where: owing, _count: { _all: true }, _sum: { due_balance: true } }),
            this.db.customer.groupBy({ by: ['segment_category'], where, _count: { _all: true } }),
        ]);
        const segmentCount = (name: string) =>
            (segments as Array<{ segment_category: string; _count: { _all: number } }>)
                .find((row) => row.segment_category === name)?._count._all ?? 0;
        const money = (value: unknown) => Math.round(Number(value ?? 0) * 100) / 100;
        return {
            count: all._count._all,
            newThisMonth: fresh,
            withDue: due._count._all,
            receivable: money(due._sum.due_balance),
            totalSpent: money(all._sum.total_spent),
            vip: segmentCount('VIP'),
            atRisk: segmentCount('At-Risk'),
        };
    }

    /**
     * Each customer's most recent sale — the list's "Last sale" column. One
     * query for the whole page (DISTINCT ON over the `(tenant_id, customer_id)`
     * index) rather than a nested `take: 1` include, which Prisma 5 resolves by
     * loading every sale of every customer on the page. Drafts and cancelled
     * entries are not sales the customer made; a limited member sees only the
     * sales at their own branches, as on the customer's detail page.
     */
    private async lastSalesFor(
        tenantId: string,
        customerIds: string[],
        scope: CustomerScope,
    ): Promise<Map<string, CustomerLastSale>> {
        const result = new Map<string, CustomerLastSale>();
        if (customerIds.length === 0) return result;
        const branchFilter = scope
            ? scope.length === 0
                ? Prisma.sql`AND FALSE`
                : Prisma.sql`AND store_id IN (${Prisma.join([...scope])})`
            : Prisma.empty;
        const rows = await this.db.$queryRaw<
            { id: string; customer_id: string; serial_number: string; reference_number: string | null; sale_date: Date; total_amount: Prisma.Decimal }[]
        >`
            SELECT DISTINCT ON (customer_id)
                id, customer_id, serial_number, reference_number, sale_date, total_amount
            FROM "Sale"
            WHERE tenant_id = ${tenantId}
              AND customer_id IN (${Prisma.join(customerIds)})
              AND status NOT IN ('CANCELLED', 'DRAFT')
              ${branchFilter}
            ORDER BY customer_id, sale_date DESC, created_at DESC, id DESC
        `;
        for (const row of rows ?? []) {
            if (!row?.customer_id) continue;
            result.set(row.customer_id, {
                id: row.id,
                serial_number: row.serial_number,
                reference_number: row.reference_number,
                sale_date: row.sale_date,
                total_amount: Number(row.total_amount),
            });
        }
        return result;
    }

    /** A limited member sees the customer's sales at their own branches only. */
    async findOne(tenantId: string, id: string, scope: CustomerScope = null) {
        const customer = await this.db.customer.findFirst({
            where: { id, tenant_id: tenantId, deleted_at: null, ...customerScopeWhere(scope) },
            include: {
                customerGroup: true,
                territory: true,
                salesRep: { select: SALES_REP_SELECT },
                store: { select: { id: true, name: true } },
                sales: {
                    where: saleScopeWhere(scope),
                    include: { items: { include: { product: true } } },
                    orderBy: { sale_date: 'desc' }
                }
            }
        });

        if (!customer) throw new NotFoundException('Customer not found');
        return this.decryptCustomer(customer);
    }

    async getPurchaseHistory(
        tenantId: string,
        id: string,
        params?: { page?: number; limit?: number; from?: string; to?: string },
        scope: CustomerScope = null,
    ) {
        const customer = await this.db.customer.findFirst({
            where: { id, tenant_id: tenantId, ...customerScopeWhere(scope) },
            select: { id: true },
        });
        if (!customer) throw new NotFoundException('Customer not found');

        const page = params?.page ?? 1;
        const limit = Math.min(params?.limit ?? 20, 100);
        const skip = (page - 1) * limit;

        const where: any = { customer_id: id, ...saleScopeWhere(scope) };
        if (params?.from || params?.to) {
            where.sale_date = {};
            if (params?.from) where.sale_date.gte = new Date(params.from);
            if (params?.to) where.sale_date.lte = new Date(params.to);
        }

        const [total, sales] = await Promise.all([
            this.db.sale.count({ where }),
            this.db.sale.findMany({
                where,
                orderBy: { sale_date: 'desc' },
                skip,
                take: limit,
                include: {
                    items: {
                        include: { product: { select: { id: true, name: true } } },
                    },
                    payments: { select: { payment_method: true, amount: true } },
                },
            }),
        ]);

        return {
            data: sales,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        };
    }

    async getSegmentStats(tenantId: string, scope: CustomerScope = null) {
        const customers = await this.db.customer.findMany({
            // Deleted customers left out, as the list these cards sit above
            // leaves them out — otherwise Total disagrees with the list.
            where: { tenant_id: tenantId, deleted_at: null, ...customerScopeWhere(scope) },
            select: { segment_category: true },
        });

        const counts: Record<string, number> = {};
        for (const c of customers) {
            const seg = c.segment_category || 'Regular';
            counts[seg] = (counts[seg] || 0) + 1;
        }

        const total = customers.length;
        return {
            total,
            breakdown: Object.entries(counts).map(([segment, count]) => ({
                segment,
                count,
                percentage: total > 0 ? Math.round((count / total) * 100) : 0,
            })),
        };
    }

    /**
     * `canSetBranch`: only a member who sees every customer may move one to
     * another branch — a limited member could otherwise hand a customer off to
     * a branch they cannot see, or claim one they have no sale with.
     */
    async update(
        tenantId: string,
        id: string,
        dto: UpdateCustomerDto,
        opts: { scope?: CustomerScope; canSetBranch?: boolean } = {},
    ) {
        const customer = await this.db.customer.findFirst({
            where: { id, tenant_id: tenantId, ...customerScopeWhere(opts.scope ?? null) },
        });

        if (!customer) throw new NotFoundException('Customer not found');

        if (dto.phone && dto.phone !== customer.phone) {
            const duplicate = await this.db.customer.findUnique({
                where: {
                    tenant_id_phone: {
                        tenant_id: tenantId,
                        phone: dto.phone,
                    }
                }
            });
            if (duplicate) {
                throw new BadRequestException('A customer with this phone number already exists.');
            }
        }

        if (dto.customer_code && dto.customer_code.trim() !== customer.customer_code) {
            const duplicate = await this.db.customer.findUnique({
                where: {
                    tenant_id_customer_code: {
                        tenant_id: tenantId,
                        customer_code: dto.customer_code.trim(),
                    }
                },
                select: { id: true },
            });
            if (duplicate) {
                throw new BadRequestException(`Customer code "${dto.customer_code.trim()}" is already in use.`);
            }
        }

        const { nid, sales_rep_id, store_id, ...rest } = dto;
        if (rest.customer_code) rest.customer_code = rest.customer_code.trim();
        if (store_id !== undefined && store_id !== customer.store_id && opts.canSetBranch === false) {
            throw new ForbiddenException('Only a member who sees every branch can change a customer\'s branch.');
        }
        const salesRepId = await checkedSalesRepId(this.db, tenantId, sales_rep_id);
        if (store_id === null) throw new BadRequestException('A customer must belong to a branch.');
        const storeId = await this.checkedStoreId(tenantId, store_id);
        const record = await this.db.customer.update({
            where: { id },
            data: {
                ...rest,
                ...(storeId !== undefined ? { store_id: storeId } : {}),
                ...(salesRepId !== undefined ? { sales_rep_id: salesRepId } : {}),
                ...(nid != null ? { nid: this.encryptNid(nid) } : {}),
            },
            include: {
                customerGroup: true,
                territory: true,
                salesRep: { select: SALES_REP_SELECT },
            }
        });
        return this.decryptCustomer(record);
    }

    async getAnalytics(tenantId: string, id: string, scope: CustomerScope = null) {
        const customer = await this.db.customer.findFirst({
            where: { id, tenant_id: tenantId, deleted_at: null, ...customerScopeWhere(scope) },
            select: {
                id: true, name: true, total_spent: true, created_at: true,
                segment_category: true, loyalty_points: true, due_balance: true,
            },
        });
        if (!customer) throw new NotFoundException('Customer not found');

        const [salesCount, lastSale] = await Promise.all([
            this.db.sale.count({ where: { customer_id: id } }),
            this.db.sale.findFirst({
                where: { customer_id: id },
                orderBy: { sale_date: 'desc' },
                select: { sale_date: true, total_amount: true },
            }),
        ]);

        const totalSpent = Number(customer.total_spent);
        const avgOrderValue = salesCount > 0 ? totalSpent / salesCount : 0;
        const daysSinceLastPurchase = lastSale
            ? Math.floor((Date.now() - lastSale.sale_date.getTime()) / 86_400_000)
            : null;

        return {
            customer_id: id,
            total_spent: totalSpent,
            order_count: salesCount,
            avg_order_value: avgOrderValue,
            last_purchase_date: lastSale?.sale_date ?? null,
            days_since_last_purchase: daysSinceLastPurchase,
            loyalty_points: customer.loyalty_points,
            due_balance: Number(customer.due_balance),
            segment: customer.segment_category,
        };
    }

    /**
     * The customer ledger derived from the GENERAL LEDGER — the AR voucher lines
     * tagged to this customer — rather than from CustomerCreditTransaction. Same
     * shape as getCreditLedger so the UI can swap to it; the two are kept side by
     * side so they can be diffed before the parallel table is retired.
     */
    async getGlLedger(
        tenantId: string,
        id: string,
        params?: { from?: string; to?: string },
        scope: CustomerScope = null,
    ) {
        const customer = await this.db.customer.findFirst({
            where: { id, tenant_id: tenantId, deleted_at: null, ...customerScopeWhere(scope) },
            select: { id: true, name: true, phone: true, due_balance: true, credit_limit: true, credit_enabled: true },
        });
        if (!customer) throw new NotFoundException('Customer not found');

        const ledger = await enrichCustomerLedgerWithSales(
            this.db,
            tenantId,
            id,
            await buildPartyLedger(this.db, tenantId, 'CUSTOMER', id, {
                from: params?.from,
                to: params?.to,
                increaseLabel: 'CREDIT_SALE',
                decreaseLabel: 'PAYMENT',
            }),
            params,
        );

        return {
            customer: { id: customer.id, name: customer.name, phone: customer.phone },
            due_balance: Number(customer.due_balance),
            opening_balance: ledger.opening_balance,
            closing_balance: ledger.closing_balance,
            credit_limit: customer.credit_limit ? Number(customer.credit_limit) : null,
            credit_enabled: customer.credit_enabled,
            transactions: ledger.transactions,
            total: ledger.total,
            source: 'general_ledger' as const,
        };
    }

    async getCreditLedger(
        tenantId: string,
        id: string,
        params?: { page?: number; limit?: number; from?: string; to?: string },
        scope: CustomerScope = null,
    ) {
        const customer = await this.db.customer.findFirst({
            where: { id, tenant_id: tenantId, deleted_at: null, ...customerScopeWhere(scope) },
            select: { id: true, name: true, phone: true, due_balance: true, credit_limit: true, credit_enabled: true },
        });
        if (!customer) throw new NotFoundException('Customer not found');

        const page = params?.page ?? 1;
        const limit = Math.min(params?.limit ?? 100, 500);
        const skip = (page - 1) * limit;

        const where: any = { customer_id: id, tenant_id: tenantId };
        let periodStart: Date | null = null;

        if (params?.from || params?.to) {
            where.created_at = {};
            if (params.from) {
                periodStart = new Date(params.from);
                periodStart.setUTCHours(0, 0, 0, 0);
                where.created_at.gte = periodStart;
            }
            if (params.to) {
                const to = new Date(params.to);
                to.setUTCHours(23, 59, 59, 999);
                where.created_at.lte = to;
            }
        }

        let opening_balance = 0;
        if (periodStart) {
            const priorTx = await this.db.customerCreditTransaction.findFirst({
                where: {
                    customer_id: id,
                    tenant_id: tenantId,
                    created_at: { lt: periodStart },
                },
                orderBy: { created_at: 'desc' },
                select: { balance_after: true },
            });
            opening_balance = priorTx ? Number(priorTx.balance_after) : 0;
        }

        const [total, transactions, writtenOff] = await Promise.all([
            this.db.customerCreditTransaction.count({ where }),
            this.db.customerCreditTransaction.findMany({
                where,
                orderBy: { created_at: 'asc' },
                skip,
                take: limit,
                include: { creator: { select: { id: true, name: true } } },
            }),
            // Lifetime, not windowed: "we have forgiven ৳12,000 of this
            // customer's debt" is the number that should decide whether to sell
            // to them on credit again, and a date filter on the ledger below
            // must not quietly change it. Derived rather than denormalized onto
            // Customer so it cannot drift from the rows it sums.
            this.db.customerCreditTransaction.aggregate({
                where: { tenant_id: tenantId, customer_id: id, type: 'WRITE_OFF' },
                _sum: { amount: true },
            }),
        ]);

        const items = transactions.map((tx) => {
            const amount = Number(tx.amount);
            const balanceAfter = Number(tx.balance_after);
            return {
                ...tx,
                amount,
                balance_after: balanceAfter,
                discount_amount: Number(tx.discount_amount ?? 0),
                balance_before: balanceAfter - customerLedgerDueDelta(tx.type, amount, Number(tx.discount_amount ?? 0)),
            };
        });

        const closing_balance = items.length > 0
            ? Number(items[items.length - 1].balance_after)
            : opening_balance;

        const pages = Math.ceil(total / limit);
        return {
            customer: { id: customer.id, name: customer.name, phone: customer.phone },
            due_balance: Number(customer.due_balance),
            written_off_total: Number(writtenOff._sum.amount ?? 0),
            opening_balance,
            closing_balance,
            credit_limit: customer.credit_limit ? Number(customer.credit_limit) : null,
            credit_enabled: customer.credit_enabled,
            transactions: items,
            total,
            page,
            limit,
            pages,
        };
    }

    /**
     * `query.branch` is the branch the payments page shows, already checked by
     * the controller (undefined: every branch the scope allows).
     */
    async listCreditPayments(
        tenantId: string,
        query: Omit<ListCustomerCreditPaymentsQueryDto, 'storeId'> & { timezone: string; scope?: CustomerScope; branch?: string },
    ): Promise<PaginatedResult<any>> {
        const page = query.page ?? 1;
        const limit = Math.min(query.limit ?? 20, 100);
        const skip = (page - 1) * limit;

        const where: any = {
            tenant_id: tenantId,
            type: { in: ['PAYMENT', 'PAYOUT'] },
            ...this.creditRowScopeWhere(query.scope ?? null),
            ...(query.branch ? { store_id: query.branch } : {}),
        };

        if (query.customerId) {
            where.customer_id = query.customerId;
        }

        const created = createdAtRange(query.from, query.to, query.timezone);
        if (created) where.created_at = created;

        if (query.search) {
            where.OR = [
                { payment_number: { contains: query.search, mode: 'insensitive' } },
                { notes: { contains: query.search, mode: 'insensitive' } },
                { customer: { name: { contains: query.search, mode: 'insensitive' } } },
                { customer: { phone: { contains: query.search } } },
            ];
        }

        const [items, total] = await Promise.all([
            this.db.customerCreditTransaction.findMany({
                where,
                include: {
                    customer: { select: { id: true, name: true, phone: true, customer_code: true } },
                    creator: { select: { id: true, name: true } },
                    store: { select: { id: true, name: true, address: true } },
                },
                orderBy: { created_at: 'desc' },
                skip,
                take: limit,
            }),
            this.db.customerCreditTransaction.count({ where }),
        ]);

        const enriched = await this.enrichPaymentsWithVouchers(tenantId, items);
        return paginate(enriched, total, page, limit);
    }

    async getCreditPayment(tenantId: string, paymentId: string, scope: CustomerScope = null) {
        const payment = await this.findCreditPaymentOrThrow(tenantId, paymentId, scope);
        const [enriched] = await this.enrichPaymentsWithVouchers(tenantId, [payment]);
        return enriched;
    }

    /**
     * The serial a new payment would get if saved now, for the entry form to
     * show. Not reserved: a form left blank is numbered at save time, so two
     * operators previewing at once cannot collide.
     */
    async getNextPaymentNumber(tenantId: string, direction?: CustomerPaymentDirectionDto) {
        const txType = this.typeFromDirection(direction ?? CustomerPaymentDirectionDto.RECEIVE);
        return { payment_number: await this.generatePaymentNumber(tenantId, this.db, txType) };
    }

    async updateCreditPayment(
        tenantId: string,
        paymentId: string,
        dto: UpdateCreditPaymentDto,
        storeId?: string,
        scope: CustomerScope = null,
        timeZone?: string,
    ) {
        const payment = await this.findCreditPaymentOrThrow(tenantId, paymentId, scope);
        const oldType = payment.type as 'PAYMENT' | 'PAYOUT';
        const oldAmount = Number(payment.amount);
        const oldDiscount = Number(payment.discount_amount ?? 0);
        const customerId = payment.customer_id;

        const newDirection = dto.direction ?? this.directionFromType(oldType);
        const newType = this.typeFromDirection(newDirection);
        const newAmount = dto.amount ?? oldAmount;
        const newDiscount = dto.discount ?? oldDiscount;
        const newNotes = dto.notes !== undefined ? dto.notes : payment.notes;
        // Kept when not changed: the vouchers are voided and reposted below,
        // and a repost left undated would move an old payment into today.
        const newDate = resolvePaymentDate(dto.date, timeZone) ?? payment.created_at;
        const typedRename = typedSerial(dto.paymentNumber);
        const renamedTo = typedRename && canonicalSerial(typedRename, SERIAL_SERIES);
        const newNumber = renamedTo && renamedTo !== payment.payment_number ? renamedTo : payment.payment_number;
        // Resending the stored method is no change: it keeps posting as it was
        // saved, and is not branch-checked (it may since have been switched
        // off or withdrawn from the branch).
        const newMethod = dto.paymentMethodId && dto.paymentMethodId !== payment.payment_method_id
            ? await resolveCreditPaymentMethod(this.db, tenantId, dto.paymentMethodId, payment.store_id)
            : null;

        return this.db.$transaction(async (tx) => {
            const customer = await tx.customer.findFirst({
                where: { id: customerId, tenant_id: tenantId, deleted_at: null },
                select: { id: true, name: true, due_balance: true },
            });
            if (!customer) throw new NotFoundException('Customer not found');
            if (newNumber && newNumber !== payment.payment_number) {
                await assertSerialFree(tx, 'customerCreditTransaction', tenantId, newNumber, paymentId);
                await assertNotAheadOfSeries(tx, 'CustomerCreditTransaction', tenantId, newNumber, SERIAL_SERIES);
            }

            const dueWithoutPayment = Number(customer.due_balance) - this.dueDelta(oldType, oldAmount, oldDiscount);
            this.assertPaymentSplit(newType, newAmount, newDiscount, dueWithoutPayment);

            await this.voidPaymentLegs(tx, tenantId, paymentId);

            const balanceAfter = dueWithoutPayment + this.dueDelta(newType, newAmount, newDiscount);

            const updated = await tx.customerCreditTransaction.update({
                where: { id: paymentId },
                data: {
                    type: newType,
                    amount: newAmount,
                    discount_amount: newDiscount,
                    balance_after: balanceAfter,
                    notes: newNotes,
                    created_at: newDate,
                    payment_number: newNumber,
                    ...(newMethod ? { payment_method_id: newMethod.id, payment_method_name: newMethod.name } : {}),
                },
                include: {
                    customer: { select: { id: true, name: true, phone: true, customer_code: true } },
                    creator: { select: { id: true, name: true } },
                    store: { select: { id: true, name: true, address: true } },
                },
            });

            await tx.customer.update({
                where: { id: customerId },
                data: { due_balance: balanceAfter },
            });

            // A method left alone reposts to wherever it is linked today.
            const cashAccountId = newMethod
                ? newMethod.account_id ?? undefined
                : await storedPaymentMethodAccountId(tx, tenantId, payment.payment_method_id);

            const posting = await this.postPaymentLegs(tx, {
                tenantId,
                customerId,
                customerName: customer.name,
                paymentId,
                paymentNumber: newNumber ?? paymentId,
                type: newType,
                amount: newAmount,
                discount: newDiscount,
                date: newDate,
                // The payment's own branch (its customer's), not the editor's header.
                storeId: payment.store_id,
                cashAccountId,
            });

            return {
                ...updated,
                posting_status: posting.posting_status,
                voucher_id: posting.voucher_id,
                accounting_voucher_number: posting.voucher_number,
                discount_voucher_id: posting.discount_voucher_id,
                discount_voucher_number: posting.discount_voucher_number,
            };
        }).catch((err) => {
            if (newNumber && isSerialConflict(err)) throw serialTaken(newNumber);
            throw err;
        });
    }

    async deleteCreditPayment(tenantId: string, paymentId: string, scope: CustomerScope = null) {
        const payment = await this.findCreditPaymentOrThrow(tenantId, paymentId, scope);
        const oldType = payment.type as 'PAYMENT' | 'PAYOUT';
        const oldAmount = Number(payment.amount);
        const oldDiscount = Number(payment.discount_amount ?? 0);

        return this.db.$transaction(async (tx) => {
            const customer = await tx.customer.findFirst({
                where: { id: payment.customer_id, tenant_id: tenantId },
                select: { id: true, due_balance: true },
            });
            if (!customer) throw new NotFoundException('Customer not found');

            const newDue = Number(customer.due_balance) - this.dueDelta(oldType, oldAmount, oldDiscount);

            await this.voidPaymentLegs(tx, tenantId, paymentId);

            await tx.customerCreditTransaction.delete({ where: { id: paymentId } });

            await tx.customer.update({
                where: { id: payment.customer_id },
                data: { due_balance: newDue },
            });

            return { deleted: true, id: paymentId };
        });
    }

    async recordCreditPayment(
        tenantId: string,
        id: string,
        userId: string,
        dto: RecordCreditPaymentDto,
        storeId?: string,
        scope: CustomerScope = null,
        timeZone?: string,
    ) {
        const customer = await this.db.customer.findFirst({
            where: { id, tenant_id: tenantId, deleted_at: null, ...customerScopeWhere(scope) },
            select: { id: true, name: true, due_balance: true, store_id: true },
        });
        if (!customer) throw new NotFoundException('Customer not found');

        const openEducationCharge = await this.db.educationFeeCharge.findFirst({
            where: {
                tenant_id: tenantId,
                customer_id: id,
                status: { in: ['ISSUED', 'PART_PAID'] },
            },
            select: { id: true },
        });
        if (openEducationCharge) {
            throw new ConflictException({
                code: 'PAY_VIA_EDUCATION',
                message: 'Collect this customer on Education fees.',
            });
        }

        const direction = dto.direction ?? CustomerPaymentDirectionDto.RECEIVE;
        const txType = this.typeFromDirection(direction);
        const discount = dto.discount ?? 0;

        const currentDue = Number(customer.due_balance);
        this.assertPaymentSplit(txType, dto.amount, discount, currentDue);
        const balanceAfter = currentDue + this.dueDelta(txType, dto.amount, discount);
        const paymentDate = resolvePaymentDate(dto.date, timeZone) ?? new Date();
        const typedRaw = typedSerial(dto.paymentNumber);
        const typed = typedRaw && canonicalSerial(typedRaw, SERIAL_SERIES);
        // Kept outside the transaction so a unique-index race can name it.
        let serial = typed;
        const method = dto.paymentMethodId
            ? await resolveCreditPaymentMethod(this.db, tenantId, dto.paymentMethodId, customer.store_id)
            : null;

        const saved = await this.db.$transaction(async (tx) => {
            if (typed) {
                await assertSerialFree(tx, 'customerCreditTransaction', tenantId, typed);
                await assertNotAheadOfSeries(tx, 'CustomerCreditTransaction', tenantId, typed, SERIAL_SERIES);
            }
            const payment_number = typed ?? await this.generatePaymentNumber(tenantId, tx, txType);
            serial = payment_number;

            const payment = await tx.customerCreditTransaction.create({
                data: {
                    tenant_id: tenantId,
                    customer_id: id,
                    // A payment belongs to its customer's branch.
                    store_id: customer.store_id,
                    type: txType,
                    amount: dto.amount,
                    discount_amount: discount,
                    balance_after: balanceAfter,
                    payment_number,
                    notes: dto.notes,
                    payment_method_id: method?.id,
                    payment_method_name: method?.name,
                    created_by: userId,
                    created_at: paymentDate,
                },
                include: {
                    customer: { select: { id: true, name: true, phone: true, customer_code: true } },
                    creator: { select: { id: true, name: true } },
                    store: { select: { id: true, name: true, address: true } },
                },
            });

            await tx.customer.update({
                where: { id },
                data: { due_balance: balanceAfter },
            });

            const posting = await this.postPaymentLegs(tx, {
                tenantId,
                customerId: id,
                customerName: customer.name,
                paymentId: payment.id,
                paymentNumber: payment_number,
                type: txType,
                amount: dto.amount,
                discount,
                date: paymentDate,
                // The payment's branch — its customer's — so the branch's
                // receivable clears against its own sales.
                storeId: customer.store_id,
                cashAccountId: method?.account_id ?? undefined,
            });

            return { ...payment, ...posting };
        }).catch((err) => {
            if (serial && isSerialConflict(err)) throw serialTaken(serial);
            throw err;
        });

        if (txType === 'PAYMENT' && dto.amount > 0.005) {
            this.textCustomerAboutPayment(tenantId, dto.amount, saved);
        }
        return saved;
    }

    /**
     * After a payment is on the books. Skipped when SMS is off, and the send
     * itself skips a number that is not a mobile. A failure here never undoes
     * the payment.
     */
    private textCustomerAboutPayment(
        tenantId: string,
        amount: number,
        saved: {
            payment_number: string;
            balance_after: unknown;
            customer?: { name?: string | null; phone?: string | null } | null;
        },
    ): void {
        const phone = saved.customer?.phone;
        if (!phone || !saved.payment_number) return;

        void this.db.tenant.findUnique({
            where: { id: tenantId },
            select: { name: true, sms_enabled: true, sms_on_credit_payment: true },
        }).then((tenant) => {
            if (!tenant?.sms_enabled || !tenant.sms_on_credit_payment) return;
            return this.smsService.sendCustomerPaymentNotice({
                phone,
                customerName: saved.customer?.name ?? 'Customer',
                shopName: tenant.name,
                amount,
                paymentNumber: saved.payment_number,
                balanceAfter: Number(saved.balance_after),
                tenantId,
            });
        }).catch((err) => {
            this.logger.warn(`Failed to send payment SMS for ${saved.payment_number}: ${err}`);
        });
    }

    /**
     * Forgives a customer debt the shop has given up on collecting.
     *
     * Posts Dr Bad Debt Expense / Cr Accounts Receivable, tagged to the
     * customer, and settles the same amount on the parallel credit ledger in
     * the one transaction — AR is kept twice in this system, and a write-off
     * that moved only the GL would leave the customer showing a due forever
     * while `reconcile:balances` reported a diff that was not a bug.
     *
     * The sale's revenue is NOT reversed. The goods were delivered and the
     * invoice was real; what failed is collection, so the loss is an expense.
     * Reversing revenue instead would also restate a Mushak 6.3 that NBR
     * already holds a copy of.
     */
    async writeOffDebt(
        tenantId: string,
        id: string,
        userId: string,
        dto: WriteOffCustomerDebtDto,
        storeId?: string,
        scope: CustomerScope = null,
    ) {
        const customer = await this.db.customer.findFirst({
            where: { id, tenant_id: tenantId, deleted_at: null, ...customerScopeWhere(scope) },
            select: { id: true, name: true, due_balance: true, credit_enabled: true, store_id: true },
        });
        if (!customer) throw new NotFoundException('Customer not found');

        if (dto.amount <= 0) throw new BadRequestException('Amount must be positive');

        const currentDue = Number(customer.due_balance);
        if (currentDue <= AMOUNT_EPSILON) {
            throw new BadRequestException(
                `${customer.name} owes nothing, so there is no debt to write off.`,
            );
        }
        // Writing off more than is owed would conjure a credit balance out of
        // nothing and overstate the expense. A partial write-off is ordinary —
        // a customer who settles part of a debt leaves the rest to forgive —
        // but it can never exceed what is on the ledger.
        if (dto.amount > currentDue + AMOUNT_EPSILON) {
            throw new BadRequestException(
                `Cannot write off ৳${dto.amount.toFixed(2)}: ${customer.name} owes `
                + `৳${currentDue.toFixed(2)}.`,
            );
        }

        const balanceAfter = currentDue - dto.amount;
        const writeOffDate = dto.date ? new Date(dto.date) : new Date();
        // Default ON: the write-off drops due_balance, and assertCustomerCreditForSale
        // gates credit sales on that figure — so doing nothing here would hand the
        // customer their whole credit limit back the moment they failed to pay it.
        const disableCredit = dto.disableCredit ?? true;

        return this.db.$transaction(async (tx) => {
            const payment_number = await this.generatePaymentNumber(tenantId, tx, 'WRITE_OFF');

            const writeOff = await tx.customerCreditTransaction.create({
                data: {
                    tenant_id: tenantId,
                    customer_id: id,
                    store_id: customer.store_id,
                    type: 'WRITE_OFF',
                    amount: dto.amount,
                    balance_after: balanceAfter,
                    payment_number,
                    reference_type: 'BAD_DEBT',
                    reference_id: dto.reason,
                    notes: dto.notes,
                    created_by: userId,
                    created_at: writeOffDate,
                },
                include: {
                    customer: { select: { id: true, name: true, phone: true, customer_code: true } },
                    creator: { select: { id: true, name: true } },
                },
            });

            await tx.customer.update({
                where: { id },
                data: {
                    due_balance: balanceAfter,
                    ...(disableCredit ? { credit_enabled: false } : {}),
                },
            });

            const posting = await autoPostFromRules({
                tx,
                tenantId,
                eventType: 'bad_debt_write_off',
                conditionKey: 'none',
                sourceModule: 'customers',
                sourceType: 'customer_write_off',
                sourceId: writeOff.id,
                amount: dto.amount,
                description: `Bad debt written off — ${customer.name}`,
                referenceNumber: payment_number,
                date: writeOffDate,
                storeId,
                partyType: 'CUSTOMER',
                partyId: id,
            });

            return {
                ...writeOff,
                reason: dto.reason,
                credit_disabled: disableCredit,
                posting_status: posting.postingStatus,
                voucher_id: posting.voucherId ?? null,
                voucher_number: posting.voucherNumber ?? null,
            };
        });
    }

    /**
     * Undoes a write-off, putting the debt back on the customer's ledger.
     *
     * Deletes the voucher rather than posting a contra entry, which is what
     * `deleteCreditPayment` does for a mistaken payment and what the fiscal
     * lock inside `voidAutoPostedVoucher` is written to guard: a closed period
     * refuses the reversal instead of silently reopening itself.
     *
     * This is also how a LATER RECOVERY is handled — reverse the write-off, then
     * record the payment normally — because a recovery cannot post as an
     * ordinary `customer_payment`: that rule credits Accounts Receivable, and
     * after a write-off there is no receivable left to credit. Note the expense
     * comes back out of the period the write-off was posted in, so a recovery
     * that crosses a fiscal year needs the period reopened or a manual journal.
     */
    async reverseWriteOff(tenantId: string, writeOffId: string, scope: CustomerScope = null) {
        const writeOff = await this.db.customerCreditTransaction.findFirst({
            where: { id: writeOffId, tenant_id: tenantId, type: 'WRITE_OFF', ...this.creditRowScopeWhere(scope) },
            select: { id: true, customer_id: true, amount: true },
        });
        if (!writeOff) throw new NotFoundException('Write-off not found');

        return this.db.$transaction(async (tx) => {
            const customer = await tx.customer.findFirst({
                where: { id: writeOff.customer_id, tenant_id: tenantId },
                select: { id: true, name: true, due_balance: true },
            });
            if (!customer) throw new NotFoundException('Customer not found');

            await voidAutoPostedVoucher(tx, tenantId, 'bad_debt_write_off', writeOffId);

            await tx.customerCreditTransaction.delete({ where: { id: writeOffId } });

            const restoredDue = Number(customer.due_balance) + Number(writeOff.amount);
            await tx.customer.update({
                where: { id: customer.id },
                data: { due_balance: restoredDue },
            });

            // `credit_enabled` is deliberately left as it is. The write-off may
            // have turned it off, or an owner may have done so independently,
            // and the two are indistinguishable from this row — so letting the
            // customer buy on credit again stays a deliberate act on their
            // record rather than a side effect of undoing a write-off.
            return { reversed: true, id: writeOffId, due_balance: restoredDue };
        });
    }

    /** Every debt this workspace has forgiven — the bad-debt register. */
    async listWriteOffs(
        tenantId: string,
        query: ListCustomerWriteOffsQueryDto & { timezone: string; scope?: CustomerScope },
    ): Promise<PaginatedResult<any>> {
        const page = query.page ?? 1;
        const limit = Math.min(query.limit ?? 20, 100);
        const skip = (page - 1) * limit;

        const where: any = { tenant_id: tenantId, type: 'WRITE_OFF', ...this.creditRowScopeWhere(query.scope ?? null) };
        if (query.customerId) where.customer_id = query.customerId;
        // The reason rides in reference_id beside reference_type 'BAD_DEBT'; see
        // writeOffDebt. No column was added for it because the reason never
        // steers a posting — it is a label on the row.
        if (query.reason) where.reference_id = query.reason;

        const created = createdAtRange(query.from, query.to, query.timezone);
        if (created) where.created_at = created;

        const [items, total] = await Promise.all([
            this.db.customerCreditTransaction.findMany({
                where,
                include: {
                    customer: { select: { id: true, name: true, phone: true, customer_code: true } },
                    creator: { select: { id: true, name: true } },
                },
                orderBy: { created_at: 'desc' },
                skip,
                take: limit,
            }),
            this.db.customerCreditTransaction.count({ where }),
        ]);

        const enriched = await this.enrichPaymentsWithVouchers(tenantId, items, 'bad_debt_write_off');
        return paginate(
            enriched.map((item: any) => ({ ...item, reason: item.reference_id })),
            total,
            page,
            limit,
        );
    }

    /**
     * Customer Dues Summary: every customer in `scope` with what they owe now.
     *
     * The due is `due_balance`, the live balance the Customers list shows and a
     * sale's "previous due" is worked back from. Square and in-credit customers
     * are listed too — the page decides what to hide.
     *
     * `me` is the caller's own employee record, so the page can offer the
     * customers they are the sales rep for; null when their login is linked to
     * no employee.
     */
    async getDuesSummary(tenantId: string, userId: string | undefined, scope: CustomerScope = null) {
        const [customers, me] = await Promise.all([
            this.db.customer.findMany({
                where: { tenant_id: tenantId, deleted_at: null, ...customerScopeWhere(scope) },
                select: {
                    id: true,
                    name: true,
                    customer_code: true,
                    phone: true,
                    due_balance: true,
                    store: { select: { id: true, name: true } },
                    salesRep: { select: SALES_REP_SELECT },
                },
                orderBy: [{ due_balance: 'desc' }, { name: 'asc' }],
            }),
            this.ownEmployee(tenantId, userId),
        ]);

        return {
            me,
            rows: customers.map(({ salesRep, due_balance, ...customer }) => ({
                ...customer,
                due_balance: Number(due_balance),
                sales_rep: salesRep ?? null,
            })),
        };
    }

    /**
     * Who owes money, and how old each unpaid taka is.
     *
     * Aged from the SAME ledger that produces `due_balance`, not from credit
     * sales alone. The original version read `type: 'CREDIT_SALE'` and nothing
     * else, so every payment, payout and return adjustment was invisible to it
     * and the report showed lifetime credit sales as though none had ever been
     * settled. `ageBalance` applies each receipt to the oldest open charge, the
     * way the shopkeeper does on paper, and ages only what survives.
     *
     * `customerLedgerDueDelta` is the single place that knows which transaction types
     * raise a due and which settle one, so this report cannot disagree with the
     * customer's own statement about what a row means.
     *
     * `asOf` (a `YYYY-MM-DD` in the tenant's zone) ages the ledger as it stood
     * at the end of that day: later rows are not read, and every charge is aged
     * from that day rather than from today. Each row carries the customer's
     * branch, sales rep, group and territory for the page to filter on, and
     * `me` is the caller's own employee record, as in `getDuesSummary`.
     */
    async getDueAgingReport(
        tenantId: string,
        scope: CustomerScope = null,
        opts: { userId?: string; asOf?: string; timezone?: string } = {},
    ) {
        const now = new Date();
        const upTo = opts.asOf ? zonedDayRange(undefined, opts.asOf, opts.timezone)?.lte : undefined;
        const asOf = upTo && upTo < now ? upTo : now;

        const [transactions, me] = await Promise.all([
            this.db.customerCreditTransaction.findMany({
                where: {
                    tenant_id: tenantId,
                    ...this.creditRowScopeWhere(scope),
                    ...(upTo ? { created_at: { lte: upTo } } : {}),
                },
                select: {
                    customer_id: true,
                    type: true,
                    amount: true,
                    discount_amount: true,
                    created_at: true,
                },
                orderBy: { created_at: 'asc' },
            }),
            this.ownEmployee(tenantId, opts.userId),
        ]);

        const byCustomer = new Map<string, {
            entries: AgingEntry[];
            lastPayment: { date: Date; amount: number } | null;
        }>();

        for (const tx of transactions) {
            let ledger = byCustomer.get(tx.customer_id);
            if (!ledger) {
                ledger = { entries: [], lastPayment: null };
                byCustomer.set(tx.customer_id, ledger);
            }
            ledger.entries.push({
                date: tx.created_at,
                delta: customerLedgerDueDelta(tx.type, Number(tx.amount), Number(tx.discount_amount ?? 0)),
            });
            // Rows come oldest first, so the last payment seen is the latest.
            if (tx.type === 'PAYMENT') ledger.lastPayment = { date: tx.created_at, amount: Number(tx.amount) };
        }

        const owing = [];
        for (const [customerId, { entries, lastPayment }] of byCustomer) {
            const aged = ageBalance(entries, asOf);
            if (aged.outstanding <= 0) continue;
            owing.push({ customerId, aged, lastPayment });
        }
        if (owing.length === 0) return { me, rows: [] };

        const customers = await this.db.customer.findMany({
            where: { tenant_id: tenantId, id: { in: owing.map((o) => o.customerId) } },
            select: {
                id: true,
                name: true,
                phone: true,
                customer_code: true,
                store: { select: { id: true, name: true } },
                salesRep: { select: SALES_REP_SELECT },
                customerGroup: { select: { id: true, name: true } },
                territory: { select: { id: true, name: true } },
            },
        });
        const customerById = new Map(customers.map((c) => [c.id, c]));

        const rows = owing.flatMap(({ customerId, aged, lastPayment }) => {
            const found = customerById.get(customerId);
            if (!found) return [];
            const { store, salesRep, customerGroup, territory, ...customer } = found;
            return [{
                customer,
                store,
                sales_rep: salesRep ?? null,
                customer_group: customerGroup ?? null,
                territory: territory ?? null,
                last_payment: lastPayment && { ...lastPayment, days_ago: ageInDays(lastPayment.date, asOf) },
                bucket_0_30: aged.buckets.current,
                bucket_31_60: aged.buckets.overdue_31_60,
                bucket_61_90: aged.buckets.overdue_61_90,
                bucket_90_plus: aged.buckets.overdue_90_plus,
                total: aged.outstanding,
            }];
        });
        rows.sort((a, b) => b.total - a.total);

        return { me, rows };
    }

    /** The caller's own employee record; null without a user or when their login is linked to none. */
    private async ownEmployee(tenantId: string, userId: string | undefined) {
        if (!userId) return null;
        const employee = await this.db.employee.findFirst({
            where: { tenant_id: tenantId, user_id: userId, deleted_at: null },
            select: SALES_REP_SELECT,
        });
        return employee ?? null;
    }

    async importRows(
        tenantId: string,
        rows: Record<string, unknown>[],
        mode: 'skip' | 'upsert',
        /** The branch rows without their own go to: the one picked for the file, else the header branch. */
        storeId?: string,
        /** An upsert may not overwrite a customer outside the importer's scope, nor add one to a branch outside it. */
        scope: CustomerScope = null,
    ): Promise<ImportResult> {
        const branchOf = await makeImportBranchResolver(this.db, tenantId, scope);
        const text = (value: unknown): string | null => {
            if (value === undefined || value === null) return null;
            return String(value).trim() || null;
        };

        const resolveGroupId = async (name: string | null): Promise<string | null> => {
            if (!name) return null;
            const group = await this.db.customerGroup.findFirst({
                where: { tenant_id: tenantId, name: { equals: name, mode: 'insensitive' } },
                select: { id: true },
            });
            return group?.id ?? null;
        };

        return runImport(rows, mode, tenantId, {
            requiredFields: ['name'],
            castRow: (raw) => ({
                customer_code: text(raw.customer_code),
                name: String(raw.name ?? '').trim(),
                owner_name: text(raw.owner_name),
                phone: text(raw.phone),
                email: text(raw.email),
                address: text(raw.address),
                customer_group_name: text(raw.customer_group_name),
                branch: text(raw.branch),
            }),
            findDuplicate: async (row) => {
                if (row.customer_code) {
                    const byCode = await this.db.customer.findUnique({
                        where: {
                            tenant_id_customer_code: { tenant_id: tenantId, customer_code: row.customer_code },
                        },
                        select: { id: true },
                    });
                    if (byCode) return byCode.id;
                }
                if (row.phone) {
                    const byPhone = await this.db.customer.findUnique({
                        where: { tenant_id_phone: { tenant_id: tenantId, phone: row.phone } },
                        select: { id: true },
                    });
                    if (byPhone) return byPhone.id;
                }
                if (row.email) {
                    const byEmail = await this.db.customer.findFirst({
                        where: { tenant_id: tenantId, email: row.email },
                        select: { id: true },
                    });
                    if (byEmail) return byEmail.id;
                }
                return null;
            },
            create: async (row) => {
                const rowStoreId = branchOf(row.branch) ?? storeId;
                if (!rowStoreId) throw new BadRequestException('no branch — pick one for the file or fill the branch column');
                const customer_group_id = await resolveGroupId(row.customer_group_name);
                await this.withCustomerCode(tenantId, row.customer_code, (customer_code) =>
                    this.db.customer.create({
                        data: {
                            tenant_id: tenantId,
                            customer_code,
                            name: row.name,
                            owner_name: row.owner_name,
                            phone: row.phone,
                            email: row.email,
                            address: row.address,
                            customer_group_id,
                            store_id: rowStoreId,
                        },
                    }),
                );
            },
            update: async (id, row) => {
                if (scope && !(await this.db.customer.count({ where: { id, ...customerScopeWhere(scope) } }))) {
                    throw new BadRequestException('matches a customer of another branch — not updated');
                }
                const customer_group_id =
                    row.customer_group_name !== null ? await resolveGroupId(row.customer_group_name) : undefined;
                await this.db.customer.update({
                    where: { id },
                    data: {
                        name: row.name,
                        ...(row.owner_name !== null ? { owner_name: row.owner_name } : {}),
                        ...(row.phone !== null ? { phone: row.phone } : {}),
                        ...(row.email !== null ? { email: row.email } : {}),
                        ...(row.address !== null ? { address: row.address } : {}),
                        ...(customer_group_id !== undefined ? { customer_group_id } : {}),
                    },
                });
            },
        });
    }
}
