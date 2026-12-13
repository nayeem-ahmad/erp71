'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Cpu } from 'lucide-react';
import { createColumnHelper } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table';
import { PageShell, PageHeader, StatusBadge } from '@/components/ui';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { modulePageBreadcrumbs } from '@/lib/page-breadcrumbs';

type ObjectRow = {
    id: string;
    object_number: string;
    serial_number: string;
    status: 'WITH_CUSTOMER' | 'WITH_TECHNICIAN';
    customer?: { name?: string };
    product?: { name?: string; sku?: string };
};

const columnHelper = createColumnHelper<ObjectRow>();

export default function ServiceObjectsPage() {
    const { t } = useI18n();
    const s = t.service;
    const [rows, setRows] = useState<ObjectRow[]>([]);
    const [loading, setLoading] = useState(true);

    const load = async () => {
        setLoading(true);
        try {
            const data = await api.getServiceObjects({ limit: 100 });
            setRows(data.items ?? []);
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.loadFailed);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const columns = useMemo(
        () => [
            columnHelper.accessor('serial_number', {
                header: s.serial,
                cell: (info) => (
                    <Link href={routes.service.objectDetail(info.row.original.id)} className="text-blue-600 hover:underline">
                        {info.getValue()}
                    </Link>
                ),
            }),
            columnHelper.accessor('object_number', {
                header: s.objectsTitle,
                meta: { hideOnMobile: true },
            }),
            columnHelper.accessor((row) => row.customer?.name ?? '', {
                id: 'customer',
                header: s.customer,
            }),
            columnHelper.accessor((row) => row.product?.name ?? '', {
                id: 'product',
                header: s.product,
                meta: { hideOnMobile: true },
            }),
            columnHelper.accessor('status', {
                header: s.status,
                cell: (info) => (
                    <StatusBadge tone={info.getValue() === 'WITH_TECHNICIAN' ? 'warning' : 'success'}>
                        {s.objectStatuses[info.getValue()]}
                    </StatusBadge>
                ),
            }),
        ],
        [s],
    );

    return (
        <PageShell>
            <PageHeader
                title={s.objectsTitle}
                subtitle={s.objectsSubtitle}
                breadcrumbs={modulePageBreadcrumbs(t.dashboardHome.breadcrumbHome, t.sidebar.modules.service, s.objectsTitle, 'service')}
            />
            <DataTable
                tableId="service-objects"
                title={s.objectsTitle}
                data={rows}
                columns={columns}
                isLoading={loading}
                emptyIcon={<Cpu className="h-16 w-16 text-gray-200" />}
                emptyMessage={s.emptyObjects}
                searchPlaceholder={s.searchObjects}
            />
        </PageShell>
    );
}
