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
        getServiceSymptoms: jest.fn(),
        diagnoseServiceWorkOrder: jest.fn(),
        uploadServicePhoto: jest.fn(),
        ackServiceWorkOrder: jest.fn(),
        startServiceWorkOrder: jest.fn(),
        issueServiceSpares: jest.fn(),
        returnServiceSpares: jest.fn(),
        estimateServiceBill: jest.fn(),
        confirmServiceBill: jest.fn(),
        collectServiceBill: jest.fn(),
        voidServiceBill: jest.fn(),
        closeServiceWorkOrder: jest.fn(),
        getPaymentMethods: jest.fn(),
        getServiceBill: jest.fn(),
    },
}));

const { api } = jest.requireMock('@/lib/api') as {
    api: {
        getServiceWorkOrder: jest.Mock;
        getEmployees: jest.Mock;
        assignServiceWorkOrder: jest.Mock;
        getServiceSymptoms: jest.Mock;
        diagnoseServiceWorkOrder: jest.Mock;
        uploadServicePhoto: jest.Mock;
        ackServiceWorkOrder: jest.Mock;
        startServiceWorkOrder: jest.Mock;
        issueServiceSpares: jest.Mock;
        returnServiceSpares: jest.Mock;
        estimateServiceBill: jest.Mock;
        confirmServiceBill: jest.Mock;
        collectServiceBill: jest.Mock;
        voidServiceBill: jest.Mock;
        closeServiceWorkOrder: jest.Mock;
        getPaymentMethods: jest.Mock;
        getServiceBill: jest.Mock;
    };
};

describe('ServiceJobDetailPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        api.getEmployees.mockResolvedValue([]);
        api.getServiceSymptoms.mockResolvedValue([]);
        api.getPaymentMethods.mockResolvedValue([]);
        api.getServiceWorkOrder.mockResolvedValue({
            id: 'wo-1',
            work_order_number: 'WO-00001',
            status: 'OPEN',
            photos: [],
            customerObject: { serial_number: 'SN-100', customer: { name: 'Rahim' } },
        });
    });

    it('shows the work-order number and an Assign action', async () => {
        render(<ServiceJobDetailPage />);
        await waitFor(() => expect(screen.getByRole('heading', { name: 'WO-00001' })).toBeInTheDocument());
        expect(screen.getByRole('button', { name: 'Assign' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Print job' })).toBeInTheDocument();
        expect(screen.getByText(/SN-100/)).toBeInTheDocument();
    });

    it('shows Diagnose and a missing diagnosis photo slot on an in-progress job', async () => {
        api.getServiceWorkOrder.mockResolvedValue({
            id: 'wo-1',
            work_order_number: 'WO-00001',
            status: 'IN_PROGRESS',
            photos: [],
            customerObject: { serial_number: 'SN-100', customer: { name: 'Rahim' } },
        });
        render(<ServiceJobDetailPage />);
        await waitFor(() => expect(screen.getByRole('button', { name: 'Diagnose' })).toBeInTheDocument());
        expect(screen.getByText('Diagnosis')).toBeInTheDocument();
        expect(screen.getAllByText('Missing').length).toBeGreaterThan(0);
    });

    it('shows Issue spare on an in-progress diagnosed job', async () => {
        api.getServiceWorkOrder.mockResolvedValue({
            id: 'wo-1',
            work_order_number: 'WO-00001',
            status: 'IN_PROGRESS',
            diagnosed_at: '2026-12-14T10:00:00.000Z',
            photos: [],
            spareIssues: [],
            spareWarehouses: [{ id: 'wh-bag', name: 'Tech bag' }],
            customerObject: { serial_number: 'SN-100', customer: { name: 'Rahim' } },
        });
        render(<ServiceJobDetailPage />);
        await waitFor(() => expect(screen.getByRole('button', { name: 'Issue spare' })).toBeInTheDocument());
        expect(screen.getByText('Spares')).toBeInTheDocument();
    });

    it('shows Estimate bill on an in-progress job', async () => {
        api.getServiceWorkOrder.mockResolvedValue({
            id: 'wo-1',
            work_order_number: 'WO-00001',
            status: 'IN_PROGRESS',
            diagnosed_at: '2026-12-14T10:00:00.000Z',
            photos: [],
            bills: [],
            spareIssues: [],
            customerObject: { serial_number: 'SN-100', customer: { name: 'Rahim' } },
        });
        render(<ServiceJobDetailPage />);
        await waitFor(() => expect(screen.getByRole('button', { name: 'Estimate bill' })).toBeInTheDocument());
    });

    it('lists unmet close guards and a Close job action', async () => {
        api.getServiceWorkOrder.mockResolvedValue({
            id: 'wo-1',
            work_order_number: 'WO-00001',
            status: 'IN_PROGRESS',
            warranty_mode: 'NON_WARRANTY',
            photos: [],
            bills: [],
            spareIssues: [],
            customerObject: { serial_number: 'SN-100', customer: { name: 'Rahim' } },
        });
        render(<ServiceJobDetailPage />);
        await waitFor(() => expect(screen.getByRole('button', { name: 'Close job' })).toBeInTheDocument());
        expect(screen.getByText(/Diagnosis photo/)).toBeInTheDocument();
    });
});
