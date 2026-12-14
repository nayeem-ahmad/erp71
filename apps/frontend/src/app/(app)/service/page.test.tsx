import React from 'react';
import { render, screen } from '@testing-library/react';
import ServiceHubPage from './page';

jest.mock('lucide-react', () => new Proxy({}, {
    get: (_t, name: string) => {
        const id = String(name).replace(/([A-Z])/g, '-$1').toLowerCase().replace(/^-/, '');
        return () => <div data-testid={`${id}-icon`} />;
    },
}));

describe('ServiceHubPage', () => {
    it('renders the Service heading and shortcuts', () => {
        render(<ServiceHubPage />);
        expect(screen.getByRole('heading', { name: 'Service' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Complaints' })).toHaveAttribute('href', '/service/complaints');
        expect(screen.getByRole('link', { name: 'Jobs' })).toHaveAttribute('href', '/service/jobs');
        expect(screen.getByRole('link', { name: 'Objects' })).toHaveAttribute('href', '/service/objects');
        expect(screen.getByRole('link', { name: 'Bills' })).toHaveAttribute('href', '/service/bills');
        expect(screen.getByRole('link', { name: 'Setup' })).toHaveAttribute('href', '/service/setup');
    });
});
