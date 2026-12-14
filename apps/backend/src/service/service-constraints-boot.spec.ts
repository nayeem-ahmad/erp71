import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SERVICE_CONSTRAINT_SQL } from '@erp71/database/prisma/service-constraints';

const repoRoot = resolve(__dirname, '../../../..');

describe('service constraints on boot', () => {
    const prepare = readFileSync(resolve(repoRoot, 'apps/backend/scripts/db-prepare.sh'), 'utf8');
    const installer = readFileSync(
        resolve(repoRoot, 'packages/database/prisma/sync-service-constraints.ts'),
        'utf8',
    );
    const pkg = readFileSync(resolve(repoRoot, 'packages/database/package.json'), 'utf8');

    it('reinstalls the indexes after db push', () => {
        const pushAt = prepare.indexOf('prisma db push');
        const constraintsAt = prepare.indexOf('sync:service-constraints');
        expect(pushAt).toBeGreaterThan(-1);
        expect(constraintsAt).toBeGreaterThan(pushAt);
        expect(pkg).toContain('"sync:service-constraints"');
        expect(installer).toContain('installServiceConstraints');
    });

    it('covers one active bill, one bag per technician, and one in-flight job per object', () => {
        const sql = SERVICE_CONSTRAINT_SQL.join('\n');
        expect(sql).toContain('service_bills_one_active_per_wo');
        expect(sql).toContain('warehouses_technician_bag_employee');
        expect(sql).toContain('service_work_orders_one_open_per_object');
        expect(sql).toContain('ON "Warehouse"');
        expect(sql).not.toContain('ON "warehouses"');
    });
});
