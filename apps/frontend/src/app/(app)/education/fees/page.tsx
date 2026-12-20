'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Wallet } from 'lucide-react';
import { createColumnHelper } from '@tanstack/react-table';
import { DataTable, type ListFilter } from '@/components/data-table';
import { Button, ConfirmDialog, Field, Input, PageHeader, PageShell, Select, StatusBadge } from '@/components/ui';
import ModalShell, { ModalFooter, ModalHeader } from '@/components/ModalShell';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { formatBDT } from '@/lib/format';
import { modulePageBreadcrumbs } from '@/lib/page-breadcrumbs';
import { getWorkspaceItem } from '@/lib/session-store';
import { feeReceiptHtml, printEducationDocument } from '@/lib/education-print';
import { asList, currentMonth, educationErrorMessage } from '../education-shared';

type Charge = {
    id: string;
    charge_number?: string;
    amount?: number | string;
    due_balance?: number | string;
    due_on?: string;
    status?: 'SCHEDULED' | 'ISSUED' | 'PART_PAID' | 'PAID' | 'WAIVED' | 'VOID';
    head?: { name?: string };
    student?: { id?: string; name?: string };
    customer?: { id?: string; name?: string };
    enrollment?: { section?: { id?: string } };
};

type Named = { id: string; name: string };
type PaymentMethod = { id: string; name: string };

const columnHelper = createColumnHelper<Charge>();
const TONE: Record<NonNullable<Charge['status']>, 'warning' | 'info' | 'success' | 'neutral' | 'danger'> = {
    SCHEDULED: 'neutral',
    ISSUED: 'warning',
    PART_PAID: 'info',
    PAID: 'success',
    WAIVED: 'neutral',
    VOID: 'danger',
};

export default function EducationFeesPage() {
    const { t } = useI18n();
    const e = t.education;
    const searchParams = useSearchParams();
    const [rows, setRows] = useState<Charge[]>([]);
    const [loading, setLoading] = useState(true);
    const [sections, setSections] = useState<Named[]>([]);
    const [sectionId, setSectionId] = useState('');
    const [month, setMonth] = useState(currentMonth());
    const [status, setStatus] = useState('ISSUED');
    const studentId = searchParams.get('studentId') ?? '';
    const [collectOpen, setCollectOpen] = useState(false);
    const [waiveId, setWaiveId] = useState<string | null>(null);
    const [methods, setMethods] = useState<PaymentMethod[]>([]);
    const [methodId, setMethodId] = useState('');
    const [collectAmount, setCollectAmount] = useState('');
    const [collectCharge, setCollectCharge] = useState<Charge | null>(null);
    const [saving, setSaving] = useState(false);
    const storeId = getWorkspaceItem('store_id') ?? '';

    const load = async () => {
        setLoading(true);
        try {
            const data = await api.getEducationFeeCharges({
                status: status || undefined,
                sectionId: sectionId || undefined,
                studentId: studentId || undefined,
                month: month || undefined,
                limit: 100,
            });
            setRows(asList<Charge>(data));
        } catch (error: unknown) {
            toast.error(educationErrorMessage(error, e.errors, e.loadFailed));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void api.getEducationSections({ limit: 100 }).then((data) => {
            setSections(asList<Named>(data).map((row: any) => ({ id: row.id, name: `${row.class?.name ?? ''} ${row.name}`.trim() })));
        }).catch(() => setSections([]));
        void api.getPaymentMethods(undefined, storeId || undefined).then((rows: unknown) => {
            const list = asList<PaymentMethod>(rows);
            setMethods(list);
            if (list[0]?.id) setMethodId(list[0].id);
        }).catch(() => setMethods([]));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [sectionId, month, status, studentId]);

    const columns = useMemo(() => [
        columnHelper.accessor('charge_number', { header: e.chargeNumber }),
        columnHelper.accessor((row) => row.student?.name ?? '', { id: 'student', header: e.student }),
        columnHelper.accessor((row) => row.head?.name ?? '', { id: 'head', header: e.head }),
        columnHelper.accessor('due_on', { header: e.dueOn, meta: { hideOnMobile: true } }),
        columnHelper.accessor('due_balance', { header: e.dueBalance, cell: (info) => formatBDT(Number(info.getValue() ?? info.row.original.amount ?? 0)) }),
        columnHelper.accessor('status', {
            header: e.status,
            cell: (info) => {
                const value = info.getValue() ?? 'ISSUED';
                return <StatusBadge tone={TONE[value]}>{e.chargeStatuses[value]}</StatusBadge>;
            },
        }),
        columnHelper.display({
            id: 'actions',
            header: '',
            cell: (info) => {
                const row = info.row.original;
                return (
                    <div className="flex gap-1">
                        <Button size="sm" onClick={() => { setCollectCharge(row); setCollectAmount(String(row.due_balance ?? row.amount ?? '')); setCollectOpen(true); }}>{e.collect}</Button>
                        <Button size="sm" variant="ghost" onClick={() => setWaiveId(row.id)}>{e.waive}</Button>
                    </div>
                );
            },
        }),
    ], [e]);

    const filters: ListFilter[] = [
        { id: 'section', type: 'select', label: e.section, value: sectionId || null, onChange: (next) => setSectionId(next ?? ''), options: sections.map((row) => ({ value: row.id, label: row.name })) },
        { id: 'status', type: 'select', label: e.status, value: status || null, onChange: (next) => setStatus(next ?? ''), options: (['ISSUED', 'PART_PAID', 'PAID', 'WAIVED'] as const).map((value) => ({ value, label: e.chargeStatuses[value] })) },
    ];

    async function issue() {
        setSaving(true);
        try {
            await api.issueEducationFees({ sectionId: sectionId || undefined, month: month || undefined });
            toast.success(e.issued);
            await load();
        } catch (error: unknown) {
            toast.error(educationErrorMessage(error, e.errors, e.issueFailed));
        } finally {
            setSaving(false);
        }
    }

    async function collect() {
        if (!collectCharge?.customer?.id || !methodId) {
            toast.error(e.pickPaymentMethod);
            return;
        }
        setSaving(true);
        try {
            const receipt = await api.collectEducationFees({
                customerId: collectCharge.customer.id,
                storeId: storeId || collectCharge.enrollment?.section?.id || storeId,
                tenders: [{ paymentMethodId: methodId, amount: Number(collectAmount) || 0 }],
                chargeIds: [collectCharge.id],
            });
            toast.success(e.collected);
            setCollectOpen(false);
            await load();
            if (receipt) {
                await printEducationDocument({
                    docType: 'EDUCATION_FEE_RECEIPT',
                    title: e.receiptPrint,
                    docNumber: receipt.receipt_number,
                    bodyHtml: feeReceiptHtml(receipt, { student: e.student, head: e.head, amount: e.amount, total: e.total, guardian: e.guardian }),
                });
            }
        } catch (error: unknown) {
            toast.error(educationErrorMessage(error, e.errors, e.collectFailed));
        } finally {
            setSaving(false);
        }
    }

    async function waive() {
        if (!waiveId) return;
        setSaving(true);
        try {
            await api.waiveEducationFeeCharge(waiveId);
            toast.success(e.waived);
            setWaiveId(null);
            await load();
        } catch (error: unknown) {
            toast.error(educationErrorMessage(error, e.errors, e.waiveFailed));
        } finally {
            setSaving(false);
        }
    }

    return (
        <PageShell>
            <PageHeader
                title={e.feesTitle}
                subtitle={e.feesSubtitle}
                breadcrumbs={modulePageBreadcrumbs(t.dashboardHome.breadcrumbHome, t.sidebar.modules.education, e.feesTitle, 'education')}
                actions={
                    <div className="flex flex-wrap items-center gap-2">
                        <Input type="month" value={month} onChange={(ev) => setMonth(ev.target.value)} aria-label={e.month} />
                        <Button onClick={() => void issue()} disabled={saving}>{e.issue}</Button>
                    </div>
                }
            />
            <DataTable
                tableId="education-fees"
                title={e.feesTitle}
                data={rows}
                columns={columns}
                isLoading={loading}
                emptyIcon={<Wallet className="h-16 w-16 text-gray-200" />}
                emptyMessage={e.emptyFees}
                searchPlaceholder={e.searchFees}
                filters={filters}
            />
            {collectOpen ? (
                <ModalShell onBackdropClick={() => setCollectOpen(false)}>
                    <ModalHeader title={e.collectTitle} onClose={() => setCollectOpen(false)} closeLabel={e.close} />
                    <div className="space-y-3 p-4">
                        <Field label={e.paymentMethod}>
                            <Select value={methodId} onChange={(ev) => setMethodId(ev.target.value)}>
                                <option value="">{e.pickPaymentMethod}</option>
                                {methods.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                            </Select>
                        </Field>
                        <Field label={e.collectAmount}>
                            <Input type="number" min="0" value={collectAmount} onChange={(ev) => setCollectAmount(ev.target.value)} />
                        </Field>
                    </div>
                    <ModalFooter>
                        <Button variant="secondary" onClick={() => setCollectOpen(false)}>{e.cancel}</Button>
                        <Button onClick={() => void collect()} disabled={saving}>{e.collect}</Button>
                    </ModalFooter>
                </ModalShell>
            ) : null}
            <ConfirmDialog
                open={Boolean(waiveId)}
                title={e.waiveConfirmTitle}
                prompt={e.waiveConfirm}
                confirmLabel={e.waive}
                cancelLabel={e.cancel}
                loading={saving}
                danger
                onConfirm={() => void waive()}
                onCancel={() => setWaiveId(null)}
            />
        </PageShell>
    );
}
