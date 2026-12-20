import { Test, TestingModule } from '@nestjs/testing';
import { DatabaseService } from '../database/database.service';
import { TenantContext } from '../database/tenant.decorator';
import { SmsService } from '../sms/sms.service';
import { AttendanceService } from './attendance.service';
import * as access from './education-access';

jest.mock('./education-access', () => ({
    loadAssignmentScope: jest.fn().mockResolvedValue({
        scoped: false,
        employeeId: null,
        classTeacherSectionIds: [],
        offeringIds: [],
        sectionIds: [],
    }),
    assertClassTeacher: jest.fn(),
}));

const ctx: TenantContext = {
    tenantId: 'tenant-1',
    storeId: 'store-1',
    userId: 'user-1',
    userRole: 'OWNER',
    timezone: 'Asia/Dhaka',
};

describe('AttendanceService', () => {
    let service: AttendanceService;
    let db: any;
    let sms: { sendSms: jest.Mock };

    beforeEach(async () => {
        jest.clearAllMocks();
        sms = { sendSms: jest.fn().mockResolvedValue({ sent: true }) };
        db = {
            educationSection: { findFirst: jest.fn().mockResolvedValue({ id: 'sec-1', tenant_id: 'tenant-1' }) },
            educationEnrollment: {
                findMany: jest.fn().mockResolvedValue([
                    {
                        id: 'enr-1',
                        student: { name: 'Arafat', guardian: { phone: '0171' } },
                    },
                ]),
            },
            educationAttendance: {
                findMany: jest.fn().mockResolvedValue([]),
                create: jest.fn(async ({ data }: any) => ({ id: 'att-1', absent_sms_sent_at: null, ...data })),
                update: jest.fn(async ({ data }: any) => ({ id: 'att-1', ...data })),
            },
        };
        const module: TestingModule = await Test.createTestingModule({
            providers: [
                AttendanceService,
                { provide: DatabaseService, useValue: db },
                { provide: SmsService, useValue: sms },
            ],
        }).compile();
        service = module.get(AttendanceService);
    });

    it('sends absent SMS once per enrollment+date', async () => {
        await service.saveRegister(ctx, {
            sectionId: 'sec-1',
            date: '2026-12-20',
            rows: [{ enrollmentId: 'enr-1', status: 'ABSENT' }],
        });
        expect(sms.sendSms).toHaveBeenCalledTimes(1);
        expect(db.educationAttendance.update).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ absent_sms_sent_at: expect.any(Date) }),
        }));

        db.educationAttendance.findMany.mockResolvedValue([
            { id: 'att-1', enrollment_id: 'enr-1', status: 'ABSENT', absent_sms_sent_at: new Date() },
        ]);
        db.educationAttendance.update.mockClear();
        sms.sendSms.mockClear();
        await service.saveRegister(ctx, {
            sectionId: 'sec-1',
            date: '2026-12-20',
            rows: [{ enrollmentId: 'enr-1', status: 'ABSENT' }],
        });
        expect(sms.sendSms).not.toHaveBeenCalled();
    });

    it('looks up the section with tenant_id', async () => {
        await service.getRegister(ctx, 'sec-1', '2026-12-20');
        expect(db.educationSection.findFirst).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: 'sec-1', tenant_id: 'tenant-1' },
        }));
        expect(access.assertClassTeacher).toHaveBeenCalled();
    });
});
