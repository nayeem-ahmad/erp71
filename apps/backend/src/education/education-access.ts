import { StorePermission } from '@erp71/shared-types';
import { TenantContext } from '../database/tenant.decorator';
import { educationForbidden } from './education-errors';

export type EducationAssignmentScope = {
    scoped: boolean;
    employeeId: string | null;
    classTeacherSectionIds: string[];
    offeringIds: string[];
    sectionIds: string[];
};

export async function hasPermissionAtStore(
    db: any,
    ctx: TenantContext,
    storeId: string | undefined,
    permission: StorePermission,
): Promise<boolean> {
    if (ctx.userRole === 'OWNER') return true;
    if (!storeId) return false;
    const grant = await db.userStorePermission.findFirst({
        where: {
            user_id: ctx.userId,
            store_id: storeId,
            tenant_id: ctx.tenantId,
            permission: permission as any,
        },
        select: { id: true },
    });
    return Boolean(grant);
}

export async function isAssignmentScoped(db: any, ctx: TenantContext): Promise<boolean> {
    if (ctx.userRole === 'OWNER') return false;
    const manage = await hasPermissionAtStore(db, ctx, ctx.storeId, 'MANAGE_STUDENTS' as StorePermission);
    if (manage) return false;
    return hasPermissionAtStore(db, ctx, ctx.storeId, 'EDUCATION_TEACHER' as StorePermission);
}

export async function loadAssignmentScope(db: any, ctx: TenantContext): Promise<EducationAssignmentScope> {
    const scoped = await isAssignmentScoped(db, ctx);
    if (!scoped) {
        return {
            scoped: false,
            employeeId: null,
            classTeacherSectionIds: [],
            offeringIds: [],
            sectionIds: [],
        };
    }

    const employee = await db.employee.findFirst({
        where: { tenant_id: ctx.tenantId, user_id: ctx.userId, deleted_at: null },
        select: { id: true },
    });
    if (!employee) {
        return {
            scoped: true,
            employeeId: null,
            classTeacherSectionIds: [],
            offeringIds: [],
            sectionIds: [],
        };
    }

    const [sections, offerings] = await Promise.all([
        db.educationSection.findMany({
            where: { tenant_id: ctx.tenantId, class_teacher_employee_id: employee.id },
            select: { id: true },
        }),
        db.educationOffering.findMany({
            where: { tenant_id: ctx.tenantId, teacher_employee_id: employee.id },
            select: { id: true, section_id: true },
        }),
    ]);

    const classTeacherSectionIds = sections.map((row: { id: string }) => row.id);
    const offeringIds = offerings.map((row: { id: string }) => row.id);
    const sectionIds = [...new Set([
        ...classTeacherSectionIds,
        ...offerings.map((row: { section_id: string }) => row.section_id),
    ])];

    return {
        scoped: true,
        employeeId: employee.id,
        classTeacherSectionIds,
        offeringIds,
        sectionIds,
    };
}

export function assertOfficeWrite(scope: EducationAssignmentScope, action = 'this action'): void {
    if (scope.scoped) {
        educationForbidden('EDUCATION_OFFICE_ONLY', `Teachers cannot ${action}.`);
    }
}

export function assertClassTeacher(scope: EducationAssignmentScope, sectionId: string): void {
    if (!scope.scoped) return;
    if (!scope.classTeacherSectionIds.includes(sectionId)) {
        educationForbidden('NOT_CLASS_TEACHER', 'Only the class teacher or office can mark this register.');
    }
}

export function assertSubjectTeacherOrOffice(scope: EducationAssignmentScope, offeringId: string): void {
    if (!scope.scoped) return;
    if (!scope.offeringIds.includes(offeringId)) {
        educationForbidden('NOT_SUBJECT_TEACHER', 'Only the subject teacher or office can enter these marks.');
    }
}

export function assertSectionVisible(scope: EducationAssignmentScope, sectionId: string): void {
    if (!scope.scoped) return;
    if (!scope.sectionIds.includes(sectionId)) {
        educationForbidden('NOT_ASSIGNED', 'This section is not assigned to you.');
    }
}
