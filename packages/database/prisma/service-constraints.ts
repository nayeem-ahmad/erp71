/**
 * Partial uniques Service Operations cannot express in Prisma.
 *
 * Production applies schema with `prisma db push --accept-data-loss`, which
 * drops indexes the schema does not describe. `db-prepare.sh` runs these
 * statements after every push.
 */

export const SERVICE_CONSTRAINT_SQL = [
    `CREATE UNIQUE INDEX IF NOT EXISTS "service_bills_one_active_per_wo" ON "service_bills" ("tenant_id", "work_order_id") WHERE status <> 'VOID'`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "warehouses_technician_bag_employee" ON "warehouses" ("tenant_id", "employee_id") WHERE location_kind = 'TECHNICIAN_BAG' AND employee_id IS NOT NULL`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "service_work_orders_one_open_per_object" ON "service_work_orders" ("tenant_id", "customer_object_id") WHERE status IN ('OPEN','ASSIGNED','IN_PROGRESS')`,
];

/** Installs the three statements. Returns the first error message, or null. */
export async function installServiceConstraints(
    execute: (sql: string) => Promise<unknown>,
): Promise<string | null> {
    for (const sql of SERVICE_CONSTRAINT_SQL) {
        try {
            await execute(sql);
        } catch (error) {
            return error instanceof Error ? error.message : String(error);
        }
    }
    return null;
}
