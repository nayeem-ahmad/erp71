import { Body, Controller, Get, Param, Post, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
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
import { BranchScopeService } from '../database/branch-scope.service';
import { SERVICE_ANY, SERVICE_READ, SERVICE_TECH } from '../auth/permission-sets';
import { WorkOrdersService } from './work-orders.service';
import {
    AckWorkOrderDto,
    AssignWorkOrderDto,
    CancelWorkOrderDto,
    DiagnoseWorkOrderDto,
    ListWorkOrdersQueryDto,
} from './work-orders.dto';

@Controller('service/work-orders')
@UseGuards(JwtAuthGuard, StorePermissionGuard, SubscriptionAccessGuard, PlatformFeatureGuard)
@RequiresFeature('premiumService')
@RequiresPlatformFeature('service')
@UseInterceptors(TenantInterceptor)
export class WorkOrdersController {
    constructor(
        private readonly workOrders: WorkOrdersService,
        private readonly branchScope: BranchScopeService,
    ) {}

    @RequireAnyStorePermission(...SERVICE_READ, ...SERVICE_ANY)
    @Get()
    async findAll(@Tenant() tenant: TenantContext, @Query() query: ListWorkOrdersQueryDto) {
        const storeId = await this.branchScope.resolveStoreId(tenant, query.storeId, {
            permissions: SERVICE_ANY,
        });
        return this.workOrders.findAll(tenant, query, storeId);
    }

    @RequireAnyStorePermission(...SERVICE_READ, ...SERVICE_ANY)
    @Get('summary')
    async summary(@Tenant() tenant: TenantContext, @Query('storeId') storeId?: string) {
        const resolved = await this.branchScope.resolveStoreId(tenant, storeId, {
            permissions: SERVICE_ANY,
        });
        return this.workOrders.summary(tenant, resolved);
    }

    @RequireAnyStorePermission(...SERVICE_READ, ...SERVICE_ANY)
    @Get(':id')
    findOne(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.workOrders.findOne(tenant, id);
    }

    @RequireAnyStorePermission(StorePermission.ASSIGN_SERVICE_JOB)
    @Post(':id/assign')
    assign(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: AssignWorkOrderDto,
    ) {
        return this.workOrders.assign(tenant, id, dto);
    }

    @RequireAnyStorePermission(...SERVICE_TECH, StorePermission.ASSIGN_SERVICE_JOB)
    @Post(':id/start')
    start(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.workOrders.start(tenant, id);
    }

    @RequireAnyStorePermission(StorePermission.ASSIGN_SERVICE_JOB, StorePermission.CREATE_SERVICE_JOB)
    @Post(':id/cancel')
    cancel(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: CancelWorkOrderDto,
    ) {
        return this.workOrders.cancel(tenant, id, dto);
    }

    @RequireAnyStorePermission(...SERVICE_TECH, StorePermission.ASSIGN_SERVICE_JOB)
    @Post(':id/diagnose')
    diagnose(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: DiagnoseWorkOrderDto,
    ) {
        return this.workOrders.diagnose(tenant, id, dto);
    }

    @RequireAnyStorePermission('CLOSE_SERVICE_JOB' as StorePermission)
    @Post(':id/close')
    close(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.workOrders.close(tenant, id);
    }

    @RequireAnyStorePermission(...SERVICE_TECH, StorePermission.ASSIGN_SERVICE_JOB)
    @Post(':id/ack')
    @UseInterceptors(FileInterceptor('file'))
    ack(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: AckWorkOrderDto,
        @UploadedFile() file?: { buffer: Buffer; originalname?: string; mimetype?: string },
    ) {
        return this.workOrders.ack(tenant, id, dto, file);
    }
}
