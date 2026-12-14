import { BadRequestException, Injectable } from '@nestjs/common';
import { StorePermission } from '@erp71/shared-types';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { applyInventoryMovement, assertWarehouseBelongsToTenant } from '../database/inventory.utils';
import { resolveProductCosts } from '../database/product-cost.utils';
import { serviceBadRequest, serviceForbidden, serviceNotFound } from './service-errors';
import { assertTransition } from './service-transitions';
import { assertOwnJobIfTechOnly, hasPermissionAtStore } from './service-access';
import { IssueSparesDto, ReturnSparesDto } from './spares.dto';

const ALLOWED_KINDS = new Set(['SERVICE_CENTER', 'TECHNICIAN_BAG', 'GENERAL']);

@Injectable()
export class SparesService {
    constructor(private readonly db: DatabaseService) {}

    async issue(ctx: TenantContext, workOrderId: string, dto: IssueSparesDto) {
        return this.db.$transaction(async (tx) => {
            const wo = await tx.serviceWorkOrder.findFirst({
                where: { id: workOrderId, tenant_id: ctx.tenantId },
            });
            if (!wo) serviceNotFound('WORK_ORDER_NOT_FOUND', 'Work order was not found.');
            await assertOwnJobIfTechOnly(tx, ctx, wo);
            assertTransition(wo.status as 'IN_PROGRESS', 'issueSpare');
            if (!wo.diagnosed_at) {
                serviceBadRequest('DIAGNOSIS_REQUIRED', 'Diagnose the job before issuing a spare.');
            }
            await assertSparesUnlocked(tx, ctx.tenantId, wo.id);

            const warehouse = await assertWarehouseBelongsToTenant(tx, ctx.tenantId, dto.warehouseId);
            const kind = warehouse.location_kind ?? 'GENERAL';
            if (!ALLOWED_KINDS.has(kind)) {
                serviceBadRequest('WAREHOUSE_KIND_INVALID', 'Spares must come from an SC, bag, or general warehouse.');
            }

            const canAssign = await hasPermissionAtStore(
                tx,
                ctx,
                wo.store_id,
                'ASSIGN_SERVICE_JOB' as StorePermission,
            );
            if (kind === 'TECHNICIAN_BAG' && warehouse.employee_id !== wo.technician_employee_id && !canAssign) {
                serviceBadRequest('NOT_BAG_OWNER', 'This bag belongs to another technician.');
            }

            const canIssue = canAssign
                || await hasPermissionAtStore(tx, ctx, wo.store_id, 'ISSUE_SERVICE_SPARE' as StorePermission)
                || await hasPermissionAtStore(tx, ctx, wo.store_id, 'SERVICE_TECH' as StorePermission);
            if (!canIssue) {
                serviceForbidden('ISSUE_FORBIDDEN', 'Issuing a spare requires ISSUE_SERVICE_SPARE.');
            }

            const productIds = dto.lines.map((line) => line.productId);
            const costs = await resolveProductCosts(tx, {
                tenantId: ctx.tenantId,
                storeId: warehouse.store_id ?? wo.store_id,
                productIds,
            });

            const created = await tx.serviceSpareIssue.create({
                data: {
                    tenant_id: ctx.tenantId,
                    work_order_id: wo.id,
                    warehouse_id: warehouse.id,
                    issued_by: ctx.employeeId ?? null,
                    lines: {
                        create: dto.lines.map((line) => {
                            const unit = costs.get(line.productId);
                            return {
                                product_id: line.productId,
                                quantity: line.quantity,
                                unit_cost: unit ?? null,
                                line_cost: unit === undefined ? null : unit * line.quantity,
                                role: 'CONSUMED',
                            };
                        }),
                    },
                },
                include: { lines: true },
            });

            for (const line of dto.lines) {
                try {
                    await applyInventoryMovement(tx, {
                        tenantId: ctx.tenantId,
                        productId: line.productId,
                        warehouseId: warehouse.id,
                        quantityDelta: -line.quantity,
                        movementType: 'SERVICE_ISSUE',
                        referenceType: 'SERVICE_WO',
                        referenceId: wo.id,
                    });
                } catch (err) {
                    if (err instanceof BadRequestException) {
                        const res = err.getResponse();
                        const message = typeof res === 'string'
                            ? res
                            : typeof res === 'object' && res && 'message' in res
                                ? String((res as { message: unknown }).message)
                                : '';
                        if (message.includes('Insufficient stock')) {
                            serviceBadRequest('STOCK_INSUFFICIENT', message);
                        }
                    }
                    throw err;
                }
            }

            await tx.serviceWorkOrder.update({
                where: { id: wo.id },
                data: { spares_seq: { increment: 1 } },
            });
            return created;
        });
    }

    async returnIssue(ctx: TenantContext, workOrderId: string, issueId: string, dto: ReturnSparesDto) {
        return this.db.$transaction(async (tx) => {
            const wo = await tx.serviceWorkOrder.findFirst({
                where: { id: workOrderId, tenant_id: ctx.tenantId },
            });
            if (!wo) serviceNotFound('WORK_ORDER_NOT_FOUND', 'Work order was not found.');
            await assertOwnJobIfTechOnly(tx, ctx, wo);
            assertTransition(wo.status as 'IN_PROGRESS', 'issueSpare');
            await assertSparesUnlocked(tx, ctx.tenantId, wo.id);

            const issue = await tx.serviceSpareIssue.findFirst({
                where: { id: issueId, tenant_id: ctx.tenantId, work_order_id: wo.id },
                include: { lines: true },
            });
            if (!issue) serviceNotFound('SPARE_ISSUE_NOT_FOUND', 'Spare issue was not found.');

            for (const ret of dto.lines) {
                const consumed = issue.lines
                    .filter((line) => line.product_id === ret.productId && line.role === 'CONSUMED')
                    .reduce((sum, line) => sum + line.quantity, 0);
                const already = issue.lines
                    .filter((line) => line.product_id === ret.productId && line.role === 'RETURNED')
                    .reduce((sum, line) => sum + line.quantity, 0);
                if (ret.quantity > consumed - already) {
                    serviceBadRequest('SPARE_RETURN_QTY', 'Cannot return more than was issued.');
                }
                const source = issue.lines.find((line) => line.product_id === ret.productId && line.role === 'CONSUMED');
                const unit = source?.unit_cost != null ? Number(source.unit_cost) : undefined;
                await tx.serviceSpareIssueLine.create({
                    data: {
                        issue_id: issue.id,
                        product_id: ret.productId,
                        quantity: ret.quantity,
                        unit_cost: unit ?? null,
                        line_cost: unit === undefined ? null : unit * ret.quantity,
                        role: 'RETURNED',
                    },
                });
                await applyInventoryMovement(tx, {
                    tenantId: ctx.tenantId,
                    productId: ret.productId,
                    warehouseId: issue.warehouse_id,
                    quantityDelta: ret.quantity,
                    movementType: 'SERVICE_ISSUE_RETURN',
                    referenceType: 'SERVICE_WO',
                    referenceId: wo.id,
                    ...(unit !== undefined ? { unitCost: unit } : {}),
                });
            }

            await tx.serviceWorkOrder.update({
                where: { id: wo.id },
                data: { spares_seq: { increment: 1 } },
            });
            return tx.serviceSpareIssue.findFirst({
                where: { id: issue.id },
                include: { lines: true },
            });
        });
    }
}

async function assertSparesUnlocked(tx: any, tenantId: string, workOrderId: string) {
    const bill = await tx.serviceBill.findFirst({
        where: {
            tenant_id: tenantId,
            work_order_id: workOrderId,
            status: { in: ['CONFIRMED', 'COLLECTED'] },
        },
        select: { id: true },
    });
    if (bill) {
        serviceBadRequest('BILL_ALREADY_CONFIRMED', 'Void the bill before changing spares.');
    }
}
