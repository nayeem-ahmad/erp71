'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ClipboardCheck } from 'lucide-react';
import { createColumnHelper } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table';
import { Button, Field, Input, PageHeader, PageShell, Select } from '@/components/ui';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { modulePageBreadcrumbs } from '@/lib/page-breadcrumbs';
import { asList, educationErrorMessage, todayISO } from '../education-shared';

type Named = { id: string; name: string };
type Section = Named & { class?: Named };
type Row = { enrollmentId: string; enrollment_id?: string; roll_no?: number; rollNo?: number; name?: string; student?: { name?: string }; status: 'PRESENT' | 'LATE' | 'ABSENT' | 'LEAVE' };
type SummaryRow = { enrollmentId?: string; name?: string; student?: { name?: string }; roll_no?: number; rollNo?: number; percent?: number; present?: number };

const STATUSES = ['PRESENT', 'LATE', 'ABSENT', 'LEAVE'] as const;
const columnHelper = createColumnHelper<SummaryRow>();

export default function EducationAttendancePage() {
    const { t, fmt } = useI18n();
    const e = t.education;
    const searchParams = useSearchParams();
    const [sections, setSections] = useState<Section[]>([]);
    const [sectionId, setSectionId] = useState(searchParams.get('sectionId') ?? '');
    const [date, setDate] = useState(searchParams.get('date') ?? todayISO());
    const [rows, setRows] = useState<Row[]>([]);
    const [summary, setSummary] = useState<SummaryRow[]>([]);
    const [saving, setSaving] = useState(false);
    const [sectionLabel, setSectionLabel] = useState('');

    useEffect(() => {
        void api.getEducationSections({ limit: 100 }).then((data) => setSections(asList<Section>(data))).catch(() => setSections([]));
    }, []);

    const load = async () => {
        if (!sectionId || !date) return;
        try {
            const data = await api.getEducationAttendance({ sectionId, date });
            const list = asList<Row>(data?.rows ?? data);
            setRows(list.map((row) => ({
                ...row,
                enrollmentId: row.enrollmentId || row.enrollment_id || '',
                status: row.status || 'PRESENT',
            })));
            const section = sections.find((item) => item.id === sectionId);
            setSectionLabel(`${section?.class?.name ?? ''} ${section?.name ?? ''}`.trim());
            const summaryData = await api.getEducationAttendanceSummary({ sectionId, from: date, to: date, limit: 100 });
            setSummary(asList<SummaryRow>(summaryData));
        } catch (error: unknown) {
            toast.error(educationErrorMessage(error, e.errors, e.loadFailed));
        }
    };

    useEffect(() => {
        void load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sectionId, date, sections.length]);

    function setStatus(enrollmentId: string, status: Row['status']) {
        setRows((prev) => prev.map((row) => (row.enrollmentId === enrollmentId ? { ...row, status } : row)));
    }

    async function save() {
        if (!sectionId || !date) return;
        setSaving(true);
        try {
            await api.saveEducationAttendance({
                sectionId,
                date,
                rows: rows.map((row) => ({ enrollmentId: row.enrollmentId, status: row.status })),
            });
            toast.success(e.registerSaved);
            await load();
        } catch (error: unknown) {
            toast.error(educationErrorMessage(error, e.errors, e.registerFailed));
        } finally {
            setSaving(false);
        }
    }

    const columns = useMemo(() => [
        columnHelper.accessor((row) => row.roll_no ?? row.rollNo ?? '', { id: 'roll', header: e.rollNo }),
        columnHelper.accessor((row) => row.name || row.student?.name || '', { id: 'name', header: e.name }),
        columnHelper.accessor('percent', { header: e.percent, cell: (info) => `${info.getValue() ?? 0}` }),
    ], [e]);

    const heading = sectionId
        ? fmt(e.registerHeading, { section: sectionLabel || sectionId, date, count: rows.length })
        : e.attendanceTitle;

    return (
        <PageShell>
            <PageHeader
                title={e.attendanceTitle}
                subtitle={e.attendanceSubtitle}
                breadcrumbs={modulePageBreadcrumbs(t.dashboardHome.breadcrumbHome, t.sidebar.modules.education, e.attendanceTitle, 'education')}
            />
            <div className="space-y-4">
                <div className="grid gap-3 md:grid-cols-3">
                    <Field label={e.section}>
                        <Select value={sectionId} onChange={(ev) => setSectionId(ev.target.value)}>
                            <option value="">{e.pickSection}</option>
                            {sections.map((row) => <option key={row.id} value={row.id}>{(row.class?.name ?? '')} {row.name}</option>)}
                        </Select>
                    </Field>
                    <Field label={e.date}><Input type="date" value={date} onChange={(ev) => setDate(ev.target.value)} /></Field>
                </div>
                {!sectionId ? <p className="text-sm text-gray-500">{e.emptyRegister}</p> : (
                    <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-medium">{heading}</p>
                            <div className="flex gap-2">
                                <Button variant="secondary" onClick={() => setRows((prev) => prev.map((row) => ({ ...row, status: 'PRESENT' })))}>{e.allPresent}</Button>
                                <Button onClick={() => void save()} disabled={saving}>{e.saveRegister}</Button>
                            </div>
                        </div>
                        <ul className="space-y-2">
                            {rows.map((row) => (
                                <li key={row.enrollmentId} className="flex flex-wrap items-center gap-2 text-sm">
                                    <span className="w-8 text-gray-500">{row.roll_no ?? row.rollNo ?? ''}</span>
                                    <span className="min-w-[10rem] flex-1">{row.name || row.student?.name}</span>
                                    {STATUSES.map((status) => (
                                        <Button
                                            key={status}
                                            size="sm"
                                            variant={row.status === status ? 'tinted' : 'secondary'}
                                            onClick={() => setStatus(row.enrollmentId, status)}
                                        >
                                            {status === 'PRESENT' ? e.present : status === 'LATE' ? e.late : status === 'ABSENT' ? e.absent : e.leaveMark}
                                        </Button>
                                    ))}
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
                <DataTable
                    tableId="education-attendance-summary"
                    title={e.summaryTitle}
                    data={summary}
                    columns={columns}
                    emptyIcon={<ClipboardCheck className="h-16 w-16 text-gray-200" />}
                    emptyMessage={e.emptySummary}
                />
            </div>
        </PageShell>
    );
}
