import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import ServiceJobDetailPage from './page';

jest.mock('next/navigation', () => ({
    useParams: () => ({ id: 'wo-1' }),
}));

jest.mock('@/lib/api', () => ({
    api: {
        getServiceWorkOrder: jest.fn(),
        getEmployees: jest.fn(),
        assignServiceWorkOrder: jest.fn(),
    },
}));

const { api } = jest.requireMock('@/lib/api') as {
    api: { getServiceWorkOrder: jest.Mock; getEmployees: jest.Mock; assignServiceWorkOrder: jest.Mock };
};

describe('ServiceJobDetailPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        api.getEmployees.mockResolvedValue([]);
        api.getServiceWorkOrder.mockResolvedValue({
            id: 'wo-1',
            work_order_number: 'WO-00001',
            status: 'OPEN',
            customerObject: { serial_number: 'SN-100', customer: { name: 'Rahim' } },
        });
    });

    it('shows the work-order number and an Assign action', async () => {
        render(<ServiceJobDetailPage />);
        await waitFor(() => expect(screen.getByRole('heading', { name: 'WO-00001' })).toBeInTheDocument());
        expect(screen.getByRole('button', { name: 'Assign' })).toBeInTheDocument();
        expect(screen.getByText(/SN-100/)).toBeInTheDocument();
    });
});
