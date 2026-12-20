'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
    BookOpen,
    CalendarDays,
    ClipboardCheck,
    FileCheck,
    Settings,
    Users,
    Wallet,
} from 'lucide-react';
import { PageShell, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { modulePageBreadcrumbs } from '@/lib/page-breadcrumbs';
import { educationErrorMessage, pick } from './education-shared';

const SHORTCUTS = [
    { href: routes.education.myClasses, icon: BookOpen, labelKey: 'educationMyClasses' as const },
    { href: routes.education.students, icon: Users, labelKey: 'educationStudents' as const },
    { href: routes.education.fees, icon: Wallet, labelKey: 'educationFees' as const },
    { href: routes.education.schedule, icon: CalendarDays, labelKey: 'educationSchedule' as const },
    { href: routes.education.attendance, icon: ClipboardCheck, labelKey: 'educationAttendance' as const },
    { href: routes.education.exams, icon: FileCheck, labelKey: 'educationExams' as const },
    { href: routes.education.setup, icon: Settings, labelKey: 'educationSetup' as const },
];

type HubSummary = {
    studentsThisYear?: number;
    students_this_year?: number;
    feesDue?: number;
    fees_due?: number;
    absencesToday?: number;
    absences_today?: number;
    openExamTerm?: { id?: string; name?: string } | string | null;
    open_exam_term?: { id?: string; name?: string } | string | null;
    currentYear?: { id?: string; name?: string } | null;
    current_year?: { id?: string; name?: string } | null;
};

export default function EducationHubPage() {
    const { t } = useI18n();
    const e = t.education;
    const title = t.sidebar.modules.education;
    const [summary, setSummary] = useState<HubSummary | null>(null);

    useEffect(() => {
        void api.getEducationHubSummary()
            .then((row) => setSummary(row ?? {}))
            .catch((error: unknown) => {
                toast.error(educationErrorMessage(error, e.errors, e.loadFailed));
                setSummary({});
            });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const row = (summary ?? {}) as Record<string, unknown>;
    const students = Number(pick(row, 'studentsThisYear', 'students_this_year') ?? 0);
    const feesDue = Number(pick(row, 'feesDue', 'fees_due') ?? 0);
    const absences = Number(pick(row, 'absencesToday', 'absences_today') ?? 0);
    const openTermRaw = pick<HubSummary['openExamTerm']>(row, 'openExamTerm', 'open_exam_term');
    const openTerm = typeof openTermRaw === 'string'
        ? openTermRaw
        : openTermRaw && typeof openTermRaw === 'object'
            ? openTermRaw.name || null
            : null;
    const currentYear = pick<{ id?: string; name?: string }>(row, 'currentYear', 'current_year');
    const hasYear = Boolean(currentYear?.id || currentYear?.name);

    const counts = [
        { id: 'students', label: e.studentsThisYear, value: String(students) },
        { id: 'fees', label: e.feesDue, value: String(feesDue) },
        { id: 'absences', label: e.absencesToday, value: String(absences) },
        { id: 'term', label: e.openExamTerm, value: openTerm || e.none },
    ];

    return (
        <PageShell>
            <PageHeader
                title={title}
                subtitle={e.hubSubtitle}
                breadcrumbs={modulePageBreadcrumbs(
                    t.dashboardHome.breadcrumbHome,
                    t.sidebar.modules.education,
                    t.sidebar.modules.education,
                    'education',
                )}
            />
            <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {counts.map((item) => (
                        <div key={item.id} className="rounded-lg border border-gray-200 bg-white p-3">
                            <p className="text-xs text-gray-500">{item.label}</p>
                            <p className="mt-0.5 text-sm font-semibold text-gray-900">{item.value}</p>
                        </div>
                    ))}
                </div>
                {!hasYear && summary !== null ? (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                        <p className="font-medium">{e.emptyYear}</p>
                        <p className="mt-1 text-xs">{e.emptyYearNext}</p>
                        <Link href={routes.education.setup} className="mt-2 inline-flex min-h-touch items-center text-sm text-blue-600 hover:underline">
                            {t.sidebar.items.educationSetup}
                        </Link>
                    </div>
                ) : null}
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
            </div>
        </PageShell>
    );
}
