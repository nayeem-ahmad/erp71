'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ClipboardList } from 'lucide-react';
import { createColumnHelper } from '@tanstack/react-table';
import { DataTable, type ListFilter, type ListStat } from '@/components/data-table';
import { PageShell, PageHeader, StatusBadge } from '@/components/ui';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { formatDateTime } from '@/lib/format';
import { modulePageBreadcrumbs } from '@/lib/page-breadcrumbs';

type JobRow = {
    id: string;
    work_order_number: string;
    status: 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'CLOSED';
    created_at: string;
    technician?: { name?: string } | null;
    customerObject?: { serial_number?: string; customer?: { name?: string } };
    complaint?: { complaint_number?: string; customer?: { name?: string } };
};

const columnHelper = createColumnHelper<JobRow>();
const TONE: Record<JobRow['status'], 'neutral' | 'info' | 'warning' | 'success'> = {
    OPEN: 'neutral',
    ASSIGNED: 'info',
    IN_PROGRESS: 'warning',
    CLOSED: 'success',
};

export default function ServiceJobsPage() {
    const { t, locale } = useI18n();
    const s = t.service;
    const [rows, setRows] = useState<JobRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [status, setStatus] = useState('');
    const [summary, setSummary] = useState({ open: 0, assigned: 0, inProgress: 0, awaitingBill: 0, closedToday: 0 });

    const load = async () => {
        setLoading(true);
        try {
            const [data, counts] = await Promise.all([
                api.getServiceWorkOrders({ status: status || undefined, limit: 100 }),
                api.getServiceWorkOrderSummary(),
            ]);
            setRows(data.items ?? []);
            if (counts) setSummary(counts);
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.loadFailed);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [status]);

    const columns = useMemo(
        () => [
            columnHelper.accessor('work_order_number', {
                header: s.jobsTitle,
                cell: (info) => (
                    <Link href={routes.service.jobDetail(info.row.original.id)} className="text-blue-600 hover:underline">
                        {info.getValue()}
                    </Link>
                ),
            }),
            columnHelper.accessor((row) => row.complaint?.customer?.name || row.customerObject?.customer?.name || '', {
                id: 'customer',
                header: s.customer,
            }),
            columnHelper.accessor((row) => row.customerObject?.serial_number ?? '', {
                id: 'serial',
                header: s.serial,
                meta: { hideOnMobile: true },
            }),
            columnHelper.accessor((row) => row.technician?.name ?? '', {
                id: 'technician',
                header: s.technician,
                meta: { hideOnMobile: true },
            }),
            columnHelper.accessor('status', {
                header: s.status,
                cell: (info) => (
                    <StatusBadge tone={TONE[info.getValue()]}>{s.woStatuses[info.getValue()]}</StatusBadge>
                ),
            }),
            columnHelper.accessor('created_at', {
                header: t.common.date,
                cell: (info) => formatDateTime(info.getValue(), locale),
                meta: { hideOnMobile: true },
            }),
        ],
        [locale, s, t.common.date],
    );

    const filters: ListFilter[] = [
        {
            id: 'status',
            type: 'select',
            label: s.status,
            value: status || null,
            onChange: (next) => setStatus(next ?? ''),
            options: (['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'CLOSED'] as const).map((value) => ({
                value,
                label: s.woStatuses[value],
            })),
        },
    ];

    const stats: ListStat[] = [
        { id: 'open', label: s.stats.open, value: String(summary.open) },
        { id: 'assigned', label: s.stats.assigned, value: String(summary.assigned) },
        { id: 'inProgress', label: s.stats.inProgress, value: String(summary.inProgress) },
        { id: 'awaitingBill', label: s.stats.awaitingBill, value: String(summary.awaitingBill) },
        { id: 'closedToday', label: s.stats.closedToday, value: String(summary.closedToday) },
    ];

    return (
        <PageShell>
            <PageHeader
                title={s.jobsTitle}
                subtitle={s.jobsSubtitle}
                breadcrumbs={modulePageBreadcrumbs(t.dashboardHome.breadcrumbHome, t.sidebar.modules.service, s.jobsTitle, 'service')}
            />
            <DataTable
                tableId="service-jobs"
                title={s.jobsTitle}
                data={rows}
                columns={columns}
                isLoading={loading}
                emptyIcon={<ClipboardList className="h-16 w-16 text-gray-200" />}
                emptyMessage={s.emptyJobs}
                searchPlaceholder={s.searchJobs}
                filters={filters}
                stats={{ items: stats, loading, label: s.statsLabel }}
            />
        </PageShell>
    );
}
