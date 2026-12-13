import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import ServiceJobsPage from './page';

jest.mock('@/lib/api', () => ({
    api: {
        getServiceWorkOrders: jest.fn(),
        getServiceWorkOrderSummary: jest.fn(),
    },
}));

jest.mock('lucide-react', () => new Proxy({}, {
    get: (_t, name: string) => {
        const id = String(name).replace(/([A-Z])/g, '-$1').toLowerCase().replace(/^-/, '');
        return () => <div data-testid={`${id}-icon`} />;
    },
}));

const { api } = jest.requireMock('@/lib/api') as {
    api: { getServiceWorkOrders: jest.Mock; getServiceWorkOrderSummary: jest.Mock };
};

describe('ServiceJobsPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        api.getServiceWorkOrders.mockResolvedValue({ items: [], total: 0, page: 1, limit: 100, pages: 0 });
        api.getServiceWorkOrderSummary.mockResolvedValue({
            open: 2, assigned: 1, inProgress: 0, awaitingBill: 0, closedToday: 0,
        });
    });

    it('renders the Jobs heading and summary strip', async () => {
        render(<ServiceJobsPage />);
        expect(screen.getByRole('heading', { name: 'Jobs' })).toBeInTheDocument();
        await waitFor(() => expect(screen.getByText('Open')).toBeInTheDocument());
        expect(screen.getByText('Assigned')).toBeInTheDocument();
    });

    it('lists a work order number linked to its detail page', async () => {
        api.getServiceWorkOrders.mockResolvedValue({
            items: [{
                id: 'wo-1',
                work_order_number: 'WO-00001',
                status: 'OPEN',
                created_at: '2026-12-14T00:00:00.000Z',
                customerObject: { serial_number: 'SN-100', customer: { name: 'Rahim' } },
            }],
            total: 1, page: 1, limit: 100, pages: 1,
        });
        render(<ServiceJobsPage />);
        await waitFor(() => expect(screen.getByText('WO-00001')).toBeInTheDocument());
        expect(screen.getByRole('link', { name: 'WO-00001' })).toHaveAttribute('href', '/service/jobs/wo-1');
    });
});
