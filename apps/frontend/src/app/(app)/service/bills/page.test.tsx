import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import ServiceBillsPage from './page';

jest.mock('@/lib/api', () => ({
    api: {
        getServiceBills: jest.fn(),
    },
}));

jest.mock('lucide-react', () => new Proxy({}, {
    get: (_t, name: string) => {
        const id = String(name).replace(/([A-Z])/g, '-$1').toLowerCase().replace(/^-/, '');
        return () => <div data-testid={`${id}-icon`} />;
    },
}));

const { api } = jest.requireMock('@/lib/api') as { api: { getServiceBills: jest.Mock } };

describe('ServiceBillsPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        api.getServiceBills.mockResolvedValue({ items: [], total: 0, page: 1, limit: 100, pages: 0 });
    });

    it('renders the Bills heading', async () => {
        render(<ServiceBillsPage />);
        expect(screen.getByRole('heading', { name: 'Bills' })).toBeInTheDocument();
        await waitFor(() => expect(api.getServiceBills).toHaveBeenCalled());
    });

    it('lists a bill number linked to its job', async () => {
        api.getServiceBills.mockResolvedValue({
            items: [{
                id: 'bill-1',
                bill_number: 'SB-00001',
                status: 'CONFIRMED',
                total: 700,
                paid: 0,
                created_at: '2026-12-14T00:00:00.000Z',
                workOrder: { id: 'wo-1', work_order_number: 'WO-00001' },
            }],
            total: 1, page: 1, limit: 100, pages: 1,
        });
        render(<ServiceBillsPage />);
        await waitFor(() => expect(screen.getByText('SB-00001')).toBeInTheDocument());
        expect(screen.getByRole('link', { name: 'SB-00001' })).toHaveAttribute('href', '/service/jobs/wo-1');
    });
});
