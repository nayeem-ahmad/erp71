/**
 * Puts the Service Operations partial uniques back after `db push`.
 *
 * Production does not run `prisma migrate deploy`. `db push --accept-data-loss`
 * drops indexes the schema does not describe. The one-active-bill unique, the
 * one-bag-per-technician unique, and the one-in-flight-WO unique live only as
 * SQL, so the push removes them. This script puts them back on every boot.
 *
 * Idempotent. If `service_bills` is missing it exits 1 and writes nothing.
 *
 * Usage:
 *   npx tsx prisma/sync-service-constraints.ts
 */

import { PrismaClient } from '@prisma/client';
import { installServiceConstraints } from './service-constraints';

const prisma = new PrismaClient();

async function serviceBillsTableExists(): Promise<boolean> {
    const rows = await prisma.$queryRawUnsafe<{ exists: boolean }[]>(`
        SELECT EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = current_schema()
              AND table_name = 'service_bills'
        ) AS "exists"
    `);
    return Boolean(rows[0]?.exists);
}

async function main() {
    if (!(await serviceBillsTableExists())) {
        console.error(
            'Missing service_bills. Run prisma db push before sync:service-constraints.',
        );
        process.exitCode = 1;
        return;
    }

    const error = await installServiceConstraints((sql) => prisma.$executeRawUnsafe(sql));
    if (error) {
        console.error(`Could not install service constraints: ${error}`);
        process.exitCode = 1;
        return;
    }
    console.log('service constraints are in place.');
}

main()
    .catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
