import { StorePermission } from '@erp71/shared-types';
import { TenantContext } from '../database/tenant.decorator';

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
