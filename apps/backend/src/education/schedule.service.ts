import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { assertOfficeWrite, loadAssignmentScope } from './education-access';
import { educationConflict, educationNotFound } from './education-errors';
import { WEEKDAYS } from './education.util';
import { UpsertSlotDto } from './schedule.dto';

const SLOT_INCLUDE = {
    period: true,
    offering: {
        include: {
            subject: { select: { id: true, name: true, code: true } },
            teacher: { select: { id: true, name: true, employee_code: true } },
        },
    },
    section: {
        select: {
            id: true,
            name: true,
            class: { select: { id: true, name: true } },
            store_id: true,
        },
    },
};

@Injectable()
export class ScheduleService {
    constructor(private readonly db: DatabaseService) {}

    async list(
        ctx: TenantContext,
        query: { sectionId?: string; teacherEmployeeId?: string; academicYearId?: string },
    ) {
        const scope = await loadAssignmentScope(this.db, ctx);
        const where: Record<string, unknown> = { tenant_id: ctx.tenantId };
        if (query.academicYearId) where.academic_year_id = query.academicYearId;
        if (query.sectionId) where.section_id = query.sectionId;
        if (query.teacherEmployeeId) {
            where.offering = { teacher_employee_id: query.teacherEmployeeId, tenant_id: ctx.tenantId };
        }
        if (scope.scoped) {
            where.OR = [
                { section_id: { in: scope.classTeacherSectionIds.length ? scope.classTeacherSectionIds : ['__none__'] } },
                { offering_id: { in: scope.offeringIds.length ? scope.offeringIds : ['__none__'] } },
            ];
        }
        return this.db.educationTimetableSlot.findMany({
            where,
            include: SLOT_INCLUDE,
            orderBy: [{ weekday: 'asc' }, { period: { sort_order: 'asc' } }],
        });
    }

    async upsertSlot(ctx: TenantContext, dto: UpsertSlotDto) {
        assertOfficeWrite(await loadAssignmentScope(this.db, ctx), 'edit the class schedule');
        return this.db.$transaction(async (tx) => {
            const section = await tx.educationSection.findFirst({
                where: { id: dto.sectionId, tenant_id: ctx.tenantId },
                include: { academicYear: true },
            });
            if (!section) educationNotFound('SECTION_NOT_FOUND', 'Section was not found.');
            const weekday = dto.weekday.trim().toUpperCase();
            if (!(WEEKDAYS as readonly string[]).includes(weekday)) {
                educationConflict('WEEKDAY_INVALID', 'Weekday must be SUN–SAT.');
            }
            if (!section.academicYear.weekdays.includes(weekday)) {
                educationConflict('WEEKDAY_INVALID', 'That weekday is not in this academic year’s week.');
            }
            const period = await tx.educationPeriod.findFirst({
                where: { id: dto.periodId, tenant_id: ctx.tenantId, academic_year_id: section.academic_year_id },
            });
            if (!period) educationNotFound('PERIOD_NOT_FOUND', 'Period was not found.');
            if (period.is_break) {
                educationConflict('PERIOD_IS_BREAK', 'A break period cannot take an offering.');
            }
            const offering = await tx.educationOffering.findFirst({
                where: { id: dto.offeringId, tenant_id: ctx.tenantId, section_id: section.id },
            });
            if (!offering) educationNotFound('OFFERING_NOT_FOUND', 'Offering was not found in this section.');

            const existingCell = await tx.educationTimetableSlot.findFirst({
                where: {
                    tenant_id: ctx.tenantId,
                    section_id: section.id,
                    weekday,
                    period_id: period.id,
                },
            });

            if (offering.teacher_employee_id) {
                const clash = await tx.educationTimetableSlot.findFirst({
                    where: {
                        tenant_id: ctx.tenantId,
                        academic_year_id: section.academic_year_id,
                        weekday,
                        period_id: period.id,
                        offering: { teacher_employee_id: offering.teacher_employee_id },
                        ...(existingCell ? { NOT: { id: existingCell.id } } : {}),
                    },
                    select: { id: true, section_id: true },
                });
                if (clash) {
                    educationConflict('TEACHER_CLASH', 'That teacher is already scheduled in this period.', {
                        sectionId: clash.section_id,
                    });
                }
            }

            const room = dto.room?.trim() || null;
            if (room) {
                const roomClash = await tx.educationTimetableSlot.findFirst({
                    where: {
                        tenant_id: ctx.tenantId,
                        academic_year_id: section.academic_year_id,
                        weekday,
                        period_id: period.id,
                        room,
                        ...(existingCell ? { NOT: { id: existingCell.id } } : {}),
                    },
                    select: { id: true, section_id: true },
                });
                if (roomClash) {
                    educationConflict('ROOM_CLASH', 'That room is already booked in this period.', {
                        sectionId: roomClash.section_id,
                    });
                }
            }

            const data = {
                tenant_id: ctx.tenantId,
                academic_year_id: section.academic_year_id,
                section_id: section.id,
                weekday,
                period_id: period.id,
                offering_id: offering.id,
                room,
            };
            if (existingCell) {
                return tx.educationTimetableSlot.update({
                    where: { id: existingCell.id },
                    data,
                    include: SLOT_INCLUDE,
                });
            }
            return tx.educationTimetableSlot.create({ data, include: SLOT_INCLUDE });
        });
    }

    async deleteSlot(ctx: TenantContext, id: string) {
        assertOfficeWrite(await loadAssignmentScope(this.db, ctx), 'edit the class schedule');
        const slot = await this.db.educationTimetableSlot.findFirst({
            where: { id, tenant_id: ctx.tenantId },
        });
        if (!slot) educationNotFound('SLOT_NOT_FOUND', 'Timetable slot was not found.');
        await this.db.educationTimetableSlot.delete({ where: { id: slot.id } });
        return { id: slot.id, deleted: true };
    }
}
