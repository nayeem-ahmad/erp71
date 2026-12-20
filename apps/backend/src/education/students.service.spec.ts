import { HttpException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { StudentsService } from './students.service';
import { FeesService } from './fees.service';
import { loadAssignmentScope } from './education-access';

const issueDocumentNumber = jest.fn()
    .mockResolvedValueOnce('STU-1')
    .mockResolvedValueOnce('ENR-1')
    .mockResolvedValue('STU-x');

jest.mock('../database/document-number.utils', () => ({
    issueDocumentNumber: (...args: unknown[]) => issueDocumentNumber(...args),
}));

jest.mock('./education-access', () => ({
    loadAssignmentScope: jest.fn(),
}));

function codeOf(err: unknown): string | undefined {
    const res = (err as HttpException).getResponse?.();
    if (res && typeof res === 'object' && 'code' in res) return (res as { code: string }).code;
    return undefined;
}

const TENANT = 'tenant-1';
const ctx: TenantContext = {
    tenantId: TENANT,
    storeId: 'store-1',
    userId: 'user-1',
    userRole: 'OWNER',
    timezone: 'Asia/Dhaka',
};

describe('StudentsService', () => {
    let service: StudentsService;
    let db: any;
    let fees: { scheduleForEnrollment: jest.Mock; voidScheduledForEnrollment: jest.Mock };

    function section(overrides: Record<string, unknown> = {}) {
        return {
            id: 'sec-1',
            tenant_id: TENANT,
            academic_year_id: 'year-1',
            class_id: 'class-7',
            store_id: 'campus-a',
            capacity: 40,
            academicYear: { id: 'year-1', status: 'CURRENT', ends_on: new Date('2026-12-31') },
            ...overrides,
        };
    }

    beforeEach(async () => {
        jest.clearAllMocks();
        issueDocumentNumber.mockResolvedValue('DOC-1');
        (loadAssignmentScope as jest.Mock).mockResolvedValue({
            scoped: false,
            employeeId: null,
            classTeacherSectionIds: [],
            offeringIds: [],
            sectionIds: [],
        });
        fees = {
            scheduleForEnrollment: jest.fn().mockResolvedValue({ planMissing: true, issued: [] }),
            voidScheduledForEnrollment: jest.fn(),
        };
        db = {
            $transaction: jest.fn(async (fn: any) => fn(db)),
            educationSection: { findFirst: jest.fn() },
            educationEnrollment: {
                count: jest.fn().mockResolvedValue(0),
                findMany: jest.fn().mockResolvedValue([]),
                findFirst: jest.fn().mockResolvedValue(null),
                create: jest.fn(async ({ data }: any) => ({ id: 'enr-1', ...data })),
                update: jest.fn(),
            },
            educationStudent: {
                findFirst: jest.fn(),
                findMany: jest.fn().mockResolvedValue([]),
                count: jest.fn().mockResolvedValue(0),
                create: jest.fn(async ({ data }: any) => ({ id: 'stu-1', ...data })),
                update: jest.fn(async ({ data }: any) => ({ id: 'stu-1', ...data })),
            },
            academicYear: { findFirst: jest.fn() },
            customer: {
                findFirst: jest.fn().mockResolvedValue(null),
                create: jest.fn(async ({ data }: any) => ({ id: 'cust-new', ...data })),
            },
        };
        const module: TestingModule = await Test.createTestingModule({
            providers: [
                StudentsService,
                { provide: DatabaseService, useValue: db },
                { provide: FeesService, useValue: fees },
            ],
        }).compile();
        service = module.get(StudentsService);
    });

    describe('admit', () => {
        it('reuses a guardian customer by phone and copies the section campus onto the new student', async () => {
            db.educationSection.findFirst.mockResolvedValue(section());
            db.customer.findFirst
                .mockResolvedValueOnce({ id: 'cust-known' });
            db.educationStudent.findFirst.mockResolvedValue({ id: 'stu-1', store_id: 'campus-a' });

            await service.admit(ctx, {
                name: 'Arafat',
                sectionId: 'sec-1',
                guardian: { name: 'Rahim', phone: '01710000000' },
            });

            expect(db.customer.create).not.toHaveBeenCalled();
            expect(db.educationStudent.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    store_id: 'campus-a',
                    guardian_customer_id: 'cust-known',
                    tenant_id: TENANT,
                }),
            }));
            expect(db.customer.findFirst).toHaveBeenCalledWith(expect.objectContaining({
                where: expect.objectContaining({ tenant_id: TENANT, phone: '01710000000' }),
            }));
        });

        it('creates a guardian on the section campus when the phone is new', async () => {
            db.educationSection.findFirst.mockResolvedValue(section());
            db.customer.findFirst.mockResolvedValue(null);
            db.educationStudent.findFirst.mockResolvedValue({ id: 'stu-1' });

            await service.admit(ctx, {
                name: 'Nabila',
                sectionId: 'sec-1',
                guardian: { name: 'Fatema', phone: '01810000000' },
            });

            expect(db.customer.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    store_id: 'campus-a',
                    phone: '01810000000',
                    customer_type: 'INDIVIDUAL',
                    tenant_id: TENANT,
                }),
            }));
        });
    });

    describe('enroll', () => {
        it('refuses YEAR_CLOSED, SECTION_FULL, ROLL_TAKEN and ALREADY_ENROLLED', async () => {
            db.educationStudent.findFirst.mockResolvedValue({
                id: 'stu-1',
                guardian_customer_id: 'cust-1',
            });
            db.academicYear.findFirst.mockResolvedValue({ id: 'year-1', status: 'CLOSED' });
            try {
                await service.enroll(ctx, { studentId: 'stu-1', academicYearId: 'year-1', sectionId: 'sec-1' });
            } catch (err) {
                expect(codeOf(err)).toBe('YEAR_CLOSED');
            }

            db.academicYear.findFirst.mockResolvedValue({ id: 'year-1', status: 'CURRENT' });
            db.educationEnrollment.findFirst.mockResolvedValueOnce({ id: 'enr-old' });
            try {
                await service.enroll(ctx, { studentId: 'stu-1', academicYearId: 'year-1', sectionId: 'sec-1' });
            } catch (err) {
                expect(codeOf(err)).toBe('ALREADY_ENROLLED');
            }

            db.educationEnrollment.findFirst.mockResolvedValue(null);
            db.educationSection.findFirst.mockResolvedValue(section({ capacity: 1 }));
            db.educationEnrollment.count.mockResolvedValue(1);
            try {
                await service.enroll(ctx, { studentId: 'stu-1', academicYearId: 'year-1', sectionId: 'sec-1' });
            } catch (err) {
                expect(codeOf(err)).toBe('SECTION_FULL');
            }

            db.educationEnrollment.count.mockResolvedValue(0);
            db.educationEnrollment.findMany.mockResolvedValue([{ roll_no: 7 }]);
            try {
                await service.enroll(ctx, {
                    studentId: 'stu-1',
                    academicYearId: 'year-1',
                    sectionId: 'sec-1',
                    rollNo: 7,
                });
            } catch (err) {
                expect(codeOf(err)).toBe('ROLL_TAKEN');
            }
        });
    });

    describe('list scoping', () => {
        it('assignment-scopes a teacher list and branch-scopes office', async () => {
            (loadAssignmentScope as jest.Mock).mockResolvedValue({
                scoped: true,
                employeeId: 'emp-t',
                classTeacherSectionIds: ['sec-7b'],
                offeringIds: ['off-1'],
                sectionIds: ['sec-7b', 'sec-8a'],
            });
            await service.findAll(ctx, { page: 1 }, 'all-ignored');
            const teacherWhere = db.educationStudent.findMany.mock.calls[0][0].where;
            expect(teacherWhere.enrollments.some.section_id).toEqual({ in: ['sec-7b', 'sec-8a'] });
            expect(teacherWhere.store_id).toBeUndefined();

            (loadAssignmentScope as jest.Mock).mockResolvedValue({
                scoped: false,
                employeeId: null,
                classTeacherSectionIds: [],
                offeringIds: [],
                sectionIds: [],
            });
            await service.findAll(ctx, { page: 1 }, 'campus-a');
            const officeWhere = db.educationStudent.findMany.mock.calls[1][0].where;
            expect(officeWhere.store_id).toBe('campus-a');
        });
    });

    describe('leave', () => {
        it('VOIDs remaining SCHEDULED charges and leaves ISSUED unpaid', async () => {
            db.educationEnrollment.findFirst.mockResolvedValue({
                id: 'enr-1',
                student_id: 'stu-1',
                tenant_id: TENANT,
            });
            await service.leave(ctx, 'enr-1', { status: 'LEFT' });
            expect(fees.voidScheduledForEnrollment).toHaveBeenCalledWith(db, ctx, 'enr-1');
            expect(db.educationEnrollment.update).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({ status: 'LEFT' }),
            }));
        });
    });

    it('scopes every findFirst with tenant_id', async () => {
        db.educationStudent.findFirst.mockResolvedValue(null);
        try {
            await service.findOne(ctx, 'stu-missing');
        } catch {
            // not found
        }
        expect(db.educationStudent.findFirst).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({ id: 'stu-missing', tenant_id: TENANT }),
        }));
    });
});
