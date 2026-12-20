import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import {
    assertOfficeWrite,
    assertSubjectTeacherOrOffice,
    loadAssignmentScope,
} from './education-access';
import { educationConflict, educationForbidden, educationNotFound } from './education-errors';
import {
    attemptPct,
    attemptsInUse,
    attendancePercents,
    bestNOfM,
    dateOnly,
    effectiveDue,
    isMarksDeadlineLocked,
    letterForMode,
    lookupGrade,
    subjectPct,
    weightsSumTo100,
    ymd,
} from './education.util';
import { CreateExamTermDto, PatchAttemptsDto, PutExamMarksDto, ResultComponentDto, UpdateExamTermDto } from './exams.dto';

const TERM_INCLUDE = {
    components: { orderBy: { sort_order: 'asc' as const } },
    gradeScale: { include: { bands: { orderBy: { sort_order: 'asc' as const } } } },
    academicYear: { select: { id: true, name: true } },
};

@Injectable()
export class ExamsService {
    constructor(private readonly db: DatabaseService) {}

    async listTerms(ctx: TenantContext, yearId?: string) {
        return this.db.educationExamTerm.findMany({
            where: {
                tenant_id: ctx.tenantId,
                ...(yearId ? { academic_year_id: yearId } : {}),
            },
            include: TERM_INCLUDE,
            orderBy: { starts_on: 'desc' },
        });
    }

    async createTerm(ctx: TenantContext, dto: CreateExamTermDto) {
        assertOfficeWrite(await loadAssignmentScope(this.db, ctx), 'manage exam terms');
        const components = dto.components?.length
            ? dto.components
            : [{ name: 'Exam', source: 'MARKS', weightPercent: 100, maxMarks: 100, attemptCount: 1, countBest: 1 }];
        return this.db.educationExamTerm.create({
            data: {
                tenant_id: ctx.tenantId,
                academic_year_id: dto.academicYearId,
                name: dto.name.trim(),
                starts_on: dateOnly(dto.startsOn),
                ends_on: dateOnly(dto.endsOn),
                result_mode: dto.resultMode ?? 'MARKS',
                grade_scale_id: dto.gradeScaleId ?? null,
                class_ids: dto.classIds ?? [],
                marks_due_at: dto.marksDueAt ? new Date(dto.marksDueAt) : null,
                status: 'DRAFT',
                components: { create: components.map((c, i) => this.componentData(c, i)) },
            },
            include: TERM_INCLUDE,
        });
    }

    async updateTerm(ctx: TenantContext, id: string, dto: UpdateExamTermDto) {
        assertOfficeWrite(await loadAssignmentScope(this.db, ctx), 'manage exam terms');
        const term = await this.requireTerm(ctx, id);
        if (term.status === 'PUBLISHED') {
            educationConflict('TERM_PUBLISHED', 'A published term cannot be edited.');
        }
        if (term.status === 'OPEN' && dto.components) {
            const existing = term.components;
            if (dto.components.length !== existing.length) {
                educationConflict('COMPONENT_LOCKED', 'Components cannot be added or removed after OPEN.');
            }
            for (let i = 0; i < dto.components.length; i++) {
                const next = dto.components[i];
                const prev = existing.find((c: any) => c.id === next.id) ?? existing[i];
                if (
                    Number(next.weightPercent) !== Number(prev.weight_percent)
                    || next.source !== prev.source
                    || (next.maxMarks != null && next.maxMarks !== prev.max_marks)
                    || (next.attemptCount != null && next.attemptCount !== prev.attempt_count)
                    || (next.countBest != null && next.countBest !== prev.count_best)
                ) {
                    educationConflict('COMPONENT_LOCKED', 'Component weights are locked after OPEN.');
                }
            }
        }
        return this.db.$transaction(async (tx) => {
            if (dto.components && term.status === 'DRAFT') {
                await tx.educationResultComponent.deleteMany({ where: { term_id: term.id } });
                await tx.educationResultComponent.createMany({
                    data: dto.components.map((c, i) => ({ term_id: term.id, ...this.componentData(c, i) })),
                });
            } else if (dto.components && term.status === 'OPEN') {
                for (const c of dto.components) {
                    if (!c.id) continue;
                    await tx.educationResultComponent.update({
                        where: { id: c.id },
                        data: {
                            name: c.name.trim(),
                            ...(c.marksDueAt !== undefined
                                ? { marks_due_at: c.marksDueAt ? new Date(c.marksDueAt) : null }
                                : {}),
                        },
                    });
                }
            }
            return tx.educationExamTerm.update({
                where: { id: term.id },
                data: {
                    ...(dto.name != null ? { name: dto.name.trim() } : {}),
                    ...(dto.startsOn != null ? { starts_on: dateOnly(dto.startsOn) } : {}),
                    ...(dto.endsOn != null ? { ends_on: dateOnly(dto.endsOn) } : {}),
                    ...(dto.resultMode != null ? { result_mode: dto.resultMode } : {}),
                    ...(dto.gradeScaleId !== undefined ? { grade_scale_id: dto.gradeScaleId } : {}),
                    ...(dto.classIds != null ? { class_ids: dto.classIds } : {}),
                    ...(dto.marksDueAt !== undefined
                        ? { marks_due_at: dto.marksDueAt ? new Date(dto.marksDueAt) : null }
                        : {}),
                },
                include: TERM_INCLUDE,
            });
        });
    }

    async openTerm(ctx: TenantContext, id: string) {
        assertOfficeWrite(await loadAssignmentScope(this.db, ctx), 'open exam terms');
        const term = await this.requireTerm(ctx, id);
        if (term.status !== 'DRAFT') educationConflict('TERM_NOT_OPEN', 'Only a draft term can be opened.');
        const weights = term.components.map((c: any) => Number(c.weight_percent));
        if (!weightsSumTo100(weights)) {
            educationConflict('WEIGHTS_NOT_100', 'Component weights must sum to 100 before opening.');
        }
        if ((term.result_mode === 'GRADES' || term.result_mode === 'BOTH') && !term.grade_scale_id) {
            educationConflict('SCALE_REQUIRED', 'A grade scale is required for GRADES or BOTH.');
        }
        for (const component of term.components) {
            if (component.source === 'MARKS' && Number(component.max_marks) <= 0) {
                educationConflict('WEIGHTS_NOT_100', 'Every MARKS component needs max marks greater than 0.');
            }
        }

        const offeringWhere: Record<string, unknown> = {
            tenant_id: ctx.tenantId,
            academic_year_id: term.academic_year_id,
            is_active: true,
        };
        if (term.class_ids?.length) {
            offeringWhere.section = { class_id: { in: term.class_ids }, tenant_id: ctx.tenantId };
        }
        const offerings = await this.db.educationOffering.findMany({ where: offeringWhere });
        const marksComponents = term.components.filter((c: any) => c.source === 'MARKS');

        return this.db.$transaction(async (tx) => {
            for (const offering of offerings) {
                for (const component of marksComponents) {
                    await tx.educationExamColumn.create({
                        data: {
                            tenant_id: ctx.tenantId,
                            term_id: term.id,
                            offering_id: offering.id,
                            component_id: component.id,
                            max_marks: component.max_marks,
                        },
                    });
                }
            }
            return tx.educationExamTerm.update({
                where: { id: term.id },
                data: { status: 'OPEN' },
                include: TERM_INCLUDE,
            });
        });
    }

    async publishTerm(ctx: TenantContext, id: string) {
        const scope = await loadAssignmentScope(this.db, ctx);
        assertOfficeWrite(scope, 'publish exam results');
        const term = await this.requireTerm(ctx, id);
        if (term.status !== 'OPEN') educationConflict('TERM_NOT_OPEN', 'Only an open term can be published.');

        const offeringWhere: Record<string, unknown> = {
            tenant_id: ctx.tenantId,
            academic_year_id: term.academic_year_id,
            is_active: true,
        };
        if (term.class_ids?.length) {
            offeringWhere.section = { class_id: { in: term.class_ids }, tenant_id: ctx.tenantId };
        }
        const offerings = await this.db.educationOffering.findMany({
            where: offeringWhere,
            select: { section_id: true },
        });
        const sectionIds = [...new Set(offerings.map((o) => o.section_id))];
        const enrollments = await this.db.educationEnrollment.findMany({
            where: { tenant_id: ctx.tenantId, section_id: { in: sectionIds }, status: 'ENROLLED' },
            select: { id: true, section_id: true },
        });

        return this.db.$transaction(async (tx) => {
            const from = ymd(term.starts_on);
            const to = ymd(term.ends_on);
            for (const sectionId of sectionIds) {
                const sectionEnrollments = enrollments.filter((e) => e.section_id === sectionId);
                const rows = await tx.educationAttendance.findMany({
                    where: {
                        tenant_id: ctx.tenantId,
                        enrollment_id: { in: sectionEnrollments.map((e) => e.id) },
                        date: { gte: term.starts_on, lte: term.ends_on },
                    },
                });
                const percents = attendancePercents({
                    rows: rows.map((row: any) => ({
                        enrollmentId: row.enrollment_id,
                        date: ymd(row.date),
                        status: row.status,
                    })),
                    enrollmentIds: sectionEnrollments.map((e) => e.id),
                    from,
                    to,
                });
                for (const enrollment of sectionEnrollments) {
                    await tx.educationPublishedAttendance.upsert({
                        where: {
                            term_id_enrollment_id: { term_id: term.id, enrollment_id: enrollment.id },
                        },
                        update: { percent: percents[enrollment.id] ?? 0 },
                        create: {
                            tenant_id: ctx.tenantId,
                            term_id: term.id,
                            enrollment_id: enrollment.id,
                            percent: percents[enrollment.id] ?? 0,
                        },
                    });
                }
            }
            return tx.educationExamTerm.update({
                where: { id: term.id },
                data: {
                    status: 'PUBLISHED',
                    published_at: new Date(),
                    published_by: ctx.userId,
                },
                include: TERM_INCLUDE,
            });
        });
    }

    async listColumns(ctx: TenantContext, termId: string, offeringId?: string) {
        return this.db.educationExamColumn.findMany({
            where: {
                term: { tenant_id: ctx.tenantId, id: termId },
                ...(offeringId ? { offering_id: offeringId } : {}),
            },
            include: {
                component: true,
                offering: {
                    include: {
                        subject: { select: { id: true, name: true } },
                        teacher: { select: { id: true, name: true } },
                    },
                },
                marks: true,
            },
        });
    }

    async putMarks(ctx: TenantContext, dto: PutExamMarksDto) {
        const scope = await loadAssignmentScope(this.db, ctx);
        const column = await this.db.educationExamColumn.findFirst({
            where: { id: dto.columnId, term: { tenant_id: ctx.tenantId } },
            include: { term: true, component: true, offering: true },
        });
        if (!column) educationNotFound('COLUMN_NOT_FOUND', 'Exam column was not found.');
        if (column.term.status === 'DRAFT') educationConflict('TERM_NOT_OPEN', 'Marks cannot be entered on a draft term.');
        if (column.term.status === 'PUBLISHED') {
            educationConflict('TERM_PUBLISHED', 'Marks are locked after publish.');
        }
        assertSubjectTeacherOrOffice(scope, column.offering_id);

        const due = effectiveDue(column.component.marks_due_at, column.term.marks_due_at);
        if (scope.scoped && isMarksDeadlineLocked(new Date(), due)) {
            educationForbidden('MARKS_DEADLINE', 'The marks deadline has passed.');
        }

        const attemptNo = dto.attemptNo ?? 1;
        const rule = await this.db.educationOfferingAttemptRule.findFirst({
            where: { offering_id: column.offering_id, component_id: column.component_id },
        });
        const attemptCount = rule?.attempt_count ?? column.component.attempt_count;
        if (attemptNo < 1 || attemptNo > attemptCount) {
            educationConflict('ATTEMPTS_IN_USE', 'That attempt number is outside the allowed range.');
        }

        const saved = [];
        for (const row of dto.rows) {
            const existing = await this.db.educationExamMark.findFirst({
                where: {
                    tenant_id: ctx.tenantId,
                    column_id: column.id,
                    enrollment_id: row.enrollmentId,
                    attempt_no: attemptNo,
                },
            });
            const data = {
                marks: row.isAbsent ? null : (row.marks ?? null),
                is_absent: row.isAbsent === true,
                entered_by: ctx.userId,
                entered_at: new Date(),
            };
            saved.push(
                existing
                    ? await this.db.educationExamMark.update({ where: { id: existing.id }, data })
                    : await this.db.educationExamMark.create({
                        data: {
                            tenant_id: ctx.tenantId,
                            column_id: column.id,
                            enrollment_id: row.enrollmentId,
                            attempt_no: attemptNo,
                            ...data,
                        },
                    }),
            );
        }
        return { saved: saved.length, rows: saved };
    }

    async patchAttempts(ctx: TenantContext, columnId: string, dto: PatchAttemptsDto) {
        const scope = await loadAssignmentScope(this.db, ctx);
        const column = await this.db.educationExamColumn.findFirst({
            where: { id: columnId, term: { tenant_id: ctx.tenantId } },
            include: { term: true, component: true, offering: true, marks: { select: { attempt_no: true } } },
        });
        if (!column) educationNotFound('COLUMN_NOT_FOUND', 'Exam column was not found.');
        if (column.term.status === 'DRAFT') educationConflict('TERM_NOT_OPEN', 'Attempts can be changed after OPEN.');
        if (column.term.status === 'PUBLISHED') educationConflict('TERM_PUBLISHED', 'Attempts are locked after publish.');
        assertSubjectTeacherOrOffice(scope, column.offering_id);

        const due = effectiveDue(column.component.marks_due_at, column.term.marks_due_at);
        if (scope.scoped && isMarksDeadlineLocked(new Date(), due)) {
            educationForbidden('MARKS_DEADLINE', 'The marks deadline has passed.');
        }
        if (dto.countBest > dto.attemptCount) {
            educationConflict('ATTEMPTS_IN_USE', 'countBest cannot exceed attemptCount.');
        }
        if (attemptsInUse(column.marks.map((m: any) => m.attempt_no), dto.attemptCount)) {
            educationConflict('ATTEMPTS_IN_USE', 'Marks exist on an attempt that would disappear.');
        }

        const existing = await this.db.educationOfferingAttemptRule.findFirst({
            where: { offering_id: column.offering_id, component_id: column.component_id },
        });
        if (existing) {
            return this.db.educationOfferingAttemptRule.update({
                where: { id: existing.id },
                data: { attempt_count: dto.attemptCount, count_best: dto.countBest },
            });
        }
        return this.db.educationOfferingAttemptRule.create({
            data: {
                term_id: column.term_id,
                offering_id: column.offering_id,
                component_id: column.component_id,
                attempt_count: dto.attemptCount,
                count_best: dto.countBest,
            },
        });
    }

    async reportCard(ctx: TenantContext, enrollmentId: string, termId: string) {
        const enrollment = await this.db.educationEnrollment.findFirst({
            where: { id: enrollmentId, tenant_id: ctx.tenantId },
            include: {
                student: { include: { guardian: { select: { id: true, name: true, phone: true } } } },
                section: { include: { class: true, academicYear: true } },
            },
        });
        if (!enrollment) educationNotFound('ENROLLMENT_NOT_FOUND', 'Enrollment was not found.');
        const term = await this.requireTerm(ctx, termId);

        const frozen = term.status === 'PUBLISHED'
            ? await this.db.educationPublishedAttendance.findFirst({
                where: { term_id: term.id, enrollment_id: enrollment.id, tenant_id: ctx.tenantId },
            })
            : null;

        let attendancePercent = frozen ? Number(frozen.percent) : null;
        if (attendancePercent == null) {
            const rows = await this.db.educationAttendance.findMany({
                where: {
                    tenant_id: ctx.tenantId,
                    enrollment: { section_id: enrollment.section_id, tenant_id: ctx.tenantId },
                    date: { gte: term.starts_on, lte: term.ends_on },
                },
            });
            const sectionEnrollments = await this.db.educationEnrollment.findMany({
                where: { tenant_id: ctx.tenantId, section_id: enrollment.section_id, status: 'ENROLLED' },
                select: { id: true },
            });
            const percents = attendancePercents({
                rows: rows.map((row) => ({
                    enrollmentId: row.enrollment_id,
                    date: ymd(row.date),
                    status: row.status,
                })),
                enrollmentIds: sectionEnrollments.map((e) => e.id),
                from: ymd(term.starts_on),
                to: ymd(term.ends_on),
            });
            attendancePercent = percents[enrollment.id] ?? 0;
        }

        const offerings = await this.db.educationOffering.findMany({
            where: { tenant_id: ctx.tenantId, section_id: enrollment.section_id, is_active: true },
            include: { subject: true },
        });
        const columns = await this.db.educationExamColumn.findMany({
            where: { term_id: term.id, offering_id: { in: offerings.map((o) => o.id) } },
            include: { component: true, marks: { where: { enrollment_id: enrollment.id } } },
        });
        const rules = await this.db.educationOfferingAttemptRule.findMany({
            where: { term_id: term.id, offering_id: { in: offerings.map((o) => o.id) } },
        });
        const bands = term.gradeScale?.bands ?? [];

        const subjects = offerings.map((offering) => {
            const components = term.components.map((component: any) => {
                if (component.source === 'ATTENDANCE') {
                    return {
                        id: component.id,
                        name: component.name,
                        source: component.source,
                        weight: Number(component.weight_percent),
                        pct: attendancePercent ?? 0,
                    };
                }
                const column = columns.find(
                    (c) => c.offering_id === offering.id && c.component_id === component.id,
                );
                const rule = rules.find(
                    (r) => r.offering_id === offering.id && r.component_id === component.id,
                );
                const attemptCount = rule?.attempt_count ?? component.attempt_count;
                const countBest = rule?.count_best ?? component.count_best;
                const percents: number[] = [];
                for (let n = 1; n <= attemptCount; n++) {
                    const mark = column?.marks.find((m: any) => m.attempt_no === n);
                    percents.push(attemptPct(
                        mark?.marks == null ? null : Number(mark.marks),
                        mark?.is_absent === true,
                        column?.max_marks ?? component.max_marks,
                    ));
                }
                return {
                    id: component.id,
                    name: component.name,
                    source: component.source,
                    weight: Number(component.weight_percent),
                    pct: bestNOfM(percents, countBest),
                    attemptCount,
                    countBest,
                };
            });
            const pct = Math.round(subjectPct(components) * 100) / 100;
            const grade = lookupGrade(
                bands.map((b: any) => ({
                    min_percent: Number(b.min_percent),
                    max_percent: Number(b.max_percent),
                    letter: b.letter,
                    gpa: b.gpa == null ? null : Number(b.gpa),
                })),
                pct,
            );
            return {
                offeringId: offering.id,
                subject: offering.subject,
                components,
                subjectPct: pct,
                letter: letterForMode(term.result_mode, grade?.letter ?? null),
                gpa: term.result_mode === 'MARKS' ? null : (grade?.gpa ?? null),
            };
        });

        return {
            enrollment,
            term: {
                id: term.id,
                name: term.name,
                resultMode: term.result_mode,
                status: term.status,
            },
            attendancePercent,
            subjects,
            gradeScale: term.result_mode === 'MARKS' ? null : term.gradeScale,
        };
    }

    private componentData(c: ResultComponentDto, index: number) {
        return {
            name: c.name.trim(),
            source: c.source,
            weight_percent: c.weightPercent,
            max_marks: c.maxMarks ?? 100,
            attempt_count: c.attemptCount ?? 1,
            count_best: c.countBest ?? 1,
            marks_due_at: c.marksDueAt ? new Date(c.marksDueAt) : null,
            sort_order: c.sortOrder ?? index,
        };
    }

    private async requireTerm(ctx: TenantContext, id: string) {
        const term = await this.db.educationExamTerm.findFirst({
            where: { id, tenant_id: ctx.tenantId },
            include: TERM_INCLUDE,
        });
        if (!term) educationNotFound('TERM_NOT_FOUND', 'Exam term was not found.');
        return term;
    }
}
