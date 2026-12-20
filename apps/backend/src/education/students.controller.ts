import { Body, Controller, Get, Param, Patch, Post, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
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
import { DatabaseService } from '../database/database.service';
import { EDUCATION_ANY } from '../auth/permission-sets';
import { loadAssignmentScope } from './education-access';
import { StudentsService } from './students.service';
import { AdmitStudentDto, ListStudentsQueryDto, UpdateStudentDto } from './students.dto';

const READ = [
    StorePermission.VIEW_EDUCATION,
    StorePermission.MANAGE_STUDENTS,
    StorePermission.EDUCATION_TEACHER,
] as StorePermission[];
const WRITE = [StorePermission.MANAGE_STUDENTS] as StorePermission[];

@Controller('education')
@UseGuards(JwtAuthGuard, StorePermissionGuard, SubscriptionAccessGuard, PlatformFeatureGuard)
@RequiresFeature('premiumEducation')
@RequiresPlatformFeature('education')
@UseInterceptors(TenantInterceptor)
export class StudentsController {
    constructor(
        private readonly students: StudentsService,
        private readonly branchScope: BranchScopeService,
        private readonly db: DatabaseService,
    ) {}

    @RequireAnyStorePermission(...READ)
    @Get('students')
    async findAll(@Tenant() tenant: TenantContext, @Query() query: ListStudentsQueryDto) {
        const scope = await loadAssignmentScope(this.db, tenant);
        const storeId = scope.scoped
            ? undefined
            : await this.branchScope.resolveStoreId(tenant, query.storeId, { permissions: EDUCATION_ANY });
        return this.students.findAll(tenant, query, storeId);
    }

    @RequireAnyStorePermission(...WRITE)
    @Post('students')
    admit(@Tenant() tenant: TenantContext, @Body() dto: AdmitStudentDto) {
        return this.students.admit(tenant, dto);
    }

    @RequireAnyStorePermission(...READ)
    @Get('students/:id')
    findOne(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.students.findOne(tenant, id);
    }

    @RequireAnyStorePermission(...WRITE)
    @Patch('students/:id')
    update(@Tenant() tenant: TenantContext, @Param('id') id: string, @Body() dto: UpdateStudentDto) {
        return this.students.update(tenant, id, dto);
    }

    @RequireAnyStorePermission(...WRITE)
    @Post('students/:id/photo')
    @UseInterceptors(FileInterceptor('file'))
    photo(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @UploadedFile() file: { buffer: Buffer; originalname?: string; mimetype?: string },
    ) {
        return this.students.uploadPhoto(tenant, id, file);
    }
}
