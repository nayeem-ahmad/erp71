import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { issueDocumentNumber, numberTakenIn, previewDocumentNumber } from '../database/document-number.utils';
import { ApprovalNotifier } from '../approvals/approval-notifier';
import { applyInventoryMovement, assertWarehouseBelongsToTenant } from '../database/inventory.utils';
import {
    CreateWarehouseTransferDto,
    ListWarehouseTransfersQueryDto,
    ReceiveWarehouseTransferDto,
    RejectWarehouseTransferDto,
    UpdateWarehouseTransferDto,
} from './warehouse-transfer.dto';
import { createdAtRange } from '../common/created-range.util';
import { autoPostFromRules } from '../accounting/posting.utils';
import { VoucherAttribution } from '../accounting/accounting.constants';

/**
 * A transfer parked for approval, and a transfer whose approval was refused.
 * Named rather than inlined because five places have to agree on them: creation,
 * send, approve, reject and receive.
 */
export const TRANSFER_PENDING_APPROVAL = 'PENDING_APPROVAL';
export const TRANSFER_REJECTED = 'REJECTED';

@Injectable()
export class WarehouseTransfersService {
    constructor(
        private db: DatabaseService,
        private readonly approvals: ApprovalNotifier,
    ) {}

    async create(tenantId: string, dto: CreateWarehouseTransferDto) {
        this.assertDistinctWarehouses(dto.sourceWarehouseId, dto.destinationWarehouseId);
        this.assertUniqueLines(dto.items.map((item) => item.productId));

        return this.announceIfHeld(tenantId, await this.db.$transaction(async (tx) => {
            const sourceWarehouse = await assertWarehouseBelongsToTenant(tx, tenantId, dto.sourceWarehouseId);
            const destinationWarehouse = await assertWarehouseBelongsToTenant(tx, tenantId, dto.destinationWarehouseId);
            await this.assertProductsBelongToTenant(tx, tenantId, dto.items.map((item) => item.productId));

            // A per-branch series belongs to the branch the goods leave.
            const transferDate = resolveTransferDate(dto.transferDate);
            const transferNumber = await issueDocumentNumber(tx, {
                tenantId,
                docType: 'WAREHOUSE_TRANSFER',
                storeId: sourceWarehouse.store_id,
                on: transferDate,
                isTaken: numberTakenIn(tx.warehouseTransfer, tenantId, 'transfer_number'),
            });

            // Cross-branch is derived from the two warehouses, never taken from the
            // request: a client-settable flag would let the caller opt out of the
            // approval step below, which is the whole control.
            //
            // Both the stored columns and the approval flag come from one
            // `branchColumns` call: if they were derived separately a pair with
            // an unknown branch could be stored `is_cross_branch: false` while
            // still being held for approval, and the row would contradict the
            // control that produced it.
            const branch = branchColumns(sourceWarehouse, destinationWarehouse);
            const requiresApproval = branch.is_cross_branch;

            // A cross-branch transfer asked for straight away still cannot move
            // stock — it parks at PENDING_APPROVAL instead of SENT. Refusing the
            // request outright would be worse: the caller did nothing wrong, and
            // the lines they typed are exactly what the approver needs to see.
            const requestedStatus = dto.status === 'DRAFT' ? 'DRAFT' : 'SENT';
            const status = requestedStatus === 'SENT' && requiresApproval
                ? TRANSFER_PENDING_APPROVAL
                : requestedStatus;

            const transfer = await tx.warehouseTransfer.create({
                data: {
                    tenant_id: tenantId,
                    transfer_number: transferNumber,
                    source_warehouse_id: dto.sourceWarehouseId,
                    destination_warehouse_id: dto.destinationWarehouseId,
                    ...branch,
                    requires_approval: requiresApproval,
                    status,
                    notes: storedNote(dto.notes),
                    transfer_date: transferDate,
                    sent_at: status === 'SENT' ? new Date() : null,
                    items: {
                        create: dto.items.map((item) => ({
                            product_id: item.productId,
                            quantity_sent: item.quantity,
                            note: storedNote(item.note),
                        })),
                    },
                },
                include: this.transferInclude(),
            });

            let posting: AutoPostOutcome = EMPTY_POSTING;

            if (status === 'SENT') {
                for (const item of dto.items) {
                    await applyInventoryMovement(tx, {
                        tenantId,
                        productId: item.productId,
                        warehouseId: dto.sourceWarehouseId,
                        quantityDelta: -item.quantity,
                        movementType: 'TRANSFER_OUT',
                        referenceType: 'WAREHOUSE_TRANSFER',
                        referenceId: transfer.id,
                        note: movementNote(item.note, dto.notes),
                        occurredAt: transferDate,
                    });
                }

                // Posted here as well as in `send`, because saving straight to
                // SENT skips the draft entirely. Without this, whether a
                // transfer reached the ledger depended on whether the user
                // happened to save a draft first.
                //
                // Inside the transaction, so a locked fiscal period now refuses
                // the whole create rather than moving stock and booking nothing.
                // That is the same answer `send` has always given a draft, and
                // it is the point: the alternative leaves stock somewhere the
                // books do not know about.
                posting = await this.postTransfer(tx, tenantId, transfer);
            }

            const created = await tx.warehouseTransfer.findFirst({
                where: { id: transfer.id, tenant_id: tenantId },
                include: this.transferInclude(),
            });

            return { ...created, ...posting };
        }));
    }

    async findAll(
        tenantId: string,
        query?: ListWarehouseTransfersQueryDto & { timezone?: string },
    ) {
        return this.db.warehouseTransfer.findMany({
            where: {
                tenant_id: tenantId,
                ...(query?.status ? { status: query.status } : {}),
                ...(query?.sourceWarehouseId ? { source_warehouse_id: query.sourceWarehouseId } : {}),
                ...(query?.destinationWarehouseId ? { destination_warehouse_id: query.destinationWarehouseId } : {}),
                ...(query?.productId ? { items: { some: { product_id: query.productId } } } : {}),
                ...(query?.isCrossBranch !== undefined ? { is_cross_branch: query.isCrossBranch } : {}),
                // Either end in the branch. Through the warehouse rather than the
                // stamped store columns, which older transfers predate.
                ...(query?.storeId
                    ? {
                          OR: [
                              { sourceWarehouse: { store_id: query.storeId } },
                              { destinationWarehouse: { store_id: query.storeId } },
                          ],
                      }
                    : {}),
                ...buildTransferDateRange(query?.from, query?.to, query?.timezone),
            },
            include: this.transferInclude(),
            orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        });
    }

    /**
     * The number a new transfer would get, for the entry form to show. A preview
     * only — `create` reserves the real one — so it is read-only and safe to
     * call on every open.
     */
    async previewNumber(tenantId: string, sourceWarehouseId: string, transferDate?: string) {
        const sourceWarehouse = await assertWarehouseBelongsToTenant(this.db, tenantId, sourceWarehouseId);

        return {
            transferNumber: await previewDocumentNumber(this.db, {
                tenantId,
                docType: 'WAREHOUSE_TRANSFER',
                storeId: sourceWarehouse.store_id,
                on: resolveTransferDate(transferDate),
                isTaken: numberTakenIn(this.db.warehouseTransfer, tenantId, 'transfer_number'),
            }),
        };
    }

    async findOne(tenantId: string, id: string) {
        const transfer = await this.db.warehouseTransfer.findFirst({
            where: { id, tenant_id: tenantId },
            include: this.transferInclude(),
        });

        if (!transfer) {
            throw new NotFoundException('Warehouse transfer not found.');
        }

        return transfer;
    }

    /**
     * Rewrite a draft. Stock has not moved yet, so the lines and warehouses can
     * be replaced wholesale — the same rules `create` applies, including parking
     * a cross-branch "Send now" at PENDING_APPROVAL.
     *
     * Later statuses are refused here: a sent transfer has already depleted the
     * source, and an approval-held one is what the approver is looking at.
     */
    async update(tenantId: string, id: string, dto: UpdateWarehouseTransferDto) {
        this.assertDistinctWarehouses(dto.sourceWarehouseId, dto.destinationWarehouseId);
        this.assertUniqueLines(dto.items.map((item) => item.productId));

        return this.announceIfHeld(tenantId, await this.db.$transaction(async (tx) => {
            const existing = await tx.warehouseTransfer.findFirst({
                where: { id, tenant_id: tenantId },
                include: this.transferInclude(),
            });

            if (!existing) {
                throw new NotFoundException('Warehouse transfer not found.');
            }

            if (existing.status !== 'DRAFT') {
                throw new BadRequestException('Only draft transfers can be edited.');
            }

            const sourceWarehouse = await assertWarehouseBelongsToTenant(tx, tenantId, dto.sourceWarehouseId);
            const destinationWarehouse = await assertWarehouseBelongsToTenant(tx, tenantId, dto.destinationWarehouseId);
            await this.assertProductsBelongToTenant(tx, tenantId, dto.items.map((item) => item.productId));

            const branch = branchColumns(sourceWarehouse, destinationWarehouse);
            const requiresApproval = branch.is_cross_branch;
            const requestedStatus = dto.status === 'DRAFT' ? 'DRAFT' : 'SENT';
            const status = requestedStatus === 'SENT' && requiresApproval
                ? TRANSFER_PENDING_APPROVAL
                : requestedStatus;
            const transferDate = dto.transferDate ? resolveTransferDate(dto.transferDate) : null;

            await tx.warehouseTransferItem.deleteMany({ where: { transfer_id: id } });
            await tx.warehouseTransferItem.createMany({
                data: dto.items.map((item) => ({
                    transfer_id: id,
                    product_id: item.productId,
                    quantity_sent: item.quantity,
                    note: storedNote(item.note),
                })),
            });

            await tx.warehouseTransfer.update({
                where: { id },
                data: {
                    source_warehouse_id: dto.sourceWarehouseId,
                    destination_warehouse_id: dto.destinationWarehouseId,
                    ...branch,
                    requires_approval: requiresApproval,
                    status,
                    // `null` clears a note the editor blanked. Omitting the field
                    // (`undefined`) leaves the stored note alone.
                    notes: dto.notes === undefined ? undefined : storedNote(dto.notes),
                    ...(transferDate ? { transfer_date: transferDate } : {}),
                    sent_at: status === 'SENT' ? new Date() : null,
                },
            });

            let posting: AutoPostOutcome = EMPTY_POSTING;

            if (status === 'SENT') {
                for (const item of dto.items) {
                    await applyInventoryMovement(tx, {
                        tenantId,
                        productId: item.productId,
                        warehouseId: dto.sourceWarehouseId,
                        quantityDelta: -item.quantity,
                        movementType: 'TRANSFER_OUT',
                        referenceType: 'WAREHOUSE_TRANSFER',
                        referenceId: id,
                        note: movementNote(item.note, dto.notes !== undefined ? dto.notes : existing.notes),
                        occurredAt: transferDate ?? existing.transfer_date,
                    });
                }

                const forPosting = await tx.warehouseTransfer.findFirst({
                    where: { id, tenant_id: tenantId },
                    include: this.transferInclude(),
                });
                posting = await this.postTransfer(tx, tenantId, forPosting);
            }

            const updated = await tx.warehouseTransfer.findFirst({
                where: { id, tenant_id: tenantId },
                include: this.transferInclude(),
            });

            return { ...updated, ...posting };
        }));
    }

    /**
     * Drop a transfer that never moved stock. DRAFT, PENDING_APPROVAL and
     * REJECTED are safe; anything past that has already depleted the source
     * (or booked a receipt) and must be reversed through receive / accounting,
     * not deleted.
     */
    async remove(tenantId: string, id: string) {
        const transfer = await this.db.warehouseTransfer.findFirst({
            where: { id, tenant_id: tenantId },
        });

        if (!transfer) {
            throw new NotFoundException('Warehouse transfer not found.');
        }

        if (!['DRAFT', TRANSFER_PENDING_APPROVAL, TRANSFER_REJECTED].includes(transfer.status)) {
            throw new BadRequestException('Only transfers that have not moved stock can be deleted.');
        }

        await this.db.warehouseTransfer.deleteMany({
            where: { id, tenant_id: tenantId },
        });
    }

    /**
     * DRAFT → SENT, or DRAFT → PENDING_APPROVAL when the transfer crosses
     * branches. The split is the point of the approval step: a branch may raise
     * a request for another branch's stock, but it may not help itself to it.
     */
    async send(tenantId: string, id: string) {
        return this.announceIfHeld(tenantId, await this.db.$transaction(async (tx) => {
            const transfer = await tx.warehouseTransfer.findFirst({
                where: { id, tenant_id: tenantId },
                include: this.transferInclude(),
            });

            if (!transfer) {
                throw new NotFoundException('Warehouse transfer not found.');
            }

            if (transfer.status !== 'DRAFT') {
                throw new BadRequestException('Only draft transfers can be sent.');
            }

            if (transfer.requires_approval) {
                await tx.warehouseTransfer.update({
                    where: { id },
                    data: { status: TRANSFER_PENDING_APPROVAL },
                });

                // No stock moved and nothing posted, so there is no posting status
                // to report — the shape below stays consistent with the dispatched
                // case rather than making the caller handle two response shapes.
                return {
                    ...(await tx.warehouseTransfer.findFirst({
                        where: { id, tenant_id: tenantId },
                        include: this.transferInclude(),
                    })),
                    posting_status: null,
                    voucher_id: null,
                    voucher_number: null,
                    voucher_type: null,
                };
            }

            return this.dispatch(tx, tenantId, transfer);
        }));
    }

    /**
     * PENDING_APPROVAL → SENT. This is the moment the stock actually leaves the
     * source warehouse, which is why the whole approval step exists.
     *
     * The approver may be the person who raised it. Identity is deliberately not
     * the control — APPROVE_GOODS_TRANSFER is (see the controller) — because the
     * owner of a two-branch shop is both, and refusing self-approval would
     * deadlock exactly the tenant this product is built for.
     */
    async approve(tenantId: string, id: string, userId: string) {
        return this.db.$transaction(async (tx) => {
            const transfer = await this.findPendingForDecision(tx, tenantId, id);

            await this.claimForDecision(tx, tenantId, id, { approved_by: userId, approval_date: new Date() });

            return this.dispatch(tx, tenantId, transfer);
        });
    }

    /**
     * PENDING_APPROVAL → REJECTED, which is terminal: no stock ever moved, so
     * there is nothing to reverse, and re-raising is a new transfer with the
     * approver's reason to work from.
     */
    async reject(tenantId: string, id: string, userId: string, dto: RejectWarehouseTransferDto) {
        return this.db.$transaction(async (tx) => {
            await this.findPendingForDecision(tx, tenantId, id);

            await this.claimForDecision(tx, tenantId, id, {
                status: TRANSFER_REJECTED,
                rejected_by: userId,
                rejected_at: new Date(),
                rejection_reason: dto.reason?.trim() || null,
            });

            return tx.warehouseTransfer.findFirst({
                where: { id, tenant_id: tenantId },
                include: this.transferInclude(),
            });
        });
    }

    /**
     * Moves the stock out of the source and records the transfer as SENT.
     *
     * Shared by `send` and `approve` so the two paths into SENT cannot drift:
     * an intra-branch transfer and an approved cross-branch one must deplete the
     * source identically, and only the accounting attribution differs.
     */
    private async dispatch(tx: any, tenantId: string, transfer: any) {
        for (const item of transfer.items) {
            await applyInventoryMovement(tx, {
                tenantId,
                productId: item.product_id,
                warehouseId: transfer.source_warehouse_id,
                quantityDelta: -item.quantity_sent,
                movementType: 'TRANSFER_OUT',
                referenceType: 'WAREHOUSE_TRANSFER',
                referenceId: transfer.id,
                note: movementNote(item.note, transfer.notes),
                // The movement happened on the transfer's own date, not the day
                // an approver happened to release it.
                occurredAt: transfer.transfer_date ?? undefined,
            });
        }

        // Posts nothing by design: there is no `fund_movement` rule for either
        // scope, because under periodic inventory moving your own stock between
        // your own warehouses is not an economic event. The call stays so the
        // scope is declared and `POSTING_CONTRACT` can keep asserting the skip —
        // see posting-contract.ts and bootstrap-accounting.ts.
        //
        // `postTransfer` is shared with `create`, so the three ways a transfer
        // can reach SENT — saved straight to it, sent from a draft, or approved
        // after being held — post identically. It derives the scope from the
        // warehouses rather than reading `is_cross_branch`, which matters most
        // here: an approval can land long after the row was written, and the
        // warehouses are the only thing that can still answer which branches
        // the stock actually moved between.
        const posting = await this.postTransfer(tx, tenantId, transfer);

        await tx.warehouseTransfer.update({
            where: { id: transfer.id },
            data: {
                status: 'SENT',
                sent_at: new Date(),
                // Backfilled for drafts raised before `create` wrote these
                // columns, so the stored row records what was actually posted.
                ...branchColumns(transfer.sourceWarehouse, transfer.destinationWarehouse),
            },
        });

        const sentTransfer = await tx.warehouseTransfer.findFirst({
            where: { id: transfer.id, tenant_id: tenantId },
            include: this.transferInclude(),
        });

        return { ...sentTransfer, ...posting };
    }

    /** The transfer an approve/reject may act on, or the reason it may not. */
    /**
     * Tells the source branch's approvers about a transfer that has just parked
     * at PENDING_APPROVAL. After the transaction, so nobody is told about a
     * transfer that then rolled back.
     */
    private announceIfHeld<T extends { id?: string; status?: string; transfer_number?: string; source_store_id?: string | null; items?: unknown[] } | null>(
        tenantId: string,
        transfer: T,
    ): T {
        if (transfer?.id && transfer.status === TRANSFER_PENDING_APPROVAL) {
            const lines = transfer.items?.length ?? 0;
            void this.approvals.requested({
                tenantId,
                kind: 'WAREHOUSE_TRANSFER',
                id: transfer.id,
                summary: `${transfer.transfer_number} · ${lines} ${lines === 1 ? 'item' : 'items'} to move between branches`,
                storeId: transfer.source_store_id,
            });
        }
        return transfer;
    }

    /**
     * Writes a decision only if the transfer is still awaiting one.
     *
     * `findPendingForDecision` reads the status, but two approvers can both
     * read PENDING_APPROVAL before either writes, and an approval moves stock —
     * so the second would move it again. The status in the WHERE makes the
     * write itself the check: Postgres holds the second transaction on the row
     * until the first commits, then re-reads a status that no longer matches.
     */
    private async claimForDecision(tx: any, tenantId: string, id: string, data: Record<string, unknown>) {
        const claimed = await tx.warehouseTransfer.updateMany({
            where: { id, tenant_id: tenantId, status: TRANSFER_PENDING_APPROVAL },
            data,
        });
        if (claimed.count === 0) {
            throw new ConflictException('Someone else has just approved or rejected this transfer.');
        }
    }

    private async findPendingForDecision(tx: any, tenantId: string, id: string) {
        const transfer = await tx.warehouseTransfer.findFirst({
            where: { id, tenant_id: tenantId },
            include: this.transferInclude(),
        });

        if (!transfer) {
            throw new NotFoundException('Warehouse transfer not found.');
        }

        if (transfer.status !== TRANSFER_PENDING_APPROVAL) {
            throw new BadRequestException('Only transfers awaiting approval can be approved or rejected.');
        }

        return transfer;
    }

    async receive(tenantId: string, id: string, dto: ReceiveWarehouseTransferDto) {
        this.assertUniqueLines(dto.items.map((item) => item.productId));

        return this.db.$transaction(async (tx) => {
            const transfer = await tx.warehouseTransfer.findFirst({
                where: { id, tenant_id: tenantId },
                include: this.transferInclude(),
            });

            if (!transfer) {
                throw new NotFoundException('Warehouse transfer not found.');
            }

            if (!['SENT', 'PARTIALLY_RECEIVED'].includes(transfer.status)) {
                throw new BadRequestException('Only sent transfers can be received.');
            }

            const itemsByProduct = new Map(transfer.items.map((item) => [item.product_id, item]));

            for (const line of dto.items) {
                const transferItem = itemsByProduct.get(line.productId);
                if (!transferItem) {
                    throw new BadRequestException('Received item does not belong to this transfer.');
                }

                const outstanding = transferItem.quantity_sent - transferItem.quantity_received;
                if (line.quantityReceived > outstanding) {
                    throw new BadRequestException('Receive quantity exceeds outstanding transfer quantity.');
                }

                await applyInventoryMovement(tx, {
                    tenantId,
                    productId: line.productId,
                    warehouseId: transfer.destination_warehouse_id,
                    quantityDelta: line.quantityReceived,
                    movementType: 'TRANSFER_IN',
                    referenceType: 'WAREHOUSE_TRANSFER',
                    referenceId: transfer.id,
                    // A receipt note wins; otherwise the transfer's own note
                    // travels with the stock, the same way the outbound leg does.
                    note: movementNote(line.note, transfer.notes),
                });

                await tx.warehouseTransferItem.update({
                    where: { id: transferItem.id },
                    data: {
                        quantity_received: { increment: line.quantityReceived },
                        ...(line.note !== undefined ? { note: storedNote(line.note) } : {}),
                    },
                });
            }

            const refreshed = await tx.warehouseTransfer.findFirst({
                where: { id, tenant_id: tenantId },
                include: this.transferInclude(),
            });

            const isFullyReceived = refreshed?.items.every((item) => item.quantity_received >= item.quantity_sent);

            await tx.warehouseTransfer.update({
                where: { id },
                data: {
                    status: isFullyReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED',
                    received_at: isFullyReceived ? new Date() : null,
                },
            });

            return tx.warehouseTransfer.findFirst({
                where: { id, tenant_id: tenantId },
                include: this.transferInclude(),
            });
        });
    }

    /**
     * Post one transfer to the ledger.
     *
     * **The scope is derived from the two warehouses' branches, never read from
     * `is_cross_branch`.** That column defaulted to `false` and, until this
     * method existed, nothing outside the demo-data generator ever wrote it — so
     * every real inter-branch transfer chose the `intra_store` posting rule,
     * attributed its voucher to a single branch, and named no counterparty. A
     * tenant with an `inter_store` rule never saw it fire and inter-branch stock
     * never reached the clearing account. Deriving it here also covers the
     * drafts already on file, which a migration over the column alone would not:
     * `create` and `send` both persist the same derivation, so the stored
     * columns are a record of what was posted rather than the input to it.
     *
     * Runs through the same `branchColumns` the two callers persist, so what is
     * posted and what is stored cannot disagree. The warehouse relation wins
     * where it is loaded; the stored columns are the fallback for a row loaded
     * without it.
     */
    private async postTransfer(tx: any, tenantId: string, transfer: any) {
        const {
            source_store_id: sourceStoreId,
            destination_store_id: destinationStoreId,
            is_cross_branch: isCrossBranch,
        } = branchColumns(
            transfer.sourceWarehouse ?? { store_id: transfer.source_store_id ?? undefined },
            transfer.destinationWarehouse ?? { store_id: transfer.destination_store_id ?? undefined },
        );

        const totalTransferAmount = transfer.items.reduce(
            (sum: number, item: any) => sum + (item.quantity_sent * Number(item.product?.price ?? 0)),
            0,
        );

        const posting = await autoPostFromRules({
            tx,
            tenantId,
            eventType: 'fund_movement',
            conditionKey: 'transfer_scope',
            conditionValue: isCrossBranch ? 'inter_store' : 'intra_store',
            sourceModule: 'warehouse_transfers',
            sourceType: 'transfer',
            sourceId: transfer.id,
            amount: totalTransferAmount,
            description: `Auto-posted warehouse transfer ${transfer.transfer_number}`,
            referenceNumber: transfer.transfer_number,
            date: transfer.transfer_date ?? undefined,
            storeId: sourceStoreId ?? undefined,
            attribution: isCrossBranch ? VoucherAttribution.INTER_BRANCH : VoucherAttribution.BRANCH,
            counterpartyStoreId: isCrossBranch ? destinationStoreId ?? undefined : undefined,
        });

        return {
            posting_status: posting.postingStatus,
            voucher_id: posting.voucherId ?? null,
            voucher_number: posting.voucherNumber ?? null,
            voucher_type: posting.voucherType ?? null,
        };
    }

    private transferInclude() {
        return {
            sourceWarehouse: true,
            destinationWarehouse: true,
            items: {
                include: {
                    product: {
                        include: { group: true, subgroup: true },
                    },
                },
                orderBy: { product: { name: 'asc' as const } },
            },
        };
    }

    private assertDistinctWarehouses(sourceWarehouseId: string, destinationWarehouseId: string) {
        if (sourceWarehouseId === destinationWarehouseId) {
            throw new BadRequestException('Source and destination warehouses must be different.');
        }
    }

    private assertUniqueLines(productIds: string[]) {
        if (new Set(productIds).size !== productIds.length) {
            throw new BadRequestException('Duplicate product lines are not allowed.');
        }
    }

    private async assertProductsBelongToTenant(tx: any, tenantId: string, productIds: string[]) {
        const count = await tx.product.count({
            where: { tenant_id: tenantId, id: { in: productIds } },
        });

        if (count !== productIds.length) {
            throw new BadRequestException('One or more products were not found for this tenant.');
        }
    }
}

/** What `create` reports for a draft: saved, but nothing posted yet. */
const EMPTY_POSTING = {
    posting_status: null as string | null,
    voucher_id: null as string | null,
    voucher_number: null as string | null,
    voucher_type: null as string | null,
};

type AutoPostOutcome = typeof EMPTY_POSTING;

/**
 * The branch pair a transfer runs between, as the columns that record it.
 *
 * `is_cross_branch` is what `send` reads back to pick the posting rule, and what
 * the `[tenant_id, is_cross_branch]` index exists to filter on, so it is written
 * from the warehouses rather than taken from the caller — a transfer's branches
 * are whatever its warehouses' branches are, and nothing else can say.
 */
function branchColumns(
    sourceWarehouse: { store_id?: string } | null | undefined,
    destinationWarehouse: { store_id?: string } | null | undefined,
) {
    const sourceStoreId = sourceWarehouse?.store_id ?? null;
    const destinationStoreId = destinationWarehouse?.store_id ?? null;

    return {
        source_store_id: sourceStoreId,
        destination_store_id: destinationStoreId,
        is_cross_branch: Boolean(sourceStoreId && destinationStoreId && sourceStoreId !== destinationStoreId),
    };
}

function buildTransferDateRange(from: string | undefined, to: string | undefined, timezone: string | undefined) {
    const created = createdAtRange(from, to, timezone);
    return created ? { created_at: created } : {};
}

/**
 * A note as it is stored. Blank and whitespace-only become null so a cleared
 * field actually clears, and the detail page does not render an empty block.
 */
function storedNote(raw?: string | null): string | null {
    const trimmed = raw?.trim();
    return trimmed ? trimmed : null;
}

/**
 * What the stock card shows for one leg. The line's own note wins; otherwise
 * the note written on the transfer itself travels with the movement. Without
 * the fallback the form's only note field never reaches the ledger.
 */
function movementNote(lineNote?: string | null, transferNote?: string | null): string | undefined {
    return storedNote(lineNote) ?? storedNote(transferNote) ?? undefined;
}

/**
 * The transfer's own time. Omitted, that is the moment it is saved — not the
 * minute the form was opened. A value that is not a date is refused rather than
 * stored as `Invalid Date`, matching how a purchase reads its `purchaseDate`.
 */
function resolveTransferDate(raw?: string): Date {
    if (!raw) return new Date();
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) {
        throw new BadRequestException('Transfer date is not a valid date.');
    }
    return date;
}
