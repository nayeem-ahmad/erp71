import { Injectable, Optional } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { SmsService } from '../sms/sms.service';
import { assertClassTeacher, loadAssignmentScope } from './education-access';
import { educationNotFound } from './education-errors';
import { attendancePercents, dateOnly, ymd } from './education.util';
import { PutAttendanceDto } from './attendance.dto';

@Injectable()
export class AttendanceService {
    constructor(
        private readonly db: DatabaseService,
        @Optional() private readonly sms?: SmsService,
    ) {}

    async getRegister(ctx: TenantContext, sectionId: string, date: string) {
        const scope = await loadAssignmentScope(this.db, ctx);
        assertClassTeacher(scope, sectionId);
        const section = await this.db.educationSection.findFirst({
            where: { id: sectionId, tenant_id: ctx.tenantId },
        });
        if (!section) educationNotFound('SECTION_NOT_FOUND', 'Section was not found.');
        const day = dateOnly(date);
        const enrollments = await this.db.educationEnrollment.findMany({
            where: { tenant_id: ctx.tenantId, section_id: section.id, status: 'ENROLLED' },
            include: { student: { select: { id: true, name: true, student_number: true } } },
            orderBy: { roll_no: 'asc' },
        });
        const rows = await this.db.educationAttendance.findMany({
            where: {
                tenant_id: ctx.tenantId,
                date: day,
                enrollment_id: { in: enrollments.map((row) => row.id) },
            },
        });
        const byEnrollment = new Map(rows.map((row) => [row.enrollment_id, row]));
        return {
            sectionId: section.id,
            date: ymd(day),
            saved: rows.length > 0,
            rows: enrollments.map((enrollment) => {
                const existing = byEnrollment.get(enrollment.id);
                return {
                    enrollmentId: enrollment.id,
                    enrollment_id: enrollment.id,
                    rollNo: enrollment.roll_no,
                    roll_no: enrollment.roll_no,
                    name: enrollment.student.name,
                    student: enrollment.student,
                    status: existing?.status ?? 'PRESENT',
                    absentSmsSentAt: existing?.absent_sms_sent_at ?? null,
                };
            }),
        };
    }

    async saveRegister(ctx: TenantContext, dto: PutAttendanceDto) {
        const scope = await loadAssignmentScope(this.db, ctx);
        assertClassTeacher(scope, dto.sectionId);
        const section = await this.db.educationSection.findFirst({
            where: { id: dto.sectionId, tenant_id: ctx.tenantId },
        });
        if (!section) educationNotFound('SECTION_NOT_FOUND', 'Section was not found.');
        const day = dateOnly(dto.date);

        const enrollments = await this.db.educationEnrollment.findMany({
            where: { tenant_id: ctx.tenantId, section_id: section.id, status: 'ENROLLED' },
            include: {
                student: {
                    include: { guardian: { select: { id: true, name: true, phone: true } } },
                },
            },
        });
        const allowed = new Set(enrollments.map((row) => row.id));

        const existing = await this.db.educationAttendance.findMany({
            where: {
                tenant_id: ctx.tenantId,
                date: day,
                enrollment_id: { in: [...allowed] },
            },
        });
        const existingById = new Map(existing.map((row) => [row.enrollment_id, row]));

        const saved = [];
        for (const row of dto.rows) {
            if (!allowed.has(row.enrollmentId)) continue;
            const prev = existingById.get(row.enrollmentId);
            const record = prev
                ? await this.db.educationAttendance.update({
                    where: { id: prev.id },
                    data: { status: row.status, marked_by_user_id: ctx.userId },
                })
                : await this.db.educationAttendance.create({
                    data: {
                        tenant_id: ctx.tenantId,
                        enrollment_id: row.enrollmentId,
                        date: day,
                        status: row.status,
                        marked_by_user_id: ctx.userId,
                    },
                });

            if (row.status === 'ABSENT' && !record.absent_sms_sent_at && !prev?.absent_sms_sent_at) {
                const enrollment = enrollments.find((e) => e.id === row.enrollmentId);
                const phone = enrollment?.student.guardian?.phone;
                if (phone && this.sms) {
                    try {
                        const result = await this.sms.sendSms(
                            phone,
                            `ERP71: ${enrollment!.student.name} was marked absent on ${ymd(day)}.`,
                            { tenantId: ctx.tenantId, purpose: 'Education absent notice' },
                        );
                        if (result.sent) {
                            await this.db.educationAttendance.update({
                                where: { id: record.id },
                                data: { absent_sms_sent_at: new Date() },
                            });
                            record.absent_sms_sent_at = new Date();
                        }
                    } catch {
                        // best-effort
                    }
                }
            }
            saved.push(record);
        }
        return { saved: saved.length, rows: saved };
    }

    async summary(ctx: TenantContext, sectionId: string, from: string, to: string) {
        const scope = await loadAssignmentScope(this.db, ctx);
        assertClassTeacher(scope, sectionId);
        const enrollments = await this.db.educationEnrollment.findMany({
            where: { tenant_id: ctx.tenantId, section_id: sectionId, status: 'ENROLLED' },
            include: { student: { select: { id: true, name: true, student_number: true } } },
            orderBy: { roll_no: 'asc' },
        });
        const rows = await this.db.educationAttendance.findMany({
            where: {
                tenant_id: ctx.tenantId,
                enrollment_id: { in: enrollments.map((row) => row.id) },
                date: { gte: dateOnly(from), lte: dateOnly(to) },
            },
        });
        const percents = attendancePercents({
            rows: rows.map((row) => ({
                enrollmentId: row.enrollment_id,
                date: ymd(row.date),
                status: row.status,
            })),
            enrollmentIds: enrollments.map((row) => row.id),
            from,
            to,
        });
        return enrollments.map((enrollment) => ({
            enrollmentId: enrollment.id,
            rollNo: enrollment.roll_no,
            roll_no: enrollment.roll_no,
            name: enrollment.student.name,
            student: enrollment.student,
            percent: percents[enrollment.id] ?? 0,
        }));
    }
}
