import { BadRequestException, Injectable } from '@nestjs/common';
import { StorePermission } from '@erp71/shared-types';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { issueDocumentNumber } from '../database/document-number.utils';
import { paginatedFindMany } from '../common/list-pagination.util';
import { autoPostFromRules, voidAutoPostedVoucher } from '../accounting/posting.utils';
import { allocateTenders, resolveTenders } from '../accounting/payment-account.util';
import { assertCustomerCreditForSale, customerLedgerDueDelta } from '../customers/customer-credit.utils';
import { nextCustomerCreditNumber } from '../customers/customer-payment-number.util';
import { serviceBadRequest, serviceForbidden, serviceNotFound } from './service-errors';
import { assertTransition } from './service-transitions';
import { hasPermissionAtStore } from './service-access';
import { AdjustBillDto, CollectBillDto, ListBillsQueryDto } from './bills.dto';

const BILL_INCLUDE = {
    lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
    workOrder: {
        select: {
            id: true,
            work_order_number: true,
            warranty_mode: true,
            spares_seq: true,
            customerObject: {
                select: {
                    serial_number: true,
                    customer: { select: { id: true, name: true, phone: true } },
                },
            },
        },
    },
    store: { select: { id: true, name: true } },
};

type BillLineInput = {
    kind: 'SPARE' | 'VISIT' | 'LABOUR' | 'ADJUSTMENT';
    product_id?: string | null;
    quantity: number;
    unit_price: number;
    line_total: number;
    description?: string | null;
};

@Injectable()
export class BillsService {
    constructor(private readonly db: DatabaseService) {}

    async findAll(ctx: TenantContext, query: ListBillsQueryDto, storeId?: string) {
        const where: Record<string, unknown> = { tenant_id: ctx.tenantId };
        if (storeId) where.store_id = storeId;
        if (query.status) where.status = query.status;
        if (query.search?.trim()) {
            const q = query.search.trim();
            where.OR = [
                { bill_number: { contains: q, mode: 'insensitive' } },
                { workOrder: { work_order_number: { contains: q, mode: 'insensitive' } } },
            ];
        }
        return paginatedFindMany({
            findMany: (args) => this.db.serviceBill.findMany({ ...args, include: BILL_INCLUDE }),
            count: (args) => this.db.serviceBill.count(args as any),
            where,
            orderBy: { created_at: 'desc' },
            page: query.page,
            limit: query.limit,
        });
    }

    async findOne(ctx: TenantContext, id: string) {
        const row = await this.db.serviceBill.findFirst({
            where: { id, tenant_id: ctx.tenantId },
            include: BILL_INCLUDE,
        });
        if (!row) serviceNotFound('BILL_NOT_FOUND', 'Service bill was not found.');
        return row;
    }

    async estimate(ctx: TenantContext, workOrderId: string) {
        return this.db.$transaction(async (tx) => {
            await this.assertCanManage(tx, ctx, workOrderId);
            const wo = await this.loadWorkOrder(tx, ctx.tenantId, workOrderId);
            assertTransition(wo.status as 'IN_PROGRESS', 'estimateBill');

            const existing = await tx.serviceBill.findFirst({
                where: { tenant_id: ctx.tenantId, work_order_id: wo.id, status: { not: 'VOID' } },
            });
            if (existing && existing.status !== 'DRAFT' && existing.status !== 'ESTIMATED') {
                serviceBadRequest('BILL_ALREADY_CONFIRMED', 'Void the confirmed bill before estimating again.');
            }

            const warranty = wo.warranty_mode === 'WARRANTY';
            const lines = warranty ? [] : await this.buildEstimateLines(tx, ctx.tenantId, wo);
            const subtotal = roundMoney(lines.reduce((sum, line) => sum + line.line_total, 0));
            const tax = 0;
            const total = roundMoney(subtotal + tax);
            const status = warranty || total <= 0.005 ? 'CONFIRMED' : 'ESTIMATED';
            const now = new Date();

            const payload = {
                status,
                subtotal,
                tax,
                total,
                paid: 0,
                estimated_at: now,
                spares_seq_at_estimate: wo.spares_seq,
                customer_confirmed_at: status === 'CONFIRMED' ? now : null,
            };

            if (existing) {
                await tx.serviceBillLine.deleteMany({ where: { bill_id: existing.id } });
                if (lines.length) {
                    await tx.serviceBillLine.createMany({
                        data: lines.map((line) => ({ bill_id: existing.id, ...line })),
                    });
                }
                return tx.serviceBill.update({
                    where: { id: existing.id },
                    data: payload,
                    include: { lines: true },
                });
            }

            const billNumber = await issueDocumentNumber(tx, {
                tenantId: ctx.tenantId,
                docType: 'SERVICE_BILL',
                storeId: wo.store_id,
                isTaken: async (candidate) => Boolean(
                    await tx.serviceBill.findFirst({
                        where: { tenant_id: ctx.tenantId, bill_number: candidate },
                        select: { id: true },
                    }),
                ),
            });
            return tx.serviceBill.create({
                data: {
                    tenant_id: ctx.tenantId,
                    store_id: wo.store_id,
                    work_order_id: wo.id,
                    bill_number: billNumber,
                    ...payload,
                    lines: { create: lines },
                },
                include: { lines: true },
            });
        });
    }

    async confirm(ctx: TenantContext, workOrderId: string) {
        return this.db.$transaction(async (tx) => {
            await this.assertCanManage(tx, ctx, workOrderId);
            const wo = await this.loadWorkOrder(tx, ctx.tenantId, workOrderId);
            assertTransition(wo.status as 'IN_PROGRESS', 'confirmBill');
            const bill = await tx.serviceBill.findFirst({
                where: { tenant_id: ctx.tenantId, work_order_id: wo.id, status: { not: 'VOID' } },
            });
            if (!bill) serviceBadRequest('BILL_NOT_ESTIMATED', 'Estimate the bill before confirming.');
            if (bill.status === 'CONFIRMED' || bill.status === 'COLLECTED') {
                serviceBadRequest('BILL_ALREADY_CONFIRMED', 'This bill is already confirmed.');
            }
            if ((bill.spares_seq_at_estimate ?? 0) !== wo.spares_seq) {
                serviceBadRequest('BILL_STALE', 'A spare changed after this estimate. Estimate again.');
            }

            const total = Number(bill.total);
            const customer = await this.loadCustomer(tx, ctx.tenantId, wo);
            if (total > 0.005) {
                try {
                    assertCustomerCreditForSale(customer, total);
                } catch (err) {
                    if (err instanceof BadRequestException) {
                        serviceBadRequest('CREDIT_LIMIT', badRequestMessage(err, 'Credit limit exceeded.'));
                    }
                    throw err;
                }
                const delta = customerLedgerDueDelta('SERVICE_INVOICE', total);
                const balanceAfter = Number(customer.due_balance) + delta;
                await tx.customer.update({
                    where: { id: customer.id },
                    data: { due_balance: { increment: delta } },
                });
                await tx.customerCreditTransaction.create({
                    data: {
                        tenant_id: ctx.tenantId,
                        customer_id: customer.id,
                        store_id: customer.store_id,
                        type: 'SERVICE_INVOICE',
                        amount: total,
                        balance_after: balanceAfter,
                        reference_type: 'SERVICE_BILL',
                        reference_id: bill.id,
                        created_by: ctx.userId,
                    },
                });
                await autoPostFromRules({
                    tx,
                    tenantId: ctx.tenantId,
                    eventType: 'service_invoice',
                    conditionKey: 'payment_mode',
                    conditionValue: 'credit',
                    sourceModule: 'service',
                    sourceType: 'service_bill',
                    sourceId: bill.id,
                    amount: total,
                    description: `Service invoice ${bill.bill_number}`,
                    referenceNumber: bill.bill_number,
                    storeId: bill.store_id,
                    partyType: 'CUSTOMER',
                    partyId: customer.id,
                });
            }

            return tx.serviceBill.update({
                where: { id: bill.id },
                data: { status: 'CONFIRMED', customer_confirmed_at: new Date() },
                include: { lines: true },
            });
        });
    }

    async collect(ctx: TenantContext, workOrderId: string, dto: CollectBillDto) {
        return this.db.$transaction(async (tx) => {
            await this.assertCanManage(tx, ctx, workOrderId);
            const wo = await this.loadWorkOrder(tx, ctx.tenantId, workOrderId);
            assertTransition(wo.status as 'IN_PROGRESS', 'collectBill');
            const bill = await tx.serviceBill.findFirst({
                where: { tenant_id: ctx.tenantId, work_order_id: wo.id, status: { not: 'VOID' } },
            });
            if (!bill) serviceNotFound('BILL_NOT_FOUND', 'Service bill was not found.');
            if (bill.status !== 'CONFIRMED') {
                serviceBadRequest('BILL_NOT_CONFIRMED', 'Collect is only allowed on a confirmed bill.');
            }
            const tendered = roundMoney(dto.tenders.reduce((sum, row) => sum + Number(row.amount), 0));
            if (tendered <= 0.005) {
                serviceBadRequest('COLLECT_AMOUNT', 'Enter a payment amount.');
            }
            const paid = roundMoney(Number(bill.paid) + tendered);
            const customer = await this.loadCustomer(tx, ctx.tenantId, wo);
            const resolved = await resolveTenders(
                tx,
                ctx.tenantId,
                bill.store_id,
                dto.tenders.map((tender) => ({
                    paymentMethodId: tender.paymentMethodId,
                    paymentMethod: '',
                    amount: tender.amount,
                })),
            );
            const delta = customerLedgerDueDelta('PAYMENT', tendered);
            const balanceAfter = Number(customer.due_balance) + delta;
            const paymentNumber = await nextCustomerCreditNumber(ctx.tenantId, tx, 'PAYMENT');
            const cct = await tx.customerCreditTransaction.create({
                data: {
                    tenant_id: ctx.tenantId,
                    customer_id: customer.id,
                    store_id: customer.store_id,
                    type: 'PAYMENT',
                    amount: tendered,
                    balance_after: balanceAfter,
                    reference_type: 'SERVICE_BILL',
                    reference_id: bill.id,
                    payment_number: paymentNumber,
                    payment_method_id: dto.tenders[0]?.paymentMethodId,
                    created_by: ctx.userId,
                },
            });
            await tx.customer.update({
                where: { id: customer.id },
                data: { due_balance: { increment: delta } },
            });
            const { lines } = allocateTenders(resolved, tendered);
            await autoPostFromRules({
                tx,
                tenantId: ctx.tenantId,
                eventType: 'customer_payment',
                conditionKey: 'payment_direction',
                conditionValue: 'receive',
                sourceModule: 'service',
                sourceType: 'service_bill_collect',
                sourceId: cct.id,
                amount: tendered,
                description: `Service collect ${bill.bill_number}`,
                referenceNumber: paymentNumber,
                storeId: bill.store_id,
                partyType: 'CUSTOMER',
                partyId: customer.id,
                ...(lines.length ? { tenderLegs: { side: 'debit' as const, lines } } : {}),
            });
            const collected = paid + 0.005 >= Number(bill.total);
            return tx.serviceBill.update({
                where: { id: bill.id },
                data: {
                    paid,
                    status: collected ? 'COLLECTED' : 'CONFIRMED',
                    collected_at: collected ? new Date() : bill.collected_at,
                },
                include: { lines: true },
            });
        });
    }

    async voidBill(ctx: TenantContext, workOrderId: string) {
        return this.db.$transaction(async (tx) => {
            await this.assertCanManage(tx, ctx, workOrderId);
            const wo = await this.loadWorkOrder(tx, ctx.tenantId, workOrderId);
            const bill = await tx.serviceBill.findFirst({
                where: { tenant_id: ctx.tenantId, work_order_id: wo.id, status: { not: 'VOID' } },
            });
            if (!bill) serviceNotFound('BILL_NOT_FOUND', 'Service bill was not found.');
            if (bill.status !== 'CONFIRMED') {
                serviceBadRequest('BILL_NOT_CONFIRMED', 'Only a confirmed unpaid bill can be voided.');
            }
            if (Number(bill.paid) > 0.005) {
                serviceBadRequest('BILL_ALREADY_COLLECTED', 'A bill with a collection cannot be voided.');
            }
            const total = Number(bill.total);
            await voidAutoPostedVoucher(tx, ctx.tenantId, 'service_invoice', bill.id);
            if (total > 0.005) {
                const customer = await this.loadCustomer(tx, ctx.tenantId, wo);
                const delta = customerLedgerDueDelta('SERVICE_INVOICE', -total);
                const balanceAfter = Number(customer.due_balance) + delta;
                await tx.customer.update({
                    where: { id: customer.id },
                    data: { due_balance: { increment: delta } },
                });
                await tx.customerCreditTransaction.create({
                    data: {
                        tenant_id: ctx.tenantId,
                        customer_id: customer.id,
                        store_id: customer.store_id,
                        type: 'SERVICE_INVOICE',
                        amount: -total,
                        balance_after: balanceAfter,
                        reference_type: 'SERVICE_BILL',
                        reference_id: bill.id,
                        notes: 'VOID',
                        created_by: ctx.userId,
                    },
                });
            }
            return tx.serviceBill.update({
                where: { id: bill.id },
                data: { status: 'VOID' },
                include: { lines: true },
            });
        });
    }

    async adjust(ctx: TenantContext, workOrderId: string, dto: AdjustBillDto) {
        return this.db.$transaction(async (tx) => {
            await this.assertCanManage(tx, ctx, workOrderId);
            const wo = await this.loadWorkOrder(tx, ctx.tenantId, workOrderId);
            const bill = await tx.serviceBill.findFirst({
                where: { tenant_id: ctx.tenantId, work_order_id: wo.id, status: { not: 'VOID' } },
            });
            if (!bill || bill.status !== 'ESTIMATED') {
                serviceBadRequest('BILL_NOT_ESTIMATED', 'Adjust only while the bill is estimated.');
            }
            const amount = roundMoney(dto.amount);
            const existingAdj = await tx.serviceBillLine.findFirst({
                where: { bill_id: bill.id, kind: 'ADJUSTMENT' },
            });
            if (existingAdj) {
                await tx.serviceBillLine.update({
                    where: { id: existingAdj.id },
                    data: {
                        unit_price: amount,
                        line_total: amount,
                        quantity: 1,
                        description: dto.description ?? 'Adjustment',
                    },
                });
            } else {
                await tx.serviceBillLine.create({
                    data: {
                        bill_id: bill.id,
                        kind: 'ADJUSTMENT',
                        quantity: 1,
                        unit_price: amount,
                        line_total: amount,
                        description: dto.description ?? 'Adjustment',
                    },
                });
            }
            const lines = await tx.serviceBillLine.findMany({ where: { bill_id: bill.id } });
            const subtotal = roundMoney(lines.reduce((sum, line) => sum + Number(line.line_total), 0));
            const status = subtotal <= 0.005 ? 'CONFIRMED' : 'ESTIMATED';
            return tx.serviceBill.update({
                where: { id: bill.id },
                data: {
                    subtotal,
                    tax: 0,
                    total: subtotal,
                    status,
                    customer_confirmed_at: status === 'CONFIRMED' ? new Date() : bill.customer_confirmed_at,
                },
                include: { lines: true },
            });
        });
    }

    private async assertCanManage(tx: any, ctx: TenantContext, workOrderId: string) {
        const wo = await tx.serviceWorkOrder.findFirst({
            where: { id: workOrderId, tenant_id: ctx.tenantId },
            select: { store_id: true },
        });
        if (!wo) serviceNotFound('WORK_ORDER_NOT_FOUND', 'Work order was not found.');
        const allowed = await hasPermissionAtStore(tx, ctx, wo.store_id, 'MANAGE_SERVICE_BILL' as StorePermission);
        if (!allowed) serviceForbidden('BILL_FORBIDDEN', 'Managing a service bill requires MANAGE_SERVICE_BILL.');
    }

    private async loadWorkOrder(tx: any, tenantId: string, workOrderId: string) {
        const wo = await tx.serviceWorkOrder.findFirst({
            where: { id: workOrderId, tenant_id: tenantId },
            include: {
                customerObject: { include: { customer: true } },
                spareIssues: { include: { lines: { include: { product: true } } } },
            },
        });
        if (!wo) serviceNotFound('WORK_ORDER_NOT_FOUND', 'Work order was not found.');
        return wo;
    }

    private async loadCustomer(tx: any, tenantId: string, wo: any) {
        const customerId = wo.customerObject?.customer_id ?? wo.customerObject?.customer?.id;
        const customer = await tx.customer.findFirst({
            where: { id: customerId, tenant_id: tenantId },
        });
        if (!customer) serviceNotFound('CUSTOMER_NOT_FOUND', 'Customer was not found.');
        return customer;
    }

    private async buildEstimateLines(tx: any, tenantId: string, wo: any): Promise<BillLineInput[]> {
        const net = new Map<string, { qty: number; product: any }>();
        for (const issue of wo.spareIssues ?? []) {
            for (const line of issue.lines ?? []) {
                const current = net.get(line.product_id) ?? { qty: 0, product: line.product };
                current.qty += line.role === 'RETURNED' ? -line.quantity : line.quantity;
                current.product = line.product ?? current.product;
                net.set(line.product_id, current);
            }
        }
        const productIds = [...net.keys()].filter((id) => (net.get(id)?.qty ?? 0) > 0);
        const prices = await this.resolvePrices(tx, tenantId, wo.customerObject?.customer, productIds);
        const lines: BillLineInput[] = [];
        for (const productId of productIds) {
            const row = net.get(productId)!;
            const qty = row.qty;
            const unit = prices.get(productId) ?? Number(row.product?.price ?? 0);
            lines.push({
                kind: 'SPARE',
                product_id: productId,
                quantity: qty,
                unit_price: unit,
                line_total: roundMoney(unit * qty),
                description: row.product?.name ?? null,
            });
        }
        const rates = await tx.serviceChargeRate.findMany({
            where: { tenant_id: tenantId, is_active: true, kind: { in: ['VISIT', 'LABOUR_HOME'] } },
        });
        for (const rate of rates) {
            const amount = Number(rate.amount);
            if (amount <= 0) continue;
            lines.push({
                kind: rate.kind === 'LABOUR_HOME' ? 'LABOUR' : 'VISIT',
                quantity: 1,
                unit_price: amount,
                line_total: amount,
                description: rate.kind === 'LABOUR_HOME' ? 'Home labour' : 'Visit',
            });
        }
        return lines;
    }

    private async resolvePrices(tx: any, tenantId: string, customer: any, productIds: string[]) {
        const prices = new Map<string, number>();
        if (!productIds.length) return prices;
        const products = await tx.product.findMany({
            where: { tenant_id: tenantId, id: { in: productIds } },
            select: { id: true, price: true },
        });
        for (const product of products ?? []) {
            prices.set(product.id, Number(product.price ?? 0));
        }
        const groupId = customer?.customer_group_id;
        if (!groupId) return prices;
        const group = await tx.customerGroup.findFirst({
            where: { id: groupId, tenant_id: tenantId },
            select: { price_list_id: true },
        });
        if (!group?.price_list_id) return prices;
        const items = await tx.priceListItem.findMany({
            where: { price_list_id: group.price_list_id, product_id: { in: productIds } },
            select: { product_id: true, selling_price: true },
        });
        for (const item of items) {
            prices.set(item.product_id, Number(item.selling_price));
        }
        return prices;
    }
}

function roundMoney(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
}

function badRequestMessage(err: BadRequestException, fallback: string): string {
    const res = err.getResponse();
    if (typeof res === 'string' && res.trim()) return res;
    if (res && typeof res === 'object' && 'message' in res) {
        const message = (res as { message: unknown }).message;
        if (typeof message === 'string' && message.trim()) return message;
    }
    return fallback;
}
