import { HttpException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { ScheduleService } from './schedule.service';

jest.mock('./education-access', () => ({
    loadAssignmentScope: jest.fn().mockResolvedValue({
        scoped: false,
        employeeId: null,
        classTeacherSectionIds: [],
        offeringIds: [],
        sectionIds: [],
    }),
    assertOfficeWrite: jest.fn(),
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

describe('ScheduleService', () => {
    let service: ScheduleService;
    let db: any;
    let tx: any;

    beforeEach(async () => {
        tx = {
            educationSection: {
                findFirst: jest.fn().mockResolvedValue({
                    id: 'sec-1',
                    tenant_id: TENANT,
                    academic_year_id: 'year-1',
                    academicYear: { weekdays: ['SUN', 'MON', 'TUE', 'WED', 'THU'] },
                }),
            },
            educationPeriod: {
                findFirst: jest.fn().mockResolvedValue({
                    id: 'p-1',
                    is_break: false,
                    academic_year_id: 'year-1',
                }),
            },
            educationOffering: {
                findFirst: jest.fn().mockResolvedValue({
                    id: 'off-1',
                    teacher_employee_id: 'emp-math',
                    section_id: 'sec-1',
                }),
            },
            educationTimetableSlot: {
                findFirst: jest.fn().mockResolvedValue(null),
                create: jest.fn(async ({ data }: any) => ({ id: 'slot-1', ...data })),
                update: jest.fn(),
            },
        };
        db = {
            $transaction: jest.fn(async (fn: any) => fn(tx)),
            educationTimetableSlot: tx.educationTimetableSlot,
        };
        const module: TestingModule = await Test.createTestingModule({
            providers: [ScheduleService, { provide: DatabaseService, useValue: db }],
        }).compile();
        service = module.get(ScheduleService);
    });

    const dto = {
        sectionId: 'sec-1',
        weekday: 'SUN',
        periodId: 'p-1',
        offeringId: 'off-1',
        room: 'Lab 2',
    };

    it('refuses a teacher clash in the same weekday and period this year', async () => {
        tx.educationTimetableSlot.findFirst
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce({ id: 'other', section_id: 'sec-9' });
        await expect(service.upsertSlot(ctx, dto)).rejects.toBeDefined();
        try {
            tx.educationTimetableSlot.findFirst
                .mockResolvedValueOnce(null)
                .mockResolvedValueOnce({ id: 'other', section_id: 'sec-9' });
            await service.upsertSlot(ctx, dto);
        } catch (err) {
            expect(codeOf(err)).toBe('TEACHER_CLASH');
        }
    });

    it('refuses a non-empty room clash', async () => {
        tx.educationTimetableSlot.findFirst
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce({ id: 'room-taken', section_id: 'sec-2' });
        try {
            await service.upsertSlot(ctx, dto);
        } catch (err) {
            expect(codeOf(err)).toBe('ROOM_CLASH');
        }
    });

    it('refuses an offering on a break period', async () => {
        tx.educationPeriod.findFirst.mockResolvedValue({ id: 'p-tiffin', is_break: true });
        try {
            await service.upsertSlot(ctx, dto);
        } catch (err) {
            expect(codeOf(err)).toBe('PERIOD_IS_BREAK');
        }
        expect(tx.educationTimetableSlot.create).not.toHaveBeenCalled();
    });

    it('skips teacher clash when the offering has no teacher', async () => {
        tx.educationOffering.findFirst.mockResolvedValue({
            id: 'off-1',
            teacher_employee_id: null,
            section_id: 'sec-1',
        });
        tx.educationTimetableSlot.findFirst.mockResolvedValue(null);
        await service.upsertSlot(ctx, { ...dto, room: '' });
        expect(tx.educationTimetableSlot.create).toHaveBeenCalled();
    });
});
