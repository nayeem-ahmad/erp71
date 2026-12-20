import { Body, Controller, Delete, Get, Param, Put, Query, UseGuards, UseInterceptors } from '@nestjs/common';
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
import { ScheduleService } from './schedule.service';
import { ListScheduleQueryDto, UpsertSlotDto } from './schedule.dto';

const READ = [
    StorePermission.MANAGE_EDUCATION_SETTINGS,
    StorePermission.MANAGE_STUDENTS,
    StorePermission.EDUCATION_TEACHER,
] as StorePermission[];
const WRITE = [
    StorePermission.MANAGE_EDUCATION_SETTINGS,
    StorePermission.MANAGE_STUDENTS,
] as StorePermission[];

@Controller('education')
@UseGuards(JwtAuthGuard, StorePermissionGuard, SubscriptionAccessGuard, PlatformFeatureGuard)
@RequiresFeature('premiumEducation')
@RequiresPlatformFeature('education')
@UseInterceptors(TenantInterceptor)
export class ScheduleController {
    constructor(private readonly schedule: ScheduleService) {}

    @RequireAnyStorePermission(...READ)
    @Get('schedule')
    list(@Tenant() tenant: TenantContext, @Query() query: ListScheduleQueryDto) {
        return this.schedule.list(tenant, query);
    }

    @RequireAnyStorePermission(...WRITE)
    @Put('schedule/slots')
    upsert(@Tenant() tenant: TenantContext, @Body() dto: UpsertSlotDto) {
        return this.schedule.upsertSlot(tenant, dto);
    }

    @RequireAnyStorePermission(...WRITE)
    @Delete('schedule/slots/:id')
    remove(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.schedule.deleteSlot(tenant, id);
    }
}
