import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';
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
import { SERVICE_ANY, SERVICE_READ } from '../auth/permission-sets';
import { ObjectsService } from './objects.service';
import { CreateCustomerObjectDto, ListObjectsQueryDto, LookupObjectQueryDto } from './objects.dto';

@Controller('service/objects')
@UseGuards(JwtAuthGuard, StorePermissionGuard, SubscriptionAccessGuard, PlatformFeatureGuard)
@RequiresFeature('premiumService')
@RequiresPlatformFeature('service')
@UseInterceptors(TenantInterceptor)
export class ObjectsController {
    constructor(private readonly objects: ObjectsService) {}

    @RequireAnyStorePermission(...SERVICE_READ, ...SERVICE_ANY)
    @Get()
    findAll(@Tenant() tenant: TenantContext, @Query() query: ListObjectsQueryDto) {
        return this.objects.findAll(tenant, query);
    }

    @RequireAnyStorePermission(...SERVICE_READ, ...SERVICE_ANY)
    @Get('lookup')
    lookup(@Tenant() tenant: TenantContext, @Query() query: LookupObjectQueryDto) {
        return this.objects.lookup(tenant, query.serial);
    }

    @RequireAnyStorePermission(...SERVICE_READ, ...SERVICE_ANY)
    @Get(':id')
    findOne(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.objects.findOne(tenant, id);
    }

    @RequireAnyStorePermission(StorePermission.CREATE_SERVICE_JOB, StorePermission.MANAGE_SERVICE_SETTINGS)
    @Post()
    @HttpCode(HttpStatus.CREATED)
    create(@Tenant() tenant: TenantContext, @Body() dto: CreateCustomerObjectDto) {
        return this.objects.create(tenant, dto);
    }
}
