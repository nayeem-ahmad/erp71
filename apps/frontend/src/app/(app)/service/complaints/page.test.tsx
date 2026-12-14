import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import ServiceComplaintsPage from './page';

jest.mock('@/lib/api', () => ({
    api: {
        getServiceComplaints: jest.fn(),
    },
}));

jest.mock('lucide-react', () => new Proxy({}, {
    get: (_t, name: string) => {
        const id = String(name).replace(/([A-Z])/g, '-$1').toLowerCase().replace(/^-/, '');
        return () => <div data-testid={`${id}-icon`} />;
    },
}));

const { api } = jest.requireMock('@/lib/api') as { api: { getServiceComplaints: jest.Mock } };

describe('ServiceComplaintsPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        api.getServiceComplaints.mockResolvedValue({ items: [], total: 0, page: 1, limit: 100, pages: 0 });
    });

    it('renders the Complaints heading and a New complaint link', async () => {
        render(<ServiceComplaintsPage />);
        expect(screen.getByRole('heading', { name: 'Complaints' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /New complaint/ })).toHaveAttribute('href', '/service/complaints/new');
        await waitFor(() => expect(api.getServiceComplaints).toHaveBeenCalled());
    });

    it('lists a complaint number linked to its job', async () => {
        api.getServiceComplaints.mockResolvedValue({
            items: [{
                id: 'cmp-1',
                complaint_number: 'CMP-00001',
                channel: 'PHONE',
                status: 'LINKED',
                created_at: '2026-12-14T00:00:00.000Z',
                customer: { name: 'Rahim' },
                customerObject: { serial_number: 'SN-100' },
                workOrder: { id: 'wo-1', work_order_number: 'WO-00001', status: 'OPEN' },
            }],
            total: 1,
            page: 1,
            limit: 100,
            pages: 1,
        });
        render(<ServiceComplaintsPage />);
        await waitFor(() => expect(screen.getByText('CMP-00001')).toBeInTheDocument());
        expect(screen.getByRole('link', { name: 'CMP-00001' })).toHaveAttribute('href', '/service/jobs/wo-1');
    });
});
