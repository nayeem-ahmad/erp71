'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { ClipboardList } from 'lucide-react';
import { PageShell, PageHeader, Button, Field, Input, Select, StatusBadge } from '@/components/ui';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { nestedPageBreadcrumbs } from '@/lib/page-breadcrumbs';

const PHOTO_STEPS = ['DIAGNOSIS', 'OLD_SPARE', 'NEW_SPARE', 'DELIVERY', 'DELIVERY_SIGN'] as const;

type JobDetail = {
    id: string;
    work_order_number: string;
    status: 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'CLOSED';
    warranty_mode?: string | null;
    diagnosed_at?: string | null;
    technician_employee_id?: string | null;
    technician?: { id: string; name: string } | null;
    customerObject?: {
        serial_number?: string;
        sold_at?: string | null;
        product?: { name?: string };
        customer?: { name?: string };
    };
    complaint?: { complaint_number?: string };
    photos?: Array<{ id: string; step: string; storage_key: string }>;
};

export default function ServiceJobDetailPage() {
    const { t } = useI18n();
    const s = t.service;
    const params = useParams();
    const id = String(params.id);
    const [job, setJob] = useState<JobDetail | null>(null);
    const [technicians, setTechnicians] = useState<Array<{ id: string; name: string }>>([]);
    const [symptoms, setSymptoms] = useState<Array<{ id: string; label: string }>>([]);
    const [technicianEmployeeId, setTechnicianEmployeeId] = useState('');
    const [symptomId, setSymptomId] = useState('');
    const [physicalDamage, setPhysicalDamage] = useState(false);
    const [soldAt, setSoldAt] = useState('');
    const [otp, setOtp] = useState('');
    const [saving, setSaving] = useState(false);

    const load = async () => {
        try {
            const row = await api.getServiceWorkOrder(id);
            setJob(row);
            if (row?.technician_employee_id) setTechnicianEmployeeId(row.technician_employee_id);
            if (row?.customerObject?.sold_at) setSoldAt(String(row.customerObject.sold_at).slice(0, 10));
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.loadFailed);
        }
    };

    useEffect(() => {
        void load();
        void api.getEmployees({ status: 'ACTIVE' }).then((rows: any) => {
            setTechnicians(Array.isArray(rows) ? rows : rows?.items ?? []);
        }).catch(() => setTechnicians([]));
        void api.getServiceSymptoms().then((rows: any) => {
            setSymptoms(Array.isArray(rows) ? rows : rows?.items ?? []);
        }).catch(() => setSymptoms([]));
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

    async function start() {
        setSaving(true);
        try {
            const updated = await api.startServiceWorkOrder(id);
            setJob(updated);
            toast.success(s.started);
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.startFailed);
        } finally {
            setSaving(false);
        }
    }

    async function diagnose() {
        if (!symptomId) {
            toast.error(s.symptom);
            return;
        }
        setSaving(true);
        try {
            const updated = await api.diagnoseServiceWorkOrder(id, {
                symptomId,
                physicalDamage,
                soldAt: soldAt || undefined,
            });
            setJob(updated);
            toast.success(s.diagnosed);
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.diagnoseFailed);
        } finally {
            setSaving(false);
        }
    }

    async function sendOtp() {
        setSaving(true);
        try {
            await api.ackServiceWorkOrder(id, {});
            toast.success(s.otpSent);
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.ackFailed);
        } finally {
            setSaving(false);
        }
    }

    async function verifyOtp() {
        setSaving(true);
        try {
            const updated = await api.ackServiceWorkOrder(id, { otp });
            setJob(updated);
            toast.success(s.otpSent);
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.ackFailed);
        } finally {
            setSaving(false);
        }
    }

    async function uploadPhoto(step: (typeof PHOTO_STEPS)[number], file: File) {
        const data = new FormData();
        data.append('file', file);
        data.append('step', step);
        data.append('captureSource', 'UPLOAD');
        try {
            await api.uploadServicePhoto(id, data);
            await load();
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.saveFailed);
        }
    }

    if (!job) {
        return (
            <PageShell>
                <PageHeader title={s.jobsTitle} />
            </PageShell>
        );
    }

    const photosByStep = new Map((job.photos ?? []).map((photo) => [photo.step, photo]));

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
                    <>
                        {(job.status === 'OPEN' || job.status === 'ASSIGNED') && (
                            <Button onClick={() => void assign()} disabled={saving}>{s.assign}</Button>
                        )}
                        {job.status === 'ASSIGNED' && (
                            <Button variant="secondary" onClick={() => void start()} disabled={saving}>{s.start}</Button>
                        )}
                    </>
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
                {job.status === 'IN_PROGRESS' && (
                    <div className="space-y-3">
                        <div className="grid gap-3 md:grid-cols-2">
                            <Field label={s.symptom}>
                                <Select value={symptomId} onChange={(e) => setSymptomId(e.target.value)}>
                                    <option value="">{s.symptom}</option>
                                    {symptoms.map((symptom) => (
                                        <option key={symptom.id} value={symptom.id}>{symptom.label}</option>
                                    ))}
                                </Select>
                            </Field>
                            <Field label={s.soldAt}>
                                <Input type="date" value={soldAt} onChange={(e) => setSoldAt(e.target.value)} />
                            </Field>
                        </div>
                        <label className="flex min-h-touch items-center gap-2 text-sm">
                            <input
                                type="checkbox"
                                checked={physicalDamage}
                                onChange={(e) => setPhysicalDamage(e.target.checked)}
                            />
                            {s.physicalDamage}
                        </label>
                        <Button onClick={() => void diagnose()} disabled={saving}>{s.diagnose}</Button>
                        <div>
                            <h2 className="mb-2 text-sm font-semibold text-gray-900">{s.photosTitle}</h2>
                            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                                {PHOTO_STEPS.map((step) => {
                                    const photo = photosByStep.get(step);
                                    return (
                                        <li key={step} className="rounded-lg border border-gray-200 p-2 text-xs">
                                            <p className="font-medium">{s.photoSteps[step]}</p>
                                            {photo ? (
                                                <p className="text-emerald-700">{photo.storage_key}</p>
                                            ) : (
                                                <p className="text-red-600">{s.photoMissing}</p>
                                            )}
                                            <input
                                                type="file"
                                                accept="image/*"
                                                className="mt-1 block w-full text-xs"
                                                onChange={(e) => {
                                                    const file = e.target.files?.[0];
                                                    if (file) void uploadPhoto(step, file);
                                                }}
                                            />
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                        <div className="flex flex-wrap items-end gap-2">
                            <Field label={s.verifyOtp}>
                                <Input value={otp} onChange={(e) => setOtp(e.target.value)} />
                            </Field>
                            <Button variant="secondary" onClick={() => void sendOtp()} disabled={saving}>{s.sendOtp}</Button>
                            <Button onClick={() => void verifyOtp()} disabled={saving}>{s.verifyOtp}</Button>
                        </div>
                    </div>
                )}
            </div>
        </PageShell>
    );
}
