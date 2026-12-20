'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button, Checkbox, CompactSection, Field, Input, PageHeader, PageShell, Select } from '@/components/ui';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { modulePageBreadcrumbs } from '@/lib/page-breadcrumbs';
import { useMe } from '@/hooks/use-me';
import { tenantFromMe } from '@/lib/permissions';
import { getWorkspaceItem } from '@/lib/session-store';
import { asList, DEFAULT_WEEKDAYS, educationErrorMessage, WEEKDAYS } from '../education-shared';

type TabId = 'years' | 'classes' | 'subjects' | 'sections' | 'offerings' | 'periods' | 'heads' | 'plans' | 'scales';
type Named = { id: string; name: string; is_active?: boolean; code?: string; sort_order?: number };
type Year = Named & { starts_on?: string; ends_on?: string; is_current?: boolean; status?: string; weekdays?: string[] };
type Section = Named & { class_id?: string; academic_year_id?: string; class_teacher_employee_id?: string; capacity?: number; shift?: string; store_id?: string; class?: Named; academic_year?: Named };
type Offering = { id: string; section_id?: string; subject_id?: string; teacher_employee_id?: string; max_marks?: number; subject?: Named; teacher?: { id?: string; name?: string } };
type Period = Named & { starts_at?: string; ends_at?: string; is_break?: boolean; academic_year_id?: string };
type FeeHead = Named & { code?: string };
type Plan = { id: string; class_id?: string; academic_year_id?: string; store_id?: string | null; lines?: Array<{ head_id: string; amount: number; recurrence: string; due_day?: number }>; class?: Named };
type Scale = Named & { bands?: Array<{ letter: string; min_percent: number; max_percent: number; gpa?: number }> };
type Employee = { id: string; name: string };
type Store = { id: string; name: string };

const TABS: TabId[] = ['years', 'classes', 'subjects', 'sections', 'offerings', 'periods', 'heads', 'plans', 'scales'];

export default function EducationSetupPage() {
    const { t } = useI18n();
    const e = t.education;
    const { data: me } = useMe();
    const tenant = tenantFromMe<{ id: string; stores?: Store[] }>(me, getWorkspaceItem('tenant_id'));
    const stores = tenant?.stores ?? [];
    const [tab, setTab] = useState<TabId>('years');
    const [saving, setSaving] = useState(false);
    const [years, setYears] = useState<Year[]>([]);
    const [classes, setClasses] = useState<Named[]>([]);
    const [subjects, setSubjects] = useState<Named[]>([]);
    const [sections, setSections] = useState<Section[]>([]);
    const [offerings, setOfferings] = useState<Offering[]>([]);
    const [periods, setPeriods] = useState<Period[]>([]);
    const [heads, setHeads] = useState<FeeHead[]>([]);
    const [plans, setPlans] = useState<Plan[]>([]);
    const [scales, setScales] = useState<Scale[]>([]);
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [teacherQuery, setTeacherQuery] = useState('');

    const tabLabel: Record<TabId, string> = {
        years: e.yearsTitle,
        classes: e.classesTitle,
        subjects: e.subjectsTitle,
        sections: e.sectionsTitle,
        offerings: e.offeringsTitle,
        periods: e.periodsTitle,
        heads: e.feeHeadsTitle,
        plans: e.feePlansTitle,
        scales: e.gradeScalesTitle,
    };

    const fail = (error: unknown) => toast.error(educationErrorMessage(error, e.errors, e.saveFailed));

    const load = async () => {
        try {
            const [yearRows, classRows, subjectRows, sectionRows, offeringRows, periodRows, headRows, planRows, scaleRows] = await Promise.all([
                api.getEducationYears({ limit: 100 }),
                api.getEducationClasses({ limit: 100 }),
                api.getEducationSubjects({ limit: 100 }),
                api.getEducationSections({ limit: 100 }),
                api.getEducationOfferings({ limit: 100 }),
                api.getEducationPeriods({ limit: 100 }),
                api.getEducationFeeHeads({ limit: 100 }),
                api.getEducationFeePlans({ limit: 100 }),
                api.getEducationGradeScales({ limit: 100 }),
            ]);
            setYears(asList<Year>(yearRows));
            setClasses(asList<Named>(classRows));
            setSubjects(asList<Named>(subjectRows));
            setSections(asList<Section>(sectionRows));
            setOfferings(asList<Offering>(offeringRows));
            setPeriods(asList<Period>(periodRows));
            setHeads(asList<FeeHead>(headRows));
            setPlans(asList<Plan>(planRows));
            setScales(asList<Scale>(scaleRows));
        } catch (error: unknown) {
            toast.error(educationErrorMessage(error, e.errors, e.loadFailed));
        }
    };

    useEffect(() => {
        void load();
        void api.getEmployees({ status: 'ACTIVE' }).then((rows: unknown) => setEmployees(asList<Employee>(rows))).catch(() => setEmployees([]));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const currentYear = years.find((row) => row.is_current) ?? years[0];
    const nextHint = useMemo(() => {
        if (years.length === 0) return e.nextStepYear;
        if (classes.length === 0) return e.nextStepClasses;
        if (sections.length === 0) return e.nextStepSection;
        if (subjects.length === 0) return e.nextStepSubjects;
        if (periods.length === 0) return e.nextStepPeriods;
        if (heads.length === 0) return e.nextStepHeads;
        if (plans.length === 0) return e.nextStepPlan;
        return '';
    }, [years.length, classes.length, sections.length, subjects.length, periods.length, heads.length, plans.length, e]);

    const filteredTeachers = teacherQuery.trim().length < 1
        ? employees.slice(0, 30)
        : employees.filter((row) => row.name.toLowerCase().includes(teacherQuery.trim().toLowerCase()));

    async function run(action: () => Promise<void>) {
        setSaving(true);
        try {
            await action();
            toast.success(e.saved);
            await load();
        } catch (error: unknown) {
            fail(error);
        } finally {
            setSaving(false);
        }
    }

    const [yearForm, setYearForm] = useState({ name: '', starts_on: '', ends_on: '', weekdays: DEFAULT_WEEKDAYS as string[] });
    const [classForm, setClassForm] = useState({ name: '', sort_order: '0', next_class_id: '' });
    const [subjectForm, setSubjectForm] = useState({ name: '', code: '' });
    const [sectionForm, setSectionForm] = useState({ name: '', class_id: '', academic_year_id: '', class_teacher_employee_id: '', capacity: '', shift: 'DAY', store_id: '' });
    const [offeringForm, setOfferingForm] = useState({ section_id: '', subject_id: '', teacher_employee_id: '', max_marks: '100' });
    const [periodForm, setPeriodForm] = useState({ name: '', starts_at: '', ends_at: '', is_break: false, academic_year_id: '' });
    const [headForm, setHeadForm] = useState({ name: '', code: '' });
    const [planForm, setPlanForm] = useState({ class_id: '', academic_year_id: '', store_id: '', head_id: '', amount: '', recurrence: 'MONTHLY', due_day: '5' });
    const [planLines, setPlanLines] = useState<Array<{ head_id: string; amount: string; recurrence: string; due_day: string }>>([]);
    const [scaleForm, setScaleForm] = useState({ name: '', letter: '', min_percent: '', max_percent: '', gpa: '' });
    const [scaleBands, setScaleBands] = useState<Array<{ letter: string; min_percent: string; max_percent: string; gpa: string }>>([]);

    return (
        <PageShell>
            <PageHeader
                title={e.setupTitle}
                subtitle={e.setupSubtitle}
                breadcrumbs={modulePageBreadcrumbs(t.dashboardHome.breadcrumbHome, t.sidebar.modules.education, e.setupTitle, 'education')}
            />
            <div className="space-y-4">
                {nextHint ? <p className="text-sm text-amber-800">{nextHint}</p> : null}
                <div className="flex flex-wrap gap-1">
                    {TABS.map((id) => (
                        <Button key={id} size="sm" variant={tab === id ? 'tinted' : 'secondary'} onClick={() => setTab(id)}>
                            {tabLabel[id]}
                        </Button>
                    ))}
                </div>
                {tab === 'years' ? (
                    <CompactSection title={e.yearsTitle} titleStyle="heading">
                        {years.length === 0 ? <p className="mb-3 text-sm text-gray-500">{e.emptyYears}</p> : (
                            <ul className="mb-3 space-y-1 text-sm">
                                {years.map((row) => (
                                    <li key={row.id} className="flex flex-wrap items-center gap-2">
                                        <span>{row.name}{row.is_current ? ` · ${e.yearStatuses.CURRENT}` : ''}</span>
                                        {!row.is_current ? (
                                            <Button size="sm" variant="ghost" disabled={saving} onClick={() => void run(async () => { await api.makeEducationYearCurrent(row.id); toast.success(e.yearMadeCurrent); })}>
                                                {e.makeCurrent}
                                            </Button>
                                        ) : null}
                                    </li>
                                ))}
                            </ul>
                        )}
                        <div className="grid gap-3 md:grid-cols-4">
                            <Field label={e.yearName}><Input value={yearForm.name} onChange={(ev) => setYearForm({ ...yearForm, name: ev.target.value })} /></Field>
                            <Field label={e.startsOn}><Input type="date" value={yearForm.starts_on} onChange={(ev) => setYearForm({ ...yearForm, starts_on: ev.target.value })} /></Field>
                            <Field label={e.endsOn}><Input type="date" value={yearForm.ends_on} onChange={(ev) => setYearForm({ ...yearForm, ends_on: ev.target.value })} /></Field>
                            <div className="flex items-end"><Button disabled={saving} onClick={() => void run(async () => { await api.createEducationYear({ name: yearForm.name.trim(), startsOn: yearForm.starts_on, endsOn: yearForm.ends_on, weekdays: yearForm.weekdays }); setYearForm({ name: '', starts_on: '', ends_on: '', weekdays: [...DEFAULT_WEEKDAYS] }); })}>{e.addYear}</Button></div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-3">
                            {WEEKDAYS.map((day) => (
                                <label key={day} className="flex min-h-touch items-center gap-2 text-sm text-gray-700">
                                    <Checkbox checked={yearForm.weekdays.includes(day)} onChange={(ev) => {
                                        const on = ev.target.checked;
                                        setYearForm((prev) => ({ ...prev, weekdays: on ? [...prev.weekdays, day] : prev.weekdays.filter((item) => item !== day) }));
                                    }} />
                                    {e.weekdaysShort[day]}
                                </label>
                            ))}
                        </div>
                    </CompactSection>
                ) : null}
                {tab === 'classes' ? (
                    <CompactSection title={e.classesTitle} titleStyle="heading">
                        {classes.length === 0 ? <p className="mb-3 text-sm text-gray-500">{e.emptyClasses}</p> : (
                            <ul className="mb-3 space-y-1 text-sm">{classes.map((row) => <li key={row.id}>{row.name}</li>)}</ul>
                        )}
                        <div className="grid gap-3 md:grid-cols-4">
                            <Field label={e.className}><Input value={classForm.name} onChange={(ev) => setClassForm({ ...classForm, name: ev.target.value })} /></Field>
                            <Field label={e.sortOrder}><Input type="number" value={classForm.sort_order} onChange={(ev) => setClassForm({ ...classForm, sort_order: ev.target.value })} /></Field>
                            <Field label={e.nextClass}>
                                <Select value={classForm.next_class_id} onChange={(ev) => setClassForm({ ...classForm, next_class_id: ev.target.value })}>
                                    <option value="">{e.nextClass}</option>
                                    {classes.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                                </Select>
                            </Field>
                            <div className="flex items-end"><Button disabled={saving} onClick={() => void run(async () => { await api.createEducationClass({ name: classForm.name.trim(), sortOrder: Number(classForm.sort_order) || 0, nextClassId: classForm.next_class_id || undefined }); setClassForm({ name: '', sort_order: '0', next_class_id: '' }); })}>{e.addClass}</Button></div>
                        </div>
                    </CompactSection>
                ) : null}
                {tab === 'subjects' ? (
                    <CompactSection title={e.subjectsTitle} titleStyle="heading">
                        {subjects.length === 0 ? <p className="mb-3 text-sm text-gray-500">{e.emptySubjects}</p> : (
                            <ul className="mb-3 space-y-1 text-sm">{subjects.map((row) => <li key={row.id}>{row.name}{row.code ? ` (${row.code})` : ''}</li>)}</ul>
                        )}
                        <div className="grid gap-3 md:grid-cols-3">
                            <Field label={e.subjectName}><Input value={subjectForm.name} onChange={(ev) => setSubjectForm({ ...subjectForm, name: ev.target.value })} /></Field>
                            <Field label={e.subjectCode}><Input value={subjectForm.code} onChange={(ev) => setSubjectForm({ ...subjectForm, code: ev.target.value })} /></Field>
                            <div className="flex items-end"><Button disabled={saving} onClick={() => void run(async () => { await api.createEducationSubject({ name: subjectForm.name.trim(), code: subjectForm.code.trim() || undefined }); setSubjectForm({ name: '', code: '' }); })}>{e.addSubject}</Button></div>
                        </div>
                    </CompactSection>
                ) : null}
                {tab === 'sections' ? (
                    <CompactSection title={e.sectionsTitle} titleStyle="heading">
                        {sections.length === 0 ? <p className="mb-3 text-sm text-gray-500">{e.emptySections}</p> : (
                            <ul className="mb-3 space-y-1 text-sm">{sections.map((row) => <li key={row.id}>{(row.class?.name ?? '')} {row.name}</li>)}</ul>
                        )}
                        <div className="grid gap-3 md:grid-cols-3">
                            <Field label={e.year}>
                                <Select value={sectionForm.academic_year_id} onChange={(ev) => setSectionForm({ ...sectionForm, academic_year_id: ev.target.value })}>
                                    <option value="">{e.pickYear}</option>
                                    {years.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                                </Select>
                            </Field>
                            <Field label={e.classLabel}>
                                <Select value={sectionForm.class_id} onChange={(ev) => setSectionForm({ ...sectionForm, class_id: ev.target.value })}>
                                    <option value="">{e.pickClass}</option>
                                    {classes.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                                </Select>
                            </Field>
                            <Field label={e.sectionName}><Input value={sectionForm.name} onChange={(ev) => setSectionForm({ ...sectionForm, name: ev.target.value })} /></Field>
                            <Field label={e.classTeacher}>
                                <Input value={teacherQuery} onChange={(ev) => setTeacherQuery(ev.target.value)} placeholder={e.searchTeacher} />
                                <Select value={sectionForm.class_teacher_employee_id} onChange={(ev) => setSectionForm({ ...sectionForm, class_teacher_employee_id: ev.target.value })}>
                                    <option value="">{e.pickTeacher}</option>
                                    {filteredTeachers.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                                </Select>
                            </Field>
                            <Field label={e.shift}>
                                <Select value={sectionForm.shift} onChange={(ev) => setSectionForm({ ...sectionForm, shift: ev.target.value })}>
                                    {(['MORNING', 'DAY', 'EVENING'] as const).map((value) => <option key={value} value={value}>{e.shifts[value]}</option>)}
                                </Select>
                            </Field>
                            <Field label={e.campus}>
                                <Select value={sectionForm.store_id} onChange={(ev) => setSectionForm({ ...sectionForm, store_id: ev.target.value })}>
                                    <option value="">{e.campus}</option>
                                    {stores.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                                </Select>
                            </Field>
                            <Field label={e.capacity}><Input type="number" value={sectionForm.capacity} onChange={(ev) => setSectionForm({ ...sectionForm, capacity: ev.target.value })} /></Field>
                            <div className="flex items-end"><Button disabled={saving} onClick={() => void run(async () => { await api.createEducationSection({ name: sectionForm.name.trim(), classId: sectionForm.class_id, academicYearId: sectionForm.academic_year_id || currentYear?.id, classTeacherEmployeeId: sectionForm.class_teacher_employee_id || undefined, capacity: sectionForm.capacity ? Number(sectionForm.capacity) : undefined, shift: sectionForm.shift, storeId: sectionForm.store_id || undefined }); setSectionForm({ ...sectionForm, name: '', class_teacher_employee_id: '', capacity: '' }); })}>{e.addSection}</Button></div>
                        </div>
                    </CompactSection>
                ) : null}
                {tab === 'offerings' ? (
                    <CompactSection title={e.offeringsTitle} titleStyle="heading">
                        {offerings.length === 0 ? <p className="mb-3 text-sm text-gray-500">{e.emptyOfferings}</p> : (
                            <ul className="mb-3 space-y-1 text-sm">{offerings.map((row) => <li key={row.id}>{row.subject?.name} · {row.teacher?.name ?? e.pickTeacher}</li>)}</ul>
                        )}
                        <div className="grid gap-3 md:grid-cols-4">
                            <Field label={e.section}>
                                <Select value={offeringForm.section_id} onChange={(ev) => setOfferingForm({ ...offeringForm, section_id: ev.target.value })}>
                                    <option value="">{e.pickSection}</option>
                                    {sections.map((row) => <option key={row.id} value={row.id}>{(row.class?.name ?? '')} {row.name}</option>)}
                                </Select>
                            </Field>
                            <Field label={e.offeringSubject}>
                                <Select value={offeringForm.subject_id} onChange={(ev) => setOfferingForm({ ...offeringForm, subject_id: ev.target.value })}>
                                    <option value="">{e.offeringSubject}</option>
                                    {subjects.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                                </Select>
                            </Field>
                            <Field label={e.offeringTeacher}>
                                <Select value={offeringForm.teacher_employee_id} onChange={(ev) => setOfferingForm({ ...offeringForm, teacher_employee_id: ev.target.value })}>
                                    <option value="">{e.pickTeacher}</option>
                                    {employees.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                                </Select>
                            </Field>
                            <div className="flex items-end"><Button disabled={saving} onClick={() => void run(async () => { await api.createEducationOffering({ sectionId: offeringForm.section_id, subjectId: offeringForm.subject_id, teacherEmployeeId: offeringForm.teacher_employee_id || undefined, maxMarks: Number(offeringForm.max_marks) || 100 }); })}>{e.addOffering}</Button></div>
                        </div>
                    </CompactSection>
                ) : null}
                {tab === 'periods' ? (
                    <CompactSection title={e.periodsTitle} titleStyle="heading">
                        {periods.length === 0 ? <p className="mb-3 text-sm text-gray-500">{e.emptyPeriods}</p> : (
                            <ul className="mb-3 space-y-1 text-sm">{periods.map((row) => <li key={row.id}>{row.name} {row.starts_at}–{row.ends_at}{row.is_break ? ` · ${e.breakPeriod}` : ''}</li>)}</ul>
                        )}
                        <div className="grid gap-3 md:grid-cols-5">
                            <Field label={e.periodName}><Input value={periodForm.name} onChange={(ev) => setPeriodForm({ ...periodForm, name: ev.target.value })} /></Field>
                            <Field label={e.startsAt}><Input type="time" value={periodForm.starts_at} onChange={(ev) => setPeriodForm({ ...periodForm, starts_at: ev.target.value })} /></Field>
                            <Field label={e.endsAt}><Input type="time" value={periodForm.ends_at} onChange={(ev) => setPeriodForm({ ...periodForm, ends_at: ev.target.value })} /></Field>
                            <Field label={e.isBreak}><Checkbox checked={periodForm.is_break} onChange={(ev) => setPeriodForm({ ...periodForm, is_break: ev.target.checked })} /></Field>
                            <div className="flex items-end"><Button disabled={saving} onClick={() => void run(async () => { await api.createEducationPeriod({ name: periodForm.name.trim(), startsAt: periodForm.starts_at, endsAt: periodForm.ends_at, isBreak: periodForm.is_break, academicYearId: currentYear?.id }); setPeriodForm({ name: '', starts_at: '', ends_at: '', is_break: false, academic_year_id: '' }); })}>{e.addPeriod}</Button></div>
                        </div>
                    </CompactSection>
                ) : null}
                {tab === 'heads' ? (
                    <CompactSection title={e.feeHeadsTitle} titleStyle="heading">
                        {heads.length === 0 ? <p className="mb-3 text-sm text-gray-500">{e.emptyFeeHeads}</p> : (
                            <ul className="mb-3 space-y-1 text-sm">
                                {heads.map((row) => (
                                    <li key={row.id} className="flex items-center gap-2">
                                        <span>{row.name}{row.code ? ` (${row.code})` : ''}</span>
                                        <Button size="sm" variant="ghost" disabled={saving} onClick={() => void run(async () => { await api.updateEducationFeeHead(row.id, { isActive: row.is_active === false }); })}>
                                            {row.is_active === false ? e.activate : e.deactivate}
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <div className="grid gap-3 md:grid-cols-3">
                            <Field label={e.feeHeadName}><Input value={headForm.name} onChange={(ev) => setHeadForm({ ...headForm, name: ev.target.value })} /></Field>
                            <Field label={e.feeHeadCode}><Input value={headForm.code} onChange={(ev) => setHeadForm({ ...headForm, code: ev.target.value })} /></Field>
                            <div className="flex items-end"><Button disabled={saving} onClick={() => void run(async () => { await api.createEducationFeeHead({ name: headForm.name.trim(), code: headForm.code.trim() || undefined }); setHeadForm({ name: '', code: '' }); })}>{e.addFeeHead}</Button></div>
                        </div>
                    </CompactSection>
                ) : null}
                {tab === 'plans' ? (
                    <CompactSection title={e.feePlansTitle} titleStyle="heading">
                        {plans.length === 0 ? <p className="mb-3 text-sm text-gray-500">{e.emptyFeePlans}</p> : (
                            <ul className="mb-3 space-y-1 text-sm">{plans.map((row) => <li key={row.id}>{row.class?.name ?? row.class_id} · {(row.lines ?? []).length} {e.head}</li>)}</ul>
                        )}
                        <div className="grid gap-3 md:grid-cols-3">
                            <Field label={e.year}>
                                <Select value={planForm.academic_year_id} onChange={(ev) => setPlanForm({ ...planForm, academic_year_id: ev.target.value })}>
                                    <option value="">{e.pickYear}</option>
                                    {years.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                                </Select>
                            </Field>
                            <Field label={e.planClass}>
                                <Select value={planForm.class_id} onChange={(ev) => setPlanForm({ ...planForm, class_id: ev.target.value })}>
                                    <option value="">{e.pickClass}</option>
                                    {classes.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                                </Select>
                            </Field>
                            <Field label={e.planCampus}>
                                <Select value={planForm.store_id} onChange={(ev) => setPlanForm({ ...planForm, store_id: ev.target.value })}>
                                    <option value="">{e.allCampuses}</option>
                                    {stores.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                                </Select>
                            </Field>
                        </div>
                        <div className="mt-3 grid gap-3 md:grid-cols-4">
                            <Field label={e.head}>
                                <Select value={planForm.head_id} onChange={(ev) => setPlanForm({ ...planForm, head_id: ev.target.value })}>
                                    <option value="">{e.pickHead}</option>
                                    {heads.filter((row) => row.is_active !== false).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                                </Select>
                            </Field>
                            <Field label={e.amount}><Input type="number" value={planForm.amount} onChange={(ev) => setPlanForm({ ...planForm, amount: ev.target.value })} /></Field>
                            <Field label={e.recurrence}>
                                <Select value={planForm.recurrence} onChange={(ev) => setPlanForm({ ...planForm, recurrence: ev.target.value })}>
                                    <option value="ONCE">{e.once}</option>
                                    <option value="MONTHLY">{e.monthly}</option>
                                </Select>
                            </Field>
                            <div className="flex items-end"><Button variant="secondary" onClick={() => { if (!planForm.head_id) return; setPlanLines((prev) => [...prev, { head_id: planForm.head_id, amount: planForm.amount, recurrence: planForm.recurrence, due_day: planForm.due_day }]); }}>{e.add}</Button></div>
                        </div>
                        <ul className="mt-2 space-y-1 text-sm">{planLines.map((line, index) => <li key={`${line.head_id}-${index}`}>{heads.find((row) => row.id === line.head_id)?.name} · {line.amount} · {line.recurrence === 'ONCE' ? e.once : e.monthly}</li>)}</ul>
                        <div className="mt-3"><Button disabled={saving} onClick={() => void run(async () => { await api.createEducationFeePlan({ classId: planForm.class_id, academicYearId: planForm.academic_year_id || currentYear?.id, storeId: planForm.store_id || undefined, lines: planLines.map((line) => ({ headId: line.head_id, amount: Number(line.amount) || 0, recurrence: line.recurrence, dueDay: line.recurrence === 'MONTHLY' ? Number(line.due_day) || 1 : undefined })) }); setPlanLines([]); })}>{e.addFeePlan}</Button></div>
                    </CompactSection>
                ) : null}
                {tab === 'scales' ? (
                    <CompactSection title={e.gradeScalesTitle} titleStyle="heading">
                        {scales.length === 0 ? <p className="mb-3 text-sm text-gray-500">{e.emptyGradeScales}</p> : (
                            <ul className="mb-3 space-y-1 text-sm">{scales.map((row) => <li key={row.id}>{row.name}</li>)}</ul>
                        )}
                        <div className="grid gap-3 md:grid-cols-5">
                            <Field label={e.scaleName}><Input value={scaleForm.name} onChange={(ev) => setScaleForm({ ...scaleForm, name: ev.target.value })} /></Field>
                            <Field label={e.bandLetter}><Input value={scaleForm.letter} onChange={(ev) => setScaleForm({ ...scaleForm, letter: ev.target.value })} /></Field>
                            <Field label={e.bandMin}><Input type="number" value={scaleForm.min_percent} onChange={(ev) => setScaleForm({ ...scaleForm, min_percent: ev.target.value })} /></Field>
                            <Field label={e.bandMax}><Input type="number" value={scaleForm.max_percent} onChange={(ev) => setScaleForm({ ...scaleForm, max_percent: ev.target.value })} /></Field>
                            <div className="flex items-end"><Button variant="secondary" onClick={() => { if (!scaleForm.letter) return; setScaleBands((prev) => [...prev, { letter: scaleForm.letter, min_percent: scaleForm.min_percent, max_percent: scaleForm.max_percent, gpa: scaleForm.gpa }]); setScaleForm({ ...scaleForm, letter: '', min_percent: '', max_percent: '', gpa: '' }); }}>{e.addBand}</Button></div>
                        </div>
                        <ul className="mt-2 space-y-1 text-sm">{scaleBands.map((band, index) => <li key={`${band.letter}-${index}`}>{band.letter} {band.min_percent}–{band.max_percent}</li>)}</ul>
                        <div className="mt-3"><Button disabled={saving} onClick={() => void run(async () => { await api.createEducationGradeScale({ name: scaleForm.name.trim(), bands: scaleBands.map((band, index) => ({ letter: band.letter, minPercent: Number(band.min_percent), maxPercent: Number(band.max_percent), gpa: band.gpa ? Number(band.gpa) : undefined, sortOrder: index })) }); setScaleBands([]); setScaleForm({ name: '', letter: '', min_percent: '', max_percent: '', gpa: '' }); })}>{e.addGradeScale}</Button></div>
                    </CompactSection>
                ) : null}
            </div>
        </PageShell>
    );
}
