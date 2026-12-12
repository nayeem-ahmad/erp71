import {
    Body,
    Controller,
    Delete,
    Get,
    Param,
    Patch,
    Post,
    Query,
    UseGuards,
    UseInterceptors,
} from '@nestjs/common';
import { StorePermission } from '@erp71/shared-types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { StorePermissionGuard } from '../auth/store-permission.guard';
import { RequireStorePermission } from '../auth/store-permission.decorator';
import { TenantInterceptor } from '../database/tenant.interceptor';
import { Tenant, TenantContext } from '../database/tenant.decorator';
import { ProjectsService } from './projects.service';
import { ProjectSettingsService } from './project-settings.service';
import { ProjectTimeService } from './project-time.service';
import { ProjectsStaffingService } from './projects.staffing.service';
import {
    CreateMilestoneDto,
    CreateProjectDto,
    CreateProjectTypeDto,
    CreateLabelDto,
    CreateTaskStatusDto,
    UpdateLabelDto,
    ListProjectsDto,
    StaffingQueryDto,
    TimeTagDto,
    UpdateMilestoneDto,
    UpdateProjectDto,
    UpdateProjectTypeDto,
    UpdateTaskStatusDto,
    UpsertProjectMemberDto,
} from './project.dto';
import { AssignProjectSkillDto, UpdateProjectSkillDto } from '../skills/skill.dto';

@Controller('projects')
@UseGuards(JwtAuthGuard, StorePermissionGuard)
@UseInterceptors(TenantInterceptor)
export class ProjectsController {
    constructor(
        private readonly projects: ProjectsService,
        private readonly settings: ProjectSettingsService,
        private readonly time: ProjectTimeService,
        private readonly staffingService: ProjectsStaffingService,
    ) {}

    // Settings routes come first: `types` and `task-statuses` would otherwise
    // be swallowed by the `:id` parameter route below.

    @Get('types')
    @RequireStorePermission(StorePermission.VIEW_PROJECTS)
    listTypes(@Tenant() tenant: TenantContext, @Query('includeInactive') includeInactive?: string) {
        return this.settings.listProjectTypes(tenant.tenantId, includeInactive === 'true');
    }

    @Post('types')
    @RequireStorePermission(StorePermission.MANAGE_PROJECT_SETTINGS)
    createType(@Tenant() tenant: TenantContext, @Body() dto: CreateProjectTypeDto) {
        return this.settings.createProjectType(tenant.tenantId, dto);
    }

    @Patch('types/:id')
    @RequireStorePermission(StorePermission.MANAGE_PROJECT_SETTINGS)
    updateType(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: UpdateProjectTypeDto,
    ) {
        return this.settings.updateProjectType(tenant.tenantId, id, dto);
    }

    @Delete('types/:id')
    @RequireStorePermission(StorePermission.MANAGE_PROJECT_SETTINGS)
    removeType(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.settings.removeProjectType(tenant.tenantId, id);
    }

    @Get('code-suggestion')
    @RequireStorePermission(StorePermission.MANAGE_PROJECTS)
    suggestCode(@Tenant() tenant: TenantContext, @Query('name') name?: string) {
        return this.projects.suggestCode(tenant.tenantId, name ?? '');
    }

    @Get('task-statuses')
    @RequireStorePermission(StorePermission.VIEW_PROJECTS)
    listTaskStatuses(
        @Tenant() tenant: TenantContext,
        @Query('includeInactive') includeInactive?: string,
        @Query('allProjects') allProjects?: string,
    ) {
        return this.settings.listTaskStatuses(
            tenant.tenantId,
            includeInactive === 'true',
            undefined,
            allProjects === 'true',
        );
    }

    @Post('task-statuses')
    @RequireStorePermission(StorePermission.MANAGE_PROJECT_SETTINGS)
    createTaskStatus(@Tenant() tenant: TenantContext, @Body() dto: CreateTaskStatusDto) {
        return this.settings.createTaskStatus(tenant.tenantId, dto);
    }

    @Patch('task-statuses/:id')
    @RequireStorePermission(StorePermission.MANAGE_PROJECT_SETTINGS)
    updateTaskStatus(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: UpdateTaskStatusDto,
    ) {
        return this.settings.updateTaskStatus(tenant.tenantId, id, dto);
    }

    @Delete('task-statuses/:id')
    @RequireStorePermission(StorePermission.MANAGE_PROJECT_SETTINGS)
    removeTaskStatus(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.settings.removeTaskStatus(tenant.tenantId, id);
    }

    // Per-project columns (Phase 3L). The `task-statuses` routes above stay the
    // tenant *template* — the default set a new project is seeded from.
    @Get(':projectId/columns')
    @RequireStorePermission(StorePermission.VIEW_PROJECTS)
    async listProjectColumns(
        @Tenant() tenant: TenantContext,
        @Param('projectId') projectId: string,
        @Query('includeInactive') includeInactive?: string,
    ) {
        await this.projects.assertProject(tenant, projectId);
        return this.settings.listTaskStatuses(
            tenant.tenantId,
            includeInactive === 'true',
            projectId,
        );
    }

    @Post(':projectId/columns')
    @RequireStorePermission(StorePermission.MANAGE_PROJECT_SETTINGS)
    async createProjectColumn(
        @Tenant() tenant: TenantContext,
        @Param('projectId') projectId: string,
        @Body() dto: CreateTaskStatusDto,
    ) {
        await this.projects.assertProject(tenant, projectId);
        return this.settings.createTaskStatus(tenant.tenantId, dto, projectId);
    }

    @Get('labels')
    @RequireStorePermission(StorePermission.VIEW_PROJECTS)
    listLabels(@Tenant() tenant: TenantContext) {
        return this.settings.listLabels(tenant.tenantId);
    }

    @Post('labels')
    @RequireStorePermission(StorePermission.MANAGE_PROJECT_SETTINGS)
    createLabel(@Tenant() tenant: TenantContext, @Body() dto: CreateLabelDto) {
        return this.settings.createLabel(tenant.tenantId, dto);
    }

    @Patch('labels/:id')
    @RequireStorePermission(StorePermission.MANAGE_PROJECT_SETTINGS)
    updateLabel(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: UpdateLabelDto,
    ) {
        return this.settings.updateLabel(tenant.tenantId, id, dto);
    }

    @Delete('labels/:id')
    @RequireStorePermission(StorePermission.MANAGE_PROJECT_SETTINGS)
    removeLabel(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.settings.removeLabel(tenant.tenantId, id);
    }

    // ── Hour-log tags ──────────────────────────────────────────────────────
    //
    // The write half of the vocabulary; the read half sits on
    // `/project-time/tags` so a timesheet does not have to reach into settings
    // to draw a chip. Declared above `:id` for the usual reason.

    @Get('time-tags')
    @RequireStorePermission(StorePermission.VIEW_PROJECTS)
    listTimeTags(@Tenant() tenant: TenantContext) {
        return this.settings.listTimeTags(tenant.tenantId);
    }

    @Post('time-tags')
    @RequireStorePermission(StorePermission.MANAGE_PROJECT_SETTINGS)
    createTimeTag(@Tenant() tenant: TenantContext, @Body() dto: TimeTagDto) {
        return this.settings.createTimeTag(tenant.tenantId, dto);
    }

    @Patch('time-tags/:id')
    @RequireStorePermission(StorePermission.MANAGE_PROJECT_SETTINGS)
    updateTimeTag(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: TimeTagDto,
    ) {
        return this.settings.updateTimeTag(tenant.tenantId, id, dto);
    }

    @Delete('time-tags/:id')
    @RequireStorePermission(StorePermission.MANAGE_PROJECT_SETTINGS)
    removeTimeTag(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.settings.removeTimeTag(tenant.tenantId, id);
    }

    // ── Projects ───────────────────────────────────────────────────────────

    /**
     * Declared above `@Get()` and `@Get(':id')` — Nest matches in declaration
     * order, so the parameterised route would otherwise swallow these literal
     * paths and try to load a project called "staffing" or "member-candidates".
     */
    @Get('staffing')
    @RequireStorePermission(StorePermission.VIEW_PROJECTS)
    staffing(@Tenant() tenant: TenantContext, @Query() query: StaffingQueryDto) {
        return this.staffingService.get(tenant, query);
    }

    @Get('member-candidates')
    @RequireStorePermission(StorePermission.MANAGE_PROJECTS)
    memberCandidates(@Tenant() tenant: TenantContext) {
        return this.projects.listMemberCandidates(tenant.tenantId);
    }

    @Get()
    @RequireStorePermission(StorePermission.VIEW_PROJECTS)
    list(@Tenant() tenant: TenantContext, @Query() query: ListProjectsDto) {
        return this.projects.list(tenant, query);
    }

    @Post()
    @RequireStorePermission(StorePermission.MANAGE_PROJECTS)
    create(@Tenant() tenant: TenantContext, @Body() dto: CreateProjectDto) {
        return this.projects.create(tenant, dto);
    }

    @Get(':id')
    @RequireStorePermission(StorePermission.VIEW_PROJECTS)
    findOne(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.projects.findOne(tenant, id);
    }

    @Patch(':id')
    @RequireStorePermission(StorePermission.MANAGE_PROJECTS)
    update(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: UpdateProjectDto,
    ) {
        return this.projects.update(tenant, id, dto);
    }

    @Delete(':id')
    @RequireStorePermission(StorePermission.MANAGE_PROJECTS)
    remove(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.projects.remove(tenant, id);
    }

    @Get(':id/time-summary')
    @RequireStorePermission(StorePermission.VIEW_PROJECTS)
    timeSummary(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.time.summary(tenant, id);
    }

    /**
     * Remaining hours for the whole project, day by day. VIEW, not MANAGE:
     * the same people who can read the project's totals can read their history.
     */
    @Get(':id/burndown')
    @RequireStorePermission(StorePermission.VIEW_PROJECTS)
    burndown(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.projects.burndown(tenant, id);
    }

    // ── Members ────────────────────────────────────────────────────────────

    @Post(':id/members')
    @RequireStorePermission(StorePermission.MANAGE_PROJECTS)
    addMember(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: UpsertProjectMemberDto,
    ) {
        return this.projects.addMember(tenant, id, dto);
    }

    @Delete(':id/members/:memberId')
    @RequireStorePermission(StorePermission.MANAGE_PROJECTS)
    removeMember(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Param('memberId') memberId: string,
    ) {
        return this.projects.removeMember(tenant, id, memberId);
    }

    @Post(':id/skills')
    @RequireStorePermission(StorePermission.MANAGE_PROJECTS)
    addSkill(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: AssignProjectSkillDto,
    ) {
        return this.projects.addSkill(tenant, id, dto);
    }

    @Patch(':id/skills/:assignmentId')
    @RequireStorePermission(StorePermission.MANAGE_PROJECTS)
    updateSkill(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Param('assignmentId') assignmentId: string,
        @Body() dto: UpdateProjectSkillDto,
    ) {
        return this.projects.updateSkill(tenant, id, assignmentId, dto);
    }

    @Delete(':id/skills/:assignmentId')
    @RequireStorePermission(StorePermission.MANAGE_PROJECTS)
    removeSkill(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Param('assignmentId') assignmentId: string,
    ) {
        return this.projects.removeSkill(tenant, id, assignmentId);
    }

    // ── Milestones ─────────────────────────────────────────────────────────

    @Post(':id/milestones')
    @RequireStorePermission(StorePermission.MANAGE_PROJECTS)
    createMilestone(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: CreateMilestoneDto,
    ) {
        return this.projects.createMilestone(tenant, id, dto);
    }

    @Patch('milestones/:milestoneId')
    @RequireStorePermission(StorePermission.MANAGE_PROJECTS)
    updateMilestone(
        @Tenant() tenant: TenantContext,
        @Param('milestoneId') milestoneId: string,
        @Body() dto: UpdateMilestoneDto,
    ) {
        return this.projects.updateMilestone(tenant, milestoneId, dto);
    }

    @Delete('milestones/:milestoneId')
    @RequireStorePermission(StorePermission.MANAGE_PROJECTS)
    removeMilestone(
        @Tenant() tenant: TenantContext,
        @Param('milestoneId') milestoneId: string,
    ) {
        return this.projects.removeMilestone(tenant, milestoneId);
    }
}
