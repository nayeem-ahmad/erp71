import { Body, Controller, Param, Post, UseGuards, UseInterceptors } from '@nestjs/common';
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
import { StudentsService } from './students.service';
import { CreateEnrollmentDto, LeaveEnrollmentDto, PromoteRepeatDto } from './students.dto';

const WRITE = [StorePermission.MANAGE_STUDENTS] as StorePermission[];

@Controller('education')
@UseGuards(JwtAuthGuard, StorePermissionGuard, SubscriptionAccessGuard, PlatformFeatureGuard)
@RequiresFeature('premiumEducation')
@RequiresPlatformFeature('education')
@UseInterceptors(TenantInterceptor)
export class EnrollmentsController {
    constructor(private readonly students: StudentsService) {}

    @RequireAnyStorePermission(...WRITE)
    @Post('enrollments')
    enroll(@Tenant() tenant: TenantContext, @Body() dto: CreateEnrollmentDto) {
        return this.students.enroll(tenant, dto);
    }

    @RequireAnyStorePermission(...WRITE)
    @Post('sections/:id/promote')
    promote(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: PromoteRepeatDto,
    ) {
        return this.students.promoteOrRepeat(tenant, id, dto, 'PROMOTED');
    }

    @RequireAnyStorePermission(...WRITE)
    @Post('sections/:id/repeat')
    repeat(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: PromoteRepeatDto,
    ) {
        return this.students.promoteOrRepeat(tenant, id, dto, 'REPEATED');
    }

    @RequireAnyStorePermission(...WRITE)
    @Post('enrollments/:id/leave')
    leave(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: LeaveEnrollmentDto,
    ) {
        return this.students.leave(tenant, id, dto);
    }
}
