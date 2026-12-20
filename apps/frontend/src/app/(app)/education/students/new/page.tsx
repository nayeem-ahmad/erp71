'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Field, Input, Select } from '@/components/ui';
import DocumentEntryLayout from '@/components/document-entry/DocumentEntryLayout';
import CustomerSelection, { type NewCustomerDraft } from '@/app/(app)/sales/components/CustomerSelection';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { useMe } from '@/hooks/use-me';
import { tenantFromMe } from '@/lib/permissions';
import { getWorkspaceItem } from '@/lib/session-store';
import { asList, educationErrorMessage, todayISO } from '../../education-shared';

type Named = { id: string; name: string };
type Section = Named & { class?: Named; store_id?: string };
type Store = { id: string; name: string };

export default function AdmitStudentPage() {
    const { t } = useI18n();
    const e = t.education;
    const router = useRouter();
    const { data: me } = useMe();
    const tenant = tenantFromMe<{ id: string; stores?: Store[] }>(me, getWorkspaceItem('tenant_id'));
    const stores = tenant?.stores ?? [];
    const [customer, setCustomer] = useState<any>(null);
    const [draft, setDraft] = useState<NewCustomerDraft | null>(null);
    const [name, setName] = useState('');
    const [dateOfBirth, setDateOfBirth] = useState('');
    const [gender, setGender] = useState('');
    const [sectionId, setSectionId] = useState('');
    const [rollNo, setRollNo] = useState('');
    const [admissionDate, setAdmissionDate] = useState(todayISO());
    const [storeId, setStoreId] = useState(getWorkspaceItem('store_id') ?? '');
    const [notes, setNotes] = useState('');
    const [sections, setSections] = useState<Section[]>([]);
    const [saving, setSaving] = useState(false);
    const [errors, setErrors] = useState<{ name?: string; section?: string; guardian?: string }>({});

    useEffect(() => {
        void api.getEducationSections({ limit: 100 }).then((data) => setSections(asList<Section>(data))).catch(() => setSections([]));
    }, []);

    function validate(): boolean {
        const next: typeof errors = {};
        if (!name.trim()) next.name = e.nameRequired;
        if (!sectionId) next.section = e.sectionRequired;
        const hasCustomer = Boolean(customer?.id);
        const hasDraft = Boolean(draft?.name?.trim() && draft?.phone?.trim());
        if (!hasCustomer && !hasDraft) next.guardian = e.guardianRequired;
        else if (!hasCustomer && draft && !draft.phone.trim()) next.guardian = e.phoneRequired;
        setErrors(next);
        return Object.keys(next).length === 0;
    }

    async function onSubmit(ev: React.FormEvent) {
        ev.preventDefault();
        if (!validate()) return;
        const section = sections.find((row) => row.id === sectionId);
        setSaving(true);
        try {
            const created = await api.createEducationStudent({
                storeId: storeId || section?.store_id || undefined,
                name: name.trim(),
                dateOfBirth: dateOfBirth || undefined,
                gender: gender || undefined,
                guardianCustomerId: customer?.id || undefined,
                guardian: customer?.id ? undefined : draft ? { name: draft.name.trim(), phone: draft.phone.trim(), address: draft.address.trim() || undefined } : undefined,
                sectionId,
                rollNo: rollNo ? Number(rollNo) : undefined,
                admissionDate: admissionDate || undefined,
                notes: notes.trim() || undefined,
            });
            const id = created?.id || created?.student?.id;
            router.push(id ? routes.education.studentDetail(id) : routes.education.students);
        } catch (error: unknown) {
            toast.error(educationErrorMessage(error, e.errors, e.saveFailed));
        } finally {
            setSaving(false);
        }
    }

    return (
        <DocumentEntryLayout
            title={e.admitTitle}
            backHref={routes.education.students}
            backLabel={t.common.back}
            metaBar={<span className="text-xs text-gray-500">{e.admitSubtitle}</span>}
            partyPicker={
                <div className="space-y-2">
                    <CustomerSelection
                        customer={customer}
                        setCustomer={(next) => { setCustomer(next); setDraft(null); }}
                        draft={draft}
                        setDraft={(next) => { setDraft(next); if (next) setCustomer(null); }}
                    />
                    {errors.guardian ? <p role="alert" className="text-xs text-danger">{errors.guardian}</p> : null}
                </div>
            }
            table={
                <div className="space-y-3 p-3">
                    <Field label={e.childName} required error={errors.name}>
                        <Input value={name} onChange={(ev) => setName(ev.target.value)} />
                    </Field>
                    <div className="grid gap-3 md:grid-cols-2">
                        <Field label={e.dateOfBirth}><Input type="date" value={dateOfBirth} onChange={(ev) => setDateOfBirth(ev.target.value)} /></Field>
                        <Field label={e.gender}>
                            <Select value={gender} onChange={(ev) => setGender(ev.target.value)}>
                                <option value="">{e.gender}</option>
                                {(['MALE', 'FEMALE', 'OTHER'] as const).map((value) => <option key={value} value={value}>{e.genders[value]}</option>)}
                            </Select>
                        </Field>
                    </div>
                    <Field label={e.section} required error={errors.section}>
                        <Select value={sectionId} onChange={(ev) => setSectionId(ev.target.value)}>
                            <option value="">{e.pickSection}</option>
                            {sections.map((row) => <option key={row.id} value={row.id}>{(row.class?.name ?? '')} {row.name}</option>)}
                        </Select>
                    </Field>
                    <div className="grid gap-3 md:grid-cols-2">
                        <Field label={e.rollNo}><Input type="number" value={rollNo} onChange={(ev) => setRollNo(ev.target.value)} /></Field>
                        <Field label={e.admissionDate}><Input type="date" value={admissionDate} onChange={(ev) => setAdmissionDate(ev.target.value)} /></Field>
                    </div>
                    {stores.length > 0 ? (
                        <Field label={e.campus}>
                            <Select value={storeId} onChange={(ev) => setStoreId(ev.target.value)}>
                                <option value="">{e.campus}</option>
                                {stores.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                            </Select>
                        </Field>
                    ) : null}
                    <Field label={e.notes}><Input value={notes} onChange={(ev) => setNotes(ev.target.value)} /></Field>
                </div>
            }
            panel={<p className="text-xs text-gray-500">{e.admitSubtitle}</p>}
            actions={<Button type="submit" disabled={saving}>{e.saveAdmit}</Button>}
            onSubmit={onSubmit}
        />
    );
}
