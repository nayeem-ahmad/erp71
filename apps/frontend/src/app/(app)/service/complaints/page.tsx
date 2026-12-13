'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Inbox, Plus } from 'lucide-react';
import { createColumnHelper } from '@tanstack/react-table';
import { DataTable, type ListFilter } from '@/components/data-table';
import { PageShell, PageHeader, Button, StatusBadge } from '@/components/ui';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { formatDateTime } from '@/lib/format';
import { modulePageBreadcrumbs } from '@/lib/page-breadcrumbs';

type ComplaintRow = {
    id: string;
    complaint_number: string;
    channel: 'PHONE' | 'WALK_IN' | 'POS';
    status: string;
    created_at: string;
    customer?: { name?: string };
    customerObject?: { serial_number?: string };
    workOrder?: { id: string; work_order_number: string; status: string };
};

const columnHelper = createColumnHelper<ComplaintRow>();

export default function ServiceComplaintsPage() {
    const { t, locale } = useI18n();
    const s = t.service;
    const [rows, setRows] = useState<ComplaintRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [status, setStatus] = useState('');

    const load = async () => {
        setLoading(true);
        try {
            const data = await api.getServiceComplaints({ status: status || undefined, limit: 100 });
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
            columnHelper.accessor('complaint_number', {
                header: s.complaintsTitle,
                cell: (info) => {
                    const wo = info.row.original.workOrder;
                    const href = wo ? routes.service.jobDetail(wo.id) : routes.service.complaints;
                    return (
                        <Link href={href} className="text-blue-600 hover:underline">
                            {info.getValue()}
                        </Link>
                    );
                },
            }),
            columnHelper.accessor((row) => row.customer?.name ?? '', {
                id: 'customer',
                header: s.customer,
            }),
            columnHelper.accessor((row) => row.customerObject?.serial_number ?? '', {
                id: 'serial',
                header: s.serial,
                meta: { hideOnMobile: true },
            }),
            columnHelper.accessor('channel', {
                header: s.channel,
                cell: (info) => s.channels[info.getValue()],
                meta: { hideOnMobile: true },
            }),
            columnHelper.accessor('status', {
                header: s.status,
                cell: (info) => <StatusBadge tone="info">{info.getValue()}</StatusBadge>,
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
            options: [
                { value: 'OPEN', label: 'OPEN' },
                { value: 'LINKED', label: 'LINKED' },
            ],
        },
    ];

    return (
        <PageShell>
            <PageHeader
                title={s.complaintsTitle}
                subtitle={s.complaintsSubtitle}
                breadcrumbs={modulePageBreadcrumbs(t.dashboardHome.breadcrumbHome, t.sidebar.modules.service, s.complaintsTitle, 'service')}
                actions={
                    <Link href={routes.service.complaintNew}>
                        <Button>
                            <Plus className="h-4 w-4" /> {s.newComplaint}
                        </Button>
                    </Link>
                }
            />
            <DataTable
                tableId="service-complaints"
                title={s.complaintsTitle}
                data={rows}
                columns={columns}
                isLoading={loading}
                emptyIcon={<Inbox className="h-16 w-16 text-gray-200" />}
                emptyMessage={s.emptyComplaints}
                searchPlaceholder={s.searchComplaints}
                filters={filters}
            />
        </PageShell>
    );
}
