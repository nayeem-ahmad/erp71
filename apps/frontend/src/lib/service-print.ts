import { fetchWithAuth } from './api';
import { serviceJobQrDataUrl } from './invoice-qr';
import { openPrintWindow, renderHeaderHtml, SIMPLE_DOC_STYLES, escapeHtml } from './print';
import type { DeepPartial, PrintHeaderConfig } from './print';

export type ServicePrintJob = {
    id: string;
    work_order_number: string;
    status?: string;
    technician?: { name?: string } | null;
    customerObject?: {
        serial_number?: string;
        product?: { name?: string };
        customer?: { name?: string; phone?: string };
    };
    spareIssues?: Array<{
        lines: Array<{
            quantity: number;
            role: string;
            product?: { name?: string; sku?: string };
        }>;
    }>;
};

export type ServicePrintBill = {
    id: string;
    bill_number: string;
    status?: string;
    total?: number | string;
    paid?: number | string;
    lines?: Array<{
        kind?: string;
        description?: string | null;
        quantity?: number;
        unit_price?: number | string;
        line_total?: number | string;
        product?: { name?: string; sku?: string };
    }>;
    workOrder?: { id?: string; work_order_number?: string };
};

export type ServicePrintLabels = {
    jobCard: string;
    printBill: string;
    serial: string;
    customer: string;
    product: string;
    technician: string;
    status: string;
    sparesTitle: string;
    qty: string;
    amount: string;
    billTotal: string;
    billPaid: string;
};

function money(value: number | string | undefined): string {
    const amount = Number(value ?? 0);
    return Number.isFinite(amount) ? amount.toFixed(2) : '0.00';
}

export function buildServiceJobHtml(job: ServicePrintJob, labels: ServicePrintLabels): string {
    const rows = (job.spareIssues ?? []).flatMap((issue) => issue.lines.map((line) => {
        const name = line.product?.name ?? line.product?.sku ?? '';
        const qty = line.role === 'RETURNED' ? -line.quantity : line.quantity;
        return `<tr><td>${escapeHtml(name)}</td><td>${qty}</td></tr>`;
    }));
    return `
        <h1>${escapeHtml(job.work_order_number)}</h1>
        <table>
            <tbody>
                <tr><th>${escapeHtml(labels.serial)}</th><td>${escapeHtml(job.customerObject?.serial_number ?? '')}</td></tr>
                <tr><th>${escapeHtml(labels.customer)}</th><td>${escapeHtml(job.customerObject?.customer?.name ?? '')}</td></tr>
                <tr><th>${escapeHtml(labels.product)}</th><td>${escapeHtml(job.customerObject?.product?.name ?? '')}</td></tr>
                <tr><th>${escapeHtml(labels.technician)}</th><td>${escapeHtml(job.technician?.name ?? '')}</td></tr>
                <tr><th>${escapeHtml(labels.status)}</th><td>${escapeHtml(job.status ?? '')}</td></tr>
            </tbody>
        </table>
        <h2>${escapeHtml(labels.sparesTitle)}</h2>
        <table>
            <thead><tr><th>${escapeHtml(labels.product)}</th><th>${escapeHtml(labels.qty)}</th></tr></thead>
            <tbody>${rows.join('') || `<tr><td colspan="2"></td></tr>`}</tbody>
        </table>
    `;
}

export function buildServiceBillHtml(bill: ServicePrintBill, labels: ServicePrintLabels): string {
    const lines = (bill.lines ?? []).map((line) => {
        const name = line.description ?? line.product?.name ?? line.kind ?? '';
        return `<tr><td>${escapeHtml(name)}</td><td>${line.quantity ?? 1}</td><td>${money(line.line_total)}</td></tr>`;
    });
    return `
        <h1>${escapeHtml(bill.bill_number)}</h1>
        <table>
            <thead>
                <tr>
                    <th>${escapeHtml(labels.product)}</th>
                    <th>${escapeHtml(labels.qty)}</th>
                    <th>${escapeHtml(labels.amount)}</th>
                </tr>
            </thead>
            <tbody>${lines.join('')}</tbody>
            <tfoot>
                <tr class="total-row"><td>${escapeHtml(labels.billTotal)}</td><td></td><td>${money(bill.total)}</td></tr>
                <tr><td>${escapeHtml(labels.billPaid)}</td><td></td><td>${money(bill.paid)}</td></tr>
            </tfoot>
        </table>
    `;
}

async function resolveHeader(docType: 'SERVICE_WO' | 'SERVICE_BILL') {
    try {
        return await fetchWithAuth(`/print-templates/resolve?docType=${docType}`);
    } catch {
        return null;
    }
}

export async function printServiceJob(job: ServicePrintJob, labels: ServicePrintLabels): Promise<void> {
    const header = await resolveHeader('SERVICE_WO');
    const qrDataUrl = await serviceJobQrDataUrl(job.id);
    const headerConfig = (header?.config ?? {}) as DeepPartial<PrintHeaderConfig>;
    openPrintWindow({
        title: job.work_order_number,
        paperSize: 'A4',
        headerConfig,
        headerHtml: renderHeaderHtml(headerConfig, {
            docTitle: labels.jobCard,
            docNumber: job.work_order_number,
            docQr: qrDataUrl,
        }, 'A4'),
        bodyHtml: buildServiceJobHtml(job, labels),
        styles: SIMPLE_DOC_STYLES,
        compactable: true,
    });
}

export async function printServiceBill(
    bill: ServicePrintBill,
    jobId: string,
    labels: ServicePrintLabels,
): Promise<void> {
    const header = await resolveHeader('SERVICE_BILL');
    const qrDataUrl = await serviceJobQrDataUrl(jobId);
    const headerConfig = (header?.config ?? {}) as DeepPartial<PrintHeaderConfig>;
    openPrintWindow({
        title: bill.bill_number,
        paperSize: 'A4',
        headerConfig,
        headerHtml: renderHeaderHtml(headerConfig, {
            docTitle: labels.printBill,
            docNumber: bill.bill_number,
            docQr: qrDataUrl,
        }, 'A4'),
        bodyHtml: buildServiceBillHtml(bill, labels),
        styles: SIMPLE_DOC_STYLES,
        compactable: true,
    });
}
