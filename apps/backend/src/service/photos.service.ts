import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { StorePermission } from '@erp71/shared-types';
import { AssetsService } from '../assets/assets.service';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { serviceBadRequest, serviceForbidden, serviceNotFound } from './service-errors';
import { assertOwnJobIfTechOnly, hasPermissionAtStore } from './service-access';
import { CreateServicePhotoDto, SERVICE_PHOTO_STEPS } from './photos.dto';

export function servicePhotoFolder(tenantId: string): string {
    return `${tenantId}/service`;
}

const IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic']);

@Injectable()
export class PhotosService {
    constructor(
        private readonly db: DatabaseService,
        private readonly assets: AssetsService,
    ) {}

    async listSymptoms(ctx: TenantContext) {
        return this.db.serviceSymptom.findMany({
            where: { tenant_id: ctx.tenantId, is_active: true },
            orderBy: [{ sort_order: 'asc' }, { label: 'asc' }],
        });
    }

    async create(
        ctx: TenantContext,
        workOrderId: string,
        dto: CreateServicePhotoDto,
        file?: { buffer: Buffer; originalname?: string; mimetype?: string },
    ) {
        const wo = await this.db.serviceWorkOrder.findFirst({
            where: { id: workOrderId, tenant_id: ctx.tenantId },
        });
        if (!wo) serviceNotFound('WORK_ORDER_NOT_FOUND', 'Work order was not found.');
        await assertOwnJobIfTechOnly(this.db, ctx, wo);

        const canAssign = await hasPermissionAtStore(
            this.db,
            ctx,
            wo.store_id,
            'ASSIGN_SERVICE_JOB' as StorePermission,
        );
        const canTech = await hasPermissionAtStore(
            this.db,
            ctx,
            wo.store_id,
            'SERVICE_TECH' as StorePermission,
        );
        if (!canAssign && !canTech) {
            serviceForbidden('PHOTO_FORBIDDEN', 'Photographing a job requires SERVICE_TECH or ASSIGN_SERVICE_JOB.');
        }

        const techOnly = canTech && !canAssign;
        const captureSource = dto.captureSource ?? (techOnly ? 'CAMERA' : 'UPLOAD');
        if (techOnly && captureSource === 'UPLOAD') {
            serviceBadRequest('UPLOAD_NOT_ALLOWED', 'Technicians must capture this photo with the camera.');
        }
        if (!SERVICE_PHOTO_STEPS.includes(dto.step)) {
            serviceBadRequest('PHOTO_STEP_INVALID', 'Unknown photo step.');
        }
        if (!file?.buffer?.byteLength) {
            serviceBadRequest('FILE_REQUIRED', 'A photo file is required.');
        }
        const mime = (file.mimetype ?? 'image/jpeg').split(';')[0].trim().toLowerCase();
        if (!IMAGE_MIME.has(mime)) {
            serviceBadRequest('FILE_TYPE_INVALID', 'Use a JPEG, PNG, WebP or HEIC photo.');
        }
        if (!this.assets.isEnabled()) {
            throw new ServiceUnavailableException('File storage is not configured, so the photo could not be saved.');
        }

        const stem = (dto.fileName ?? file.originalname ?? dto.step)
            .replace(/\.[^.]+$/, '')
            .slice(0, 80)
            .replace(/[^a-zA-Z0-9_-]+/g, '-')
            .replace(/^-+|-+$/g, '') || dto.step.toLowerCase();

        let stored: { url: string; publicId: string };
        try {
            stored = await this.assets.uploadBuffer(
                file.buffer,
                servicePhotoFolder(ctx.tenantId),
                `${wo.id}-${stem}`,
                'image',
            );
        } catch {
            throw new ServiceUnavailableException('The photo could not be uploaded. Try again.');
        }

        return this.db.servicePhoto.create({
            data: {
                tenant_id: ctx.tenantId,
                work_order_id: wo.id,
                customer_object_id: wo.customer_object_id,
                step: dto.step,
                storage_key: stored.publicId,
                captured_at: dto.capturedAt ? new Date(dto.capturedAt) : new Date(),
                latitude: dto.lat ?? null,
                longitude: dto.lng ?? null,
                technician_employee_id: ctx.employeeId ?? wo.technician_employee_id,
                capture_source: captureSource,
            },
        });
    }
}
