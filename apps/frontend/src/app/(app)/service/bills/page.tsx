'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { FileText } from 'lucide-react';
import { createColumnHelper } from '@tanstack/react-table';
import { DataTable, type ListFilter } from '@/components/data-table';
import { PageShell, PageHeader, StatusBadge } from '@/components/ui';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { formatBDT, formatDateTime } from '@/lib/format';
import { modulePageBreadcrumbs } from '@/lib/page-breadcrumbs';

type BillRow = {
    id: string;
    bill_number: string;
    status: 'DRAFT' | 'ESTIMATED' | 'CONFIRMED' | 'COLLECTED' | 'VOID';
    total: number | string;
    paid: number | string;
    created_at: string;
    workOrder?: { id: string; work_order_number?: string };
};

const columnHelper = createColumnHelper<BillRow>();
const TONE: Record<BillRow['status'], 'neutral' | 'info' | 'warning' | 'success' | 'danger'> = {
    DRAFT: 'neutral',
    ESTIMATED: 'info',
    CONFIRMED: 'warning',
    COLLECTED: 'success',
    VOID: 'danger',
};

export default function ServiceBillsPage() {
    const { t, locale } = useI18n();
    const s = t.service;
    const [rows, setRows] = useState<BillRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [status, setStatus] = useState('');

    const load = async () => {
        setLoading(true);
        try {
            const data = await api.getServiceBills({ status: status || undefined, limit: 100 });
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
    }, [status]);

    const columns = useMemo(
        () => [
            columnHelper.accessor('bill_number', {
                header: s.billsTitle,
                cell: (info) => {
                    const wo = info.row.original.workOrder;
                    const href = wo?.id ? routes.service.jobDetail(wo.id) : routes.service.bills;
                    return (
                        <Link href={href} className="text-blue-600 hover:underline">
                            {info.getValue()}
                        </Link>
                    );
                },
            }),
            columnHelper.accessor((row) => row.workOrder?.work_order_number ?? '', {
                id: 'job',
                header: s.jobsTitle,
                meta: { hideOnMobile: true },
            }),
            columnHelper.accessor('status', {
                header: s.status,
                cell: (info) => (
                    <StatusBadge tone={TONE[info.getValue()]}>
                        {s.billStatuses[info.getValue()]}
                    </StatusBadge>
                ),
            }),
            columnHelper.accessor('total', {
                header: s.billTotal,
                cell: (info) => formatBDT(Number(info.getValue())),
            }),
            columnHelper.accessor('paid', {
                header: s.billPaid,
                cell: (info) => formatBDT(Number(info.getValue())),
                meta: { hideOnMobile: true },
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
            options: (['ESTIMATED', 'CONFIRMED', 'COLLECTED', 'VOID'] as const).map((value) => ({
                value,
                label: s.billStatuses[value],
            })),
        },
    ];

    return (
        <PageShell>
            <PageHeader
                title={s.billsTitle}
                subtitle={s.billsSubtitle}
                breadcrumbs={modulePageBreadcrumbs(t.dashboardHome.breadcrumbHome, t.sidebar.modules.service, s.billsTitle, 'service')}
            />
            <DataTable
                tableId="service-bills"
                title={s.billsTitle}
                data={rows}
                columns={columns}
                isLoading={loading}
                emptyIcon={<FileText className="h-16 w-16 text-gray-200" />}
                emptyMessage={s.emptyBills}
                searchPlaceholder={s.searchBills}
                filters={filters}
            />
        </PageShell>
    );
}
