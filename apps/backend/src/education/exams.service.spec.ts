import { HttpException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { ExamsService } from './exams.service';
import * as access from './education-access';

jest.mock('./education-access', () => ({
    loadAssignmentScope: jest.fn(),
    assertOfficeWrite: jest.fn(),
    assertSubjectTeacherOrOffice: jest.fn(),
}));

function codeOf(err: unknown): string | undefined {
    const res = (err as HttpException).getResponse?.();
    if (res && typeof res === 'object' && 'code' in res) return (res as { code: string }).code;
    return undefined;
}

const TENANT = 'tenant-1';
const officeCtx: TenantContext = {
    tenantId: TENANT,
    storeId: 'store-1',
    userId: 'user-office',
    userRole: 'MANAGER',
    timezone: 'Asia/Dhaka',
};
const teacherCtx: TenantContext = { ...officeCtx, userId: 'user-teacher', userRole: 'CASHIER' };

const officeScope = {
    scoped: false,
    employeeId: null,
    classTeacherSectionIds: [],
    offeringIds: [],
    sectionIds: [],
};
const teacherScope = {
    scoped: true,
    employeeId: 'emp-t',
    classTeacherSectionIds: [],
    offeringIds: ['off-1'],
    sectionIds: ['sec-1'],
};

describe('ExamsService', () => {
    let service: ExamsService;
    let db: any;

    function column(overrides: Record<string, unknown> = {}) {
        return {
            id: 'col-1',
            offering_id: 'off-1',
            component_id: 'comp-1',
            term_id: 'term-1',
            max_marks: 100,
            term: {
                id: 'term-1',
                status: 'OPEN',
                marks_due_at: new Date('2026-12-20T10:00:00.000Z'),
                tenant_id: TENANT,
            },
            component: {
                id: 'comp-1',
                marks_due_at: null,
                attempt_count: 1,
                count_best: 1,
                source: 'MARKS',
            },
            offering: { id: 'off-1' },
            marks: [],
            ...overrides,
        };
    }

    beforeEach(async () => {
        jest.clearAllMocks();
        (access.loadAssignmentScope as jest.Mock).mockResolvedValue(officeScope);
        db = {
            $transaction: jest.fn(async (fn: any) => fn(db)),
            educationExamTerm: {
                findFirst: jest.fn(),
                findMany: jest.fn(),
                create: jest.fn(),
                update: jest.fn(async ({ data }: any) => ({ id: 'term-1', ...data })),
            },
            educationExamColumn: {
                findFirst: jest.fn(),
                findMany: jest.fn().mockResolvedValue([]),
                create: jest.fn(),
            },
            educationExamMark: {
                findFirst: jest.fn().mockResolvedValue(null),
                create: jest.fn(async ({ data }: any) => ({ id: 'mk-1', ...data })),
                update: jest.fn(),
            },
            educationOfferingAttemptRule: {
                findFirst: jest.fn().mockResolvedValue(null),
                findMany: jest.fn().mockResolvedValue([]),
                create: jest.fn(),
                update: jest.fn(),
            },
            educationOffering: { findMany: jest.fn().mockResolvedValue([]) },
            educationEnrollment: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn() },
            educationAttendance: { findMany: jest.fn().mockResolvedValue([]) },
            educationPublishedAttendance: {
                findFirst: jest.fn(),
                upsert: jest.fn(),
            },
            educationResultComponent: { deleteMany: jest.fn(), createMany: jest.fn(), update: jest.fn() },
        };
        const module: TestingModule = await Test.createTestingModule({
            providers: [ExamsService, { provide: DatabaseService, useValue: db }],
        }).compile();
        service = module.get(ExamsService);
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    it('refuses teacher PUT after marks_due_at and still allows office', async () => {
        db.educationExamColumn.findFirst.mockResolvedValue(column());
        (access.loadAssignmentScope as jest.Mock).mockResolvedValue(teacherScope);
        const dto = {
            columnId: 'col-1',
            rows: [{ enrollmentId: 'enr-1', marks: 80 }],
        };
        jest.useFakeTimers().setSystemTime(new Date('2026-12-21T00:00:00.000Z'));
        try {
            await service.putMarks(teacherCtx, dto);
        } catch (err) {
            expect(codeOf(err)).toBe('MARKS_DEADLINE');
        }

        (access.loadAssignmentScope as jest.Mock).mockResolvedValue(officeScope);
        await service.putMarks(officeCtx, dto);
        expect(db.educationExamMark.create).toHaveBeenCalled();
        jest.useRealTimers();
    });

    it('lets a component deadline win and does not lock when due is missing', async () => {
        db.educationExamColumn.findFirst.mockResolvedValue(column({
            term: { id: 'term-1', status: 'OPEN', marks_due_at: new Date('2026-12-20T10:00:00.000Z') },
            component: {
                id: 'comp-1',
                marks_due_at: new Date('2026-12-18T10:00:00.000Z'),
                attempt_count: 1,
                count_best: 1,
            },
        }));
        (access.loadAssignmentScope as jest.Mock).mockResolvedValue(teacherScope);
        jest.useFakeTimers().setSystemTime(new Date('2026-12-19T00:00:00.000Z'));
        try {
            await service.putMarks(teacherCtx, { columnId: 'col-1', rows: [{ enrollmentId: 'enr-1', marks: 10 }] });
        } catch (err) {
            expect(codeOf(err)).toBe('MARKS_DEADLINE');
        }

        db.educationExamColumn.findFirst.mockResolvedValue(column({
            term: { id: 'term-1', status: 'OPEN', marks_due_at: null },
            component: { id: 'comp-1', marks_due_at: null, attempt_count: 1, count_best: 1 },
        }));
        await service.putMarks(teacherCtx, { columnId: 'col-1', rows: [{ enrollmentId: 'enr-1', marks: 10 }] });
        expect(db.educationExamMark.create).toHaveBeenCalled();
        jest.useRealTimers();
    });

    it('refuses decreasing attempts when higher attempt_no has marks', async () => {
        db.educationExamColumn.findFirst.mockResolvedValue(column({
            marks: [{ attempt_no: 5 }],
            term: { id: 'term-1', status: 'OPEN', marks_due_at: null },
            component: { id: 'comp-1', marks_due_at: null, attempt_count: 5, count_best: 3 },
        }));
        try {
            await service.patchAttempts(officeCtx, 'col-1', { attemptCount: 3, countBest: 2 });
        } catch (err) {
            expect(codeOf(err)).toBe('ATTEMPTS_IN_USE');
        }
    });

    it('open refuses weights not 100 and locks components after OPEN', async () => {
        db.educationExamTerm.findFirst.mockResolvedValue({
            id: 'term-1',
            status: 'DRAFT',
            result_mode: 'MARKS',
            components: [{ weight_percent: 40, source: 'MARKS', max_marks: 100 }],
        });
        try {
            await service.openTerm(officeCtx, 'term-1');
        } catch (err) {
            expect(codeOf(err)).toBe('WEIGHTS_NOT_100');
        }

        db.educationExamTerm.findFirst.mockResolvedValue({
            id: 'term-1',
            status: 'OPEN',
            result_mode: 'MARKS',
            components: [{ id: 'c1', weight_percent: 100, source: 'MARKS', max_marks: 100 }],
        });
        try {
            await service.updateTerm(officeCtx, 'term-1', {
                components: [{ id: 'c1', name: 'Exam', source: 'MARKS', weightPercent: 80 }],
            });
        } catch (err) {
            expect(codeOf(err)).toBe('COMPONENT_LOCKED');
        }
    });

    it('publishes frozen attendance that later register edits do not change', async () => {
        db.educationExamTerm.findFirst.mockResolvedValue({
            id: 'term-1',
            status: 'OPEN',
            academic_year_id: 'year-1',
            class_ids: [],
            starts_on: new Date('2026-01-01'),
            ends_on: new Date('2026-01-31'),
            components: [],
        });
        db.educationOffering.findMany.mockResolvedValue([{ section_id: 'sec-1' }]);
        db.educationEnrollment.findMany.mockResolvedValue([{ id: 'enr-1', section_id: 'sec-1' }]);
        db.educationAttendance.findMany.mockResolvedValue([
            { enrollment_id: 'enr-1', date: new Date('2026-01-02'), status: 'PRESENT' },
        ]);
        await service.publishTerm(officeCtx, 'term-1');
        expect(db.educationPublishedAttendance.upsert).toHaveBeenCalled();
        expect(db.educationExamTerm.update).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ status: 'PUBLISHED' }),
        }));
    });

    it('omits letter on a MARKS-mode report card', async () => {
        db.educationEnrollment.findFirst.mockResolvedValue({
            id: 'enr-1',
            section_id: 'sec-1',
            student: { guardian: {} },
            section: { class: {}, academicYear: {} },
        });
        db.educationExamTerm.findFirst.mockResolvedValue({
            id: 'term-1',
            status: 'OPEN',
            result_mode: 'MARKS',
            starts_on: new Date('2026-01-01'),
            ends_on: new Date('2026-01-31'),
            components: [{ id: 'c1', source: 'MARKS', weight_percent: 100, max_marks: 100, attempt_count: 1, count_best: 1, name: 'Exam' }],
            gradeScale: { bands: [{ min_percent: 80, max_percent: 100, letter: 'A+', gpa: 5 }] },
        });
        db.educationPublishedAttendance.findFirst.mockResolvedValue(null);
        db.educationOffering.findMany.mockResolvedValue([{ id: 'off-1', subject: { name: 'Math' }, section_id: 'sec-1' }]);
        db.educationExamColumn.findMany.mockResolvedValue([{
            offering_id: 'off-1',
            component_id: 'c1',
            max_marks: 100,
            marks: [{ enrollment_id: 'enr-1', attempt_no: 1, marks: 90, is_absent: false }],
        }]);
        db.educationOfferingAttemptRule.findMany.mockResolvedValue([]);
        db.educationAttendance.findMany.mockResolvedValue([]);
        db.educationEnrollment.findMany.mockResolvedValue([{ id: 'enr-1' }]);

        const card = await service.reportCard(officeCtx, 'enr-1', 'term-1');
        expect(card.subjects[0].letter).toBeNull();
        expect(card.gradeScale).toBeNull();
        expect(card.subjects[0].subjectPct).toBe(90);
    });

    it('returns frozen attendance on a published card even if the register changed', async () => {
        db.educationEnrollment.findFirst.mockResolvedValue({
            id: 'enr-1',
            section_id: 'sec-1',
            student: { guardian: {} },
            section: { class: {}, academicYear: {} },
        });
        db.educationExamTerm.findFirst.mockResolvedValue({
            id: 'term-1',
            status: 'PUBLISHED',
            result_mode: 'BOTH',
            starts_on: new Date('2026-01-01'),
            ends_on: new Date('2026-01-31'),
            components: [{ id: 'c1', source: 'ATTENDANCE', weight_percent: 100, name: 'Att' }],
            gradeScale: { bands: [{ min_percent: 0, max_percent: 100, letter: 'P', gpa: null }] },
        });
        db.educationPublishedAttendance.findFirst.mockResolvedValue({ percent: 92 });
        db.educationOffering.findMany.mockResolvedValue([{ id: 'off-1', subject: { name: 'Math' } }]);
        db.educationExamColumn.findMany.mockResolvedValue([]);
        db.educationOfferingAttemptRule.findMany.mockResolvedValue([]);

        const card = await service.reportCard(officeCtx, 'enr-1', 'term-1');
        expect(card.attendancePercent).toBe(92);
        expect(card.subjects[0].components[0].pct).toBe(92);
        expect(db.educationAttendance.findMany).not.toHaveBeenCalled();
    });

    it('scopes term lookup with tenant_id', async () => {
        db.educationExamTerm.findFirst.mockResolvedValue(null);
        try {
            await service.openTerm(officeCtx, 'missing');
        } catch (err) {
            expect(codeOf(err)).toBe('TERM_NOT_FOUND');
        }
        expect(db.educationExamTerm.findFirst).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({ id: 'missing', tenant_id: TENANT }),
        }));
    });
});
