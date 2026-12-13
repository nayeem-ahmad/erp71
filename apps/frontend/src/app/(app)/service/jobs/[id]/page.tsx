'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { ClipboardList } from 'lucide-react';
import { PageShell, PageHeader, Button, Field, Input, Select, StatusBadge } from '@/components/ui';
import StockProductPicker from '@/components/document-entry/StockProductPicker';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { nestedPageBreadcrumbs } from '@/lib/page-breadcrumbs';
import { formatBDT } from '@/lib/format';
import { printServiceBill, printServiceJob } from '@/lib/service-print';

const PHOTO_STEPS = ['DIAGNOSIS', 'OLD_SPARE', 'NEW_SPARE', 'DELIVERY', 'DELIVERY_SIGN'] as const;

type SpareLine = {
    id: string;
    product_id: string;
    quantity: number;
    unit_cost?: number | string | null;
    role: 'CONSUMED' | 'RETURNED';
    product?: { id: string; name?: string; sku?: string };
};

type SpareIssue = {
    id: string;
    warehouse_id: string;
    warehouse?: { id: string; name?: string };
    lines: SpareLine[];
};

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
    spareIssues?: SpareIssue[];
    spareWarehouses?: Array<{ id: string; name: string; location_kind?: string }>;
    bills?: Array<{
        id: string;
        bill_number?: string;
        status: 'DRAFT' | 'ESTIMATED' | 'CONFIRMED' | 'COLLECTED' | 'VOID';
        total: number | string;
        paid: number | string;
    }>;
    acked_at?: string | null;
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
    const [warehouseId, setWarehouseId] = useState('');
    const [productId, setProductId] = useState('');
    const [quantity, setQuantity] = useState('1');
    const [paymentMethods, setPaymentMethods] = useState<Array<{ id: string; name: string }>>([]);
    const [paymentMethodId, setPaymentMethodId] = useState('');
    const [collectAmount, setCollectAmount] = useState('');
    const [adjustAmount, setAdjustAmount] = useState('');

    const load = async () => {
        try {
            const row = await api.getServiceWorkOrder(id);
            setJob(row);
            if (row?.technician_employee_id) setTechnicianEmployeeId(row.technician_employee_id);
            if (row?.customerObject?.sold_at) setSoldAt(String(row.customerObject.sold_at).slice(0, 10));
            if (!warehouseId) {
                const bag = (row?.spareWarehouses ?? []).find((wh: { location_kind?: string }) => wh.location_kind === 'TECHNICIAN_BAG');
                const first = bag ?? row?.spareWarehouses?.[0];
                if (first?.id) setWarehouseId(first.id);
            }
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.loadFailed);
        }
    };

    useEffect(() => {
        void load();
        void api.getServiceTechnicians().then((rows: any) => {
            setTechnicians(Array.isArray(rows) ? rows : rows?.items ?? []);
        }).catch(() => setTechnicians([]));
        void api.getServiceSymptoms().then((rows: any) => {
            setSymptoms(Array.isArray(rows) ? rows : rows?.items ?? []);
        }).catch(() => setSymptoms([]));
        void api.getPaymentMethods().then((rows: any) => {
            const list = Array.isArray(rows) ? rows : rows?.items ?? [];
            setPaymentMethods(list);
            if (list[0]?.id) setPaymentMethodId(list[0].id);
        }).catch(() => setPaymentMethods([]));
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

    async function issueSpare() {
        if (!warehouseId) {
            toast.error(s.pickWarehouse);
            return;
        }
        if (!productId) {
            toast.error(s.pickProduct);
            return;
        }
        const qty = Number(quantity);
        if (!Number.isInteger(qty) || qty < 1) {
            toast.error(s.quantity);
            return;
        }
        setSaving(true);
        try {
            await api.issueServiceSpares(id, {
                warehouseId,
                lines: [{ productId, quantity: qty }],
            });
            setProductId('');
            setQuantity('1');
            toast.success(s.issued);
            await load();
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.issueFailed);
        } finally {
            setSaving(false);
        }
    }

    async function estimateBill() {
        setSaving(true);
        try {
            await api.estimateServiceBill(id);
            toast.success(s.estimated);
            await load();
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.billFailed);
        } finally {
            setSaving(false);
        }
    }

    async function confirmBill() {
        setSaving(true);
        try {
            await api.confirmServiceBill(id);
            toast.success(s.confirmed);
            await load();
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.billFailed);
        } finally {
            setSaving(false);
        }
    }

    async function collectBill() {
        if (!paymentMethodId) {
            toast.error(s.pickPaymentMethod);
            return;
        }
        const amount = Number(collectAmount);
        if (!(amount > 0)) {
            toast.error(s.collectAmount);
            return;
        }
        setSaving(true);
        try {
            await api.collectServiceBill(id, {
                tenders: [{ paymentMethodId, amount }],
            });
            toast.success(s.collected);
            setCollectAmount('');
            await load();
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.billFailed);
        } finally {
            setSaving(false);
        }
    }

    async function closeJob() {
        setSaving(true);
        try {
            const updated = await api.closeServiceWorkOrder(id);
            setJob(updated);
            toast.success(s.closed);
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.closeFailed);
        } finally {
            setSaving(false);
        }
    }

    const printLabels = {
        jobCard: s.jobCard,
        printBill: s.printBill,
        serial: s.serial,
        customer: s.customer,
        product: s.product,
        technician: s.technician,
        status: s.status,
        sparesTitle: s.sparesTitle,
        qty: s.qty,
        amount: s.amount,
        billTotal: s.billTotal,
        billPaid: s.billPaid,
    };

    async function printJobCard() {
        if (!job) return;
        try {
            await printServiceJob(job, printLabels);
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.saveFailed);
        }
    }

    async function printActiveBill() {
        const bill = (job?.bills ?? []).find((row) => row.status !== 'VOID');
        if (!job || !bill) return;
        try {
            const full = await api.getServiceBill(bill.id);
            await printServiceBill(full, job.id, printLabels);
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.saveFailed);
        }
    }

    async function voidBill() {
        setSaving(true);
        try {
            await api.voidServiceBill(id);
            toast.success(s.voided);
            await load();
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.billFailed);
        } finally {
            setSaving(false);
        }
    }

    async function adjustBill() {
        const amount = Number(adjustAmount);
        if (!Number.isFinite(amount)) {
            toast.error(s.billFailed);
            return;
        }
        setSaving(true);
        try {
            await api.adjustServiceBill(id, { amount });
            toast.success(s.adjustBill);
            await load();
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.billFailed);
        } finally {
            setSaving(false);
        }
    }

    async function returnSpare(issueId: string, productIdToReturn: string, qty: number) {
        setSaving(true);
        try {
            await api.returnServiceSpares(id, issueId, {
                lines: [{ productId: productIdToReturn, quantity: qty }],
            });
            toast.success(s.returned);
            await load();
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.returnFailed);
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
    const activeBill = (job.bills ?? []).find((bill) => bill.status !== 'VOID') ?? null;
    const netSpareQty = (job.spareIssues ?? []).reduce((sum, issue) => {
        return sum + issue.lines.reduce((lineSum, line) => (
            lineSum + (line.role === 'RETURNED' ? -line.quantity : line.quantity)
        ), 0);
    }, 0);
    const closeGuards: string[] = [];
    if (!photosByStep.has('DIAGNOSIS')) closeGuards.push(s.guardDiagnosisPhoto);
    if (netSpareQty > 0 && !photosByStep.has('OLD_SPARE')) closeGuards.push(s.guardOldSpare);
    if (netSpareQty > 0 && !photosByStep.has('NEW_SPARE')) closeGuards.push(s.guardNewSpare);
    if (!photosByStep.has('DELIVERY')) closeGuards.push(s.guardDeliveryPhoto);
    if (!job.acked_at && !photosByStep.has('DELIVERY_SIGN')) closeGuards.push(s.guardAck);
    const billReady = job.warranty_mode === 'WARRANTY'
        ? Boolean(activeBill && activeBill.status === 'CONFIRMED' && Number(activeBill.total) <= 0.005)
        : Boolean(activeBill && (activeBill.status === 'COLLECTED' || (activeBill.status === 'CONFIRMED' && Number(activeBill.total) <= 0.005)));
    if (!billReady) closeGuards.push(s.guardBill);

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
                        <Button variant="secondary" onClick={() => void printJobCard()}>{s.printJob}</Button>
                        {activeBill && (
                            <Button variant="secondary" onClick={() => void printActiveBill()}>{s.printBill}</Button>
                        )}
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
                            <h2 className="mb-2 text-sm font-semibold text-gray-900">{s.sparesTitle}</h2>
                            {(job.spareIssues ?? []).length === 0 ? (
                                <p className="mb-3 text-sm text-gray-500">{s.emptySpares}</p>
                            ) : (
                                <div className="mb-3 overflow-x-auto">
                                    <table className="min-w-full text-sm">
                                        <thead>
                                            <tr className="text-start text-xs text-gray-500">
                                                <th className="py-1 pe-3 font-medium">{s.product}</th>
                                                <th className="py-1 pe-3 font-medium">{s.quantity}</th>
                                                <th className="hidden py-1 pe-3 font-medium md:table-cell">{s.warehouse}</th>
                                                <th className="hidden py-1 pe-3 font-medium md:table-cell">{s.unitCost}</th>
                                                <th className="py-1 font-medium" />
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(job.spareIssues ?? []).flatMap((issue) => {
                                                const consumed = new Map<string, number>();
                                                for (const line of issue.lines) {
                                                    const current = consumed.get(line.product_id) ?? 0;
                                                    consumed.set(
                                                        line.product_id,
                                                        current + (line.role === 'RETURNED' ? -line.quantity : line.quantity),
                                                    );
                                                }
                                                return issue.lines
                                                    .filter((line) => line.role === 'CONSUMED')
                                                    .map((line) => {
                                                        const remaining = consumed.get(line.product_id) ?? 0;
                                                        return (
                                                            <tr key={line.id} className="border-t border-gray-100">
                                                                <td className="py-1.5 pe-3">{line.product?.name ?? line.product_id}</td>
                                                                <td className="py-1.5 pe-3">{remaining}</td>
                                                                <td className="hidden py-1.5 pe-3 md:table-cell">{issue.warehouse?.name ?? ''}</td>
                                                                <td className="hidden py-1.5 pe-3 md:table-cell">
                                                                    {line.unit_cost != null ? formatBDT(Number(line.unit_cost)) : '—'}
                                                                </td>
                                                                <td className="py-1.5">
                                                                    {remaining > 0 && (
                                                                        <Button
                                                                            variant="secondary"
                                                                            onClick={() => void returnSpare(issue.id, line.product_id, remaining)}
                                                                            disabled={saving}
                                                                        >
                                                                            {s.returnSpare}
                                                                        </Button>
                                                                    )}
                                                                </td>
                                                            </tr>
                                                        );
                                                    });
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                            <div className="grid gap-3 md:grid-cols-3">
                                <Field label={s.warehouse}>
                                    <Select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
                                        <option value="">{s.pickWarehouse}</option>
                                        {(job.spareWarehouses ?? []).map((wh) => (
                                            <option key={wh.id} value={wh.id}>{wh.name}</option>
                                        ))}
                                    </Select>
                                </Field>
                                <Field label={s.product}>
                                    <StockProductPicker
                                        value={productId}
                                        onChange={(product) => setProductId(product?.id ?? '')}
                                        placeholder={s.pickProduct}
                                        ariaLabel={s.pickProduct}
                                    />
                                </Field>
                                <Field label={s.quantity}>
                                    <Input
                                        type="number"
                                        min={1}
                                        value={quantity}
                                        onChange={(e) => setQuantity(e.target.value)}
                                    />
                                </Field>
                            </div>
                            <div className="mt-2">
                                <Button onClick={() => void issueSpare()} disabled={saving}>{s.issueSpare}</Button>
                            </div>
                        </div>
                        <div>
                            <h2 className="mb-2 text-sm font-semibold text-gray-900">{s.billsTitle}</h2>
                            {activeBill && (
                                <div className="mb-2 flex flex-wrap items-center gap-3 text-sm">
                                    <StatusBadge tone="info">{s.billStatuses[activeBill.status]}</StatusBadge>
                                    {activeBill.bill_number && <span>{activeBill.bill_number}</span>}
                                    <span>{s.billTotal}: {formatBDT(Number(activeBill.total))}</span>
                                    <span>{s.billPaid}: {formatBDT(Number(activeBill.paid))}</span>
                                </div>
                            )}
                            <div className="flex flex-wrap items-center gap-2">
                                {(!activeBill || activeBill.status === 'DRAFT' || activeBill.status === 'ESTIMATED') && (
                                    <Button onClick={() => void estimateBill()} disabled={saving}>{s.estimateBill}</Button>
                                )}
                                {activeBill?.status === 'ESTIMATED' && (
                                    <Button onClick={() => void confirmBill()} disabled={saving}>{s.confirmBill}</Button>
                                )}
                                {activeBill?.status === 'ESTIMATED' && (
                                    <>
                                        <Field label={s.adjustAmount}>
                                            <Input
                                                type="number"
                                                step="0.01"
                                                value={adjustAmount}
                                                onChange={(e) => setAdjustAmount(e.target.value)}
                                            />
                                        </Field>
                                        <Button variant="secondary" onClick={() => void adjustBill()} disabled={saving}>{s.adjustBill}</Button>
                                    </>
                                )}
                                {activeBill?.status === 'CONFIRMED' && Number(activeBill.total) > 0.005 && Number(activeBill.paid) <= 0.005 && (
                                    <Button variant="secondary" onClick={() => void voidBill()} disabled={saving}>{s.voidBill}</Button>
                                )}
                            </div>
                            {activeBill?.status === 'CONFIRMED' && Number(activeBill.total) > 0.005 && (
                                <div className="mt-3 grid gap-3 md:grid-cols-3">
                                    <Field label={s.paymentMethod}>
                                        <Select value={paymentMethodId} onChange={(e) => setPaymentMethodId(e.target.value)}>
                                            <option value="">{s.pickPaymentMethod}</option>
                                            {paymentMethods.map((method) => (
                                                <option key={method.id} value={method.id}>{method.name}</option>
                                            ))}
                                        </Select>
                                    </Field>
                                    <Field label={s.collectAmount}>
                                        <Input
                                            type="number"
                                            min={0}
                                            step="0.01"
                                            value={collectAmount}
                                            onChange={(e) => setCollectAmount(e.target.value)}
                                        />
                                    </Field>
                                    <div className="flex items-end">
                                        <Button onClick={() => void collectBill()} disabled={saving}>{s.collectBill}</Button>
                                    </div>
                                </div>
                            )}
                        </div>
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
                        <div>
                            <h2 className="mb-2 text-sm font-semibold text-gray-900">{s.closeGuardsTitle}</h2>
                            {closeGuards.length > 0 && (
                                <ul className="mb-2 list-disc ps-5 text-sm text-red-600">
                                    {closeGuards.map((guard) => (
                                        <li key={guard}>{guard}</li>
                                    ))}
                                </ul>
                            )}
                            <Button onClick={() => void closeJob()} disabled={saving}>{s.closeJob}</Button>
                        </div>
                    </div>
                )}
            </div>
        </PageShell>
    );
}
