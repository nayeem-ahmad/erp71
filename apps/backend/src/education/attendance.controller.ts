import { Body, Controller, Get, Put, Query, UseGuards, UseInterceptors } from '@nestjs/common';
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
import { AttendanceService } from './attendance.service';
import { AttendanceSummaryQueryDto, ListAttendanceQueryDto, PutAttendanceDto } from './attendance.dto';

const READ = [
    StorePermission.VIEW_EDUCATION,
    StorePermission.MANAGE_STUDENTS,
    StorePermission.EDUCATION_TEACHER,
] as StorePermission[];
const WRITE = [StorePermission.MANAGE_STUDENTS, StorePermission.EDUCATION_TEACHER] as StorePermission[];

@Controller('education')
@UseGuards(JwtAuthGuard, StorePermissionGuard, SubscriptionAccessGuard, PlatformFeatureGuard)
@RequiresFeature('premiumEducation')
@RequiresPlatformFeature('education')
@UseInterceptors(TenantInterceptor)
export class AttendanceController {
    constructor(private readonly attendance: AttendanceService) {}

    @RequireAnyStorePermission(...READ)
    @Get('attendance')
    getRegister(@Tenant() tenant: TenantContext, @Query() query: ListAttendanceQueryDto) {
        return this.attendance.getRegister(tenant, query.sectionId, query.date);
    }

    @RequireAnyStorePermission(...WRITE)
    @Put('attendance')
    save(@Tenant() tenant: TenantContext, @Body() dto: PutAttendanceDto) {
        return this.attendance.saveRegister(tenant, dto);
    }

    @RequireAnyStorePermission(...READ)
    @Get('attendance/summary')
    summary(@Tenant() tenant: TenantContext, @Query() query: AttendanceSummaryQueryDto) {
        return this.attendance.summary(tenant, query.sectionId, query.from, query.to);
    }
}
