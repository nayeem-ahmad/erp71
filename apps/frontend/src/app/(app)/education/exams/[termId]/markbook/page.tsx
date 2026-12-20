'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { Button, Field, Input, PageHeader, PageShell, Select } from '@/components/ui';
import ModalShell, { ModalFooter, ModalHeader } from '@/components/ModalShell';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { nestedPageBreadcrumbs } from '@/lib/page-breadcrumbs';
import { routes } from '@/lib/routes';
import { formatDateTime } from '@/lib/format';
import { asList, educationErrorMessage } from '../../../education-shared';

type StudentRow = {
    enrollmentId: string;
    roll_no?: number;
    name?: string;
    student?: { name?: string };
    attendance_percent?: number;
    total?: number;
    grade?: string;
    marks?: Record<string, Array<{ attemptNo: number; marks?: number | null; isAbsent?: boolean }>>;
};

type Column = {
    id: string;
    component_id?: string;
    name?: string;
    max_marks?: number;
    attempt_count?: number;
    count_best?: number;
    marks_due_at?: string;
    locked_for_teacher?: boolean;
};

type Markbook = {
    term?: { id: string; name: string; result_mode?: 'MARKS' | 'GRADES' | 'BOTH'; marks_due_at?: string; status?: string };
    offering?: { id: string; subject?: { name?: string }; section?: { name?: string; class?: { name?: string } } };
    columns?: Column[];
    rows?: StudentRow[];
    is_teacher?: boolean;
    deadline_passed?: boolean;
};

export default function EducationMarkbookPage() {
    const { t } = useI18n();
    const e = t.education;
    const params = useParams<{ termId: string }>();
    const searchParams = useSearchParams();
    const termId = params.termId;
    const [offeringId, setOfferingId] = useState(searchParams.get('offeringId') ?? '');
    const [offerings, setOfferings] = useState<Array<{ id: string; subject?: { name?: string }; section?: { name?: string; class?: { name?: string } } }>>([]);
    const [book, setBook] = useState<Markbook | null>(null);
    const [draft, setDraft] = useState<Record<string, Record<string, Record<number, { marks: string; isAbsent: boolean }>>>>({});
    const [attemptsOpen, setAttemptsOpen] = useState<Column | null>(null);
    const [attemptCount, setAttemptCount] = useState('1');
    const [countBest, setCountBest] = useState('1');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        void api.getEducationOfferings({ limit: 100 }).then((data) => setOfferings(asList(data))).catch(() => setOfferings([]));
    }, []);

    const load = async () => {
        if (!offeringId) return;
        try {
            const data = await api.getEducationExamColumns({ termId, offeringId });
            setBook(data);
            const next: typeof draft = {};
            for (const row of asList<StudentRow>(data?.rows ?? data?.students)) {
                const enrollmentId = row.enrollmentId;
                next[enrollmentId] = {};
                for (const column of asList<Column>(data?.columns)) {
                    next[enrollmentId][column.id] = {};
                    const attempts = row.marks?.[column.id] ?? [];
                    const count = column.attempt_count ?? 1;
                    for (let i = 1; i <= count; i += 1) {
                        const existing = attempts.find((item) => item.attemptNo === i);
                        next[enrollmentId][column.id][i] = { marks: existing?.marks != null ? String(existing.marks) : '', isAbsent: Boolean(existing?.isAbsent) };
                    }
                }
            }
            setDraft(next);
        } catch (error: unknown) {
            toast.error(educationErrorMessage(error, e.errors, e.loadFailed));
        }
    };

    useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [termId, offeringId]);

    const columns = book?.columns ?? [];
    const students = asList<StudentRow>(book?.rows);
    const resultMode = book?.term?.result_mode ?? 'BOTH';
    const showGrade = resultMode !== 'MARKS';
    const teacherLocked = Boolean(book?.is_teacher && book?.deadline_passed);
    const dueAt = book?.term?.marks_due_at;

    async function save() {
        setSaving(true);
        try {
            for (const column of columns) {
                if (column.locked_for_teacher && book?.is_teacher) continue;
                const count = column.attempt_count ?? 1;
                for (let attemptNo = 1; attemptNo <= count; attemptNo += 1) {
                    await api.putEducationExamMarks({
                        columnId: column.id,
                        attemptNo,
                        rows: students.map((row) => {
                            const cell = draft[row.enrollmentId]?.[column.id]?.[attemptNo];
                            return {
                                enrollmentId: row.enrollmentId,
                                marks: cell?.isAbsent ? null : (cell?.marks === '' ? null : Number(cell?.marks)),
                                isAbsent: Boolean(cell?.isAbsent),
                            };
                        }),
                    });
                }
            }
            toast.success(e.marksSaved);
            await load();
        } catch (error: unknown) {
            toast.error(educationErrorMessage(error, e.errors, e.marksFailed));
        } finally {
            setSaving(false);
        }
    }

    async function saveAttempts() {
        if (!attemptsOpen) return;
        setSaving(true);
        try {
            await api.patchEducationExamColumnAttempts(attemptsOpen.id, { attemptCount: Number(attemptCount) || 1, countBest: Number(countBest) || 1 });
            setAttemptsOpen(null);
            toast.success(e.saved);
            await load();
        } catch (error: unknown) {
            toast.error(educationErrorMessage(error, e.errors, e.saveFailed));
        } finally {
            setSaving(false);
        }
    }

    const title = useMemo(() => {
        const term = book?.term?.name ?? e.markbookTitle;
        const klass = book?.offering?.section?.class?.name ?? '';
        const section = book?.offering?.section?.name ?? '';
        const subject = book?.offering?.subject?.name ?? '';
        return [term, klass && section ? `${klass} ${section}` : '', subject].filter(Boolean).join('  ·  ');
    }, [book, e.markbookTitle]);

    return (
        <PageShell>
            <PageHeader
                title={title}
                subtitle={dueAt ? `${e.due} ${formatDateTime(dueAt)}` : e.markbookTitle}
                breadcrumbs={nestedPageBreadcrumbs(t.dashboardHome.breadcrumbHome, t.sidebar.modules.education, 'education', [{ label: e.examsTitle, href: routes.education.exams }], e.markbookTitle)}
                actions={!teacherLocked ? <Button onClick={() => void save()} disabled={saving}>{e.saveMarks}</Button> : <span className="text-xs text-gray-500">{e.deadlineLocked}</span>}
            />
            <div className="space-y-3">
                <Field label={e.offeringSubject}>
                    <Select value={offeringId} onChange={(ev) => setOfferingId(ev.target.value)}>
                        <option value="">{e.pickOffering}</option>
                        {offerings.map((row) => <option key={row.id} value={row.id}>{(row.section?.class?.name ?? '')} {row.section?.name} · {row.subject?.name}</option>)}
                    </Select>
                </Field>
                {columns.map((column) => (
                    <p key={column.id} className="text-xs text-gray-600">
                        {column.name}: {column.attempt_count ?? 1} {e.attemptsTitle.toLowerCase()}, {e.countBestLabel.toLowerCase()} {column.count_best ?? 1}
                        {' '}
                        <Button size="sm" variant="ghost" onClick={() => { setAttemptsOpen(column); setAttemptCount(String(column.attempt_count ?? 1)); setCountBest(String(column.count_best ?? 1)); }}>{e.changeAttempts}</Button>
                    </p>
                ))}
                <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
                    <table className="min-w-full text-xs">
                        <thead>
                            <tr>
                                <th className="p-2 text-start">{e.rollNo}</th>
                                <th className="p-2 text-start">{e.name}</th>
                                {columns.flatMap((column) => Array.from({ length: column.attempt_count ?? 1 }, (_, i) => (
                                    <th key={`${column.id}-${i + 1}`} className="p-2 text-start">{column.name}{((column.attempt_count ?? 1) > 1) ? ` ${i + 1}` : ''} /{column.max_marks ?? 100}</th>
                                )))}
                                <th className="p-2 text-start">{e.attendancePct}</th>
                                <th className="p-2 text-start">{e.total}</th>
                                {showGrade ? <th className="p-2 text-start">{e.grade}</th> : null}
                            </tr>
                        </thead>
                        <tbody>
                            {students.map((row) => (
                                <tr key={row.enrollmentId} className="border-t border-gray-100">
                                    <td className="p-2">{row.roll_no}</td>
                                    <td className="p-2">{row.name || row.student?.name}</td>
                                    {columns.flatMap((column) => Array.from({ length: column.attempt_count ?? 1 }, (_, i) => {
                                        const attemptNo = i + 1;
                                        const cell = draft[row.enrollmentId]?.[column.id]?.[attemptNo];
                                        const locked = teacherLocked || (column.locked_for_teacher && book?.is_teacher);
                                        return (
                                            <td key={`${column.id}-${attemptNo}`} className="p-1">
                                                <label className="flex items-center gap-1">
                                                    <Input
                                                        type="number"
                                                        disabled={locked || cell?.isAbsent}
                                                        value={cell?.isAbsent ? '' : (cell?.marks ?? '')}
                                                        onChange={(ev) => setDraft((prev) => ({
                                                            ...prev,
                                                            [row.enrollmentId]: {
                                                                ...prev[row.enrollmentId],
                                                                [column.id]: {
                                                                    ...prev[row.enrollmentId]?.[column.id],
                                                                    [attemptNo]: { marks: ev.target.value, isAbsent: false },
                                                                },
                                                            },
                                                        }))}
                                                    />
                                                    <Button size="sm" variant={cell?.isAbsent ? 'tinted' : 'ghost'} disabled={locked} onClick={() => setDraft((prev) => ({
                                                        ...prev,
                                                        [row.enrollmentId]: {
                                                            ...prev[row.enrollmentId],
                                                            [column.id]: {
                                                                ...prev[row.enrollmentId]?.[column.id],
                                                                [attemptNo]: { marks: '', isAbsent: !cell?.isAbsent },
                                                            },
                                                        },
                                                    }))}>{e.absentMark}</Button>
                                                </label>
                                            </td>
                                        );
                                    }))}
                                    <td className="p-2">{row.attendance_percent ?? '—'}</td>
                                    <td className="p-2">{row.total ?? '—'}</td>
                                    {showGrade ? <td className="p-2">{row.grade ?? ''}</td> : null}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
            {attemptsOpen ? (
                <ModalShell onBackdropClick={() => setAttemptsOpen(null)}>
                    <ModalHeader title={e.attemptsTitle} onClose={() => setAttemptsOpen(null)} closeLabel={e.close} />
                    <div className="space-y-3 p-4">
                        <Field label={e.attemptCountLabel}><Input type="number" min="1" max="12" value={attemptCount} onChange={(ev) => setAttemptCount(ev.target.value)} /></Field>
                        <Field label={e.countBestLabel}><Input type="number" min="1" max="12" value={countBest} onChange={(ev) => setCountBest(ev.target.value)} /></Field>
                    </div>
                    <ModalFooter>
                        <Button variant="secondary" onClick={() => setAttemptsOpen(null)}>{e.cancel}</Button>
                        <Button onClick={() => void saveAttempts()} disabled={saving}>{e.save}</Button>
                    </ModalFooter>
                </ModalShell>
            ) : null}
        </PageShell>
    );
}
