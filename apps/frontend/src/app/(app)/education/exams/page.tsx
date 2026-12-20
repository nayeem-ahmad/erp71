'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { FileCheck } from 'lucide-react';
import { createColumnHelper } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table';
import { Button, Field, Input, PageHeader, PageShell, Select, StatusBadge } from '@/components/ui';
import ModalShell, { ModalFooter, ModalHeader } from '@/components/ModalShell';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { modulePageBreadcrumbs } from '@/lib/page-breadcrumbs';
import { asList, educationErrorMessage } from '../education-shared';

type Named = { id: string; name: string };
type ComponentRow = { name: string; source: 'MARKS' | 'ATTENDANCE'; weight: string; maxMarks: string; attemptCount: string; countBest: string; marksDueAt: string };
type Term = {
    id: string;
    name: string;
    status?: 'DRAFT' | 'OPEN' | 'PUBLISHED';
    starts_on?: string;
    ends_on?: string;
    result_mode?: 'MARKS' | 'GRADES' | 'BOTH';
    marks_due_at?: string;
    grade_scale_id?: string;
    class_ids?: string[];
    components?: Array<{ name?: string; source?: string; weight_percent?: number; max_marks?: number; attempt_count?: number; count_best?: number; marks_due_at?: string }>;
};

const columnHelper = createColumnHelper<Term>();
const TONE: Record<NonNullable<Term['status']>, 'neutral' | 'info' | 'success'> = { DRAFT: 'neutral', OPEN: 'info', PUBLISHED: 'success' };
const emptyComponent = (): ComponentRow => ({ name: 'Exam', source: 'MARKS', weight: '100', maxMarks: '100', attemptCount: '1', countBest: '1', marksDueAt: '' });

export default function EducationExamsPage() {
    const { t, fmt } = useI18n();
    const e = t.education;
    const [rows, setRows] = useState<Term[]>([]);
    const [loading, setLoading] = useState(true);
    const [open, setOpen] = useState(false);
    const [editing, setEditing] = useState<Term | null>(null);
    const [classes, setClasses] = useState<Named[]>([]);
    const [scales, setScales] = useState<Named[]>([]);
    const [form, setForm] = useState({ name: '', startsOn: '', endsOn: '', marksDueAt: '', resultMode: 'MARKS' as Term['result_mode'], gradeScaleId: '', classIds: [] as string[] });
    const [components, setComponents] = useState<ComponentRow[]>([emptyComponent()]);
    const [saving, setSaving] = useState(false);

    const weightSum = components.reduce((sum, row) => sum + (Number(row.weight) || 0), 0);

    const load = async () => {
        setLoading(true);
        try {
            const data = await api.getEducationExamTerms({ limit: 100 });
            setRows(asList<Term>(data));
        } catch (error: unknown) {
            toast.error(educationErrorMessage(error, e.errors, e.loadFailed));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void load();
        void api.getEducationClasses({ limit: 100 }).then((data) => setClasses(asList<Named>(data))).catch(() => setClasses([]));
        void api.getEducationGradeScales({ limit: 100 }).then((data) => setScales(asList<Named>(data))).catch(() => setScales([]));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    function startNew() {
        setEditing(null);
        setForm({ name: '', startsOn: '', endsOn: '', marksDueAt: '', resultMode: 'MARKS', gradeScaleId: '', classIds: [] });
        setComponents([emptyComponent()]);
        setOpen(true);
    }

    function startEdit(term: Term) {
        setEditing(term);
        setForm({
            name: term.name,
            startsOn: term.starts_on ?? '',
            endsOn: term.ends_on ?? '',
            marksDueAt: term.marks_due_at ?? '',
            resultMode: term.result_mode ?? 'MARKS',
            gradeScaleId: term.grade_scale_id ?? '',
            classIds: term.class_ids ?? [],
        });
        setComponents((term.components ?? []).length
            ? (term.components ?? []).map((row) => ({
                name: row.name ?? '',
                source: (row.source as ComponentRow['source']) || 'MARKS',
                weight: String(row.weight_percent ?? 0),
                maxMarks: String(row.max_marks ?? 100),
                attemptCount: String(row.attempt_count ?? 1),
                countBest: String(row.count_best ?? 1),
                marksDueAt: row.marks_due_at ?? '',
            }))
            : [emptyComponent()]);
        setOpen(true);
    }

    async function saveTerm() {
        setSaving(true);
        try {
            const payload = {
                name: form.name.trim(),
                startsOn: form.startsOn || undefined,
                endsOn: form.endsOn || undefined,
                marksDueAt: form.marksDueAt || undefined,
                resultMode: form.resultMode,
                gradeScaleId: form.resultMode === 'MARKS' ? undefined : form.gradeScaleId || undefined,
                classIds: form.classIds,
                components: components.map((row, index) => ({
                    name: row.name.trim(),
                    source: row.source,
                    weightPercent: Number(row.weight) || 0,
                    maxMarks: row.source === 'MARKS' ? Number(row.maxMarks) || 100 : undefined,
                    attemptCount: row.source === 'MARKS' ? Number(row.attemptCount) || 1 : undefined,
                    countBest: row.source === 'MARKS' ? Number(row.countBest) || 1 : undefined,
                    marksDueAt: row.marksDueAt || undefined,
                    sortOrder: index,
                })),
            };
            if (editing) await api.updateEducationExamTerm(editing.id, payload);
            else await api.createEducationExamTerm(payload);
            toast.success(e.saved);
            setOpen(false);
            await load();
        } catch (error: unknown) {
            toast.error(educationErrorMessage(error, e.errors, e.saveFailed));
        } finally {
            setSaving(false);
        }
    }

    const columns = useMemo(() => [
        columnHelper.accessor('name', {
            header: e.termName,
            cell: (info) => {
                const term = info.row.original;
                return term.status === 'OPEN'
                    ? <Link href={routes.education.examMarkbook(term.id)} className="text-blue-600 hover:underline">{info.getValue()}</Link>
                    : info.getValue();
            },
        }),
        columnHelper.accessor('status', {
            header: e.status,
            cell: (info) => {
                const value = info.getValue() ?? 'DRAFT';
                return <StatusBadge tone={TONE[value]}>{e.termStatuses[value]}</StatusBadge>;
            },
        }),
        columnHelper.accessor('result_mode', {
            header: e.resultMode,
            cell: (info) => e.resultModes[info.getValue() ?? 'MARKS'],
            meta: { hideOnMobile: true },
        }),
        columnHelper.display({
            id: 'actions',
            header: '',
            cell: (info) => {
                const term = info.row.original;
                return (
                    <div className="flex flex-wrap gap-1">
                        {term.status === 'DRAFT' ? <Button size="sm" variant="secondary" onClick={() => startEdit(term)}>{e.edit}</Button> : null}
                        {term.status === 'DRAFT' ? <Button size="sm" onClick={() => void api.openEducationExamTerm(term.id).then(() => { toast.success(e.opened); return load(); }).catch((error: unknown) => toast.error(educationErrorMessage(error, e.errors, e.openFailed)))}>{e.openTerm}</Button> : null}
                        {term.status === 'OPEN' ? <Button size="sm" onClick={() => void api.publishEducationExamTerm(term.id).then(() => { toast.success(e.published); return load(); }).catch((error: unknown) => toast.error(educationErrorMessage(error, e.errors, e.publishFailed)))}>{e.publishTerm}</Button> : null}
                    </div>
                );
            },
        }),
    ], [e]);

    return (
        <PageShell>
            <PageHeader
                title={e.examsTitle}
                subtitle={e.examsSubtitle}
                breadcrumbs={modulePageBreadcrumbs(t.dashboardHome.breadcrumbHome, t.sidebar.modules.education, e.examsTitle, 'education')}
                actions={<Button onClick={startNew}>{e.newTerm}</Button>}
            />
            <DataTable
                tableId="education-exams"
                title={e.examsTitle}
                data={rows}
                columns={columns}
                isLoading={loading}
                emptyIcon={<FileCheck className="h-16 w-16 text-gray-200" />}
                emptyMessage={e.emptyExams}
            />
            {open ? (
                <ModalShell size="lg" onBackdropClick={() => setOpen(false)} dismissOnBackdrop={false}>
                    <ModalHeader title={editing ? e.edit : e.newTerm} onClose={() => setOpen(false)} closeLabel={e.close} />
                    <div className="space-y-3 overflow-y-auto p-4">
                        <div className="grid gap-3 md:grid-cols-2">
                            <Field label={e.termName}><Input value={form.name} onChange={(ev) => setForm({ ...form, name: ev.target.value })} /></Field>
                            <Field label={e.resultMode}>
                                <Select value={form.resultMode} onChange={(ev) => setForm({ ...form, resultMode: ev.target.value as Term['result_mode'] })}>
                                    {(['MARKS', 'GRADES', 'BOTH'] as const).map((value) => <option key={value} value={value}>{e.resultModes[value]}</option>)}
                                </Select>
                            </Field>
                            <Field label={e.startsOn}><Input type="date" value={form.startsOn} onChange={(ev) => setForm({ ...form, startsOn: ev.target.value })} /></Field>
                            <Field label={e.endsOn}><Input type="date" value={form.endsOn} onChange={(ev) => setForm({ ...form, endsOn: ev.target.value })} /></Field>
                            <Field label={e.marksDeadline}><Input type="datetime-local" value={form.marksDueAt} onChange={(ev) => setForm({ ...form, marksDueAt: ev.target.value })} /></Field>
                            {form.resultMode !== 'MARKS' ? (
                                <Field label={e.gradeScale}>
                                    <Select value={form.gradeScaleId} onChange={(ev) => setForm({ ...form, gradeScaleId: ev.target.value })}>
                                        <option value="">{e.pickScale}</option>
                                        {scales.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                                    </Select>
                                </Field>
                            ) : null}
                        </div>
                        <Field label={e.classFilter}>
                            <Select value={form.classIds[0] ?? ''} onChange={(ev) => setForm({ ...form, classIds: ev.target.value ? [ev.target.value] : [] })}>
                                <option value="">{e.allClasses}</option>
                                {classes.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                            </Select>
                        </Field>
                        <div>
                            <div className="mb-2 flex items-center justify-between">
                                <p className="text-sm font-medium">{e.componentsTitle}</p>
                                <p className={`text-xs ${weightSum === 100 ? 'text-emerald-700' : 'text-amber-700'}`}>{fmt(e.weightsSum, { sum: weightSum })}</p>
                            </div>
                            {components.map((row, index) => (
                                <div key={index} className="mb-2 grid gap-2 md:grid-cols-6">
                                    <Input value={row.name} onChange={(ev) => setComponents((prev) => prev.map((item, i) => i === index ? { ...item, name: ev.target.value } : item))} placeholder={e.componentName} />
                                    <Select value={row.source} onChange={(ev) => setComponents((prev) => prev.map((item, i) => i === index ? { ...item, source: ev.target.value as ComponentRow['source'] } : item))}>
                                        <option value="MARKS">{e.sources.MARKS}</option>
                                        <option value="ATTENDANCE">{e.sources.ATTENDANCE}</option>
                                    </Select>
                                    <Input type="number" value={row.weight} onChange={(ev) => setComponents((prev) => prev.map((item, i) => i === index ? { ...item, weight: ev.target.value } : item))} placeholder={e.weight} />
                                    <Input type="number" value={row.maxMarks} onChange={(ev) => setComponents((prev) => prev.map((item, i) => i === index ? { ...item, maxMarks: ev.target.value } : item))} placeholder={e.maxMarks} />
                                    <Input type="number" value={row.attemptCount} onChange={(ev) => setComponents((prev) => prev.map((item, i) => i === index ? { ...item, attemptCount: ev.target.value } : item))} placeholder={e.attemptCount} />
                                    <Input type="datetime-local" value={row.marksDueAt} onChange={(ev) => setComponents((prev) => prev.map((item, i) => i === index ? { ...item, marksDueAt: ev.target.value } : item))} />
                                </div>
                            ))}
                            <Button variant="secondary" size="sm" onClick={() => setComponents((prev) => [...prev, { ...emptyComponent(), name: '', weight: '0' }])}>{e.addComponent}</Button>
                        </div>
                    </div>
                    <ModalFooter>
                        <Button variant="secondary" onClick={() => setOpen(false)}>{e.cancel}</Button>
                        <Button onClick={() => void saveTerm()} disabled={saving}>{e.saveTerm}</Button>
                    </ModalFooter>
                </ModalShell>
            ) : null}
        </PageShell>
    );
}
