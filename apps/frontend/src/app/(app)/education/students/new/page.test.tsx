import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import AdmitStudentPage from './page';

jest.mock('lucide-react', () => new Proxy({}, {
    get: (_t, name: string) => {
        const id = String(name).replace(/([A-Z])/g, '-$1').toLowerCase().replace(/^-/, '');
        return () => <div data-testid={`${id}-icon`} />;
    },
}));

jest.mock('next/navigation', () => ({
    useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('@/hooks/use-me', () => ({
    useMe: () => ({ data: { tenants: [{ id: 't1', stores: [{ id: 's1', name: 'Main' }] }] } }),
}));

jest.mock('@/app/(app)/sales/components/CustomerSelection', () => ({
    __esModule: true,
    emptyCustomerDraft: { name: '', phone: '', email: '', address: '' },
    default: () => <div data-testid="customer-selection">Guardian picker</div>,
}));

jest.mock('@/lib/api', () => ({
    api: {
        getEducationSections: jest.fn(),
        createEducationStudent: jest.fn(),
    },
}));

const { api } = jest.requireMock('@/lib/api') as { api: { getEducationSections: jest.Mock; createEducationStudent: jest.Mock } };

describe('AdmitStudentPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        api.getEducationSections.mockResolvedValue({ items: [{ id: 'sec-1', name: 'B', class: { name: 'Class 7' } }] });
        api.createEducationStudent.mockResolvedValue({ id: 'stu-1' });
    });

    it('shows inline validation when admitting without a name, section or guardian', async () => {
        render(<AdmitStudentPage />);
        expect(screen.getByRole('heading', { name: 'Admit student' })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Admit student' }));
        expect(await screen.findAllByRole('alert')).not.toHaveLength(0);
        expect(screen.getByText('Enter the student name')).toBeInTheDocument();
        expect(screen.getAllByRole('alert').some((el) => el.textContent === 'Select a section')).toBe(true);
        expect(api.createEducationStudent).not.toHaveBeenCalled();
    });
});
