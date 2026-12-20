'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button, Field, Input, PageHeader, PageShell, Select } from '@/components/ui';
import ModalShell, { ModalFooter, ModalHeader } from '@/components/ModalShell';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { modulePageBreadcrumbs } from '@/lib/page-breadcrumbs';
import { letterHtml, printEducationDocument } from '@/lib/education-print';
import { asList, DEFAULT_WEEKDAYS, educationErrorMessage, type Weekday } from '../education-shared';

type Named = { id: string; name: string };
type Section = Named & { class?: Named };
type Period = Named & { starts_at?: string; ends_at?: string; is_break?: boolean; sort_order?: number };
type Offering = { id: string; subject?: Named; teacher?: { name?: string } };
type Slot = { id?: string; weekday: string; period_id?: string; periodId?: string; offering_id?: string; offeringId?: string; room?: string; offering?: Offering };

export default function EducationSchedulePage() {
    const { t } = useI18n();
    const e = t.education;
    const [sections, setSections] = useState<Section[]>([]);
    const [sectionId, setSectionId] = useState('');
    const [periods, setPeriods] = useState<Period[]>([]);
    const [weekdays, setWeekdays] = useState<Weekday[]>(DEFAULT_WEEKDAYS);
    const [slots, setSlots] = useState<Slot[]>([]);
    const [offerings, setOfferings] = useState<Offering[]>([]);
    const [cell, setCell] = useState<{ weekday: Weekday; period: Period } | null>(null);
    const [offeringId, setOfferingId] = useState('');
    const [room, setRoom] = useState('');
    const [cellError, setCellError] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        void api.getEducationSections({ limit: 100 }).then((data) => setSections(asList<Section>(data))).catch(() => setSections([]));
        void api.getEducationPeriods({ limit: 100 }).then((data) => setPeriods(asList<Period>(data))).catch(() => setPeriods([]));
        void api.getEducationYears({ limit: 100 }).then((data) => {
            const years = asList<{ is_current?: boolean; weekdays?: Weekday[] }>(data);
            const current = years.find((row) => row.is_current) ?? years[0];
            if (current?.weekdays?.length) setWeekdays(current.weekdays);
        }).catch(() => undefined);
    }, []);

    const loadSchedule = async (id: string) => {
        try {
            const data = await api.getEducationSchedule({ sectionId: id });
            const list = asList<Slot>(data?.slots ?? data);
            setSlots(list);
            const offeringRows = await api.getEducationOfferings({ sectionId: id, limit: 100 });
            setOfferings(asList<Offering>(offeringRows));
        } catch (error: unknown) {
            toast.error(educationErrorMessage(error, e.errors, e.loadFailed));
        }
    };

    useEffect(() => {
        if (sectionId) void loadSchedule(sectionId);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sectionId]);

    const slotAt = (weekday: string, periodId: string) =>
        slots.find((row) => (row.weekday === weekday) && (row.period_id === periodId || row.periodId === periodId));

    const grid = useMemo(() => periods, [periods]);

    async function saveCell() {
        if (!cell || !sectionId) return;
        setSaving(true);
        setCellError('');
        try {
            await api.putEducationScheduleSlot({
                sectionId,
                weekday: cell.weekday,
                periodId: cell.period.id,
                offeringId,
                room: room.trim() || undefined,
            });
            toast.success(e.saved);
            setCell(null);
            await loadSchedule(sectionId);
        } catch (error: unknown) {
            const message = educationErrorMessage(error, e.errors, e.saveFailed);
            setCellError(message);
            toast.error(message);
        } finally {
            setSaving(false);
        }
    }

    async function clearCell() {
        if (!cell) return;
        const existing = slotAt(cell.weekday, cell.period.id);
        if (!existing?.id) { setCell(null); return; }
        setSaving(true);
        try {
            await api.deleteEducationScheduleSlot(existing.id);
            setCell(null);
            await loadSchedule(sectionId);
        } catch (error: unknown) {
            toast.error(educationErrorMessage(error, e.errors, e.saveFailed));
        } finally {
            setSaving(false);
        }
    }

    const sectionLabel = sections.find((row) => row.id === sectionId);
    const title = sectionLabel ? `${sectionLabel.class?.name ?? ''} ${sectionLabel.name}`.trim() : e.scheduleTitle;

    return (
        <PageShell>
            <PageHeader
                title={e.scheduleTitle}
                subtitle={e.scheduleSubtitle}
                breadcrumbs={modulePageBreadcrumbs(t.dashboardHome.breadcrumbHome, t.sidebar.modules.education, e.scheduleTitle, 'education')}
                actions={<Button variant="secondary" onClick={() => {
                    const body = `<table><thead><tr><th></th>${weekdays.map((day) => `<th>${e.weekdaysShort[day]}</th>`).join('')}</tr></thead><tbody>${grid.map((period) => `<tr><th>${period.name}</th>${weekdays.map((day) => {
                        const slot = slotAt(day, period.id);
                        return `<td>${slot?.offering?.subject?.name ?? slot?.room ?? ''}</td>`;
                    }).join('')}</tr>`).join('')}</tbody></table>`;
                    void printEducationDocument({ docType: 'EDUCATION_TIMETABLE', title: e.printRoutine, bodyHtml: body || letterHtml([{ label: e.section, value: title }]) });
                }}>{e.printRoutine}</Button>}
            />
            <div className="space-y-4">
                <Field label={e.section}>
                    <Select value={sectionId} onChange={(ev) => setSectionId(ev.target.value)}>
                        <option value="">{e.pickSection}</option>
                        {sections.map((row) => <option key={row.id} value={row.id}>{(row.class?.name ?? '')} {row.name}</option>)}
                    </Select>
                </Field>
                {!sectionId ? <p className="text-sm text-gray-500">{e.emptySchedule}</p> : (
                    <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
                        <table className="min-w-full text-xs">
                            <thead>
                                <tr>
                                    <th className="p-2 text-start text-gray-500">{e.period}</th>
                                    {weekdays.map((day) => <th key={day} className="p-2 text-start text-gray-500">{e.weekdaysShort[day]}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                {grid.map((period) => (
                                    <tr key={period.id} className="border-t border-gray-100">
                                        <td className="p-2 font-medium">{period.name}{period.is_break ? ` · ${e.breakPeriod}` : ''}</td>
                                        {weekdays.map((day) => {
                                            const slot = slotAt(day, period.id);
                                            return (
                                                <td key={day} className="p-1">
                                                    <button
                                                        type="button"
                                                        className="min-h-touch w-full rounded-md border border-gray-200 p-2 text-start hover:border-blue-600"
                                                        onClick={() => {
                                                            setCell({ weekday: day, period });
                                                            setOfferingId(slot?.offering_id || slot?.offeringId || slot?.offering?.id || '');
                                                            setRoom(slot?.room ?? '');
                                                            setCellError(period.is_break ? e.clashBreak : '');
                                                        }}
                                                    >
                                                        {period.is_break ? e.breakPeriod : (slot?.offering?.subject?.name || slot?.room || '—')}
                                                    </button>
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
            {cell ? (
                <ModalShell onBackdropClick={() => setCell(null)}>
                    <ModalHeader title={`${e.weekdaysShort[cell.weekday]} · ${cell.period.name}`} onClose={() => setCell(null)} closeLabel={e.close} />
                    <div className="space-y-3 p-4">
                        {cellError ? <p role="alert" className="text-xs text-danger">{cellError}</p> : null}
                        <Field label={e.pickOffering}>
                            <Select value={offeringId} onChange={(ev) => setOfferingId(ev.target.value)} disabled={cell.period.is_break}>
                                <option value="">{e.pickOffering}</option>
                                {offerings.map((row) => <option key={row.id} value={row.id}>{row.subject?.name} {row.teacher?.name ? `· ${row.teacher.name}` : ''}</option>)}
                            </Select>
                        </Field>
                        <Field label={e.room}><Input value={room} onChange={(ev) => setRoom(ev.target.value)} /></Field>
                    </div>
                    <ModalFooter>
                        <Button variant="secondary" onClick={() => void clearCell()}>{e.clearSlot}</Button>
                        <Button onClick={() => void saveCell()} disabled={saving || cell.period.is_break || !offeringId}>{e.save}</Button>
                    </ModalFooter>
                </ModalShell>
            ) : null}
        </PageShell>
    );
}
