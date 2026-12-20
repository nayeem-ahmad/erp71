import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import EducationFeesPage from './page';

jest.mock('lucide-react', () => new Proxy({}, {
    get: (_t, name: string) => {
        const id = String(name).replace(/([A-Z])/g, '-$1').toLowerCase().replace(/^-/, '');
        return () => <div data-testid={`${id}-icon`} />;
    },
}));

jest.mock('next/navigation', () => ({
    useSearchParams: () => new URLSearchParams(''),
}));

jest.mock('@/lib/api', () => ({
    api: {
        getEducationFeeCharges: jest.fn(),
        getEducationSections: jest.fn(),
        getPaymentMethods: jest.fn(),
        collectEducationFees: jest.fn(),
        waiveEducationFeeCharge: jest.fn(),
    },
}));

const { api } = jest.requireMock('@/lib/api') as {
    api: {
        getEducationFeeCharges: jest.Mock;
        getEducationSections: jest.Mock;
        getPaymentMethods: jest.Mock;
    };
};

describe('EducationFeesPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        api.getEducationSections.mockResolvedValue({ items: [] });
        api.getPaymentMethods.mockResolvedValue([]);
        api.getEducationFeeCharges.mockResolvedValue({
            items: [{
                id: 'chg-1',
                charge_number: 'FCH-0001',
                amount: 5000,
                due_balance: 5000,
                due_on: '2026-12-01',
                status: 'ISSUED',
                head: { name: 'Tuition Fee' },
                student: { id: 'stu-1', name: 'Arafat Rahman' },
            }],
        });
    });

    it('lists open charges with due amounts', async () => {
        render(<EducationFeesPage />);
        expect(screen.getByRole('heading', { name: 'Fees' })).toBeInTheDocument();
        await waitFor(() => expect(screen.getByText('Arafat Rahman')).toBeInTheDocument());
        expect(screen.getByText('Tuition Fee')).toBeInTheDocument();
        expect(screen.getByText('FCH-0001')).toBeInTheDocument();
    });
});
