import { Body, Controller, Get, Param, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';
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
import { SERVICE_ANY, SERVICE_READ } from '../auth/permission-sets';
import { BillsService } from './bills.service';
import { AdjustBillDto, CollectBillDto, ListBillsQueryDto } from './bills.dto';

const MANAGE_BILL = 'MANAGE_SERVICE_BILL' as StorePermission;

@Controller('service')
@UseGuards(JwtAuthGuard, StorePermissionGuard, SubscriptionAccessGuard, PlatformFeatureGuard)
@RequiresFeature('premiumService')
@RequiresPlatformFeature('service')
@UseInterceptors(TenantInterceptor)
export class BillsController {
    constructor(
        private readonly bills: BillsService,
        private readonly branchScope: BranchScopeService,
    ) {}

    @RequireAnyStorePermission(...SERVICE_READ, ...SERVICE_ANY, MANAGE_BILL)
    @Get('bills')
    async findAll(@Tenant() tenant: TenantContext, @Query() query: ListBillsQueryDto) {
        const storeId = await this.branchScope.resolveStoreId(tenant, query.storeId, {
            permissions: SERVICE_ANY,
        });
        return this.bills.findAll(tenant, query, storeId);
    }

    @RequireAnyStorePermission(...SERVICE_READ, ...SERVICE_ANY, MANAGE_BILL)
    @Get('bills/:id')
    findOne(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.bills.findOne(tenant, id);
    }

    @RequireAnyStorePermission(MANAGE_BILL)
    @Post('work-orders/:id/bill/estimate')
    estimate(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.bills.estimate(tenant, id);
    }

    @RequireAnyStorePermission(MANAGE_BILL)
    @Post('work-orders/:id/bill/confirm')
    confirm(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.bills.confirm(tenant, id);
    }

    @RequireAnyStorePermission(MANAGE_BILL)
    @Post('work-orders/:id/bill/adjust')
    adjust(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: AdjustBillDto,
    ) {
        return this.bills.adjust(tenant, id, dto);
    }

    @RequireAnyStorePermission(MANAGE_BILL)
    @Post('work-orders/:id/bill/collect')
    collect(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: CollectBillDto,
    ) {
        return this.bills.collect(tenant, id, dto);
    }

    @RequireAnyStorePermission(MANAGE_BILL)
    @Post('work-orders/:id/bill/void')
    voidBill(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.bills.voidBill(tenant, id);
    }
}
