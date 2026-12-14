import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import ServiceObjectDetailPage from './page';

jest.mock('next/navigation', () => ({
    useParams: () => ({ id: 'obj-1' }),
}));

jest.mock('@/lib/api', () => ({
    api: { getServiceObject: jest.fn() },
}));

const { api } = jest.requireMock('@/lib/api') as { api: { getServiceObject: jest.Mock } };

describe('ServiceObjectDetailPage', () => {
    it('shows the serial and linked work orders', async () => {
        api.getServiceObject.mockResolvedValue({
            id: 'obj-1',
            object_number: 'CO-00001',
            serial_number: 'SN-100',
            status: 'WITH_CUSTOMER',
            customer: { name: 'Rahim' },
            product: { name: 'Fridge' },
            workOrders: [{ id: 'wo-1', work_order_number: 'WO-00001', status: 'CLOSED' }],
        });
        render(<ServiceObjectDetailPage />);
        await waitFor(() => expect(screen.getByRole('heading', { name: 'SN-100' })).toBeInTheDocument());
        expect(screen.getByRole('link', { name: 'WO-00001' })).toHaveAttribute('href', '/service/jobs/wo-1');
    });
});
