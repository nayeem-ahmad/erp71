'use client';

import { useEffect, useState } from 'react';
import { Settings } from 'lucide-react';
import { Button, CompactSection, Field, Input, PageHeader, PageShell, Select } from '@/components/ui';
import { ImportDialog, type ImportField } from '@/components/import-dialog';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { modulePageBreadcrumbs } from '@/lib/page-breadcrumbs';

const IMPORT_FIELDS: ImportField[] = [
    { key: 'serial', label: 'Serial', required: true },
    { key: 'phone', label: 'Customer phone', required: true },
    { key: 'sku', label: 'Product SKU', required: true },
    { key: 'sold_at', label: 'Sold at', required: false },
    { key: 'production_date', label: 'Production date', required: false },
    { key: 'warranty_source', label: 'Warranty source', required: false },
];

type Symptom = { id: string; code: string; label: string; is_active: boolean };
type ChargeRate = { id: string; kind: string; amount: number | string; is_active: boolean };
type Employee = { id: string; name: string };

export default function ServiceSetupPage() {
    const { t } = useI18n();
    const s = t.service;
    const [symptoms, setSymptoms] = useState<Symptom[]>([]);
    const [visit, setVisit] = useState('0');
    const [labour, setLabour] = useState('0');
    const [code, setCode] = useState('');
    const [label, setLabel] = useState('');
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [employeeId, setEmployeeId] = useState('');
    const [importOpen, setImportOpen] = useState(false);
    const [saving, setSaving] = useState(false);

    const load = async () => {
        try {
            const [symptomRows, rates] = await Promise.all([
                api.getServiceSetupSymptoms(),
                api.getServiceChargeRates(),
            ]);
            setSymptoms(Array.isArray(symptomRows) ? symptomRows : []);
            const list = (Array.isArray(rates) ? rates : []) as ChargeRate[];
            const visitRate = list.find((row) => row.kind === 'VISIT');
            const labourRate = list.find((row) => row.kind === 'LABOUR_HOME');
            if (visitRate) setVisit(String(visitRate.amount));
            if (labourRate) setLabour(String(labourRate.amount));
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.loadFailed);
        }
    };

    useEffect(() => {
        void load();
        void api.getEmployees({ status: 'ACTIVE' }).then((rows: unknown) => {
            const list = Array.isArray(rows) ? rows : (rows as { items?: Employee[] })?.items ?? [];
            setEmployees(list);
        }).catch(() => setEmployees([]));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    async function addSymptom() {
        if (!code.trim() || !label.trim()) return;
        setSaving(true);
        try {
            await api.createServiceSymptom({ code: code.trim(), label: label.trim() });
            setCode('');
            setLabel('');
            await load();
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.saveFailed);
        } finally {
            setSaving(false);
        }
    }

    async function saveRates() {
        setSaving(true);
        try {
            await api.upsertServiceChargeRate('VISIT', Number(visit) || 0);
            await api.upsertServiceChargeRate('LABOUR_HOME', Number(labour) || 0);
            toast.success(s.ratesSaved);
            await load();
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.saveFailed);
        } finally {
            setSaving(false);
        }
    }

    async function createBag() {
        if (!employeeId) {
            toast.error(s.pickTechnician);
            return;
        }
        setSaving(true);
        try {
            await api.createServiceBag(employeeId);
            toast.success(s.bagCreated);
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.bagFailed);
        } finally {
            setSaving(false);
        }
    }

    return (
        <PageShell>
            <PageHeader
                title={s.setupTitle}
                subtitle={s.setupSubtitle}
                breadcrumbs={modulePageBreadcrumbs(t.dashboardHome.breadcrumbHome, t.sidebar.modules.service, s.setupTitle, 'service')}
                icon={<Settings className="h-5 w-5" aria-hidden />}
                actions={
                    <Button variant="secondary" onClick={() => setImportOpen(true)}>{s.importObjects}</Button>
                }
            />
            <div className="space-y-4">
                <CompactSection title={s.symptomsTitle} titleStyle="heading">
                    {symptoms.length === 0 ? (
                        <p className="mb-3 text-sm text-gray-500">{s.emptySymptoms}</p>
                    ) : (
                        <ul className="mb-3 space-y-1 text-sm">
                            {symptoms.map((symptom) => (
                                <li key={symptom.id}>{symptom.code} — {symptom.label}</li>
                            ))}
                        </ul>
                    )}
                    <div className="grid gap-3 md:grid-cols-3">
                        <Field label={s.symptomCode}>
                            <Input value={code} onChange={(e) => setCode(e.target.value)} />
                        </Field>
                        <Field label={s.symptomLabel}>
                            <Input value={label} onChange={(e) => setLabel(e.target.value)} />
                        </Field>
                        <div className="flex items-end">
                            <Button onClick={() => void addSymptom()} disabled={saving}>{s.addSymptom}</Button>
                        </div>
                    </div>
                </CompactSection>
                <CompactSection title={s.chargeRatesTitle} titleStyle="heading">
                    <div className="grid gap-3 md:grid-cols-3">
                        <Field label={s.visitRate}>
                            <Input type="number" min="0" value={visit} onChange={(e) => setVisit(e.target.value)} />
                        </Field>
                        <Field label={s.labourHomeRate}>
                            <Input type="number" min="0" value={labour} onChange={(e) => setLabour(e.target.value)} />
                        </Field>
                        <div className="flex items-end">
                            <Button onClick={() => void saveRates()} disabled={saving}>{s.saveRates}</Button>
                        </div>
                    </div>
                </CompactSection>
                <CompactSection title={s.bagsTitle} titleStyle="heading">
                    <div className="grid gap-3 md:grid-cols-2">
                        <Field label={s.technician}>
                            <Select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
                                <option value="">{s.pickTechnician}</option>
                                {employees.map((employee) => (
                                    <option key={employee.id} value={employee.id}>{employee.name}</option>
                                ))}
                            </Select>
                        </Field>
                        <div className="flex items-end">
                            <Button onClick={() => void createBag()} disabled={saving}>{s.createBag}</Button>
                        </div>
                    </div>
                </CompactSection>
            </div>
            <ImportDialog
                open={importOpen}
                onClose={() => setImportOpen(false)}
                entityLabel={s.objectsTitle}
                fields={IMPORT_FIELDS}
                importFn={async (rows) => {
                    const result = await api.importServiceObjects(rows);
                    const skipped = Array.isArray(result?.skipped) ? result.skipped : [];
                    return {
                        created: result?.created ?? 0,
                        updated: 0,
                        skipped: skipped.length,
                        errors: skipped.map((row: { row: number; code: string }) => `Row ${row.row}: ${row.code}`),
                    };
                }}
                onSuccess={() => { void load(); }}
            />
        </PageShell>
    );
}
