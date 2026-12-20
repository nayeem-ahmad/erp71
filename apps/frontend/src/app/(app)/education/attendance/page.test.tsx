import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import EducationAttendancePage from './page';

jest.mock('lucide-react', () => new Proxy({}, {
    get: (_t, name: string) => {
        const id = String(name).replace(/([A-Z])/g, '-$1').toLowerCase().replace(/^-/, '');
        return () => <div data-testid={`${id}-icon`} />;
    },
}));

jest.mock('next/navigation', () => ({
    useSearchParams: () => new URLSearchParams('sectionId=sec-1'),
}));

jest.mock('@/lib/api', () => ({
    api: {
        getEducationSections: jest.fn(),
        getEducationAttendance: jest.fn(),
        saveEducationAttendance: jest.fn(),
        getEducationAttendanceSummary: jest.fn(),
    },
}));

const { api } = jest.requireMock('@/lib/api') as {
    api: {
        getEducationSections: jest.Mock;
        getEducationAttendance: jest.Mock;
        saveEducationAttendance: jest.Mock;
        getEducationAttendanceSummary: jest.Mock;
    };
};

describe('EducationAttendancePage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        api.getEducationSections.mockResolvedValue({ items: [{ id: 'sec-1', name: 'B', class: { name: 'Class 7' } }] });
        api.getEducationAttendance.mockResolvedValue({
            rows: [{ enrollmentId: 'en-1', roll_no: 1, name: 'Arafat Rahman', status: 'ABSENT' }],
        });
        api.getEducationAttendanceSummary.mockResolvedValue({ items: [] });
        api.saveEducationAttendance.mockResolvedValue({});
    });

    it('saves the register after All present', async () => {
        render(<EducationAttendancePage />);
        await waitFor(() => expect(screen.getByText('Arafat Rahman')).toBeInTheDocument());
        fireEvent.click(screen.getByRole('button', { name: 'All present' }));
        fireEvent.click(screen.getByRole('button', { name: 'Save register' }));
        await waitFor(() => expect(api.saveEducationAttendance).toHaveBeenCalled());
        expect(api.saveEducationAttendance.mock.calls[0][0].rows[0]).toEqual({
            enrollmentId: 'en-1',
            status: 'PRESENT',
        });
    });
});
