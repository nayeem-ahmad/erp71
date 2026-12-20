import { Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { AssetsService } from '../assets/assets.service';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { issueDocumentNumber } from '../database/document-number.utils';
import { paginatedFindMany } from '../common/list-pagination.util';
import { assertSectionNotFull, dateOnly, nextRollNo } from './education.util';
import { loadAssignmentScope } from './education-access';
import { educationBadRequest, educationConflict, educationNotFound } from './education-errors';
import { FeesService } from './fees.service';
import {
    AdmitStudentDto,
    CreateEnrollmentDto,
    LeaveEnrollmentDto,
    ListStudentsQueryDto,
    PromoteRepeatDto,
    UpdateStudentDto,
} from './students.dto';

const STUDENT_INCLUDE = {
    guardian: { select: { id: true, name: true, phone: true, store_id: true } },
    store: { select: { id: true, name: true } },
    enrollments: {
        include: {
            section: {
                include: {
                    class: { select: { id: true, name: true } },
                    academicYear: { select: { id: true, name: true, is_current: true } },
                },
            },
        },
        orderBy: { enrolled_on: 'desc' as const },
    },
};

const IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic']);

@Injectable()
export class StudentsService {
    constructor(
        private readonly db: DatabaseService,
        private readonly fees: FeesService,
        @Optional() private readonly assets?: AssetsService,
    ) {}

    async findAll(ctx: TenantContext, query: ListStudentsQueryDto, storeId?: string) {
        const scope = await loadAssignmentScope(this.db, ctx);
        const where: Record<string, unknown> = { tenant_id: ctx.tenantId };
        if (query.status) where.status = query.status;
        if (query.search?.trim()) {
            const q = query.search.trim();
            where.OR = [
                { name: { contains: q, mode: 'insensitive' } },
                { student_number: { contains: q, mode: 'insensitive' } },
                { guardian: { name: { contains: q, mode: 'insensitive' } } },
                { guardian: { phone: { contains: q, mode: 'insensitive' } } },
            ];
        }

        const enrollmentFilter: Record<string, unknown> = {};
        if (query.yearId) enrollmentFilter.academic_year_id = query.yearId;
        if (query.sectionId) enrollmentFilter.section_id = query.sectionId;
        else if (query.classId) enrollmentFilter.section = { class_id: query.classId };
        if (scope.scoped) {
            const sectionIds = query.sectionId
                ? scope.sectionIds.filter((id) => id === query.sectionId)
                : scope.sectionIds;
            enrollmentFilter.section_id = { in: sectionIds.length ? sectionIds : ['__none__'] };
            if (query.classId) enrollmentFilter.section = { class_id: query.classId };
        } else if (storeId) {
            where.store_id = storeId;
        }
        if (Object.keys(enrollmentFilter).length) {
            where.enrollments = { some: enrollmentFilter };
        }

        return paginatedFindMany({
            findMany: (args) => this.db.educationStudent.findMany({ ...args, include: STUDENT_INCLUDE }),
            count: (args) => this.db.educationStudent.count(args as any),
            where,
            orderBy: { name: 'asc' },
            page: query.page,
            limit: query.limit,
        });
    }

    async findOne(ctx: TenantContext, id: string) {
        const scope = await loadAssignmentScope(this.db, ctx);
        const student = await this.db.educationStudent.findFirst({
            where: { id, tenant_id: ctx.tenantId },
            include: STUDENT_INCLUDE,
        });
        if (!student) educationNotFound('STUDENT_NOT_FOUND', 'Student was not found.');
        if (scope.scoped) {
            const visible = student.enrollments.some((row) => scope.sectionIds.includes(row.section_id));
            if (!visible) educationNotFound('STUDENT_NOT_FOUND', 'Student was not found.');
        }
        return student;
    }

    async admit(ctx: TenantContext, dto: AdmitStudentDto) {
        const hasId = Boolean(dto.guardianCustomerId);
        const hasPhone = Boolean(dto.guardian?.phone?.trim());
        if (hasId === hasPhone) {
            educationBadRequest('GUARDIAN_REQUIRED', 'Provide either an existing guardian or a new guardian phone.');
        }

        return this.db.$transaction(async (tx) => {
            const section = await tx.educationSection.findFirst({
                where: { id: dto.sectionId, tenant_id: ctx.tenantId },
                include: { academicYear: true, class: true },
            });
            if (!section) educationNotFound('SECTION_NOT_FOUND', 'Section was not found.');
            if (section.academicYear.status === 'CLOSED') {
                educationConflict('YEAR_CLOSED', 'Cannot enroll into a closed academic year.');
            }
            if (dto.storeId && dto.storeId !== section.store_id) {
                educationConflict('STORE_MISMATCH', 'storeId must match the section campus.');
            }

            const enrolledCount = await tx.educationEnrollment.count({
                where: { section_id: section.id, status: 'ENROLLED' },
            });
            assertSectionNotFull(enrolledCount, section.capacity);

            const takenRolls = (
                await tx.educationEnrollment.findMany({
                    where: { section_id: section.id },
                    select: { roll_no: true },
                })
            ).map((row) => row.roll_no);
            const rollNo = dto.rollNo ?? nextRollNo(takenRolls);
            if (takenRolls.includes(rollNo)) {
                educationConflict('ROLL_TAKEN', 'This roll number is already used in the section.');
            }

            const guardianId = await this.resolveGuardian(tx, ctx, dto, section.store_id);
            const studentNumber = await issueDocumentNumber(tx, {
                tenantId: ctx.tenantId,
                docType: 'EDUCATION_STUDENT',
                storeId: section.store_id,
            });
            const enrollmentNumber = await issueDocumentNumber(tx, {
                tenantId: ctx.tenantId,
                docType: 'EDUCATION_ENROLLMENT',
                storeId: section.store_id,
            });
            const admissionDate = dto.admissionDate ? dateOnly(dto.admissionDate) : dateOnly(new Date());

            const student = await tx.educationStudent.create({
                data: {
                    tenant_id: ctx.tenantId,
                    student_number: studentNumber,
                    name: dto.name.trim(),
                    date_of_birth: dto.dateOfBirth ? dateOnly(dto.dateOfBirth) : null,
                    gender: dto.gender ?? null,
                    store_id: section.store_id,
                    guardian_customer_id: guardianId,
                    admission_date: admissionDate,
                    notes: dto.notes ?? null,
                    status: 'ACTIVE',
                },
            });

            const enrollment = await tx.educationEnrollment.create({
                data: {
                    tenant_id: ctx.tenantId,
                    enrollment_number: enrollmentNumber,
                    student_id: student.id,
                    academic_year_id: section.academic_year_id,
                    section_id: section.id,
                    roll_no: rollNo,
                    status: 'ENROLLED',
                    enrolled_on: admissionDate,
                },
            });

            await this.fees.scheduleForEnrollment(
                tx,
                ctx,
                {
                    id: enrollment.id,
                    student_id: student.id,
                    academic_year_id: section.academic_year_id,
                    enrolled_on: enrollment.enrolled_on,
                    section: { store_id: section.store_id, class_id: section.class_id },
                },
                { guardian_customer_id: guardianId },
                section.academicYear,
                true,
            );

            return tx.educationStudent.findFirst({
                where: { id: student.id, tenant_id: ctx.tenantId },
                include: STUDENT_INCLUDE,
            });
        });
    }

    async update(ctx: TenantContext, id: string, dto: UpdateStudentDto) {
        const student = await this.db.educationStudent.findFirst({
            where: { id, tenant_id: ctx.tenantId },
        });
        if (!student) educationNotFound('STUDENT_NOT_FOUND', 'Student was not found.');
        if (dto.guardianCustomerId) {
            const guardian = await this.db.customer.findFirst({
                where: { id: dto.guardianCustomerId, tenant_id: ctx.tenantId, deleted_at: null },
                select: { id: true },
            });
            if (!guardian) educationNotFound('GUARDIAN_NOT_FOUND', 'Guardian was not found.');
        }
        return this.db.educationStudent.update({
            where: { id: student.id },
            data: {
                ...(dto.name != null ? { name: dto.name.trim() } : {}),
                ...(dto.dateOfBirth !== undefined
                    ? { date_of_birth: dto.dateOfBirth ? dateOnly(dto.dateOfBirth) : null }
                    : {}),
                ...(dto.gender !== undefined ? { gender: dto.gender } : {}),
                ...(dto.guardianCustomerId ? { guardian_customer_id: dto.guardianCustomerId } : {}),
                ...(dto.secondGuardianName !== undefined ? { second_guardian_name: dto.secondGuardianName } : {}),
                ...(dto.secondGuardianPhone !== undefined ? { second_guardian_phone: dto.secondGuardianPhone } : {}),
                ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
                ...(dto.status != null ? { status: dto.status } : {}),
                ...(dto.address !== undefined ? { address: dto.address } : {}),
                ...(dto.bloodGroup !== undefined ? { blood_group: dto.bloodGroup } : {}),
            },
            include: STUDENT_INCLUDE,
        });
    }

    async uploadPhoto(
        ctx: TenantContext,
        id: string,
        file?: { buffer: Buffer; originalname?: string; mimetype?: string },
    ) {
        const student = await this.db.educationStudent.findFirst({
            where: { id, tenant_id: ctx.tenantId },
        });
        if (!student) educationNotFound('STUDENT_NOT_FOUND', 'Student was not found.');
        if (!file?.buffer?.byteLength) educationBadRequest('FILE_REQUIRED', 'A photo file is required.');
        const mime = (file.mimetype ?? 'image/jpeg').split(';')[0].trim().toLowerCase();
        if (!IMAGE_MIME.has(mime)) educationBadRequest('FILE_TYPE_INVALID', 'Use a JPEG, PNG, WebP or HEIC photo.');

        if (this.assets?.isEnabled?.()) {
            const stored = await this.assets.uploadBuffer(
                file.buffer,
                `${ctx.tenantId}/education`,
                `${student.id}-photo`,
                'image',
            );
            return this.db.educationStudent.update({
                where: { id: student.id },
                data: { photo_storage_key: stored.publicId, photo_url: stored.url },
            });
        }

        // Storage not configured: keep a stub URL so admit UI can still save.
        if (!this.assets) {
            return this.db.educationStudent.update({
                where: { id: student.id },
                data: { photo_url: `education://${student.id}/photo` },
            });
        }
        throw new ServiceUnavailableException('File storage is not configured, so the photo could not be saved.');
    }

    async enroll(ctx: TenantContext, dto: CreateEnrollmentDto) {
        return this.db.$transaction(async (tx) => {
            const student = await tx.educationStudent.findFirst({
                where: { id: dto.studentId, tenant_id: ctx.tenantId },
            });
            if (!student) educationNotFound('STUDENT_NOT_FOUND', 'Student was not found.');
            const year = await tx.academicYear.findFirst({
                where: { id: dto.academicYearId, tenant_id: ctx.tenantId },
            });
            if (!year) educationNotFound('YEAR_NOT_FOUND', 'Academic year was not found.');
            if (year.status === 'CLOSED') {
                educationConflict('YEAR_CLOSED', 'Cannot enroll into a closed academic year.');
            }
            const already = await tx.educationEnrollment.findFirst({
                where: { student_id: student.id, academic_year_id: year.id, tenant_id: ctx.tenantId },
                select: { id: true },
            });
            if (already) educationConflict('ALREADY_ENROLLED', 'This student is already enrolled in that year.');

            const section = await tx.educationSection.findFirst({
                where: { id: dto.sectionId, tenant_id: ctx.tenantId, academic_year_id: year.id },
            });
            if (!section) educationNotFound('SECTION_NOT_FOUND', 'Section was not found.');

            const enrolledCount = await tx.educationEnrollment.count({
                where: { section_id: section.id, status: 'ENROLLED' },
            });
            assertSectionNotFull(enrolledCount, section.capacity);

            const takenRolls = (
                await tx.educationEnrollment.findMany({
                    where: { section_id: section.id },
                    select: { roll_no: true },
                })
            ).map((row) => row.roll_no);
            const rollNo = dto.rollNo ?? nextRollNo(takenRolls);
            if (takenRolls.includes(rollNo)) {
                educationConflict('ROLL_TAKEN', 'This roll number is already used in the section.');
            }

            const enrollmentNumber = await issueDocumentNumber(tx, {
                tenantId: ctx.tenantId,
                docType: 'EDUCATION_ENROLLMENT',
                storeId: section.store_id,
            });
            const enrolledOn = dto.enrolledOn ? dateOnly(dto.enrolledOn) : dateOnly(new Date());
            const enrollment = await tx.educationEnrollment.create({
                data: {
                    tenant_id: ctx.tenantId,
                    enrollment_number: enrollmentNumber,
                    student_id: student.id,
                    academic_year_id: year.id,
                    section_id: section.id,
                    roll_no: rollNo,
                    status: 'ENROLLED',
                    enrolled_on: enrolledOn,
                },
            });

            await this.fees.scheduleForEnrollment(
                tx,
                ctx,
                {
                    id: enrollment.id,
                    student_id: student.id,
                    academic_year_id: year.id,
                    enrolled_on: enrollment.enrolled_on,
                    section: { store_id: section.store_id, class_id: section.class_id },
                },
                { guardian_customer_id: student.guardian_customer_id },
                year,
                true,
            );

            return enrollment;
        });
    }

    async promoteOrRepeat(ctx: TenantContext, sourceSectionId: string, dto: PromoteRepeatDto, kind: 'PROMOTED' | 'REPEATED') {
        return this.db.$transaction(async (tx) => {
            const source = await tx.educationSection.findFirst({
                where: { id: sourceSectionId, tenant_id: ctx.tenantId },
            });
            if (!source) educationNotFound('SECTION_NOT_FOUND', 'Section was not found.');
            const year = await tx.academicYear.findFirst({
                where: { id: dto.targetYearId, tenant_id: ctx.tenantId },
            });
            if (!year) educationNotFound('YEAR_NOT_FOUND', 'Academic year was not found.');
            if (year.status === 'CLOSED') {
                educationConflict('YEAR_CLOSED', 'Cannot enroll into a closed academic year.');
            }
            const target = await tx.educationSection.findFirst({
                where: { id: dto.targetSectionId, tenant_id: ctx.tenantId, academic_year_id: year.id },
            });
            if (!target) educationNotFound('SECTION_NOT_FOUND', 'Target section was not found.');

            const created = [];
            for (const studentId of dto.studentIds) {
                const current = await tx.educationEnrollment.findFirst({
                    where: {
                        tenant_id: ctx.tenantId,
                        student_id: studentId,
                        section_id: source.id,
                        status: 'ENROLLED',
                    },
                    include: { student: true },
                });
                if (!current) continue;

                const already = await tx.educationEnrollment.findFirst({
                    where: { student_id: studentId, academic_year_id: year.id, tenant_id: ctx.tenantId },
                    select: { id: true },
                });
                if (already) educationConflict('ALREADY_ENROLLED', 'This student is already enrolled in that year.');

                const enrolledCount = await tx.educationEnrollment.count({
                    where: { section_id: target.id, status: 'ENROLLED' },
                });
                assertSectionNotFull(enrolledCount, target.capacity);

                const takenRolls = (
                    await tx.educationEnrollment.findMany({
                        where: { section_id: target.id },
                        select: { roll_no: true },
                    })
                ).map((row) => row.roll_no);
                const rollNo = nextRollNo(takenRolls);
                const enrollmentNumber = await issueDocumentNumber(tx, {
                    tenantId: ctx.tenantId,
                    docType: 'EDUCATION_ENROLLMENT',
                    storeId: target.store_id,
                });

                await tx.educationEnrollment.update({
                    where: { id: current.id },
                    data: { status: kind },
                });

                const enrollment = await tx.educationEnrollment.create({
                    data: {
                        tenant_id: ctx.tenantId,
                        enrollment_number: enrollmentNumber,
                        student_id: studentId,
                        academic_year_id: year.id,
                        section_id: target.id,
                        roll_no: rollNo,
                        status: 'ENROLLED',
                        enrolled_on: year.starts_on,
                    },
                });
                await this.fees.scheduleForEnrollment(
                    tx,
                    ctx,
                    {
                        id: enrollment.id,
                        student_id: studentId,
                        academic_year_id: year.id,
                        enrolled_on: enrollment.enrolled_on,
                        section: { store_id: target.store_id, class_id: target.class_id },
                    },
                    { guardian_customer_id: current.student.guardian_customer_id },
                    year,
                    true,
                );
                created.push(enrollment);
            }
            return { moved: created.length, enrollments: created };
        });
    }

    async leave(ctx: TenantContext, enrollmentId: string, dto: LeaveEnrollmentDto) {
        return this.db.$transaction(async (tx) => {
            const enrollment = await tx.educationEnrollment.findFirst({
                where: { id: enrollmentId, tenant_id: ctx.tenantId },
            });
            if (!enrollment) educationNotFound('ENROLLMENT_NOT_FOUND', 'Enrollment was not found.');
            await tx.educationEnrollment.update({
                where: { id: enrollment.id },
                data: {
                    status: dto.status,
                    left_on: dto.leftOn ? dateOnly(dto.leftOn) : dateOnly(new Date()),
                },
            });
            await tx.educationStudent.update({
                where: { id: enrollment.student_id },
                data: { status: 'LEFT' },
            });
            await this.fees.voidScheduledForEnrollment(tx, ctx, enrollment.id);
            return tx.educationEnrollment.findFirst({
                where: { id: enrollment.id, tenant_id: ctx.tenantId },
            });
        });
    }

    private async resolveGuardian(tx: any, ctx: TenantContext, dto: AdmitStudentDto, campusStoreId: string): Promise<string> {
        if (dto.guardianCustomerId) {
            const inTenant = await tx.customer.findFirst({
                where: { id: dto.guardianCustomerId, tenant_id: ctx.tenantId, deleted_at: null },
                select: { id: true },
            });
            if (inTenant) return inTenant.id;
            const elsewhere = await tx.customer.findFirst({
                where: { id: dto.guardianCustomerId },
                select: { id: true, tenant_id: true },
            });
            if (elsewhere) educationConflict('GUARDIAN_OTHER_TENANT', 'That customer belongs to another workspace.');
            educationNotFound('GUARDIAN_NOT_FOUND', 'Guardian was not found.');
        }

        const phone = dto.guardian!.phone.trim();
        const known = await tx.customer.findFirst({
            where: { tenant_id: ctx.tenantId, phone, deleted_at: null },
            select: { id: true },
        });
        if (known) return known.id;

        const last = await tx.customer.findFirst({
            where: { tenant_id: ctx.tenantId, customer_code: { startsWith: 'CUST-' } },
            orderBy: { customer_code: 'desc' },
            select: { customer_code: true },
        });
        const match = last?.customer_code?.match(/CUST-(\d+)/);
        const nextNum = match ? parseInt(match[1], 10) + 1 : 1;
        const customerCode = `CUST-${String(nextNum).padStart(5, '0')}`;

        const created = await tx.customer.create({
            data: {
                tenant_id: ctx.tenantId,
                customer_code: customerCode,
                name: dto.guardian!.name.trim(),
                phone,
                address: dto.guardian!.address ?? null,
                store_id: campusStoreId,
                customer_type: 'INDIVIDUAL',
            },
        });
        return created.id;
    }
}
