'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { ClipboardList } from 'lucide-react';
import { PageShell, PageHeader, Button, Field, Select, StatusBadge } from '@/components/ui';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { nestedPageBreadcrumbs } from '@/lib/page-breadcrumbs';

type JobDetail = {
    id: string;
    work_order_number: string;
    status: 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'CLOSED';
    warranty_mode?: string | null;
    technician?: { id: string; name: string } | null;
    customerObject?: { serial_number?: string; product?: { name?: string }; customer?: { name?: string } };
    complaint?: { complaint_number?: string };
};

export default function ServiceJobDetailPage() {
    const { t } = useI18n();
    const s = t.service;
    const params = useParams();
    const id = String(params.id);
    const [job, setJob] = useState<JobDetail | null>(null);
    const [technicians, setTechnicians] = useState<Array<{ id: string; name: string }>>([]);
    const [technicianEmployeeId, setTechnicianEmployeeId] = useState('');
    const [saving, setSaving] = useState(false);

    const load = async () => {
        try {
            const row = await api.getServiceWorkOrder(id);
            setJob(row);
            if (row?.technician_employee_id) setTechnicianEmployeeId(row.technician_employee_id);
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.loadFailed);
        }
    };

    useEffect(() => {
        void load();
        void api.getEmployees({ status: 'ACTIVE' }).then((rows: any) => {
            setTechnicians(Array.isArray(rows) ? rows : rows?.items ?? []);
        }).catch(() => setTechnicians([]));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);

    async function assign() {
        if (!technicianEmployeeId) {
            toast.error(s.pickTechnician);
            return;
        }
        setSaving(true);
        try {
            const updated = await api.assignServiceWorkOrder(id, { technicianEmployeeId });
            setJob(updated);
            toast.success(s.assigned);
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.assignFailed);
        } finally {
            setSaving(false);
        }
    }

    if (!job) {
        return (
            <PageShell>
                <PageHeader title={s.jobsTitle} />
            </PageShell>
        );
    }

    return (
        <PageShell>
            <PageHeader
                title={job.work_order_number}
                breadcrumbs={nestedPageBreadcrumbs(
                    t.dashboardHome.breadcrumbHome,
                    t.sidebar.modules.service,
                    'service',
                    [{ label: s.jobsTitle, href: routes.service.jobs }],
                    job.work_order_number,
                )}
                icon={<ClipboardList className="h-5 w-5" aria-hidden />}
                actions={
                    job.status === 'OPEN' || job.status === 'ASSIGNED' ? (
                        <Button onClick={() => void assign()} disabled={saving}>
                            {s.assign}
                        </Button>
                    ) : null
                }
            />
            <div className="space-y-4 rounded-lg border border-gray-200 bg-white p-3 md:p-4">
                <div className="flex flex-wrap items-center gap-3 text-sm">
                    <StatusBadge tone="info">{s.woStatuses[job.status]}</StatusBadge>
                    {job.warranty_mode && <span>{s.warranty}: {job.warranty_mode}</span>}
                    {job.customerObject?.serial_number && (
                        <span>{s.serial}: {job.customerObject.serial_number}</span>
                    )}
                    {job.customerObject?.customer?.name && (
                        <span>{s.customer}: {job.customerObject.customer.name}</span>
                    )}
                    {job.technician?.name && (
                        <span>{s.technician}: {job.technician.name}</span>
                    )}
                </div>
                {(job.status === 'OPEN' || job.status === 'ASSIGNED') && (
                    <Field label={s.technician}>
                        <Select
                            value={technicianEmployeeId}
                            onChange={(e) => setTechnicianEmployeeId(e.target.value)}
                        >
                            <option value="">{s.pickTechnician}</option>
                            {technicians.map((tech) => (
                                <option key={tech.id} value={tech.id}>{tech.name}</option>
                            ))}
                        </Select>
                    </Field>
                )}
            </div>
        </PageShell>
    );
}
