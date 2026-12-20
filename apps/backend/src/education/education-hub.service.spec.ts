import { EducationHubService } from './education-hub.service';
import { TenantContext } from '../database/tenant.decorator';

jest.mock('./education-access', () => ({
    loadAssignmentScope: jest.fn().mockResolvedValue({
        scoped: false,
        employeeId: null,
        classTeacherSectionIds: [],
        offeringIds: [],
        sectionIds: [],
    }),
}));

const ctx: TenantContext = {
    tenantId: 'tenant-1',
    storeId: 'store-1',
    userId: 'user-1',
    userRole: 'OWNER',
    timezone: 'Asia/Dhaka',
};

describe('EducationHubService', () => {
    it('returns the hub keys the Education home page reads', async () => {
        const db: any = {
            academicYear: {
                findFirst: jest.fn().mockResolvedValue({ id: 'y1', name: '2026' }),
            },
            educationEnrollment: { count: jest.fn().mockResolvedValue(12) },
            educationFeeCharge: { count: jest.fn().mockResolvedValue(3) },
            educationAttendance: { count: jest.fn().mockResolvedValue(1) },
            educationExamTerm: {
                findFirst: jest.fn().mockResolvedValue({ id: 't1', name: '1st Term' }),
            },
        };
        const service = new EducationHubService(db);
        await expect(service.summary(ctx)).resolves.toEqual({
            studentsThisYear: 12,
            feesDue: 3,
            absencesToday: 1,
            openExamTerm: { id: 't1', name: '1st Term' },
            currentYear: { id: 'y1', name: '2026' },
        });
    });
});
