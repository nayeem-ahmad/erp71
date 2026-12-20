'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Button, CompactSection, PageHeader, PageShell, StatusBadge } from '@/components/ui';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { nestedPageBreadcrumbs } from '@/lib/page-breadcrumbs';
import { formatDate } from '@/lib/format';
import { letterHtml, printEducationDocument } from '@/lib/education-print';
import { educationErrorMessage } from '../../education-shared';

type Student = {
    id: string;
    student_number?: string;
    name: string;
    date_of_birth?: string;
    gender?: 'MALE' | 'FEMALE' | 'OTHER';
    status?: 'ACTIVE' | 'INACTIVE' | 'LEFT' | 'ALUMNI';
    admission_date?: string;
    notes?: string;
    guardian?: { id?: string; name?: string; phone?: string };
    guardian_customer?: { id?: string; name?: string; phone?: string };
    enrollments?: Array<{
        id: string;
        roll_no?: number;
        status?: string;
        enrolled_on?: string;
        section?: { id?: string; name?: string; class?: { name?: string } };
        academic_year?: { name?: string };
    }>;
};

export default function EducationStudentDetailPage() {
    const { t, locale } = useI18n();
    const e = t.education;
    const params = useParams<{ id: string }>();
    const id = params.id;
    const [student, setStudent] = useState<Student | null>(null);

    useEffect(() => {
        void api.getEducationStudent(id)
            .then(setStudent)
            .catch((error: unknown) => toast.error(educationErrorMessage(error, e.errors, e.loadFailed)));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);

    const current = student?.enrollments?.[0];
    const guardian = student?.guardian || student?.guardian_customer;
    const status = student?.status ?? 'ACTIVE';

    return (
        <PageShell>
            <PageHeader
                title={student?.name || e.studentsTitle}
                subtitle={student?.student_number}
                breadcrumbs={nestedPageBreadcrumbs(t.dashboardHome.breadcrumbHome, t.sidebar.modules.education, 'education', [{ label: e.studentsTitle, href: routes.education.students }], student?.name || e.studentsTitle)}
                actions={
                    <div className="flex flex-wrap gap-2">
                        <Link href={routes.education.fees} className="text-sm text-blue-600 hover:underline">{e.collect}</Link>
                        {current?.section?.id ? (
                            <Link href={`${routes.education.attendance}?sectionId=${current.section.id}`} className="text-sm text-blue-600 hover:underline">{e.register}</Link>
                        ) : null}
                        <Button variant="secondary" onClick={() => {
                            if (!student) return;
                            void printEducationDocument({
                                docType: 'EDUCATION_TC',
                                title: e.printTc,
                                docNumber: student.student_number,
                                bodyHtml: letterHtml([
                                    { label: e.name, value: student.name },
                                    { label: e.studentNumber, value: student.student_number ?? '' },
                                    { label: e.classLabel, value: `${current?.section?.class?.name ?? ''} ${current?.section?.name ?? ''}`.trim() },
                                ]),
                            });
                        }}>{e.printTc}</Button>
                        <Button variant="secondary" onClick={() => {
                            if (!student) return;
                            void printEducationDocument({
                                docType: 'EDUCATION_ADMISSION',
                                title: e.printAdmission,
                                docNumber: student.student_number,
                                bodyHtml: letterHtml([
                                    { label: e.name, value: student.name },
                                    { label: e.guardian, value: guardian?.name ?? '' },
                                    { label: e.admissionDate, value: student.admission_date ? formatDate(student.admission_date, locale) : '' },
                                ]),
                            });
                        }}>{e.printAdmission}</Button>
                    </div>
                }
            />
            {student ? (
                <div className="space-y-4">
                    <CompactSection title={e.studentsTitle} titleStyle="heading">
                        <dl className="grid gap-2 text-sm md:grid-cols-2">
                            <div><dt className="text-xs text-gray-500">{e.status}</dt><dd><StatusBadge tone={status === 'ACTIVE' ? 'success' : 'neutral'}>{e.studentStatuses[status]}</StatusBadge></dd></div>
                            <div><dt className="text-xs text-gray-500">{e.guardian}</dt><dd>{guardian?.name} {guardian?.phone ? `· ${guardian.phone}` : ''}</dd></div>
                            <div><dt className="text-xs text-gray-500">{e.dateOfBirth}</dt><dd>{student.date_of_birth ? formatDate(student.date_of_birth, locale) : '—'}</dd></div>
                            <div><dt className="text-xs text-gray-500">{e.gender}</dt><dd>{student.gender ? e.genders[student.gender] : '—'}</dd></div>
                        </dl>
                    </CompactSection>
                    <CompactSection title={e.currentEnrollment} titleStyle="heading">
                        {current ? (
                            <p className="text-sm">{current.section?.class?.name} {current.section?.name} · {e.rollNo} {current.roll_no} · {current.academic_year?.name}</p>
                        ) : <p className="text-sm text-gray-500">{e.emptyStudents}</p>}
                    </CompactSection>
                </div>
            ) : <p className="text-sm text-gray-500">{e.loading}</p>}
        </PageShell>
    );
}
