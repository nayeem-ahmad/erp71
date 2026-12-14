import { StorePermission } from '@erp71/shared-types';
import { TenantContext } from '../database/tenant.decorator';
import { serviceForbidden } from './service-errors';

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

export async function isServiceTechOnly(db: any, ctx: TenantContext): Promise<boolean> {
    if (ctx.userRole === 'OWNER') return false;
    const canAssign = await hasPermissionAtStore(db, ctx, ctx.storeId, StorePermission.ASSIGN_SERVICE_JOB);
    if (canAssign) return false;
    return hasPermissionAtStore(db, ctx, ctx.storeId, StorePermission.SERVICE_TECH);
}

export async function assertOwnJobIfTechOnly(
    db: any,
    ctx: TenantContext,
    wo: { store_id: string; technician_employee_id?: string | null },
): Promise<void> {
    if (ctx.userRole === 'OWNER') return;
    const canAssign = await hasPermissionAtStore(
        db,
        ctx,
        wo.store_id,
        'ASSIGN_SERVICE_JOB' as StorePermission,
    );
    if (canAssign) return;
    const isTech = await hasPermissionAtStore(
        db,
        ctx,
        wo.store_id,
        'SERVICE_TECH' as StorePermission,
    );
    if (isTech && wo.technician_employee_id !== ctx.employeeId) {
        serviceForbidden('WO_NOT_ASSIGNED', 'This job is assigned to another technician.');
    }
}
