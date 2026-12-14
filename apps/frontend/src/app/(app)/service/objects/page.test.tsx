import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import ServiceObjectsPage from './page';

jest.mock('@/lib/api', () => ({
    api: { getServiceObjects: jest.fn() },
}));

jest.mock('lucide-react', () => new Proxy({}, {
    get: (_t, name: string) => {
        const id = String(name).replace(/([A-Z])/g, '-$1').toLowerCase().replace(/^-/, '');
        return () => <div data-testid={`${id}-icon`} />;
    },
}));

const { api } = jest.requireMock('@/lib/api') as { api: { getServiceObjects: jest.Mock } };

describe('ServiceObjectsPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        api.getServiceObjects.mockResolvedValue({ items: [], total: 0, page: 1, limit: 100, pages: 0 });
    });

    it('renders the Objects heading', async () => {
        render(<ServiceObjectsPage />);
        expect(screen.getByRole('heading', { name: 'Objects' })).toBeInTheDocument();
        await waitFor(() => expect(api.getServiceObjects).toHaveBeenCalled());
    });

    it('lists a serial linked to the object detail page', async () => {
        api.getServiceObjects.mockResolvedValue({
            items: [{
                id: 'obj-1',
                object_number: 'CO-00001',
                serial_number: 'SN-100',
                status: 'WITH_CUSTOMER',
                customer: { name: 'Rahim' },
                product: { name: 'Fridge' },
            }],
            total: 1, page: 1, limit: 100, pages: 1,
        });
        render(<ServiceObjectsPage />);
        await waitFor(() => expect(screen.getByText('SN-100')).toBeInTheDocument());
        expect(screen.getByRole('link', { name: 'SN-100' })).toHaveAttribute('href', '/service/objects/obj-1');
    });
});
