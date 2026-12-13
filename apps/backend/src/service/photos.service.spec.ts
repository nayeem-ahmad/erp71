import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, HttpException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { AssetsService } from '../assets/assets.service';
import { PhotosService } from './photos.service';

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

describe('PhotosService', () => {
    let service: PhotosService;
    let db: any;
    let assets: { isEnabled: jest.Mock; uploadBuffer: jest.Mock };

    beforeEach(async () => {
        jest.clearAllMocks();
        assets = {
            isEnabled: jest.fn().mockReturnValue(true),
            uploadBuffer: jest.fn().mockResolvedValue({
                url: 'https://cdn/x.jpg',
                publicId: 'retail/tenant-1/service/wo-1/diag',
                bytes: 12,
            }),
        };
        db = {
            serviceWorkOrder: {
                findFirst: jest.fn().mockResolvedValue({
                    id: 'wo-1',
                    tenant_id: TENANT,
                    store_id: 'store-sc',
                    status: 'IN_PROGRESS',
                    customer_object_id: 'obj-1',
                    technician_employee_id: 'emp-tech',
                }),
            },
            servicePhoto: { create: jest.fn().mockResolvedValue({ id: 'ph-1' }) },
            userStorePermission: { findFirst: jest.fn() },
        };
        db.userStorePermission.findFirst.mockImplementation(async ({ where }: { where: { permission: string } }) => {
            if (where.permission === 'SERVICE_TECH') return { id: 'g-tech' };
            return null;
        });

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                PhotosService,
                { provide: DatabaseService, useValue: db },
                { provide: AssetsService, useValue: assets },
            ],
        }).compile();

        service = module.get(PhotosService);
    });

    it('rejects UPLOAD for a technician-only caller', async () => {
        const file = { buffer: Buffer.from('jpeg'), originalname: 'shot.jpg', mimetype: 'image/jpeg' };
        const err = await service.create(ctx, 'wo-1', {
            step: 'DIAGNOSIS',
            captureSource: 'UPLOAD',
        }, file as any).catch((e: unknown) => e);

        expect(err).toBeInstanceOf(BadRequestException);
        expect(codeOf(err)).toBe('UPLOAD_NOT_ALLOWED');
        expect(assets.uploadBuffer).not.toHaveBeenCalled();
        expect(db.servicePhoto.create).not.toHaveBeenCalled();
    });

    it('refuses a technician photographing another technician’s job', async () => {
        db.serviceWorkOrder.findFirst.mockResolvedValue({
            id: 'wo-other',
            tenant_id: TENANT,
            store_id: 'store-sc',
            technician_employee_id: 'emp-other',
        });
        const file = { buffer: Buffer.from('jpeg'), originalname: 'shot.jpg', mimetype: 'image/jpeg' };
        const err = await service.create(ctx, 'wo-other', {
            step: 'DIAGNOSIS',
            captureSource: 'CAMERA',
        }, file as any).catch((e: unknown) => e);
        expect(codeOf(err)).toBe('WO_NOT_ASSIGNED');
        expect(assets.uploadBuffer).not.toHaveBeenCalled();
    });
});
