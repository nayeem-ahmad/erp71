import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import EducationMyClassesPage from './page';

jest.mock('lucide-react', () => new Proxy({}, {
    get: (_t, name: string) => {
        const id = String(name).replace(/([A-Z])/g, '-$1').toLowerCase().replace(/^-/, '');
        return () => <div data-testid={`${id}-icon`} />;
    },
}));

jest.mock('@/lib/api', () => ({
    api: {
        getEducationMyClasses: jest.fn(),
    },
}));

const { api } = jest.requireMock('@/lib/api') as { api: { getEducationMyClasses: jest.Mock } };

describe('EducationMyClassesPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        api.getEducationMyClasses.mockResolvedValue({ today: { periods: [] }, week: { weekdays: [] }, classes: [] });
    });

    it('shows an empty state when no classes are assigned', async () => {
        render(<EducationMyClassesPage />);
        await waitFor(() => expect(screen.getByText(/No classes assigned/)).toBeInTheDocument());
        expect(screen.getByRole('heading', { name: 'My classes' })).toBeInTheDocument();
    });
});
