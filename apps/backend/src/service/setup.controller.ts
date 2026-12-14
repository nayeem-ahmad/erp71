import { Body, Controller, Get, Param, Patch, Post, UseGuards, UseInterceptors } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantInterceptor } from '../database/tenant.interceptor';
import { Tenant, TenantContext } from '../database/tenant.decorator';
import { SubscriptionAccessGuard } from '../auth/subscription-access.guard';
import { RequiresFeature } from '../auth/subscription-access.decorator';
import { PlatformFeatureGuard } from '../platform-settings/platform-feature.guard';
import { RequiresPlatformFeature } from '../platform-settings/platform-feature.decorator';
import { StorePermissionGuard } from '../auth/store-permission.guard';
import { RequireAnyStorePermission } from '../auth/store-permission.decorator';
import { SERVICE_ADMIN } from '../auth/permission-sets';
import { SetupService } from './setup.service';
import {
    CreateBagDto,
    CreateSymptomDto,
    ImportObjectsDto,
    UpdateSymptomDto,
    UpsertChargeRateDto,
} from './setup.dto';

@Controller('service')
@UseGuards(JwtAuthGuard, StorePermissionGuard, SubscriptionAccessGuard, PlatformFeatureGuard)
@RequiresFeature('premiumService')
@RequiresPlatformFeature('service')
@UseInterceptors(TenantInterceptor)
export class SetupController {
    constructor(private readonly setup: SetupService) {}

    @RequireAnyStorePermission(...SERVICE_ADMIN)
    @Post('objects/import')
    importObjects(@Tenant() tenant: TenantContext, @Body() dto: ImportObjectsDto) {
        return this.setup.importObjects(tenant, dto.rows ?? []);
    }

    @RequireAnyStorePermission(...SERVICE_ADMIN)
    @Get('charge-rates')
    listChargeRates(@Tenant() tenant: TenantContext) {
        return this.setup.listChargeRates(tenant);
    }

    @RequireAnyStorePermission(...SERVICE_ADMIN)
    @Patch('charge-rates/:kind')
    upsertChargeRate(
        @Tenant() tenant: TenantContext,
        @Param('kind') kind: string,
        @Body() dto: UpsertChargeRateDto,
    ) {
        return this.setup.upsertChargeRate(tenant, kind, dto.amount);
    }

    @RequireAnyStorePermission(...SERVICE_ADMIN)
    @Get('setup/symptoms')
    listSymptoms(@Tenant() tenant: TenantContext) {
        return this.setup.listSymptoms(tenant);
    }

    @RequireAnyStorePermission(...SERVICE_ADMIN)
    @Post('symptoms')
    createSymptom(@Tenant() tenant: TenantContext, @Body() dto: CreateSymptomDto) {
        return this.setup.createSymptom(tenant, dto);
    }

    @RequireAnyStorePermission(...SERVICE_ADMIN)
    @Patch('symptoms/:id')
    updateSymptom(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: UpdateSymptomDto,
    ) {
        return this.setup.updateSymptom(tenant, id, dto);
    }

    @RequireAnyStorePermission(...SERVICE_ADMIN)
    @Post('bags')
    createBag(@Tenant() tenant: TenantContext, @Body() dto: CreateBagDto) {
        return this.setup.createBag(tenant, dto.employeeId);
    }
}
