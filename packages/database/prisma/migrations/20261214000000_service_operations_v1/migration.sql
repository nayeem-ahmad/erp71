-- Service Operations v1. Production applies schema with `prisma db push`;
-- this file is history. Partial uniques cannot be expressed in Prisma.

ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "service_kind" TEXT NOT NULL DEFAULT 'NONE';

ALTER TABLE "warehouses" ADD COLUMN IF NOT EXISTS "location_kind" TEXT NOT NULL DEFAULT 'GENERAL';
ALTER TABLE "warehouses" ADD COLUMN IF NOT EXISTS "employee_id" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS warehouses_technician_bag_employee
ON warehouses (tenant_id, employee_id)
WHERE location_kind = 'TECHNICIAN_BAG' AND employee_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS service_bills_one_active_per_wo
ON service_bills (tenant_id, work_order_id)
WHERE status <> 'VOID';

CREATE UNIQUE INDEX IF NOT EXISTS service_work_orders_one_open_per_object
ON service_work_orders (tenant_id, customer_object_id)
WHERE status IN ('OPEN','ASSIGNED','IN_PROGRESS');
