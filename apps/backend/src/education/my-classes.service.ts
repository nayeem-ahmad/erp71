import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { zonedDateString } from '../common/tenant-time.util';
import { loadAssignmentScope } from './education-access';
import { dateOnly, effectiveDue, weekdayOf, type Weekday } from './education.util';

const DEFAULT_WEEKDAYS: Weekday[] = ['SUN', 'MON', 'TUE', 'WED', 'THU'];

@Injectable()
export class MyClassesService {
    constructor(private readonly db: DatabaseService) {}

    async desk(ctx: TenantContext) {
        const scope = await loadAssignmentScope(this.db, ctx);
        const employeeId = scope.employeeId
            ?? (await this.db.employee.findFirst({
                where: { tenant_id: ctx.tenantId, user_id: ctx.userId, deleted_at: null },
                select: { id: true },
            }))?.id
            ?? ctx.employeeId
            ?? null;

        const current = await this.db.academicYear.findFirst({
            where: { tenant_id: ctx.tenantId, is_current: true },
        });
        const today = new Date();
        const todayYmd = zonedDateString(today, ctx.timezone);
        const weekday = weekdayOf(today, ctx.timezone);
        const weekdays = (current?.weekdays?.length
            ? current.weekdays
            : DEFAULT_WEEKDAYS) as Weekday[];

        const classTeacherWhere = scope.scoped
            ? { id: { in: scope.classTeacherSectionIds.length ? scope.classTeacherSectionIds : ['__none__'] } }
            : employeeId
                ? { class_teacher_employee_id: employeeId }
                : { id: '__none__' };

        const classTeacherSections = await this.db.educationSection.findMany({
            where: {
                tenant_id: ctx.tenantId,
                ...(current ? { academic_year_id: current.id } : {}),
                ...classTeacherWhere,
            },
            include: {
                class: { select: { id: true, name: true } },
                _count: { select: { enrollments: { where: { status: 'ENROLLED' } } } },
            },
        });

        const offerings = await this.db.educationOffering.findMany({
            where: {
                tenant_id: ctx.tenantId,
                is_active: true,
                ...(current ? { academic_year_id: current.id } : {}),
                ...(employeeId ? { teacher_employee_id: employeeId } : { id: '__none__' }),
            },
            include: {
                subject: { select: { id: true, name: true } },
                section: { include: { class: { select: { id: true, name: true } } } },
            },
        });

        const sectionIds = [...new Set([
            ...classTeacherSections.map((s) => s.id),
            ...offerings.map((o) => o.section_id),
        ])];
        const offeringIds = offerings.map((o) => o.id);

        const [slots, periods] = await Promise.all([
            this.db.educationTimetableSlot.findMany({
                where: {
                    tenant_id: ctx.tenantId,
                    ...(current ? { academic_year_id: current.id } : {}),
                    OR: [
                        { section_id: { in: sectionIds.length ? sectionIds : ['__none__'] } },
                        { offering_id: { in: offeringIds.length ? offeringIds : ['__none__'] } },
                    ],
                },
                include: {
                    period: true,
                    offering: { include: { subject: { select: { name: true } } } },
                    section: { include: { class: { select: { name: true } } } },
                },
                orderBy: [{ weekday: 'asc' }, { period: { sort_order: 'asc' } }],
            }),
            current
                ? this.db.educationPeriod.findMany({
                    where: { tenant_id: ctx.tenantId, academic_year_id: current.id },
                    orderBy: { sort_order: 'asc' },
                })
                : Promise.resolve([]),
        ]);

        const todaySlots = slots.filter((slot) => slot.weekday === weekday);

        const savedToday = classTeacherSections.length
            ? await this.db.educationAttendance.findMany({
                where: {
                    tenant_id: ctx.tenantId,
                    date: dateOnly(todayYmd),
                    enrollment: { section_id: { in: classTeacherSections.map((s) => s.id) }, tenant_id: ctx.tenantId },
                },
                select: { enrollment: { select: { section_id: true } } },
            })
            : [];
        const savedSectionIds = new Set(savedToday.map((row) => row.enrollment.section_id));

        const openTerms = await this.db.educationExamTerm.findMany({
            where: {
                tenant_id: ctx.tenantId,
                status: 'OPEN',
                ...(current ? { academic_year_id: current.id } : {}),
            },
            include: { components: true },
        });

        const now = Date.now();
        const offeringCards = offerings.map((offering) => {
            const nextDue = openTerms.flatMap((term) => {
                if (term.class_ids?.length && !term.class_ids.includes(offering.section.class_id)) return [];
                return term.components
                    .filter((c) => c.source === 'MARKS')
                    .map((c) => ({
                        termId: term.id,
                        termName: term.name,
                        componentName: c.name,
                        dueAt: effectiveDue(c.marks_due_at, term.marks_due_at),
                    }));
            }).sort((a, b) => {
                if (!a.dueAt) return 1;
                if (!b.dueAt) return -1;
                return a.dueAt.getTime() - b.dueAt.getTime();
            })[0] ?? null;
            return {
                offeringId: offering.id,
                section: offering.section,
                subject: offering.subject,
                nextDue,
            };
        });
        const dueByOffering = new Map(offeringCards.map((row) => [row.offeringId, row.nextDue]));

        const sectionLabel = (section: { name?: string | null; class?: { name?: string | null } | null }) =>
            `${section.class?.name ?? ''} ${section.name ?? ''}`.trim();

        const cellFromSlot = (slot: (typeof slots)[number]) => {
            const nextDue = slot.offering_id ? dueByOffering.get(slot.offering_id) : null;
            return {
                periodId: slot.period?.id ?? slot.period_id,
                periodName: slot.period?.name,
                startsAt: slot.period?.starts_at,
                sectionId: slot.section_id,
                sectionName: sectionLabel(slot.section),
                subjectName: slot.offering?.subject?.name ?? '',
                isBreak: Boolean(slot.period?.is_break),
                isHomeroom: classTeacherSections.some((s) => s.id === slot.section_id),
                offeringId: slot.offering_id,
                termId: nextDue?.termId,
                room: slot.room ?? '',
            };
        };

        const cells: Record<string, Record<string, ReturnType<typeof cellFromSlot>>> = {};
        for (const day of weekdays) cells[day] = {};
        for (const slot of slots) {
            const periodId = slot.period?.id ?? slot.period_id;
            if (!cells[slot.weekday]) cells[slot.weekday] = {};
            cells[slot.weekday][periodId] = cellFromSlot(slot);
        }
        for (const period of periods) {
            if (!period.is_break) continue;
            for (const day of weekdays) {
                if (cells[day]?.[period.id]) continue;
                cells[day][period.id] = {
                    periodId: period.id,
                    periodName: period.name,
                    startsAt: period.starts_at,
                    sectionId: '',
                    sectionName: '',
                    subjectName: '',
                    isBreak: true,
                    isHomeroom: false,
                    offeringId: null,
                    termId: undefined,
                    room: '',
                };
            }
        }

        const classes = [
            ...classTeacherSections.map((section) => ({
                kind: 'homeroom',
                sectionId: section.id,
                sectionName: sectionLabel(section),
                studentCount: section._count.enrollments,
                registerSavedToday: savedSectionIds.has(section.id),
            })),
            ...offeringCards.map((offering) => ({
                kind: 'subject',
                sectionId: offering.section.id,
                sectionName: sectionLabel(offering.section),
                offeringId: offering.offeringId,
                subjectName: offering.subject.name,
                termId: offering.nextDue?.termId,
                termName: offering.nextDue?.termName,
                dueAt: offering.nextDue?.dueAt ? offering.nextDue.dueAt.toISOString() : undefined,
                overdue: Boolean(offering.nextDue?.dueAt && offering.nextDue.dueAt.getTime() < now),
            })),
        ];

        return {
            today: {
                date: todayYmd,
                weekday,
                periods: todaySlots.map((slot) => cellFromSlot(slot)),
            },
            week: {
                weekdays,
                periods: periods.map((period) => ({ id: period.id, name: period.name })),
                cells,
            },
            classes,
        };
    }
}
