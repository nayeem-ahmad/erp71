import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import EducationHubPage from './page';

jest.mock('lucide-react', () => new Proxy({}, {
    get: (_t, name: string) => {
        const id = String(name).replace(/([A-Z])/g, '-$1').toLowerCase().replace(/^-/, '');
        return () => <div data-testid={`${id}-icon`} />;
    },
}));

jest.mock('@/lib/api', () => ({
    api: {
        getEducationHubSummary: jest.fn(),
    },
}));

const { api } = jest.requireMock('@/lib/api') as { api: { getEducationHubSummary: jest.Mock } };

describe('EducationHubPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        api.getEducationHubSummary.mockResolvedValue({
            studentsThisYear: 12,
            feesDue: 3,
            absencesToday: 1,
            openExamTerm: { name: '1st Term' },
            currentYear: { id: 'y1', name: '2026' },
        });
    });

    it('renders the Education heading and shortcuts', async () => {
        render(<EducationHubPage />);
        expect(screen.getByRole('heading', { name: 'Education' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'My classes' })).toHaveAttribute('href', '/education/my-classes');
        expect(screen.getByRole('link', { name: 'Students' })).toHaveAttribute('href', '/education/students');
        expect(screen.getByRole('link', { name: 'Fees' })).toHaveAttribute('href', '/education/fees');
        expect(screen.getByRole('link', { name: 'Schedule' })).toHaveAttribute('href', '/education/schedule');
        expect(screen.getByRole('link', { name: 'Attendance' })).toHaveAttribute('href', '/education/attendance');
        expect(screen.getByRole('link', { name: 'Exams' })).toHaveAttribute('href', '/education/exams');
        expect(screen.getByRole('link', { name: 'Setup' })).toHaveAttribute('href', '/education/setup');
        await waitFor(() => expect(screen.getByText('Students this year')).toBeInTheDocument());
    });
});
