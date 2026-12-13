import { Body, Controller, Get, Param, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { StorePermission } from '@erp71/shared-types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantInterceptor } from '../database/tenant.interceptor';
import { Tenant, TenantContext } from '../database/tenant.decorator';
import { SubscriptionAccessGuard } from '../auth/subscription-access.guard';
import { RequiresFeature } from '../auth/subscription-access.decorator';
import { PlatformFeatureGuard } from '../platform-settings/platform-feature.guard';
import { RequiresPlatformFeature } from '../platform-settings/platform-feature.decorator';
import { StorePermissionGuard } from '../auth/store-permission.guard';
import { RequireAnyStorePermission } from '../auth/store-permission.decorator';
import { SERVICE_ANY, SERVICE_READ, SERVICE_TECH } from '../auth/permission-sets';
import { PhotosService } from './photos.service';
import { CreateServicePhotoDto } from './photos.dto';

@Controller('service')
@UseGuards(JwtAuthGuard, StorePermissionGuard, SubscriptionAccessGuard, PlatformFeatureGuard)
@RequiresFeature('premiumService')
@RequiresPlatformFeature('service')
@UseInterceptors(TenantInterceptor)
export class PhotosController {
    constructor(private readonly photos: PhotosService) {}

    @RequireAnyStorePermission(...SERVICE_READ, ...SERVICE_ANY)
    @Get('symptoms')
    listSymptoms(@Tenant() tenant: TenantContext) {
        return this.photos.listSymptoms(tenant);
    }

    @RequireAnyStorePermission(...SERVICE_TECH, StorePermission.ASSIGN_SERVICE_JOB)
    @Post('work-orders/:id/photos')
    @UseInterceptors(FileInterceptor('file'))
    create(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: CreateServicePhotoDto,
        @UploadedFile() file: { buffer: Buffer; originalname?: string; mimetype?: string },
    ) {
        return this.photos.create(tenant, id, dto, file);
    }
}
