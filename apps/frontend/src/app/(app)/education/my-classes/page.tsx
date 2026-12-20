'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BookOpen } from 'lucide-react';
import { buttonClassName, PageHeader, PageShell } from '@/components/ui';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { formatDate, formatDateTime } from '@/lib/format';
import { modulePageBreadcrumbs } from '@/lib/page-breadcrumbs';
import { asList, educationErrorMessage, pick, type Weekday } from '../education-shared';

type PeriodCell = {
    periodId?: string;
    period_id?: string;
    periodName?: string;
    name?: string;
    startsAt?: string;
    starts_at?: string;
    sectionId?: string;
    section_id?: string;
    sectionName?: string;
    section_name?: string;
    subjectName?: string;
    subject_name?: string;
    isBreak?: boolean;
    is_break?: boolean;
    isHomeroom?: boolean;
    is_homeroom?: boolean;
    offeringId?: string;
    offering_id?: string;
    termId?: string;
    term_id?: string;
    room?: string;
};

type ClassRow = {
    kind?: string;
    sectionId?: string;
    section_id?: string;
    sectionName?: string;
    section_name?: string;
    studentCount?: number;
    student_count?: number;
    registerSavedToday?: boolean;
    register_saved_today?: boolean;
    offeringId?: string;
    offering_id?: string;
    subjectName?: string;
    subject_name?: string;
    termName?: string;
    term_name?: string;
    termId?: string;
    term_id?: string;
    dueAt?: string;
    due_at?: string;
    overdue?: boolean;
    marked?: number;
    total?: number;
};

export default function EducationMyClassesPage() {
    const { t, fmt, locale } = useI18n();
    const e = t.education;
    const [today, setToday] = useState<{ date?: string; weekday?: Weekday; periods?: PeriodCell[] } | null>(null);
    const [week, setWeek] = useState<{ weekdays?: Weekday[]; periods?: Array<{ id: string; name: string }>; cells?: Record<string, Record<string, PeriodCell>> } | null>(null);
    const [classes, setClasses] = useState<ClassRow[]>([]);
    const [loaded, setLoaded] = useState(false);

    useEffect(() => {
        void api.getEducationMyClasses()
            .then((data) => {
                const row = (data ?? {}) as Record<string, unknown>;
                setToday((pick(row, 'today') as typeof today) ?? null);
                setWeek((pick(row, 'week', 'thisWeek', 'this_week') as typeof week) ?? null);
                setClasses(asList<ClassRow>(pick(row, 'classes', 'myClasses', 'my_classes') ?? []));
            })
            .catch((error: unknown) => toast.error(educationErrorMessage(error, e.errors, e.loadFailed)))
            .finally(() => setLoaded(true));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const empty = loaded && !(today?.periods?.length) && !(classes.length);

    return (
        <PageShell>
            <PageHeader
                title={e.myClassesTitle}
                subtitle={e.myClassesSubtitle}
                breadcrumbs={modulePageBreadcrumbs(t.dashboardHome.breadcrumbHome, t.sidebar.modules.education, e.myClassesTitle, 'education')}
            />
            {empty ? (
                <div className="rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-600">
                    <BookOpen className="mb-2 h-8 w-8 text-gray-300" aria-hidden />
                    <p>{e.emptyMyClasses}</p>
                </div>
            ) : (
                <div className="space-y-4">
                    <section className="rounded-lg border border-gray-200 bg-white p-3">
                        <h2 className="text-sm font-semibold">{e.today}{today?.date ? ` · ${formatDate(today.date, locale)}` : ''}</h2>
                        <ul className="mt-2 space-y-2 text-sm">
                            {(today?.periods ?? []).map((period, index) => {
                                const starts = period.startsAt || period.starts_at || '';
                                const name = period.periodName || period.name || String(index + 1);
                                const section = period.sectionName || period.section_name || '';
                                const subject = period.subjectName || period.subject_name || '';
                                const isBreak = period.isBreak || period.is_break;
                                const isHomeroom = period.isHomeroom || period.is_homeroom;
                                const sectionId = period.sectionId || period.section_id;
                                const offeringId = period.offeringId || period.offering_id;
                                const termId = period.termId || period.term_id;
                                return (
                                    <li key={`${name}-${index}`} className="flex flex-wrap items-center gap-2">
                                        <span className="w-14 text-gray-500">{starts}</span>
                                        <span className="w-8">{name}</span>
                                        <span className="flex-1">{section} {isBreak ? e.breakPeriod : isHomeroom ? e.homeroom : subject} {period.room ?? ''}</span>
                                        {isHomeroom && sectionId ? (
                                            <Link href={`${routes.education.attendance}?sectionId=${sectionId}`} className={buttonClassName({ variant: 'primary', size: 'sm' })}>{e.openRegister}</Link>
                                        ) : null}
                                        {offeringId && termId ? (
                                            <Link href={`${routes.education.examMarkbook(termId)}?offeringId=${offeringId}`} className="text-sm text-blue-600 hover:underline">{e.openMarkbook}</Link>
                                        ) : null}
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                    {week?.weekdays?.length ? (
                        <section className="overflow-x-auto rounded-lg border border-gray-200 bg-white p-3">
                            <h2 className="mb-2 text-sm font-semibold">{e.thisWeek}</h2>
                            <table className="min-w-full text-xs">
                                <thead>
                                    <tr>
                                        <th className="p-2 text-start">{e.period}</th>
                                        {week.weekdays.map((day) => <th key={day} className="p-2 text-start">{e.weekdaysShort[day]}</th>)}
                                    </tr>
                                </thead>
                                <tbody>
                                    {(week.periods ?? []).map((period) => (
                                        <tr key={period.id} className="border-t border-gray-100">
                                            <td className="p-2">{period.name}</td>
                                            {week.weekdays!.map((day) => {
                                                const cell = week.cells?.[day]?.[period.id];
                                                const label = cell?.isBreak || cell?.is_break ? e.breakPeriod : (cell?.sectionName || cell?.section_name || cell?.subjectName || cell?.subject_name || '');
                                                return <td key={day} className="p-2">{label}</td>;
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </section>
                    ) : null}
                    <section className="rounded-lg border border-gray-200 bg-white p-3">
                        <h2 className="text-sm font-semibold">{e.myClassesList}</h2>
                        <ul className="mt-2 space-y-2 text-sm">
                            {classes.map((row, index) => {
                                const sectionId = row.sectionId || row.section_id;
                                const sectionName = row.sectionName || row.section_name;
                                const subject = row.subjectName || row.subject_name;
                                const termId = row.termId || row.term_id;
                                const offeringId = row.offeringId || row.offering_id;
                                const dueAt = row.dueAt || row.due_at;
                                const saved = row.registerSavedToday ?? row.register_saved_today;
                                return (
                                    <li key={`${sectionId}-${index}`} className="flex flex-wrap items-center gap-2">
                                        <span className="flex-1 font-medium">{sectionName} {subject ? `· ${subject}` : `· ${e.classTeacher}`}</span>
                                        {row.studentCount || row.student_count ? <span className="text-gray-500">{row.studentCount ?? row.student_count} {e.studentsCount}</span> : null}
                                        {saved === false ? <span className="text-amber-700">{e.registerNotSaved}</span> : null}
                                        {dueAt ? <span className={row.overdue ? 'text-red-700' : 'text-gray-500'}>{row.overdue ? e.overdue : fmt(e.dueAt, { when: formatDateTime(dueAt, locale) })}</span> : null}
                                        {typeof row.marked === 'number' && typeof row.total === 'number' ? <span>{fmt(e.ofStudents, { done: row.marked, total: row.total })}</span> : null}
                                        {sectionId ? <Link href={`${routes.education.attendance}?sectionId=${sectionId}`} className="text-blue-600 hover:underline">{e.openRegister}</Link> : null}
                                        {termId && offeringId ? <Link href={`${routes.education.examMarkbook(termId)}?offeringId=${offeringId}`} className="text-blue-600 hover:underline">{e.openMarkbook}</Link> : null}
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                </div>
            )}
        </PageShell>
    );
}
