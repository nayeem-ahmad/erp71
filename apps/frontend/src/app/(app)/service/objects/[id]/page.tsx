'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Cpu } from 'lucide-react';
import { PageShell, PageHeader, StatusBadge } from '@/components/ui';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { nestedPageBreadcrumbs } from '@/lib/page-breadcrumbs';

type ObjectDetail = {
    id: string;
    object_number: string;
    serial_number: string;
    status: 'WITH_CUSTOMER' | 'WITH_TECHNICIAN';
    customer?: { name?: string };
    product?: { name?: string };
    workOrders?: Array<{ id: string; work_order_number: string; status: string }>;
};

export default function ServiceObjectDetailPage() {
    const { t } = useI18n();
    const s = t.service;
    const params = useParams();
    const id = String(params.id);
    const [row, setRow] = useState<ObjectDetail | null>(null);

    useEffect(() => {
        api.getServiceObject(id).then(setRow).catch((error: unknown) => {
            toast.error(error instanceof Error ? error.message : s.loadFailed);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);

    if (!row) {
        return (
            <PageShell>
                <PageHeader title={s.objectsTitle} />
            </PageShell>
        );
    }

    return (
        <PageShell>
            <PageHeader
                title={row.serial_number}
                breadcrumbs={nestedPageBreadcrumbs(
                    t.dashboardHome.breadcrumbHome,
                    t.sidebar.modules.service,
                    'service',
                    [{ label: s.objectsTitle, href: routes.service.objects }],
                    row.serial_number,
                )}
                icon={<Cpu className="h-5 w-5" aria-hidden />}
            />
            <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-3 md:p-4 text-sm">
                <p>{s.objectsTitle}: {row.object_number}</p>
                <p>{s.customer}: {row.customer?.name ?? '—'}</p>
                <p>{s.product}: {row.product?.name ?? '—'}</p>
                <StatusBadge tone={row.status === 'WITH_TECHNICIAN' ? 'warning' : 'success'}>
                    {s.objectStatuses[row.status]}
                </StatusBadge>
                <ul className="space-y-1">
                    {(row.workOrders ?? []).map((wo) => (
                        <li key={wo.id}>
                            <Link href={routes.service.jobDetail(wo.id)} className="text-blue-600 hover:underline">
                                {wo.work_order_number}
                            </Link>
                            {' '}({wo.status})
                        </li>
                    ))}
                </ul>
            </div>
        </PageShell>
    );
}
