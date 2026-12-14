'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Field, Input, Select } from '@/components/ui';
import DocumentEntryLayout from '@/components/document-entry/DocumentEntryLayout';
import CustomerSelection from '@/app/(app)/sales/components/CustomerSelection';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { useMe } from '@/hooks/use-me';
import { tenantFromMe } from '@/lib/permissions';
import { getWorkspaceItem } from '@/lib/session-store';

const CHANNELS = ['PHONE', 'WALK_IN', 'POS'] as const;

type ConcernStore = { id: string; name: string; service_kind?: string };
type ServiceTenant = { id: string; stores?: ConcernStore[] };

export default function NewServiceComplaintPage() {
    const { t } = useI18n();
    const s = t.service;
    const router = useRouter();
    const { data: me } = useMe();
    const tenant = tenantFromMe<ServiceTenant>(me, getWorkspaceItem('tenant_id'));
    const stores = tenant?.stores ?? [];
    const concernStores = stores.filter((store) => store.service_kind === 'SERVICE_CENTER' || store.service_kind === 'BOTH');

    const [customer, setCustomer] = useState<any>(null);
    const [serialNumber, setSerialNumber] = useState('');
    const [productId, setProductId] = useState('');
    const [productQuery, setProductQuery] = useState('');
    const [products, setProducts] = useState<Array<{ id: string; name: string; sku?: string }>>([]);
    const [channel, setChannel] = useState<(typeof CHANNELS)[number]>('PHONE');
    const [concernStoreId, setConcernStoreId] = useState('');
    const [description, setDescription] = useState('');
    const [saving, setSaving] = useState(false);

    async function searchProducts(q: string) {
        setProductQuery(q);
        if (q.trim().length < 2) {
            setProducts([]);
            return;
        }
        try {
            const page = await api.getProductsPaged({ search: q.trim(), limit: 20 });
            setProducts(page.items ?? []);
        } catch {
            setProducts([]);
        }
    }

    async function onSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (!customer?.id) {
            toast.error(s.pickCustomer);
            return;
        }
        if (!serialNumber.trim()) {
            toast.error(s.serialRequired);
            return;
        }
        if (!productId) {
            toast.error(s.productRequired);
            return;
        }
        setSaving(true);
        try {
            const created = await api.createServiceComplaint({
                channel,
                customerId: customer.id,
                serialNumber: serialNumber.trim(),
                productId,
                concernStoreId: concernStoreId || undefined,
                description: description.trim() || undefined,
            });
            const jobId = created?.workOrder?.id;
            router.push(jobId ? routes.service.jobDetail(jobId) : routes.service.complaints);
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : s.saveFailed);
        } finally {
            setSaving(false);
        }
    }

    return (
        <DocumentEntryLayout
            title={s.newComplaintTitle}
            backHref={routes.service.complaints}
            backLabel={t.common.back}
            metaBar={<span className="text-xs text-gray-500">{s.complaintsSubtitle}</span>}
            partyPicker={
                <CustomerSelection customer={customer} setCustomer={setCustomer} />
            }
            table={
                <div className="space-y-3 p-3">
                        <Field label={s.serial}>
                            <Input
                                value={serialNumber}
                                onChange={(e) => setSerialNumber(e.target.value)}
                                placeholder={s.lookupSerial}
                            />
                        </Field>
                        <Field label={s.product}>
                            <Input
                                value={productQuery}
                                onChange={(e) => void searchProducts(e.target.value)}
                                placeholder={s.product}
                            />
                            {products.length > 0 && (
                                <Select
                                    value={productId}
                                    onChange={(e) => setProductId(e.target.value)}
                                >
                                    <option value="">{s.productRequired}</option>
                                    {products.map((product) => (
                                        <option key={product.id} value={product.id}>
                                            {product.name}{product.sku ? ` (${product.sku})` : ''}
                                        </option>
                                    ))}
                                </Select>
                            )}
                        </Field>
                        <Field label={s.channel}>
                            <Select value={channel} onChange={(e) => setChannel(e.target.value as (typeof CHANNELS)[number])}>
                                {CHANNELS.map((value) => (
                                    <option key={value} value={value}>{s.channels[value]}</option>
                                ))}
                            </Select>
                        </Field>
                        <Field label={s.concernSc}>
                            <Select value={concernStoreId} onChange={(e) => setConcernStoreId(e.target.value)}>
                                <option value="">{s.concernSc}</option>
                                {concernStores.map((store) => (
                                    <option key={store.id} value={store.id}>{store.name}</option>
                                ))}
                            </Select>
                        </Field>
                        <Field label={s.description}>
                            <Input value={description} onChange={(e) => setDescription(e.target.value)} />
                        </Field>
                    </div>
                }
            panel={<p className="text-xs text-gray-500">{s.complaintsSubtitle}</p>}
            actions={
                <Button type="submit" disabled={saving}>
                    {s.saveComplaint}
                </Button>
            }
            onSubmit={onSubmit}
        />
    );
}
