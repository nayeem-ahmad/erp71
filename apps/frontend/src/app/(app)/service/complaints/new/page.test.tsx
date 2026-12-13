import React from 'react';
import { render, screen } from '@testing-library/react';
import NewServiceComplaintPage from './page';

jest.mock('next/navigation', () => ({
    useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('@/hooks/use-me', () => ({
    useMe: () => ({ data: { tenant: { stores: [{ id: 'sc-1', name: 'Main SC', service_kind: 'SERVICE_CENTER' }] } } }),
}));

jest.mock('@/lib/permissions', () => ({
    tenantFromMe: (data: any) => data?.tenant ?? null,
}));

jest.mock('@/app/(app)/sales/components/CustomerSelection', () => ({
    __esModule: true,
    default: () => <div data-testid="customer-selection">Customer picker</div>,
}));

jest.mock('@/lib/api', () => ({
    api: {
        createServiceComplaint: jest.fn(),
        getProductsPaged: jest.fn(),
    },
}));

describe('NewServiceComplaintPage', () => {
    it('renders the New complaint heading, serial field and save action', () => {
        render(<NewServiceComplaintPage />);
        expect(screen.getByRole('heading', { name: 'New complaint' })).toBeInTheDocument();
        expect(screen.getByText('Serial number')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Save complaint' })).toBeInTheDocument();
        expect(screen.getByTestId('customer-selection')).toBeInTheDocument();
    });
});
