'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ClipboardCheck, Eye, Printer, Users, Wallet } from 'lucide-react';
import { createColumnHelper } from '@tanstack/react-table';
import { DataTable, type ListFilter } from '@/components/data-table';
import { buttonClassName, PageHeader, PageShell, StatusBadge } from '@/components/ui';
import { RowActionButton, RowActions } from '@/components/table';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { modulePageBreadcrumbs } from '@/lib/page-breadcrumbs';
import { letterHtml, printEducationDocument } from '@/lib/education-print';
import { asList, educationErrorMessage } from '../education-shared';

type StudentRow = {
    id: string;
    student_number?: string;
    name: string;
    status?: 'ACTIVE' | 'INACTIVE' | 'LEFT' | 'ALUMNI';
    enrollments?: Array<{
        id?: string;
        roll_no?: number;
        section?: { id?: string; name?: string; class?: { id?: string; name?: string }; academic_year?: { id?: string; name?: string } };
        academic_year?: { id?: string; name?: string };
    }>;
    guardian?: { name?: string };
    guardian_customer?: { name?: string };
};

type Named = { id: string; name: string };
type Section = Named & { class?: Named; academic_year_id?: string; class_id?: string };

const columnHelper = createColumnHelper<StudentRow>();
const TONE: Record<NonNullable<StudentRow['status']>, 'success' | 'neutral' | 'warning' | 'info'> = {
    ACTIVE: 'success',
    INACTIVE: 'neutral',
    LEFT: 'warning',
    ALUMNI: 'info',
};

export default function EducationStudentsPage() {
    const { t } = useI18n();
    const e = t.education;
    const [rows, setRows] = useState<StudentRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [years, setYears] = useState<Named[]>([]);
    const [classes, setClasses] = useState<Named[]>([]);
    const [sections, setSections] = useState<Section[]>([]);
    const [yearId, setYearId] = useState('');
    const [classId, setClassId] = useState('');
    const [sectionId, setSectionId] = useState('');
    const [status, setStatus] = useState('');

    const load = async () => {
        setLoading(true);
        try {
            const data = await api.getEducationStudents({
                yearId: yearId || undefined,
                classId: classId || undefined,
                sectionId: sectionId || undefined,
                status: status || undefined,
                limit: 100,
            });
            setRows(asList<StudentRow>(data));
        } catch (error: unknown) {
            toast.error(educationErrorMessage(error, e.errors, e.loadFailed));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void api.getEducationYears({ limit: 100 }).then((data) => setYears(asList<Named>(data))).catch(() => setYears([]));
        void api.getEducationClasses({ limit: 100 }).then((data) => setClasses(asList<Named>(data))).catch(() => setClasses([]));
        void api.getEducationSections({ limit: 100 }).then((data) => setSections(asList<Section>(data))).catch(() => setSections([]));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        void load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [yearId, classId, sectionId, status]);

    const enrollment = (row: StudentRow) => row.enrollments?.[0];

    const columns = useMemo(
        () => [
            columnHelper.accessor('student_number', {
                header: e.studentNumber,
                cell: (info) => (
                    <Link href={routes.education.studentDetail(info.row.original.id)} className="text-blue-600 hover:underline">
                        {info.getValue() || info.row.original.name}
                    </Link>
                ),
            }),
            columnHelper.accessor('name', { header: e.name }),
            columnHelper.accessor((row) => enrollment(row)?.section?.class?.name ?? '', { id: 'class', header: e.classLabel, meta: { hideOnMobile: true } }),
            columnHelper.accessor((row) => enrollment(row)?.section?.name ?? '', { id: 'section', header: e.section, meta: { hideOnMobile: true } }),
            columnHelper.accessor((row) => enrollment(row)?.roll_no ?? '', { id: 'roll', header: e.rollNo }),
            columnHelper.accessor((row) => row.guardian?.name || row.guardian_customer?.name || '', { id: 'guardian', header: e.guardian, meta: { hideOnMobile: true } }),
            columnHelper.accessor('status', {
                header: e.status,
                cell: (info) => {
                    const value = info.getValue() ?? 'ACTIVE';
                    return <StatusBadge tone={TONE[value]}>{e.studentStatuses[value]}</StatusBadge>;
                },
            }),
            columnHelper.display({
                id: 'actions',
                header: '',
                cell: (info) => {
                    const row = info.row.original;
                    const section = enrollment(row)?.section;
                    return (
                        <RowActions>
                            <RowActionButton icon={<Eye />} label={e.open} href={routes.education.studentDetail(row.id)} />
                            <RowActionButton icon={<Wallet />} label={e.collect} href={`${routes.education.fees}?studentId=${row.id}`} />
                            <RowActionButton icon={<ClipboardCheck />} label={e.register} href={section?.id ? `${routes.education.attendance}?sectionId=${section.id}` : routes.education.attendance} />
                            <RowActionButton icon={<Printer />} label={e.printTc} onClick={() => {
                                void printEducationDocument({
                                    docType: 'EDUCATION_TC',
                                    title: e.printTc,
                                    docNumber: row.student_number,
                                    bodyHtml: letterHtml([
                                        { label: e.name, value: row.name },
                                        { label: e.studentNumber, value: row.student_number ?? '' },
                                        { label: e.classLabel, value: `${section?.class?.name ?? ''} ${section?.name ?? ''}`.trim() },
                                    ]),
                                });
                            }} />
                        </RowActions>
                    );
                },
            }),
        ],
        [e],
    );

    const filters: ListFilter[] = [
        { id: 'year', type: 'select', label: e.year, value: yearId || null, onChange: (next) => setYearId(next ?? ''), options: years.map((row) => ({ value: row.id, label: row.name })) },
        { id: 'class', type: 'select', label: e.classLabel, value: classId || null, onChange: (next) => setClassId(next ?? ''), options: classes.map((row) => ({ value: row.id, label: row.name })) },
        { id: 'section', type: 'select', label: e.section, value: sectionId || null, onChange: (next) => setSectionId(next ?? ''), options: sections.filter((row) => !classId || row.class_id === classId).map((row) => ({ value: row.id, label: `${row.class?.name ?? ''} ${row.name}`.trim() })) },
        { id: 'status', type: 'select', label: e.status, value: status || null, onChange: (next) => setStatus(next ?? ''), options: (['ACTIVE', 'INACTIVE', 'LEFT', 'ALUMNI'] as const).map((value) => ({ value, label: e.studentStatuses[value] })) },
    ];

    return (
        <PageShell>
            <PageHeader
                title={e.studentsTitle}
                subtitle={e.studentsSubtitle}
                breadcrumbs={modulePageBreadcrumbs(t.dashboardHome.breadcrumbHome, t.sidebar.modules.education, e.studentsTitle, 'education')}
                actions={<Link href={routes.education.studentNew} className={buttonClassName({ variant: 'primary', size: 'sm' })}>{e.admit}</Link>}
            />
            <DataTable
                tableId="education-students"
                title={e.studentsTitle}
                data={rows}
                columns={columns}
                isLoading={loading}
                emptyIcon={<Users className="h-16 w-16 text-gray-200" />}
                emptyMessage={e.emptyStudents}
                searchPlaceholder={e.searchStudents}
                filters={filters}
            />
        </PageShell>
    );
}
