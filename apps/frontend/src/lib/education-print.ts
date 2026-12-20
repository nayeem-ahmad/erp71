import { fetchWithAuth } from './api';
import { formatBDT } from './format';
import { openPrintWindow, renderHeaderHtml, SIMPLE_DOC_STYLES, escapeHtml } from './print';
import type { DeepPartial, PrintDocType, PrintHeaderConfig } from './print';

async function resolveHeader(docType: PrintDocType) {
    try {
        return await fetchWithAuth(`/print-templates/resolve?docType=${docType}`);
    } catch {
        return null;
    }
}

function money(value: unknown): string {
    return formatBDT(Number(value ?? 0));
}

export async function printEducationDocument(opts: {
    docType: PrintDocType;
    title: string;
    docNumber?: string;
    bodyHtml: string;
}): Promise<void> {
    const header = await resolveHeader(opts.docType);
    const headerConfig = (header?.config ?? {}) as DeepPartial<PrintHeaderConfig>;
    openPrintWindow({
        title: opts.title,
        paperSize: 'A4',
        headerConfig,
        headerHtml: renderHeaderHtml(headerConfig, {
            docTitle: opts.title,
            docNumber: opts.docNumber,
        }, 'A4'),
        bodyHtml: opts.bodyHtml,
        styles: SIMPLE_DOC_STYLES,
        compactable: true,
    });
}

export function feeReceiptHtml(receipt: {
    receipt_number?: string;
    customer?: { name?: string };
    lines?: Array<{
        amount?: number | string;
        charge?: { head?: { name?: string }; student?: { name?: string }; head_name?: string; student_name?: string };
        head?: { name?: string };
        student?: { name?: string };
        headName?: string;
        studentName?: string;
    }>;
    total?: number | string;
}, labels: { student: string; head: string; amount: string; total: string; guardian: string }): string {
    const rows = (receipt.lines ?? []).map((line) => {
        const student = line.student?.name || line.studentName || line.charge?.student?.name || line.charge?.student_name || '';
        const head = line.head?.name || line.headName || line.charge?.head?.name || line.charge?.head_name || '';
        return `<tr><td>${escapeHtml(student)}</td><td>${escapeHtml(head)}</td><td>${money(line.amount)}</td></tr>`;
    }).join('');
    return `
        <p class="subtitle">${escapeHtml(labels.guardian)}: ${escapeHtml(receipt.customer?.name ?? '')}</p>
        <table>
            <thead><tr><th>${escapeHtml(labels.student)}</th><th>${escapeHtml(labels.head)}</th><th>${escapeHtml(labels.amount)}</th></tr></thead>
            <tbody>${rows}</tbody>
            <tfoot><tr class="total-row"><td colspan="2">${escapeHtml(labels.total)}</td><td>${money(receipt.total)}</td></tr></tfoot>
        </table>
    `;
}

export function letterHtml(lines: Array<{ label: string; value: string }>): string {
    const rows = lines.map((line) => `<tr><th>${escapeHtml(line.label)}</th><td>${escapeHtml(line.value)}</td></tr>`).join('');
    return `<table>${rows}</table>`;
}
