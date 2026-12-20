import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';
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
import { EDUCATION_ADMIN, EDUCATION_ANY } from '../auth/permission-sets';
import { SetupService } from './setup.service';
import {
    CreateClassDto,
    CreateFeeHeadDto,
    CreateFeePlanDto,
    CreateGradeScaleDto,
    CreateOfferingDto,
    CreatePeriodDto,
    CreateSectionDto,
    CreateSubjectDto,
    CreateYearDto,
    UpdateClassDto,
    UpdateFeeHeadDto,
    UpdateFeePlanDto,
    UpdateGradeScaleDto,
    UpdateOfferingDto,
    UpdatePeriodDto,
    UpdateSectionDto,
    UpdateSubjectDto,
    UpdateYearDto,
} from './setup.dto';

const VIEW = [...EDUCATION_ANY] as StorePermission[];
const WRITE = [...EDUCATION_ADMIN] as StorePermission[];

@Controller('education')
@UseGuards(JwtAuthGuard, StorePermissionGuard, SubscriptionAccessGuard, PlatformFeatureGuard)
@RequiresFeature('premiumEducation')
@RequiresPlatformFeature('education')
@UseInterceptors(TenantInterceptor)
export class SetupController {
    constructor(private readonly setup: SetupService) {}

    @RequireAnyStorePermission(...VIEW)
    @Get('years')
    listYears(@Tenant() tenant: TenantContext) {
        return this.setup.listYears(tenant);
    }

    @RequireAnyStorePermission(...WRITE)
    @Post('years')
    createYear(@Tenant() tenant: TenantContext, @Body() dto: CreateYearDto) {
        return this.setup.createYear(tenant, dto);
    }

    @RequireAnyStorePermission(...WRITE)
    @Patch('years/:id')
    updateYear(@Tenant() tenant: TenantContext, @Param('id') id: string, @Body() dto: UpdateYearDto) {
        return this.setup.updateYear(tenant, id, dto);
    }

    @RequireAnyStorePermission(...WRITE)
    @Post('years/:id/make-current')
    makeCurrent(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.setup.makeCurrent(tenant, id);
    }

    @RequireAnyStorePermission(...VIEW)
    @Get('classes')
    listClasses(@Tenant() tenant: TenantContext) {
        return this.setup.listClasses(tenant);
    }

    @RequireAnyStorePermission(...WRITE)
    @Post('classes')
    createClass(@Tenant() tenant: TenantContext, @Body() dto: CreateClassDto) {
        return this.setup.createClass(tenant, dto);
    }

    @RequireAnyStorePermission(...WRITE)
    @Patch('classes/:id')
    updateClass(@Tenant() tenant: TenantContext, @Param('id') id: string, @Body() dto: UpdateClassDto) {
        return this.setup.updateClass(tenant, id, dto);
    }

    @RequireAnyStorePermission(...VIEW)
    @Get('subjects')
    listSubjects(@Tenant() tenant: TenantContext) {
        return this.setup.listSubjects(tenant);
    }

    @RequireAnyStorePermission(...WRITE)
    @Post('subjects')
    createSubject(@Tenant() tenant: TenantContext, @Body() dto: CreateSubjectDto) {
        return this.setup.createSubject(tenant, dto);
    }

    @RequireAnyStorePermission(...WRITE)
    @Patch('subjects/:id')
    updateSubject(@Tenant() tenant: TenantContext, @Param('id') id: string, @Body() dto: UpdateSubjectDto) {
        return this.setup.updateSubject(tenant, id, dto);
    }

    @RequireAnyStorePermission(...VIEW)
    @Get('sections')
    listSections(@Tenant() tenant: TenantContext, @Query('yearId') yearId?: string) {
        return this.setup.listSections(tenant, yearId);
    }

    @RequireAnyStorePermission(...WRITE)
    @Post('sections')
    createSection(@Tenant() tenant: TenantContext, @Body() dto: CreateSectionDto) {
        return this.setup.createSection(tenant, dto);
    }

    @RequireAnyStorePermission(...WRITE)
    @Patch('sections/:id')
    updateSection(@Tenant() tenant: TenantContext, @Param('id') id: string, @Body() dto: UpdateSectionDto) {
        return this.setup.updateSection(tenant, id, dto);
    }

    @RequireAnyStorePermission(...VIEW)
    @Get('offerings')
    listOfferings(
        @Tenant() tenant: TenantContext,
        @Query('sectionId') sectionId?: string,
        @Query('yearId') yearId?: string,
    ) {
        return this.setup.listOfferings(tenant, sectionId, yearId);
    }

    @RequireAnyStorePermission(...WRITE)
    @Post('offerings')
    createOffering(@Tenant() tenant: TenantContext, @Body() dto: CreateOfferingDto) {
        return this.setup.createOffering(tenant, dto);
    }

    @RequireAnyStorePermission(...WRITE)
    @Patch('offerings/:id')
    updateOffering(@Tenant() tenant: TenantContext, @Param('id') id: string, @Body() dto: UpdateOfferingDto) {
        return this.setup.updateOffering(tenant, id, dto);
    }

    @RequireAnyStorePermission(...VIEW)
    @Get('periods')
    listPeriods(@Tenant() tenant: TenantContext, @Query('yearId') yearId?: string) {
        return this.setup.listPeriods(tenant, yearId);
    }

    @RequireAnyStorePermission(...WRITE)
    @Post('periods')
    createPeriod(@Tenant() tenant: TenantContext, @Body() dto: CreatePeriodDto) {
        return this.setup.createPeriod(tenant, dto);
    }

    @RequireAnyStorePermission(...WRITE)
    @Patch('periods/:id')
    updatePeriod(@Tenant() tenant: TenantContext, @Param('id') id: string, @Body() dto: UpdatePeriodDto) {
        return this.setup.updatePeriod(tenant, id, dto);
    }

    @RequireAnyStorePermission(...VIEW)
    @Get('fee-heads')
    listFeeHeads(@Tenant() tenant: TenantContext) {
        return this.setup.listFeeHeads(tenant);
    }

    @RequireAnyStorePermission(...WRITE)
    @Post('fee-heads')
    createFeeHead(@Tenant() tenant: TenantContext, @Body() dto: CreateFeeHeadDto) {
        return this.setup.createFeeHead(tenant, dto);
    }

    @RequireAnyStorePermission(...WRITE)
    @Patch('fee-heads/:id')
    updateFeeHead(@Tenant() tenant: TenantContext, @Param('id') id: string, @Body() dto: UpdateFeeHeadDto) {
        return this.setup.updateFeeHead(tenant, id, dto);
    }

    @RequireAnyStorePermission(...WRITE)
    @Delete('fee-heads/:id')
    deleteFeeHead(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.setup.deleteFeeHead(tenant, id);
    }

    @RequireAnyStorePermission(...VIEW)
    @Get('fee-plans')
    listFeePlans(@Tenant() tenant: TenantContext, @Query('yearId') yearId?: string) {
        return this.setup.listFeePlans(tenant, yearId);
    }

    @RequireAnyStorePermission(...WRITE)
    @Post('fee-plans')
    createFeePlan(@Tenant() tenant: TenantContext, @Body() dto: CreateFeePlanDto) {
        return this.setup.createFeePlan(tenant, dto);
    }

    @RequireAnyStorePermission(...WRITE)
    @Patch('fee-plans/:id')
    updateFeePlan(@Tenant() tenant: TenantContext, @Param('id') id: string, @Body() dto: UpdateFeePlanDto) {
        return this.setup.updateFeePlan(tenant, id, dto);
    }

    @RequireAnyStorePermission(...VIEW)
    @Get('grade-scales')
    listGradeScales(@Tenant() tenant: TenantContext) {
        return this.setup.listGradeScales(tenant);
    }

    @RequireAnyStorePermission(...WRITE)
    @Post('grade-scales')
    createGradeScale(@Tenant() tenant: TenantContext, @Body() dto: CreateGradeScaleDto) {
        return this.setup.createGradeScale(tenant, dto);
    }

    @RequireAnyStorePermission(...WRITE)
    @Patch('grade-scales/:id')
    updateGradeScale(@Tenant() tenant: TenantContext, @Param('id') id: string, @Body() dto: UpdateGradeScaleDto) {
        return this.setup.updateGradeScale(tenant, id, dto);
    }
}
