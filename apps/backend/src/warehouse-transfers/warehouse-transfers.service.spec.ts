import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { WarehouseTransfersService } from './warehouse-transfers.service';
import { applyInventoryMovement, assertWarehouseBelongsToTenant } from '../database/inventory.utils';
import { autoPostFromRules } from '../accounting/posting.utils';
import { ApprovalNotifier } from '../approvals/approval-notifier';
import { issueDocumentNumber, previewDocumentNumber } from '../database/document-number.utils';

jest.mock('../database/document-number.utils', () => ({
    ...jest.requireActual('../database/document-number.utils'),
    issueDocumentNumber: jest.fn(async () => 'TRF-00001'),
    previewDocumentNumber: jest.fn(async () => 'TRF-00002'),
}));

jest.mock('../database/inventory.utils', () => ({
    applyInventoryMovement: jest.fn(),
    assertWarehouseBelongsToTenant: jest.fn(),
}));

jest.mock('../accounting/posting.utils', () => ({
    autoPostFromRules: jest.fn(),
}));

describe('WarehouseTransfersService', () => {
    const approvals = { requested: jest.fn().mockResolvedValue(undefined) };
    let service: WarehouseTransfersService;
    let db: any;
    let tx: any;

    beforeEach(async () => {
        // The module-level mocks are shared across every test in the file, so
        // their call lists have to be emptied between them: several approval
        // cases assert that NOTHING moved or posted, and a leaked call from an
        // earlier test would satisfy that in the wrong direction. Implementations
        // are re-set below, after the clear.
        jest.clearAllMocks();

        tx = {
            warehouseTransfer: {
                count: jest.fn(),
                create: jest.fn(),
                findFirst: jest.fn(),
                update: jest.fn(),
                // The decision is written only while the transfer is pending.
                updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            },
            warehouseTransferItem: {
                update: jest.fn(),
                deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
                createMany: jest.fn().mockResolvedValue({ count: 0 }),
            },
            product: {
                count: jest.fn(),
            },
        };

        db = {
            $transaction: jest.fn().mockImplementation((callback) => callback(tx)),
            warehouseTransfer: {
                findMany: jest.fn(),
                findFirst: jest.fn(),
                deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
            },
        };

        const module: TestingModule = await Test.createTestingModule({
            providers: [WarehouseTransfersService, { provide: DatabaseService, useValue: db },
                { provide: ApprovalNotifier, useValue: approvals }],
        }).compile();

        service = module.get(WarehouseTransfersService);
        // `Warehouse.store_id` is non-nullable, so a warehouse always names a
        // branch — both of these sit in `store-1` unless a test says otherwise.
        (assertWarehouseBelongsToTenant as jest.Mock).mockImplementation(
            async (_tx: unknown, _tenantId: string, warehouseId: string) => ({ id: warehouseId, store_id: 'store-1' }),
        );
        (applyInventoryMovement as jest.Mock).mockResolvedValue(5);
        (autoPostFromRules as jest.Mock).mockResolvedValue({
            postingStatus: 'posted',
            voucherId: 'voucher-1',
            voucherNumber: 'FT-00001',
            voucherType: 'fund_transfer',
        });
    });

    /**
     * What `tx.warehouseTransfer.create` actually returns: it is always called
     * with `include: transferInclude()`, so the row carries its items (with the
     * product priced) and both warehouse relations.
     */
    const createdTransfer = (overrides: Record<string, any> = {}) => ({
        id: 'transfer-1',
        transfer_number: 'TRF-00001',
        source_store_id: 'store-1',
        destination_store_id: 'store-1',
        is_cross_branch: false,
        sourceWarehouse: { id: 'wh-source', store_id: 'store-1' },
        destinationWarehouse: { id: 'wh-dest', store_id: 'store-1' },
        items: [{ id: 'item-1', product_id: 'prod-1', quantity_sent: 3, quantity_received: 0, note: null, product: { price: 100 } }],
        ...overrides,
    });

    it('saves a transfer note, returns it, and carries it onto the stock movement', async () => {
        tx.product.count.mockResolvedValue(1);
        const saved = createdTransfer({ notes: 'Send with the afternoon van' });
        tx.warehouseTransfer.create.mockResolvedValue(saved);
        tx.warehouseTransfer.findFirst.mockResolvedValue(saved);

        const result = await service.create('tenant-1', {
            sourceWarehouseId: 'wh-source',
            destinationWarehouseId: 'wh-dest',
            status: 'SENT',
            notes: '  Send with the afternoon van  ',
            items: [{ productId: 'prod-1', quantity: 3 }],
        });

        expect(tx.warehouseTransfer.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                notes: 'Send with the afternoon van',
                items: {
                    create: [expect.objectContaining({ product_id: 'prod-1', note: null })],
                },
            }),
            include: expect.any(Object),
        });
        expect(applyInventoryMovement).toHaveBeenCalledWith(
            tx,
            expect.objectContaining({ movementType: 'TRANSFER_OUT', note: 'Send with the afternoon van' }),
        );
        expect(result.notes).toBe('Send with the afternoon van');
    });

    it('keeps a line note ahead of the transfer note, and stores a blank note as nothing', async () => {
        tx.product.count.mockResolvedValue(1);
        tx.warehouseTransfer.create.mockResolvedValue(createdTransfer({ notes: null }));
        tx.warehouseTransfer.findFirst.mockResolvedValue(createdTransfer({ notes: null }));

        await service.create('tenant-1', {
            sourceWarehouseId: 'wh-source',
            destinationWarehouseId: 'wh-dest',
            status: 'SENT',
            notes: '   ',
            items: [{ productId: 'prod-1', quantity: 3, note: '  Fragile  ' }],
        });

        expect(tx.warehouseTransfer.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                notes: null,
                items: { create: [expect.objectContaining({ note: 'Fragile' })] },
            }),
            include: expect.any(Object),
        });
        expect(applyInventoryMovement).toHaveBeenCalledWith(
            tx,
            expect.objectContaining({ note: 'Fragile' }),
        );
    });

    it('returns the stored note when a transfer is read back', async () => {
        db.warehouseTransfer.findFirst.mockResolvedValue(createdTransfer({ notes: 'Send with the afternoon van' }));

        const result = await service.findOne('tenant-1', 'transfer-1');

        expect(db.warehouseTransfer.findFirst).toHaveBeenCalledWith({
            where: { id: 'transfer-1', tenant_id: 'tenant-1' },
            include: expect.any(Object),
        });
        expect(result.notes).toBe('Send with the afternoon van');
    });

    it('creates a sent transfer and records outbound inventory movements', async () => {
        tx.product.count.mockResolvedValue(1);
        tx.warehouseTransfer.count.mockResolvedValue(0);
        tx.warehouseTransfer.create.mockResolvedValue(createdTransfer());
        tx.warehouseTransfer.findFirst.mockResolvedValue({ id: 'transfer-1', items: [] });

        const result = await service.create('tenant-1', {
            sourceWarehouseId: 'wh-source',
            destinationWarehouseId: 'wh-dest',
            status: 'SENT',
            items: [{ productId: 'prod-1', quantity: 3 }],
        });

        expect(tx.warehouseTransfer.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                tenant_id: 'tenant-1',
                transfer_number: 'TRF-00001',
                status: 'SENT',
            }),
            include: expect.any(Object),
        });
        expect(issueDocumentNumber).toHaveBeenCalledWith(tx, expect.objectContaining({
            tenantId: 'tenant-1',
            docType: 'WAREHOUSE_TRANSFER',
            storeId: 'store-1',
        }));
        const { isTaken } = (issueDocumentNumber as jest.Mock).mock.calls.at(-1)[1];
        tx.warehouseTransfer.findFirst.mockResolvedValueOnce({ id: 'transfer-0' });
        await expect(isTaken('TRF-00001')).resolves.toBe(true);
        expect(tx.warehouseTransfer.findFirst).toHaveBeenLastCalledWith({
            where: { tenant_id: 'tenant-1', transfer_number: 'TRF-00001' },
            select: { id: true },
        });
        expect(applyInventoryMovement).toHaveBeenCalledWith(
            tx,
            expect.objectContaining({
                tenantId: 'tenant-1',
                productId: 'prod-1',
                warehouseId: 'wh-source',
                quantityDelta: -3,
                movementType: 'TRANSFER_OUT',
            }),
        );
        expect(result.id).toBe('transfer-1');
    });

    it('stores a chosen transfer date apart from created_at, and dates stock with it', async () => {
        tx.product.count.mockResolvedValue(1);
        tx.warehouseTransfer.create.mockResolvedValue(createdTransfer());
        tx.warehouseTransfer.findFirst.mockResolvedValue({ id: 'transfer-1', items: [] });

        const transferDate = '2026-03-02T03:30:00.000Z';
        await service.create('tenant-1', {
            sourceWarehouseId: 'wh-source',
            destinationWarehouseId: 'wh-dest',
            status: 'SENT',
            items: [{ productId: 'prod-1', quantity: 3 }],
            transferDate,
        });

        const created = tx.warehouseTransfer.create.mock.calls[0][0].data;
        expect(created.transfer_date).toEqual(new Date(transferDate));
        expect(created).not.toHaveProperty('created_at');
        expect(issueDocumentNumber).toHaveBeenCalledWith(tx, expect.objectContaining({
            tenantId: 'tenant-1',
            docType: 'WAREHOUSE_TRANSFER',
            storeId: 'store-1',
            on: new Date(transferDate),
        }));
        expect(applyInventoryMovement).toHaveBeenCalledWith(
            tx,
            expect.objectContaining({ occurredAt: new Date(transferDate) }),
        );
    });

    it('stamps now as the transfer date when none is sent', async () => {
        tx.product.count.mockResolvedValue(1);
        tx.warehouseTransfer.create.mockResolvedValue(createdTransfer());
        tx.warehouseTransfer.findFirst.mockResolvedValue({ id: 'transfer-1', items: [] });

        const before = Date.now();
        await service.create('tenant-1', {
            sourceWarehouseId: 'wh-source',
            destinationWarehouseId: 'wh-dest',
            status: 'DRAFT',
            items: [{ productId: 'prod-1', quantity: 3 }],
        });
        const after = Date.now();

        const created = tx.warehouseTransfer.create.mock.calls[0][0].data;
        expect(created.transfer_date).toBeInstanceOf(Date);
        expect(created.transfer_date.getTime()).toBeGreaterThanOrEqual(before);
        expect(created.transfer_date.getTime()).toBeLessThanOrEqual(after);
    });

    it('refuses a transfer date that is not a date', async () => {
        tx.product.count.mockResolvedValue(1);

        await expect(service.create('tenant-1', {
            sourceWarehouseId: 'wh-source',
            destinationWarehouseId: 'wh-dest',
            status: 'DRAFT',
            items: [{ productId: 'prod-1', quantity: 3 }],
            transferDate: 'not-a-date',
        })).rejects.toThrow(BadRequestException);
        expect(tx.warehouseTransfer.create).not.toHaveBeenCalled();
    });

    it('previews the next transfer number for the source warehouse', async () => {
        const transferDate = '2026-03-02T03:30:00.000Z';
        const result = await service.previewNumber('tenant-1', 'wh-source', transferDate);

        expect(result).toEqual({ transferNumber: 'TRF-00002' });
        expect(previewDocumentNumber).toHaveBeenCalledWith(db, expect.objectContaining({
            tenantId: 'tenant-1',
            docType: 'WAREHOUSE_TRANSFER',
            storeId: 'store-1',
            on: new Date(transferDate),
        }));
        const { isTaken } = (previewDocumentNumber as jest.Mock).mock.calls.at(-1)[1];
        db.warehouseTransfer.findFirst.mockResolvedValueOnce({ id: 'transfer-0' });
        await expect(isTaken('TRF-00002')).resolves.toBe(true);
        expect(db.warehouseTransfer.findFirst).toHaveBeenLastCalledWith({
            where: { tenant_id: 'tenant-1', transfer_number: 'TRF-00002' },
            select: { id: true },
        });
    });

    it('records the branch pair on create, and flags a transfer that leaves its branch', async () => {
        (assertWarehouseBelongsToTenant as jest.Mock).mockImplementation(
            async (_tx: unknown, _tenantId: string, warehouseId: string) => ({
                id: warehouseId,
                store_id: warehouseId === 'wh-source' ? 'store-dhaka' : 'store-ctg',
            }),
        );
        tx.product.count.mockResolvedValue(1);
        tx.warehouseTransfer.count.mockResolvedValue(0);
        tx.warehouseTransfer.create.mockResolvedValue(createdTransfer({
            sourceWarehouse: { id: 'wh-source', store_id: 'store-dhaka' },
            destinationWarehouse: { id: 'wh-dest', store_id: 'store-ctg' },
        }));
        tx.warehouseTransfer.findFirst.mockResolvedValue({ id: 'transfer-1', items: [] });

        await service.create('tenant-1', {
            sourceWarehouseId: 'wh-source',
            destinationWarehouseId: 'wh-dest',
            status: 'DRAFT',
            items: [{ productId: 'prod-1', quantity: 3 }],
        });

        expect(tx.warehouseTransfer.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                source_store_id: 'store-dhaka',
                destination_store_id: 'store-ctg',
                is_cross_branch: true,
            }),
            include: expect.any(Object),
        });
    });

    it('records a transfer inside one branch as intra-branch', async () => {
        tx.product.count.mockResolvedValue(1);
        tx.warehouseTransfer.count.mockResolvedValue(0);
        tx.warehouseTransfer.create.mockResolvedValue(createdTransfer());
        tx.warehouseTransfer.findFirst.mockResolvedValue({ id: 'transfer-1', items: [] });

        await service.create('tenant-1', {
            sourceWarehouseId: 'wh-source',
            destinationWarehouseId: 'wh-dest',
            status: 'DRAFT',
            items: [{ productId: 'prod-1', quantity: 3 }],
        });

        expect(tx.warehouseTransfer.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                source_store_id: 'store-1',
                destination_store_id: 'store-1',
                is_cross_branch: false,
            }),
            include: expect.any(Object),
        });
    });

    it('posts a voucher when a transfer is saved straight to SENT, not only when a draft is sent', async () => {
        tx.product.count.mockResolvedValue(1);
        tx.warehouseTransfer.count.mockResolvedValue(0);
        tx.warehouseTransfer.create.mockResolvedValue(createdTransfer());
        tx.warehouseTransfer.findFirst.mockResolvedValue({ id: 'transfer-1', items: [] });

        const result = await service.create('tenant-1', {
            sourceWarehouseId: 'wh-source',
            destinationWarehouseId: 'wh-dest',
            status: 'SENT',
            items: [{ productId: 'prod-1', quantity: 3 }],
        });

        expect(autoPostFromRules).toHaveBeenCalledWith(
            expect.objectContaining({
                tenantId: 'tenant-1',
                sourceId: 'transfer-1',
                conditionValue: 'intra_store',
                amount: 300,
                storeId: 'store-1',
            }),
        );
        expect(result.voucher_number).toBe('FT-00001');
        expect(result.posting_status).toBe('posted');
    });

    it('leaves a draft unposted', async () => {
        tx.product.count.mockResolvedValue(1);
        tx.warehouseTransfer.count.mockResolvedValue(0);
        tx.warehouseTransfer.create.mockResolvedValue(createdTransfer());
        tx.warehouseTransfer.findFirst.mockResolvedValue({ id: 'transfer-1', items: [] });

        const result = await service.create('tenant-1', {
            sourceWarehouseId: 'wh-source',
            destinationWarehouseId: 'wh-dest',
            status: 'DRAFT',
            items: [{ productId: 'prod-1', quantity: 3 }],
        });

        expect(autoPostFromRules).not.toHaveBeenCalled();
        expect(applyInventoryMovement).not.toHaveBeenCalled();
        expect(result.posting_status).toBeNull();
        expect(result.voucher_number).toBeNull();
    });

    it('posts a cross-branch send as inter-branch even when the stored flag says otherwise', async () => {
        // A draft raised before `create` wrote these columns: nulls and a
        // `false` flag on a transfer whose warehouses sit in different branches.
        const legacyDraft = {
            id: 'transfer-1',
            transfer_number: 'TRF-00001',
            status: 'DRAFT',
            source_warehouse_id: 'wh-source',
            source_store_id: null,
            destination_store_id: null,
            is_cross_branch: false,
            sourceWarehouse: { id: 'wh-source', store_id: 'store-dhaka' },
            destinationWarehouse: { id: 'wh-dest', store_id: 'store-ctg' },
            items: [{ id: 'item-1', product_id: 'prod-1', quantity_sent: 2, quantity_received: 0, note: null, product: { price: 50 } }],
        };
        tx.warehouseTransfer.findFirst
            .mockResolvedValueOnce(legacyDraft)
            .mockResolvedValueOnce({ ...legacyDraft, status: 'SENT' });

        const result = await service.send('tenant-1', 'transfer-1');

        expect(autoPostFromRules).toHaveBeenCalledWith(
            expect.objectContaining({
                conditionValue: 'inter_store',
                storeId: 'store-dhaka',
                counterpartyStoreId: 'store-ctg',
                amount: 100,
            }),
        );
        // ...and the row is brought into line with what was posted.
        expect(tx.warehouseTransfer.update).toHaveBeenCalledWith({
            where: { id: 'transfer-1' },
            data: expect.objectContaining({
                status: 'SENT',
                source_store_id: 'store-dhaka',
                destination_store_id: 'store-ctg',
                is_cross_branch: true,
            }),
        });
        expect(result.voucher_number).toBe('FT-00001');
    });

    it('rejects same-warehouse transfers', async () => {
        await expect(
            service.create('tenant-1', {
                sourceWarehouseId: 'wh-1',
                destinationWarehouseId: 'wh-1',
                items: [{ productId: 'prod-1', quantity: 1 }],
            }),
        ).rejects.toThrow(BadRequestException);
    });

    it('receives a transfer partially and updates received quantities', async () => {
        const transfer = {
            id: 'transfer-1',
            status: 'SENT',
            notes: 'Send with the afternoon van',
            destination_warehouse_id: 'wh-dest',
            items: [{ id: 'item-1', product_id: 'prod-1', quantity_sent: 5, quantity_received: 1, note: null }],
        };
        tx.warehouseTransfer.findFirst
            .mockResolvedValueOnce(transfer)
            .mockResolvedValueOnce({ ...transfer, items: [{ ...transfer.items[0], quantity_received: 3 }] })
            .mockResolvedValueOnce({ id: 'transfer-1', status: 'PARTIALLY_RECEIVED' });

        await service.receive('tenant-1', 'transfer-1', {
            items: [{ productId: 'prod-1', quantityReceived: 2 }],
        });

        expect(applyInventoryMovement).toHaveBeenCalledWith(
            tx,
            expect.objectContaining({
                warehouseId: 'wh-dest',
                quantityDelta: 2,
                movementType: 'TRANSFER_IN',
                note: 'Send with the afternoon van',
            }),
        );
        expect(tx.warehouseTransferItem.update).toHaveBeenCalledWith({
            where: { id: 'item-1' },
            data: expect.objectContaining({ quantity_received: { increment: 2 } }),
        });
        expect(tx.warehouseTransfer.update).toHaveBeenCalledWith({
            where: { id: 'transfer-1' },
            data: expect.objectContaining({ status: 'PARTIALLY_RECEIVED' }),
        });
    });

    it('filters transfers by warehouse, product, status, and date range', async () => {
        db.warehouseTransfer.findMany.mockResolvedValue([]);

        await service.findAll('tenant-1', {
            status: 'SENT',
            sourceWarehouseId: 'wh-source',
            destinationWarehouseId: 'wh-dest',
            productId: 'prod-1',
            from: '2024-01-01',
            to: '2024-01-31',
        });

        expect(db.warehouseTransfer.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: expect.objectContaining({
                    tenant_id: 'tenant-1',
                    status: 'SENT',
                    source_warehouse_id: 'wh-source',
                    destination_warehouse_id: 'wh-dest',
                    items: { some: { product_id: 'prod-1' } },
                    created_at: {
                        gte: new Date('2023-12-31T18:00:00.000Z'),
                        lte: new Date('2024-01-31T17:59:59.999Z'),
                    },
                }),
            }),
        );
    });

    describe('cross-branch approval', () => {
        /** Source in `store-1`, destination in `store-2`. */
        const acrossBranches = () => {
            (assertWarehouseBelongsToTenant as jest.Mock)
                .mockResolvedValueOnce({ id: 'wh-source', store_id: 'store-1' })
                .mockResolvedValueOnce({ id: 'wh-dest', store_id: 'store-2' });
        };

        beforeEach(() => {
            tx.product.count.mockResolvedValue(1);
            tx.warehouseTransfer.count.mockResolvedValue(0);
            // `items` because `create` passes `transferInclude()`, so the real
            // row always carries its lines — and since dev's create-as-SENT
            // posting landed, `postTransfer` reduces over them. An empty list
            // is the honest fixture here: these cases assert the branch columns
            // and the parked status, not an amount.
            tx.warehouseTransfer.create.mockResolvedValue({ id: 'transfer-1', items: [] });
            tx.warehouseTransfer.findFirst.mockResolvedValue({ id: 'transfer-1', items: [] });
        });

        it('derives the branch columns and parks a cross-branch transfer for approval', async () => {
            acrossBranches();

            await service.create('tenant-1', {
                sourceWarehouseId: 'wh-source',
                destinationWarehouseId: 'wh-dest',
                status: 'SENT',
                items: [{ productId: 'prod-1', quantity: 3 }],
            });

            expect(tx.warehouseTransfer.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    source_store_id: 'store-1',
                    destination_store_id: 'store-2',
                    is_cross_branch: true,
                    requires_approval: true,
                    // Asked for SENT, held at PENDING_APPROVAL instead.
                    status: 'PENDING_APPROVAL',
                    sent_at: null,
                }),
                include: expect.any(Object),
            });
        });

        it("tells the source branch's approvers once the parked transfer is saved", async () => {
            acrossBranches();
            tx.warehouseTransfer.create.mockResolvedValue({ id: 'transfer-1' });
            // What create re-reads and returns once the row is written.
            tx.warehouseTransfer.findFirst.mockResolvedValue({
                id: 'transfer-1', status: 'PENDING_APPROVAL', transfer_number: 'TRF-00001',
                source_store_id: 'store-1', items: [{ id: 'item-1' }],
            });

            await service.create('tenant-1', {
                sourceWarehouseId: 'wh-source',
                destinationWarehouseId: 'wh-dest',
                status: 'SENT',
                items: [{ productId: 'prod-1', quantity: 3 }],
            });

            expect(approvals.requested).toHaveBeenCalledWith(
                expect.objectContaining({ tenantId: 'tenant-1', kind: 'WAREHOUSE_TRANSFER', id: 'transfer-1', storeId: 'store-1' }),
            );
        });

        it('moves no stock while a cross-branch transfer awaits approval', async () => {
            acrossBranches();

            await service.create('tenant-1', {
                sourceWarehouseId: 'wh-source',
                destinationWarehouseId: 'wh-dest',
                status: 'SENT',
                items: [{ productId: 'prod-1', quantity: 3 }],
            });

            expect(applyInventoryMovement).not.toHaveBeenCalled();
        });

        /**
         * `create` posts to the ledger when it saves straight to SENT. A
         * cross-branch transfer never reaches SENT there — it parks at
         * PENDING_APPROVAL — so it must not post either, and this pins that.
         *
         * Worth its own case because the two halves were written apart: the
         * create-time posting and this approval gate met for the first time in
         * a merge, and nothing else fails if the status guard is later loosened.
         * Posting before anyone approved would book a movement of stock that has
         * not moved and that no one has authorised.
         */
        it('posts nothing either, while a cross-branch transfer awaits approval', async () => {
            acrossBranches();

            const result = await service.create('tenant-1', {
                sourceWarehouseId: 'wh-source',
                destinationWarehouseId: 'wh-dest',
                status: 'SENT',
                items: [{ productId: 'prod-1', quantity: 3 }],
            });

            expect(autoPostFromRules).not.toHaveBeenCalled();
            expect(result.posting_status).toBeNull();
        });

        it('stamps the branches but requires no approval inside one branch', async () => {
            await service.create('tenant-1', {
                sourceWarehouseId: 'wh-source',
                destinationWarehouseId: 'wh-dest',
                status: 'SENT',
                items: [{ productId: 'prod-1', quantity: 3 }],
            });

            expect(tx.warehouseTransfer.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    source_store_id: 'store-1',
                    destination_store_id: 'store-1',
                    is_cross_branch: false,
                    requires_approval: false,
                    status: 'SENT',
                }),
                include: expect.any(Object),
            });
            expect(applyInventoryMovement).toHaveBeenCalledTimes(1);
        });

        it('sends a draft that needs approval to PENDING_APPROVAL rather than out', async () => {
            tx.warehouseTransfer.findFirst.mockResolvedValue({
                id: 'transfer-1',
                status: 'DRAFT',
                requires_approval: true,
                source_warehouse_id: 'wh-source',
                items: [{ id: 'item-1', product_id: 'prod-1', quantity_sent: 3, note: null }],
            });

            const result = await service.send('tenant-1', 'transfer-1');

            expect(tx.warehouseTransfer.update).toHaveBeenCalledWith({
                where: { id: 'transfer-1' },
                data: { status: 'PENDING_APPROVAL' },
            });
            expect(applyInventoryMovement).not.toHaveBeenCalled();
            expect(autoPostFromRules).not.toHaveBeenCalled();
            expect(result.posting_status).toBeNull();
        });

        it('releases the stock and stamps the approver on approval', async () => {
            tx.warehouseTransfer.findFirst.mockResolvedValue({
                id: 'transfer-1',
                transfer_number: 'TRF-00001',
                status: 'PENDING_APPROVAL',
                is_cross_branch: true,
                source_warehouse_id: 'wh-source',
                source_store_id: 'store-1',
                destination_store_id: 'store-2',
                items: [{ id: 'item-1', product_id: 'prod-1', quantity_sent: 3, note: null, product: { price: 100 } }],
            });

            await service.approve('tenant-1', 'transfer-1', 'user-1');

            expect(tx.warehouseTransfer.updateMany).toHaveBeenCalledWith({
                where: { id: 'transfer-1', tenant_id: 'tenant-1', status: 'PENDING_APPROVAL' },
                data: expect.objectContaining({ approved_by: 'user-1', approval_date: expect.any(Date) }),
            });
            expect(applyInventoryMovement).toHaveBeenCalledWith(
                tx,
                expect.objectContaining({
                    warehouseId: 'wh-source',
                    quantityDelta: -3,
                    movementType: 'TRANSFER_OUT',
                }),
            );
            expect(tx.warehouseTransfer.update).toHaveBeenCalledWith({
                where: { id: 'transfer-1' },
                data: expect.objectContaining({ status: 'SENT' }),
            });
        });

        it('attributes an approved cross-branch transfer to the inter-store scope', async () => {
            tx.warehouseTransfer.findFirst.mockResolvedValue({
                id: 'transfer-1',
                transfer_number: 'TRF-00001',
                status: 'PENDING_APPROVAL',
                is_cross_branch: true,
                source_warehouse_id: 'wh-source',
                source_store_id: 'store-1',
                destination_store_id: 'store-2',
                items: [{ id: 'item-1', product_id: 'prod-1', quantity_sent: 3, note: null, product: { price: 100 } }],
            });

            await service.approve('tenant-1', 'transfer-1', 'user-1');

            expect(autoPostFromRules).toHaveBeenCalledWith(
                expect.objectContaining({
                    conditionValue: 'inter_store',
                    attribution: 'INTER_BRANCH',
                    storeId: 'store-1',
                    counterpartyStoreId: 'store-2',
                }),
            );
        });

        it('rejects with a reason and moves nothing', async () => {
            tx.warehouseTransfer.findFirst.mockResolvedValue({
                id: 'transfer-1',
                status: 'PENDING_APPROVAL',
                items: [{ id: 'item-1', product_id: 'prod-1', quantity_sent: 3, note: null }],
            });

            await service.reject('tenant-1', 'transfer-1', 'user-1', { reason: '  not enough stock here  ' });

            expect(tx.warehouseTransfer.updateMany).toHaveBeenCalledWith({
                where: { id: 'transfer-1', tenant_id: 'tenant-1', status: 'PENDING_APPROVAL' },
                data: expect.objectContaining({
                    status: 'REJECTED',
                    rejected_by: 'user-1',
                    rejection_reason: 'not enough stock here',
                }),
            });
            expect(applyInventoryMovement).not.toHaveBeenCalled();
        });

        it('stores no reason when the approver gave only whitespace', async () => {
            tx.warehouseTransfer.findFirst.mockResolvedValue({
                id: 'transfer-1',
                status: 'PENDING_APPROVAL',
                items: [],
            });

            await service.reject('tenant-1', 'transfer-1', 'user-1', { reason: '   ' });

            expect(tx.warehouseTransfer.updateMany).toHaveBeenCalledWith(
                expect.objectContaining({ data: expect.objectContaining({ rejection_reason: null }) }),
            );
        });

        it('loses a race to another approver without moving the stock twice', async () => {
            // Both read PENDING_APPROVAL; the other one's write landed first.
            tx.warehouseTransfer.findFirst.mockResolvedValue({
                id: 'transfer-1',
                status: 'PENDING_APPROVAL',
                items: [{ id: 'item-1', product_id: 'prod-1', quantity_sent: 3, note: null, product: { price: 100 } }],
            });
            tx.warehouseTransfer.updateMany.mockResolvedValue({ count: 0 });

            await expect(service.approve('tenant-1', 'transfer-1', 'user-2')).rejects.toThrow(ConflictException);
            await expect(service.reject('tenant-1', 'transfer-1', 'user-2', {})).rejects.toThrow(ConflictException);
            expect(applyInventoryMovement).not.toHaveBeenCalled();
        });

        it.each(['DRAFT', 'SENT', 'RECEIVED', 'REJECTED'])(
            'refuses to approve a transfer in %s',
            async (status) => {
                tx.warehouseTransfer.findFirst.mockResolvedValue({ id: 'transfer-1', status, items: [] });

                await expect(service.approve('tenant-1', 'transfer-1', 'user-1')).rejects.toThrow(BadRequestException);
                expect(applyInventoryMovement).not.toHaveBeenCalled();
            },
        );

        it('refuses to receive a transfer that is still awaiting approval', async () => {
            tx.warehouseTransfer.findFirst.mockResolvedValue({
                id: 'transfer-1',
                status: 'PENDING_APPROVAL',
                destination_warehouse_id: 'wh-dest',
                items: [{ id: 'item-1', product_id: 'prod-1', quantity_sent: 3, quantity_received: 0, note: null }],
            });

            await expect(
                service.receive('tenant-1', 'transfer-1', { items: [{ productId: 'prod-1', quantityReceived: 1 }] }),
            ).rejects.toThrow(BadRequestException);
            expect(applyInventoryMovement).not.toHaveBeenCalled();
        });

        it('filters the list to cross-branch transfers only', async () => {
            db.warehouseTransfer.findMany.mockResolvedValue([]);

            await service.findAll('tenant-1', { isCrossBranch: true });

            expect(db.warehouseTransfer.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ is_cross_branch: true }),
                }),
            );
        });

        it('keeps the list unfiltered when no scope is asked for', async () => {
            db.warehouseTransfer.findMany.mockResolvedValue([]);

            await service.findAll('tenant-1', {});

            expect(db.warehouseTransfer.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.not.objectContaining({ is_cross_branch: expect.anything() }),
                }),
            );
        });
    });

    describe('update and remove', () => {
        const draftDto = {
            sourceWarehouseId: 'wh-source',
            destinationWarehouseId: 'wh-dest',
            status: 'DRAFT' as const,
            items: [{ productId: 'prod-1', quantity: 4 }],
        };

        it('rewrites a draft without moving stock', async () => {
            tx.product.count.mockResolvedValue(1);
            tx.warehouseTransfer.findFirst
                .mockResolvedValueOnce(createdTransfer({ status: 'DRAFT' }))
                .mockResolvedValueOnce(createdTransfer({ status: 'DRAFT' }));
            tx.warehouseTransfer.update.mockResolvedValue({});

            await service.update('tenant-1', 'transfer-1', draftDto);

            expect(tx.warehouseTransferItem.deleteMany).toHaveBeenCalledWith({ where: { transfer_id: 'transfer-1' } });
            expect(tx.warehouseTransferItem.createMany).toHaveBeenCalled();
            expect(applyInventoryMovement).not.toHaveBeenCalled();
            expect(tx.warehouseTransfer.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: 'transfer-1' },
                    data: expect.objectContaining({ status: 'DRAFT', sent_at: null }),
                }),
            );
        });

        it('rewrites the note, and clears it when the editor blanks the field', async () => {
            tx.product.count.mockResolvedValue(1);
            tx.warehouseTransfer.findFirst
                .mockResolvedValueOnce(createdTransfer({ status: 'DRAFT', notes: 'Old note' }))
                .mockResolvedValueOnce(createdTransfer({ status: 'DRAFT', notes: 'Recounted with Rahim' }))
                .mockResolvedValueOnce(createdTransfer({ status: 'DRAFT', notes: 'Recounted with Rahim' }))
                .mockResolvedValueOnce(createdTransfer({ status: 'DRAFT', notes: null }));
            tx.warehouseTransfer.update.mockResolvedValue({});

            await service.update('tenant-1', 'transfer-1', { ...draftDto, notes: '  Recounted with Rahim  ' });

            expect(tx.warehouseTransfer.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ notes: 'Recounted with Rahim' }),
                }),
            );

            await service.update('tenant-1', 'transfer-1', { ...draftDto, notes: '   ' });

            expect(tx.warehouseTransfer.update).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ notes: null }),
                }),
            );
        });

        it('puts the transfer note on the outbound movement when a draft is sent', async () => {
            tx.product.count.mockResolvedValue(1);
            const sent = createdTransfer({ status: 'SENT', notes: 'Send with the afternoon van' });
            tx.warehouseTransfer.findFirst
                .mockResolvedValueOnce(createdTransfer({ status: 'DRAFT', notes: 'Old note' }))
                .mockResolvedValueOnce(sent)
                .mockResolvedValueOnce(sent);

            await service.update('tenant-1', 'transfer-1', {
                ...draftDto,
                status: 'SENT',
                notes: 'Send with the afternoon van',
            });

            expect(applyInventoryMovement).toHaveBeenCalledWith(
                tx,
                expect.objectContaining({
                    movementType: 'TRANSFER_OUT',
                    note: 'Send with the afternoon van',
                }),
            );
        });

        it('writes a chosen transfer date onto a draft', async () => {
            tx.product.count.mockResolvedValue(1);
            tx.warehouseTransfer.findFirst
                .mockResolvedValueOnce(createdTransfer({ status: 'DRAFT' }))
                .mockResolvedValueOnce(createdTransfer({ status: 'DRAFT' }));
            tx.warehouseTransfer.update.mockResolvedValue({});

            const transferDate = '2026-03-02T03:30:00.000Z';
            await service.update('tenant-1', 'transfer-1', { ...draftDto, transferDate });

            expect(tx.warehouseTransfer.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ transfer_date: new Date(transferDate) }),
                }),
            );
        });

        it('refuses to edit a transfer that is no longer a draft', async () => {
            tx.warehouseTransfer.findFirst.mockResolvedValue(createdTransfer({ status: 'SENT' }));

            await expect(service.update('tenant-1', 'transfer-1', draftDto)).rejects.toThrow(BadRequestException);
            expect(tx.warehouseTransferItem.deleteMany).not.toHaveBeenCalled();
        });

        it('deletes a draft that never moved stock', async () => {
            db.warehouseTransfer.findFirst.mockResolvedValue({ id: 'transfer-1', status: 'DRAFT' });

            await service.remove('tenant-1', 'transfer-1');

            expect(db.warehouseTransfer.deleteMany).toHaveBeenCalledWith({
                where: { id: 'transfer-1', tenant_id: 'tenant-1' },
            });
        });

        it.each(['SENT', 'PARTIALLY_RECEIVED', 'RECEIVED'])(
            'refuses to delete a transfer in %s',
            async (status) => {
                db.warehouseTransfer.findFirst.mockResolvedValue({ id: 'transfer-1', status });

                await expect(service.remove('tenant-1', 'transfer-1')).rejects.toThrow(BadRequestException);
                expect(db.warehouseTransfer.deleteMany).not.toHaveBeenCalled();
            },
        );
    });
});
