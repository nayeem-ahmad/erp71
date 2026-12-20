import { Body, Controller, Get, Param, Patch, Post, Put, Query, UseGuards, UseInterceptors } from '@nestjs/common';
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
import { ExamsService } from './exams.service';
import { CreateExamTermDto, PatchAttemptsDto, PutExamMarksDto, UpdateExamTermDto } from './exams.dto';

const READ = [
    StorePermission.VIEW_EDUCATION,
    StorePermission.MANAGE_STUDENTS,
    StorePermission.EDUCATION_TEACHER,
    StorePermission.PUBLISH_EDUCATION_RESULTS,
] as StorePermission[];
const OFFICE = [
    StorePermission.MANAGE_STUDENTS,
    StorePermission.MANAGE_EDUCATION_SETTINGS,
] as StorePermission[];
const MARKS = [StorePermission.MANAGE_STUDENTS, StorePermission.EDUCATION_TEACHER] as StorePermission[];

@Controller('education')
@UseGuards(JwtAuthGuard, StorePermissionGuard, SubscriptionAccessGuard, PlatformFeatureGuard)
@RequiresFeature('premiumEducation')
@RequiresPlatformFeature('education')
@UseInterceptors(TenantInterceptor)
export class ExamsController {
    constructor(private readonly exams: ExamsService) {}

    @RequireAnyStorePermission(...READ)
    @Get('exam-terms')
    listTerms(@Tenant() tenant: TenantContext, @Query('yearId') yearId?: string) {
        return this.exams.listTerms(tenant, yearId);
    }

    @RequireAnyStorePermission(...OFFICE)
    @Post('exam-terms')
    createTerm(@Tenant() tenant: TenantContext, @Body() dto: CreateExamTermDto) {
        return this.exams.createTerm(tenant, dto);
    }

    @RequireAnyStorePermission(...OFFICE)
    @Patch('exam-terms/:id')
    updateTerm(@Tenant() tenant: TenantContext, @Param('id') id: string, @Body() dto: UpdateExamTermDto) {
        return this.exams.updateTerm(tenant, id, dto);
    }

    @RequireAnyStorePermission(...OFFICE)
    @Post('exam-terms/:id/open')
    openTerm(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.exams.openTerm(tenant, id);
    }

    @RequireAnyStorePermission(StorePermission.PUBLISH_EDUCATION_RESULTS)
    @Post('exam-terms/:id/publish')
    publish(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.exams.publishTerm(tenant, id);
    }

    @RequireAnyStorePermission(...READ)
    @Get('exam-columns')
    listColumns(
        @Tenant() tenant: TenantContext,
        @Query('termId') termId: string,
        @Query('offeringId') offeringId?: string,
    ) {
        return this.exams.listColumns(tenant, termId, offeringId);
    }

    @RequireAnyStorePermission(...MARKS)
    @Put('exam-marks')
    putMarks(@Tenant() tenant: TenantContext, @Body() dto: PutExamMarksDto) {
        return this.exams.putMarks(tenant, dto);
    }

    @RequireAnyStorePermission(...MARKS)
    @Patch('exam-columns/:id/attempts')
    patchAttempts(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: PatchAttemptsDto,
    ) {
        return this.exams.patchAttempts(tenant, id, dto);
    }

    @RequireAnyStorePermission(...READ)
    @Get('report-cards/:enrollmentId')
    reportCard(
        @Tenant() tenant: TenantContext,
        @Param('enrollmentId') enrollmentId: string,
        @Query('termId') termId: string,
    ) {
        return this.exams.reportCard(tenant, enrollmentId, termId);
    }
}
