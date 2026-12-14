'use client';

import Link from 'next/link';
import { ClipboardList, FileText, Inbox, Settings, Cpu } from 'lucide-react';
import { PageShell, PageHeader } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { modulePageBreadcrumbs } from '@/lib/page-breadcrumbs';

const SHORTCUTS = [
    { href: '/service/complaints', icon: Inbox, labelKey: 'serviceComplaints' as const },
    { href: '/service/jobs', icon: ClipboardList, labelKey: 'serviceJobs' as const },
    { href: '/service/objects', icon: Cpu, labelKey: 'serviceObjects' as const },
    { href: '/service/bills', icon: FileText, labelKey: 'serviceBills' as const },
    { href: '/service/setup', icon: Settings, labelKey: 'serviceSetup' as const },
];

export default function ServiceHubPage() {
    const { t } = useI18n();
    const title = t.sidebar.modules.service;

    return (
        <PageShell>
            <PageHeader
                title={title}
                breadcrumbs={modulePageBreadcrumbs(
                    t.dashboardHome.breadcrumbHome,
                    t.sidebar.modules.service,
                    t.sidebar.modules.service,
                    'service',
                )}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {SHORTCUTS.map((item) => {
                    const Icon = item.icon;
                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            className="flex min-h-touch items-center gap-3 rounded-lg border border-gray-200 bg-white p-3 text-sm text-gray-800 hover:border-blue-600 hover:text-blue-600"
                        >
                            <Icon className="h-4 w-4 shrink-0" aria-hidden />
                            {t.sidebar.items[item.labelKey]}
                        </Link>
                    );
                })}
            </div>
        </PageShell>
    );
}
