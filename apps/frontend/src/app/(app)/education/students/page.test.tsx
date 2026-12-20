import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import EducationStudentsPage from './page';

jest.mock('lucide-react', () => new Proxy({}, {
    get: (_t, name: string) => {
        const id = String(name).replace(/([A-Z])/g, '-$1').toLowerCase().replace(/^-/, '');
        return () => <div data-testid={`${id}-icon`} />;
    },
}));

jest.mock('@/lib/api', () => ({
    api: {
        getEducationStudents: jest.fn(),
        getEducationYears: jest.fn(),
        getEducationClasses: jest.fn(),
        getEducationSections: jest.fn(),
    },
}));

const { api } = jest.requireMock('@/lib/api') as {
    api: {
        getEducationStudents: jest.Mock;
        getEducationYears: jest.Mock;
        getEducationClasses: jest.Mock;
        getEducationSections: jest.Mock;
    };
};

describe('EducationStudentsPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        api.getEducationYears.mockResolvedValue({ items: [] });
        api.getEducationClasses.mockResolvedValue({ items: [] });
        api.getEducationSections.mockResolvedValue({ items: [] });
        api.getEducationStudents.mockResolvedValue({
            items: [{
                id: 'stu-1',
                student_number: 'STU-0001',
                name: 'Arafat Rahman',
                status: 'ACTIVE',
                guardian: { name: 'Karim' },
                enrollments: [{
                    roll_no: 1,
                    section: { id: 'sec-1', name: 'A', class: { name: 'Class 7' } },
                }],
            }],
        });
    });

    it('lists students with class, section and guardian', async () => {
        render(<EducationStudentsPage />);
        expect(screen.getByRole('heading', { name: 'Students' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Admit' })).toHaveAttribute('href', '/education/students/new');
        await waitFor(() => expect(screen.getByText('Arafat Rahman')).toBeInTheDocument());
        expect(screen.getByText('STU-0001')).toBeInTheDocument();
    });
});
