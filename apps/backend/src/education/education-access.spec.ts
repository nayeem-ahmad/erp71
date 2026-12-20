import { HttpException } from '@nestjs/common';
import { TenantContext } from '../database/tenant.decorator';
import {
    assertOfficeWrite,
    isAssignmentScoped,
    loadAssignmentScope,
} from './education-access';

function codeOf(err: unknown): string | undefined {
    const res = (err as HttpException).getResponse?.();
    if (res && typeof res === 'object' && 'code' in res) return (res as { code: string }).code;
    return undefined;
}

const TENANT = 'tenant-1';
const teacherCtx: TenantContext = {
    tenantId: TENANT,
    storeId: 'store-1',
    userId: 'user-teacher',
    userRole: 'CASHIER',
    timezone: 'Asia/Dhaka',
    employeeId: 'emp-t',
};
const officeCtx: TenantContext = { ...teacherCtx, userId: 'user-office', userRole: 'MANAGER' };
const ownerCtx: TenantContext = { ...teacherCtx, userId: 'user-owner', userRole: 'OWNER' };

describe('education-access', () => {
    let db: any;

    beforeEach(() => {
        db = {
            userStorePermission: {
                findFirst: jest.fn().mockImplementation(async ({ where }: any) => {
                    if (where.user_id === 'user-office' && where.permission === 'MANAGE_STUDENTS') {
                        return { id: 'g' };
                    }
                    if (where.user_id === 'user-teacher' && where.permission === 'EDUCATION_TEACHER') {
                        return { id: 't' };
                    }
                    return null;
                }),
            },
            employee: {
                findFirst: jest.fn().mockResolvedValue({ id: 'emp-t' }),
            },
            educationSection: {
                findMany: jest.fn().mockResolvedValue([{ id: 'sec-7b' }]),
            },
            educationOffering: {
                findMany: jest.fn().mockResolvedValue([{ id: 'off-math', section_id: 'sec-8a' }]),
            },
        };
    });

    it('treats OWNER and MANAGE_STUDENTS as unscoped', async () => {
        expect(await isAssignmentScoped(db, ownerCtx)).toBe(false);
        expect(await isAssignmentScoped(db, officeCtx)).toBe(false);
    });

    it('assignment-scopes a teacher without MANAGE_STUDENTS', async () => {
        expect(await isAssignmentScoped(db, teacherCtx)).toBe(true);
        const scope = await loadAssignmentScope(db, teacherCtx);
        expect(scope.scoped).toBe(true);
        expect(scope.classTeacherSectionIds).toEqual(['sec-7b']);
        expect(scope.offeringIds).toEqual(['off-math']);
        expect(scope.sectionIds.sort()).toEqual(['sec-7b', 'sec-8a']);
        expect(db.employee.findFirst).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({ tenant_id: TENANT, user_id: 'user-teacher' }),
        }));
    });

    it('refuses teacher collect / waive / publish / setup / issue', () => {
        const scoped = {
            scoped: true,
            employeeId: 'emp-t',
            classTeacherSectionIds: ['sec-7b'],
            offeringIds: [],
            sectionIds: ['sec-7b'],
        };
        for (const action of ['collect education fees', 'waive education fees', 'publish exam results', 'change education settings', 'issue education fees']) {
            try {
                assertOfficeWrite(scoped, action);
                throw new Error('expected forbid');
            } catch (err) {
                expect(codeOf(err)).toBe('EDUCATION_OFFICE_ONLY');
            }
        }
        expect(() => assertOfficeWrite({ ...scoped, scoped: false }, 'collect')).not.toThrow();
    });
});
