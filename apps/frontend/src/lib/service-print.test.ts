import { buildServiceBillHtml, buildServiceJobHtml, type ServicePrintLabels } from './service-print';
import { serviceJobUrl } from './invoice-qr';

const labels: ServicePrintLabels = {
    jobCard: 'Service job',
    printBill: 'Print bill',
    serial: 'Serial number',
    customer: 'Customer',
    product: 'Product',
    technician: 'Technician',
    status: 'Status',
    sparesTitle: 'Spares',
    qty: 'Qty',
    amount: 'Amount',
    billTotal: 'Total',
    billPaid: 'Paid',
};

describe('service print', () => {
    it('points the QR at the job page', () => {
        expect(serviceJobUrl('wo-1', 'https://app.erp71.com')).toBe('https://app.erp71.com/service/jobs/wo-1');
    });

    it('prints a job card without a Warranty column', () => {
        const html = buildServiceJobHtml({
            id: 'wo-1',
            work_order_number: 'WO-00001',
            status: 'IN_PROGRESS',
            customerObject: { serial_number: 'SN-1', customer: { name: 'Rahim' }, product: { name: 'Fridge' } },
            spareIssues: [{ lines: [{ quantity: 1, role: 'CONSUMED', product: { name: 'PCB' } }] }],
        }, labels);
        expect(html).toContain('WO-00001');
        expect(html).toContain('SN-1');
        expect(html).toContain('PCB');
        expect(html).not.toMatch(/Warranty/i);
    });

    it('prints a bill without a Warranty column', () => {
        const html = buildServiceBillHtml({
            id: 'bill-1',
            bill_number: 'SB-00001',
            total: 700,
            paid: 0,
            lines: [{ kind: 'SPARE', description: 'PCB', quantity: 1, line_total: 500 }],
        }, labels);
        expect(html).toContain('SB-00001');
        expect(html).toContain('PCB');
        expect(html).toContain('500.00');
        expect(html).not.toMatch(/Warranty/i);
    });
});
