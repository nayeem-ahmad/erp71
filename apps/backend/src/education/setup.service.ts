import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { assertOfficeWrite, loadAssignmentScope } from './education-access';
import { educationConflict, educationNotFound } from './education-errors';
import {
    assertBandsValid,
    dateOnly,
    STARTER_GRADE_BANDS,
    WEEKDAYS,
    type GradeBand,
} from './education.util';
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

const YEAR_INCLUDE = { _count: { select: { sections: true, enrollments: true } } };
const CLASS_INCLUDE = { nextClass: { select: { id: true, name: true } } };
const SECTION_INCLUDE = {
    academicYear: { select: { id: true, name: true, status: true, is_current: true } },
    class: { select: { id: true, name: true } },
    store: { select: { id: true, name: true } },
    classTeacher: { select: { id: true, name: true, employee_code: true } },
};
const OFFERING_INCLUDE = {
    subject: { select: { id: true, name: true, code: true } },
    teacher: { select: { id: true, name: true, employee_code: true } },
    section: { select: { id: true, name: true, class_id: true, store_id: true } },
};
const PLAN_INCLUDE = {
    lines: { include: { head: true } },
    class: { select: { id: true, name: true } },
    academicYear: { select: { id: true, name: true } },
    store: { select: { id: true, name: true } },
};
const SCALE_INCLUDE = { bands: { orderBy: { sort_order: 'asc' as const } } };

@Injectable()
export class SetupService {
    constructor(private readonly db: DatabaseService) {}

    private async assertOffice(ctx: TenantContext) {
        assertOfficeWrite(await loadAssignmentScope(this.db, ctx), 'change education settings');
    }

    async listYears(ctx: TenantContext) {
        return this.db.academicYear.findMany({
            where: { tenant_id: ctx.tenantId },
            orderBy: [{ is_current: 'desc' }, { starts_on: 'desc' }],
            include: YEAR_INCLUDE,
        });
    }

    async createYear(ctx: TenantContext, dto: CreateYearDto) {
        await this.assertOffice(ctx);
        const name = dto.name.trim();
        const taken = await this.db.academicYear.findFirst({
            where: { tenant_id: ctx.tenantId, name },
            select: { id: true },
        });
        if (taken) educationConflict('YEAR_EXISTS', 'An academic year with this name already exists.');
        const weekdays = this.normalizeWeekdays(dto.weekdays);
        return this.db.$transaction(async (tx) => {
            if (dto.isCurrent) {
                await tx.academicYear.updateMany({
                    where: { tenant_id: ctx.tenantId, is_current: true },
                    data: { is_current: false, status: 'PLANNED' },
                });
            }
            return tx.academicYear.create({
                data: {
                    tenant_id: ctx.tenantId,
                    name,
                    starts_on: dateOnly(dto.startsOn),
                    ends_on: dateOnly(dto.endsOn),
                    weekdays,
                    is_current: dto.isCurrent === true,
                    status: dto.isCurrent ? 'CURRENT' : 'PLANNED',
                },
            });
        });
    }

    async updateYear(ctx: TenantContext, id: string, dto: UpdateYearDto) {
        await this.assertOffice(ctx);
        const year = await this.requireYear(ctx, id);
        const weekdays = dto.weekdays ? this.normalizeWeekdays(dto.weekdays) : undefined;
        if (dto.name && dto.name.trim() !== year.name) {
            const taken = await this.db.academicYear.findFirst({
                where: { tenant_id: ctx.tenantId, name: dto.name.trim(), NOT: { id: year.id } },
                select: { id: true },
            });
            if (taken) educationConflict('YEAR_EXISTS', 'An academic year with this name already exists.');
        }
        return this.db.academicYear.update({
            where: { id: year.id },
            data: {
                ...(dto.name != null ? { name: dto.name.trim() } : {}),
                ...(dto.startsOn != null ? { starts_on: dateOnly(dto.startsOn) } : {}),
                ...(dto.endsOn != null ? { ends_on: dateOnly(dto.endsOn) } : {}),
                ...(weekdays ? { weekdays } : {}),
                ...(dto.status != null ? { status: dto.status } : {}),
            },
        });
    }

    async makeCurrent(ctx: TenantContext, id: string) {
        await this.assertOffice(ctx);
        const year = await this.requireYear(ctx, id);
        return this.db.$transaction(async (tx) => {
            await tx.academicYear.updateMany({
                where: { tenant_id: ctx.tenantId, is_current: true },
                data: { is_current: false, status: 'PLANNED' },
            });
            return tx.academicYear.update({
                where: { id: year.id },
                data: { is_current: true, status: 'CURRENT' },
            });
        });
    }

    async listClasses(ctx: TenantContext) {
        return this.db.educationClass.findMany({
            where: { tenant_id: ctx.tenantId, deleted_at: null },
            orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
            include: CLASS_INCLUDE,
        });
    }

    async createClass(ctx: TenantContext, dto: CreateClassDto) {
        await this.assertOffice(ctx);
        const name = dto.name.trim();
        const taken = await this.db.educationClass.findFirst({
            where: { tenant_id: ctx.tenantId, name },
        });
        if (taken) {
            if (taken.deleted_at) {
                return this.db.educationClass.update({
                    where: { id: taken.id },
                    data: { deleted_at: null, is_active: true, sort_order: dto.sortOrder ?? taken.sort_order },
                    include: CLASS_INCLUDE,
                });
            }
            educationConflict('CLASS_EXISTS', 'A class with this name already exists.');
        }
        return this.db.educationClass.create({
            data: {
                tenant_id: ctx.tenantId,
                name,
                sort_order: dto.sortOrder ?? 0,
                next_class_id: dto.nextClassId ?? null,
            },
            include: CLASS_INCLUDE,
        });
    }

    async updateClass(ctx: TenantContext, id: string, dto: UpdateClassDto) {
        await this.assertOffice(ctx);
        const row = await this.db.educationClass.findFirst({
            where: { id, tenant_id: ctx.tenantId, deleted_at: null },
        });
        if (!row) educationNotFound('CLASS_NOT_FOUND', 'Class was not found.');
        return this.db.educationClass.update({
            where: { id: row.id },
            data: {
                ...(dto.name != null ? { name: dto.name.trim() } : {}),
                ...(dto.sortOrder != null ? { sort_order: dto.sortOrder } : {}),
                ...(dto.nextClassId !== undefined ? { next_class_id: dto.nextClassId } : {}),
                ...(dto.isActive != null ? { is_active: dto.isActive } : {}),
            },
            include: CLASS_INCLUDE,
        });
    }

    async listSubjects(ctx: TenantContext) {
        return this.db.educationSubject.findMany({
            where: { tenant_id: ctx.tenantId, deleted_at: null },
            orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
        });
    }

    async createSubject(ctx: TenantContext, dto: CreateSubjectDto) {
        await this.assertOffice(ctx);
        const name = dto.name.trim();
        const taken = await this.db.educationSubject.findFirst({
            where: { tenant_id: ctx.tenantId, name },
        });
        if (taken) {
            if (taken.deleted_at) {
                return this.db.educationSubject.update({
                    where: { id: taken.id },
                    data: { deleted_at: null, is_active: true, code: dto.code?.trim() ?? taken.code },
                });
            }
            educationConflict('SUBJECT_EXISTS', 'A subject with this name already exists.');
        }
        return this.db.educationSubject.create({
            data: {
                tenant_id: ctx.tenantId,
                name,
                code: dto.code?.trim() || null,
                sort_order: dto.sortOrder ?? 0,
            },
        });
    }

    async updateSubject(ctx: TenantContext, id: string, dto: UpdateSubjectDto) {
        await this.assertOffice(ctx);
        const row = await this.db.educationSubject.findFirst({
            where: { id, tenant_id: ctx.tenantId, deleted_at: null },
        });
        if (!row) educationNotFound('SUBJECT_NOT_FOUND', 'Subject was not found.');
        return this.db.educationSubject.update({
            where: { id: row.id },
            data: {
                ...(dto.name != null ? { name: dto.name.trim() } : {}),
                ...(dto.code !== undefined ? { code: dto.code } : {}),
                ...(dto.sortOrder != null ? { sort_order: dto.sortOrder } : {}),
                ...(dto.isActive != null ? { is_active: dto.isActive } : {}),
            },
        });
    }

    async listSections(ctx: TenantContext, yearId?: string) {
        const scope = await loadAssignmentScope(this.db, ctx);
        return this.db.educationSection.findMany({
            where: {
                tenant_id: ctx.tenantId,
                ...(yearId ? { academic_year_id: yearId } : {}),
                ...(scope.scoped
                    ? { id: { in: scope.sectionIds.length ? scope.sectionIds : ['__none__'] } }
                    : {}),
            },
            orderBy: [{ class: { sort_order: 'asc' } }, { name: 'asc' }],
            include: SECTION_INCLUDE,
        });
    }

    async createSection(ctx: TenantContext, dto: CreateSectionDto) {
        await this.assertOffice(ctx);
        await this.requireYear(ctx, dto.academicYearId);
        const klass = await this.db.educationClass.findFirst({
            where: { id: dto.classId, tenant_id: ctx.tenantId, deleted_at: null },
            select: { id: true },
        });
        if (!klass) educationNotFound('CLASS_NOT_FOUND', 'Class was not found.');
        const taken = await this.db.educationSection.findFirst({
            where: {
                academic_year_id: dto.academicYearId,
                class_id: dto.classId,
                name: dto.name.trim(),
            },
            select: { id: true },
        });
        if (taken) educationConflict('SECTION_EXISTS', 'This section already exists for the class and year.');
        return this.db.educationSection.create({
            data: {
                tenant_id: ctx.tenantId,
                academic_year_id: dto.academicYearId,
                class_id: dto.classId,
                name: dto.name.trim(),
                store_id: dto.storeId,
                class_teacher_employee_id: dto.classTeacherEmployeeId ?? null,
                shift: dto.shift ?? 'DAY',
                capacity: dto.capacity ?? null,
            },
            include: SECTION_INCLUDE,
        });
    }

    async updateSection(ctx: TenantContext, id: string, dto: UpdateSectionDto) {
        await this.assertOffice(ctx);
        const row = await this.db.educationSection.findFirst({
            where: { id, tenant_id: ctx.tenantId },
        });
        if (!row) educationNotFound('SECTION_NOT_FOUND', 'Section was not found.');
        return this.db.educationSection.update({
            where: { id: row.id },
            data: {
                ...(dto.name != null ? { name: dto.name.trim() } : {}),
                ...(dto.storeId != null ? { store_id: dto.storeId } : {}),
                ...(dto.classTeacherEmployeeId !== undefined
                    ? { class_teacher_employee_id: dto.classTeacherEmployeeId }
                    : {}),
                ...(dto.shift != null ? { shift: dto.shift } : {}),
                ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
                ...(dto.status != null ? { status: dto.status } : {}),
            },
            include: SECTION_INCLUDE,
        });
    }

    async listOfferings(ctx: TenantContext, sectionId?: string, yearId?: string) {
        const scope = await loadAssignmentScope(this.db, ctx);
        const scopedIds = scope.scoped
            ? (sectionId
                ? (scope.sectionIds.includes(sectionId) ? [sectionId] : ['__none__'])
                : (scope.sectionIds.length ? scope.sectionIds : ['__none__']))
            : null;
        return this.db.educationOffering.findMany({
            where: {
                tenant_id: ctx.tenantId,
                ...(yearId ? { academic_year_id: yearId } : {}),
                ...(scopedIds
                    ? { section_id: { in: scopedIds } }
                    : sectionId
                        ? { section_id: sectionId }
                        : {}),
            },
            orderBy: { subject: { sort_order: 'asc' } },
            include: OFFERING_INCLUDE,
        });
    }

    async createOffering(ctx: TenantContext, dto: CreateOfferingDto) {
        await this.assertOffice(ctx);
        const section = await this.db.educationSection.findFirst({
            where: { id: dto.sectionId, tenant_id: ctx.tenantId },
            select: { id: true, academic_year_id: true },
        });
        if (!section) educationNotFound('SECTION_NOT_FOUND', 'Section was not found.');
        const taken = await this.db.educationOffering.findFirst({
            where: { section_id: dto.sectionId, subject_id: dto.subjectId },
            select: { id: true },
        });
        if (taken) educationConflict('OFFERING_EXISTS', 'This subject is already offered in the section.');
        return this.db.educationOffering.create({
            data: {
                tenant_id: ctx.tenantId,
                academic_year_id: dto.academicYearId || section.academic_year_id,
                section_id: dto.sectionId,
                subject_id: dto.subjectId,
                teacher_employee_id: dto.teacherEmployeeId ?? null,
                max_marks: dto.maxMarks ?? 100,
            },
            include: OFFERING_INCLUDE,
        });
    }

    async updateOffering(ctx: TenantContext, id: string, dto: UpdateOfferingDto) {
        await this.assertOffice(ctx);
        const row = await this.db.educationOffering.findFirst({
            where: { id, tenant_id: ctx.tenantId },
        });
        if (!row) educationNotFound('OFFERING_NOT_FOUND', 'Offering was not found.');
        return this.db.educationOffering.update({
            where: { id: row.id },
            data: {
                ...(dto.teacherEmployeeId !== undefined ? { teacher_employee_id: dto.teacherEmployeeId } : {}),
                ...(dto.maxMarks != null ? { max_marks: dto.maxMarks } : {}),
                ...(dto.isActive != null ? { is_active: dto.isActive } : {}),
            },
            include: OFFERING_INCLUDE,
        });
    }

    async listPeriods(ctx: TenantContext, yearId?: string) {
        return this.db.educationPeriod.findMany({
            where: {
                tenant_id: ctx.tenantId,
                ...(yearId ? { academic_year_id: yearId } : {}),
            },
            orderBy: { sort_order: 'asc' },
        });
    }

    async createPeriod(ctx: TenantContext, dto: CreatePeriodDto) {
        await this.assertOffice(ctx);
        await this.requireYear(ctx, dto.academicYearId);
        return this.db.educationPeriod.create({
            data: {
                tenant_id: ctx.tenantId,
                academic_year_id: dto.academicYearId,
                name: dto.name.trim(),
                starts_at: dto.startsAt,
                ends_at: dto.endsAt,
                sort_order: dto.sortOrder ?? 0,
                is_break: dto.isBreak === true,
            },
        });
    }

    async updatePeriod(ctx: TenantContext, id: string, dto: UpdatePeriodDto) {
        await this.assertOffice(ctx);
        const row = await this.db.educationPeriod.findFirst({
            where: { id, tenant_id: ctx.tenantId },
        });
        if (!row) educationNotFound('PERIOD_NOT_FOUND', 'Period was not found.');
        return this.db.educationPeriod.update({
            where: { id: row.id },
            data: {
                ...(dto.name != null ? { name: dto.name.trim() } : {}),
                ...(dto.startsAt != null ? { starts_at: dto.startsAt } : {}),
                ...(dto.endsAt != null ? { ends_at: dto.endsAt } : {}),
                ...(dto.sortOrder != null ? { sort_order: dto.sortOrder } : {}),
                ...(dto.isBreak != null ? { is_break: dto.isBreak } : {}),
            },
        });
    }

    async listFeeHeads(ctx: TenantContext) {
        return this.db.educationFeeHead.findMany({
            where: { tenant_id: ctx.tenantId, deleted_at: null },
            orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
        });
    }

    async createFeeHead(ctx: TenantContext, dto: CreateFeeHeadDto) {
        await this.assertOffice(ctx);
        const name = dto.name.trim();
        const existing = await this.db.educationFeeHead.findFirst({
            where: { tenant_id: ctx.tenantId, name },
        });
        if (existing) {
            if (existing.deleted_at || !existing.is_active) {
                return this.db.educationFeeHead.update({
                    where: { id: existing.id },
                    data: {
                        deleted_at: null,
                        is_active: true,
                        code: dto.code?.trim() ?? existing.code,
                        sort_order: dto.sortOrder ?? existing.sort_order,
                    },
                });
            }
            educationConflict('HEAD_EXISTS', 'A fee head with this name already exists.');
        }
        return this.db.educationFeeHead.create({
            data: {
                tenant_id: ctx.tenantId,
                name,
                code: dto.code?.trim() || null,
                sort_order: dto.sortOrder ?? 0,
            },
        });
    }

    async updateFeeHead(ctx: TenantContext, id: string, dto: UpdateFeeHeadDto) {
        await this.assertOffice(ctx);
        const row = await this.db.educationFeeHead.findFirst({
            where: { id, tenant_id: ctx.tenantId, deleted_at: null },
        });
        if (!row) educationNotFound('HEAD_NOT_FOUND', 'Fee head was not found.');
        return this.db.educationFeeHead.update({
            where: { id: row.id },
            data: {
                ...(dto.name != null ? { name: dto.name.trim() } : {}),
                ...(dto.code !== undefined ? { code: dto.code } : {}),
                ...(dto.isActive != null ? { is_active: dto.isActive } : {}),
                ...(dto.sortOrder != null ? { sort_order: dto.sortOrder } : {}),
            },
        });
    }

    async deleteFeeHead(ctx: TenantContext, id: string) {
        await this.assertOffice(ctx);
        const row = await this.db.educationFeeHead.findFirst({
            where: { id, tenant_id: ctx.tenantId },
            include: {
                _count: { select: { planLines: true, charges: true } },
            },
        });
        if (!row) educationNotFound('HEAD_NOT_FOUND', 'Fee head was not found.');
        if (row._count.planLines > 0 || row._count.charges > 0) {
            educationConflict('HEAD_IN_USE', 'Deactivate this fee head instead of deleting it.');
        }
        await this.db.educationFeeHead.delete({ where: { id: row.id } });
        return { id: row.id, deleted: true };
    }

    async listFeePlans(ctx: TenantContext, yearId?: string) {
        return this.db.educationFeePlan.findMany({
            where: {
                tenant_id: ctx.tenantId,
                ...(yearId ? { academic_year_id: yearId } : {}),
            },
            include: PLAN_INCLUDE,
            orderBy: { created_at: 'desc' },
        });
    }

    async createFeePlan(ctx: TenantContext, dto: CreateFeePlanDto) {
        await this.assertOffice(ctx);
        if (!dto.lines?.length) educationConflict('PLAN_EMPTY', 'A fee plan needs at least one line.');
        const storeId = dto.storeId ?? null;
        const existing = await this.db.educationFeePlan.findFirst({
            where: {
                tenant_id: ctx.tenantId,
                academic_year_id: dto.academicYearId,
                class_id: dto.classId,
                store_id: storeId,
            },
            select: { id: true },
        });
        if (existing) educationConflict('PLAN_EXISTS', 'A fee plan already exists for this class and campus.');
        return this.db.educationFeePlan.create({
            data: {
                tenant_id: ctx.tenantId,
                academic_year_id: dto.academicYearId,
                class_id: dto.classId,
                store_id: storeId,
                lines: {
                    create: dto.lines.map((line) => ({
                        head_id: line.headId,
                        amount: line.amount,
                        recurrence: line.recurrence,
                        due_day: line.recurrence === 'MONTHLY' ? (line.dueDay ?? 1) : null,
                    })),
                },
            },
            include: PLAN_INCLUDE,
        });
    }

    async updateFeePlan(ctx: TenantContext, id: string, dto: UpdateFeePlanDto) {
        await this.assertOffice(ctx);
        const plan = await this.db.educationFeePlan.findFirst({
            where: { id, tenant_id: ctx.tenantId },
        });
        if (!plan) educationNotFound('PLAN_NOT_FOUND', 'Fee plan was not found.');
        if (dto.lines) {
            if (!dto.lines.length) educationConflict('PLAN_EMPTY', 'A fee plan needs at least one line.');
            await this.db.$transaction(async (tx) => {
                await tx.educationFeePlanLine.deleteMany({ where: { plan_id: plan.id } });
                await tx.educationFeePlanLine.createMany({
                    data: dto.lines!.map((line) => ({
                        plan_id: plan.id,
                        head_id: line.headId,
                        amount: line.amount,
                        recurrence: line.recurrence,
                        due_day: line.recurrence === 'MONTHLY' ? (line.dueDay ?? 1) : null,
                    })),
                });
            });
        }
        return this.db.educationFeePlan.findFirst({
            where: { id: plan.id, tenant_id: ctx.tenantId },
            include: PLAN_INCLUDE,
        });
    }

    async listGradeScales(ctx: TenantContext) {
        const existing = await this.db.educationGradeScale.findMany({
            where: { tenant_id: ctx.tenantId },
            include: SCALE_INCLUDE,
            orderBy: { name: 'asc' },
        });
        if (existing.length > 0) return existing;
        const created = await this.db.educationGradeScale.create({
            data: {
                tenant_id: ctx.tenantId,
                name: 'Bangladesh A+ / GPA 5.00',
                bands: {
                    create: STARTER_GRADE_BANDS.map((band) => ({
                        min_percent: band.min_percent,
                        max_percent: band.max_percent,
                        letter: band.letter,
                        gpa: band.gpa ?? null,
                        sort_order: band.sort_order ?? 0,
                    })),
                },
            },
            include: SCALE_INCLUDE,
        });
        return [created];
    }

    async createGradeScale(ctx: TenantContext, dto: CreateGradeScaleDto) {
        await this.assertOffice(ctx);
        const bands = this.toBands(dto.bands);
        assertBandsValid(bands);
        const name = dto.name.trim();
        const taken = await this.db.educationGradeScale.findFirst({
            where: { tenant_id: ctx.tenantId, name },
            select: { id: true },
        });
        if (taken) educationConflict('SCALE_EXISTS', 'A grade scale with this name already exists.');
        return this.db.educationGradeScale.create({
            data: {
                tenant_id: ctx.tenantId,
                name,
                bands: {
                    create: bands.map((band, index) => ({
                        min_percent: band.min_percent,
                        max_percent: band.max_percent,
                        letter: band.letter,
                        gpa: band.gpa ?? null,
                        sort_order: band.sort_order ?? index,
                    })),
                },
            },
            include: SCALE_INCLUDE,
        });
    }

    async updateGradeScale(ctx: TenantContext, id: string, dto: UpdateGradeScaleDto) {
        await this.assertOffice(ctx);
        const scale = await this.db.educationGradeScale.findFirst({
            where: { id, tenant_id: ctx.tenantId },
        });
        if (!scale) educationNotFound('SCALE_NOT_FOUND', 'Grade scale was not found.');
        const bands = dto.bands ? this.toBands(dto.bands) : null;
        if (bands) assertBandsValid(bands);
        return this.db.$transaction(async (tx) => {
            if (bands) {
                await tx.educationGradeBand.deleteMany({ where: { scale_id: scale.id } });
                await tx.educationGradeBand.createMany({
                    data: bands.map((band, index) => ({
                        scale_id: scale.id,
                        min_percent: band.min_percent,
                        max_percent: band.max_percent,
                        letter: band.letter,
                        gpa: band.gpa ?? null,
                        sort_order: band.sort_order ?? index,
                    })),
                });
            }
            return tx.educationGradeScale.update({
                where: { id: scale.id },
                data: {
                    ...(dto.name != null ? { name: dto.name.trim() } : {}),
                    ...(dto.isActive != null ? { is_active: dto.isActive } : {}),
                },
                include: SCALE_INCLUDE,
            });
        });
    }

    private toBands(bands: Array<{ minPercent: number; maxPercent: number; letter: string; gpa?: number; sortOrder?: number }>): GradeBand[] {
        return bands.map((band) => ({
            min_percent: band.minPercent,
            max_percent: band.maxPercent,
            letter: band.letter,
            gpa: band.gpa ?? null,
            sort_order: band.sortOrder,
        }));
    }

    private normalizeWeekdays(weekdays?: string[]): string[] {
        if (!weekdays?.length) return ['SUN', 'MON', 'TUE', 'WED', 'THU'];
        const allowed = new Set<string>(WEEKDAYS);
        const unique = [...new Set(weekdays.map((d) => d.trim().toUpperCase()))].filter((d) => allowed.has(d));
        return unique.length ? unique : ['SUN', 'MON', 'TUE', 'WED', 'THU'];
    }

    private async requireYear(ctx: TenantContext, id: string) {
        const year = await this.db.academicYear.findFirst({
            where: { id, tenant_id: ctx.tenantId },
        });
        if (!year) educationNotFound('YEAR_NOT_FOUND', 'Academic year was not found.');
        return year;
    }
}
