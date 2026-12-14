import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import ServiceSetupPage from './page';

jest.mock('@/lib/api', () => ({
    api: {
        getServiceSetupSymptoms: jest.fn(),
        getServiceChargeRates: jest.fn(),
        getEmployees: jest.fn(),
        createServiceSymptom: jest.fn(),
        upsertServiceChargeRate: jest.fn(),
        createServiceBag: jest.fn(),
        importServiceObjects: jest.fn(),
    },
}));

const { api } = jest.requireMock('@/lib/api') as {
    api: {
        getServiceSetupSymptoms: jest.Mock;
        getServiceChargeRates: jest.Mock;
        getEmployees: jest.Mock;
    };
};

describe('ServiceSetupPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        api.getServiceSetupSymptoms.mockResolvedValue([]);
        api.getServiceChargeRates.mockResolvedValue([]);
        api.getEmployees.mockResolvedValue([]);
    });

    it('renders the Setup heading', async () => {
        render(<ServiceSetupPage />);
        expect(screen.getByRole('heading', { name: 'Setup' })).toBeInTheDocument();
        await waitFor(() => expect(api.getServiceChargeRates).toHaveBeenCalled());
        expect(screen.getByRole('button', { name: 'Import objects' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Save rates' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Create bag' })).toBeInTheDocument();
    });
});
