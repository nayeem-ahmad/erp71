import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import StorefrontSettingsPage from './page';

jest.mock('@/lib/api', () => ({
    fetchWithAuth: jest.fn(),
    api: { uploadStorefrontImage: jest.fn() },
}));

// The image fields own their own cropping and uploading, and both are covered
// in StorefrontImageField.test.tsx. Here they stand in for what the form does
// with the URLs they hand back.
jest.mock('@/components/storefront/StorefrontImageField', () => ({
    __esModule: true,
    default: ({ kind, value, onChange, labels }: any) => (
        <div>
            <label htmlFor={`stub-${kind}`}>{labels.label}</label>
            <input id={`stub-${kind}`} value={value} onChange={(e) => onChange(e.target.value)} />
        </div>
    ),
}));

jest.mock('next/navigation', () => ({
    useRouter: jest.fn(() => ({ push: jest.fn() })),
    usePathname: jest.fn(() => '/storefront/settings'),
    useSearchParams: jest.fn(() => ({ get: jest.fn().mockReturnValue(null) })),
    useParams: jest.fn(() => ({})),
}));

const mockSettings = {
    id: 'store-1',
    name: 'My Store',
    storefront_slug: 'my-store',
    storefront_enabled: true,
    storefront_banner: 'https://example.com/banner.jpg',
    storefront_hero_image: 'https://example.com/hero.jpg',
    storefront_hero_headline: 'Welcome to My Store',
    storefront_logo: 'https://example.com/logo.png',
    storefront_logo_show_name: true,
    storefront_listed: false,
};

function getFetchWithAuth() {
    return require('@/lib/api').fetchWithAuth;
}

describe('StorefrontSettingsPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        getFetchWithAuth().mockResolvedValue(mockSettings);
    });

    it('shows loading spinner initially', () => {
        getFetchWithAuth().mockReturnValue(new Promise(() => {}));
        render(<StorefrontSettingsPage />);
        expect(document.querySelector('.animate-spin')).toBeInTheDocument();
    });

    it('renders the page heading', async () => {
        render(<StorefrontSettingsPage />);
        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Storefront Settings' })).toBeInTheDocument();
        });
    });

    it('renders the page description', async () => {
        render(<StorefrontSettingsPage />);
        await waitFor(() => {
            expect(screen.getByText(/configure your public online store/i)).toBeInTheDocument();
        });
    });

    it('populates slug field from settings', async () => {
        render(<StorefrontSettingsPage />);
        await waitFor(() => {
            expect(screen.getByDisplayValue('my-store')).toBeInTheDocument();
        });
    });

    it('populates hero headline from settings', async () => {
        render(<StorefrontSettingsPage />);
        await waitFor(() => {
            expect(screen.getByDisplayValue('Welcome to My Store')).toBeInTheDocument();
        });
    });

    it('shows Enable Storefront toggle', async () => {
        render(<StorefrontSettingsPage />);
        await waitFor(() => {
            expect(screen.getByText('Enable Storefront')).toBeInTheDocument();
        });
    });

    // `role="switch"`, not `role="button"`: the hand-rolled ToggleLeft/
    // ToggleRight icon button this replaced announced nothing about its own
    // on/off state.
    it('shows the enable switch', async () => {
        render(<StorefrontSettingsPage />);
        await waitFor(() => {
            expect(screen.getByRole('switch', { name: /toggle storefront/i })).toBeInTheDocument();
        });
    });

    it('toggles storefront enabled state on click', async () => {
        render(<StorefrontSettingsPage />);
        await waitFor(() => screen.getByRole('switch', { name: /toggle storefront/i }));
        const toggle = screen.getByRole('switch', { name: /toggle storefront/i });
        expect(toggle).toHaveAttribute('aria-checked', 'true');

        fireEvent.click(toggle);

        expect(toggle).toHaveAttribute('aria-checked', 'false');
    });

    it('shows store slug label', async () => {
        render(<StorefrontSettingsPage />);
        await waitFor(() => {
            expect(screen.getByText('Shop code')).toBeInTheDocument();
        });
    });

    it('labels the slug field Shop code', async () => {
        render(<StorefrontSettingsPage />);
        await waitFor(() => {
            expect(screen.getByLabelText('Shop code')).toBeInTheDocument();
        });
    });

    it('renders Show in the customer app switch from storefront_listed', async () => {
        getFetchWithAuth().mockResolvedValue({ ...mockSettings, storefront_listed: true });

        render(<StorefrontSettingsPage />);
        await waitFor(() => {
            expect(
                screen.getByRole('switch', { name: 'Show in the customer app' }),
            ).toBeInTheDocument();
        });
        expect(screen.getByRole('switch', { name: 'Show in the customer app' })).toHaveAttribute(
            'aria-checked',
            'true',
        );
        expect(screen.getByRole('switch', { name: 'Show in the customer app' })).not.toBeDisabled();
        expect(screen.getByText('Show in the customer app')).toBeInTheDocument();
        expect(
            screen.getByText(
                'Signed-in customers can find this shop in ERP71 Shop. Anyone with the code can still enter it.',
            ),
        ).toBeInTheDocument();
    });

    it('PATCHes storefront_listed with the slug', async () => {
        const fetchWithAuth = getFetchWithAuth();
        fetchWithAuth.mockResolvedValueOnce(mockSettings).mockResolvedValueOnce({
            ...mockSettings,
            storefront_listed: true,
        });

        render(<StorefrontSettingsPage />);
        await waitFor(() =>
            screen.getByRole('switch', { name: 'Show in the customer app' }),
        );
        fireEvent.click(screen.getByRole('switch', { name: 'Show in the customer app' }));
        fireEvent.click(screen.getByRole('button', { name: /save/i }));

        await waitFor(() => {
            expect(fetchWithAuth).toHaveBeenCalledWith(
                '/tenants/storefront-settings',
                expect.objectContaining({
                    method: 'PATCH',
                    body: expect.stringContaining('"storefront_listed":true'),
                }),
            );
        });
        expect(fetchWithAuth).toHaveBeenCalledWith(
            '/tenants/storefront-settings',
            expect.objectContaining({
                body: expect.stringContaining('"storefront_slug":"my-store"'),
            }),
        );
    });

    it('disables the listed switch when the slug is empty', async () => {
        getFetchWithAuth().mockResolvedValue({ ...mockSettings, storefront_slug: null });

        render(<StorefrontSettingsPage />);
        await waitFor(() =>
            screen.getByRole('switch', { name: 'Show in the customer app' }),
        );

        expect(screen.getByRole('switch', { name: 'Show in the customer app' })).toBeDisabled();
    });

    it('shows hero headline label', async () => {
        render(<StorefrontSettingsPage />);
        await waitFor(() => {
            expect(screen.getByText(/hero headline/i)).toBeInTheDocument();
        });
    });

    it('shows save button', async () => {
        render(<StorefrontSettingsPage />);
        await waitFor(() => {
            expect(screen.getByRole('button', { name: /save/i })).toBeInTheDocument();
        });
    });

    it('calls fetchWithAuth with PATCH on save', async () => {
        const fetchWithAuth = getFetchWithAuth();
        // First call loads settings, second is the PATCH
        fetchWithAuth.mockResolvedValueOnce(mockSettings).mockResolvedValueOnce(mockSettings);

        render(<StorefrontSettingsPage />);
        await waitFor(() => screen.getByRole('button', { name: /save/i }));
        fireEvent.click(screen.getByRole('button', { name: /save/i }));

        await waitFor(() => {
            expect(fetchWithAuth).toHaveBeenCalledWith(
                '/tenants/storefront-settings',
                expect.objectContaining({ method: 'PATCH' })
            );
        });
    });

    it('shows success message after save', async () => {
        const fetchWithAuth = getFetchWithAuth();
        fetchWithAuth
            .mockResolvedValueOnce(mockSettings)
            .mockResolvedValueOnce(mockSettings);

        render(<StorefrontSettingsPage />);
        await waitFor(() => screen.getByRole('button', { name: /save/i }));
        fireEvent.click(screen.getByRole('button', { name: /save/i }));

        await waitFor(() => {
            expect(screen.getByText(/saved/i)).toBeInTheDocument();
        });
    });

    it('shows error message when save fails', async () => {
        const fetchWithAuth = getFetchWithAuth();
        fetchWithAuth
            .mockResolvedValueOnce(mockSettings)
            .mockRejectedValueOnce(new Error('Save failed'));

        render(<StorefrontSettingsPage />);
        await waitFor(() => screen.getByRole('button', { name: /save/i }));
        fireEvent.click(screen.getByRole('button', { name: /save/i }));

        await waitFor(() => {
            expect(screen.getByText(/save failed/i)).toBeInTheDocument();
        });
    });

    it('shows public store URL when slug is set', async () => {
        render(<StorefrontSettingsPage />);
        await waitFor(() => {
            expect(screen.getByText(/\/store\/my-store/)).toBeInTheDocument();
        });
    });

    it('shows banner URL field', async () => {
        render(<StorefrontSettingsPage />);
        await waitFor(() => {
            expect(screen.getByDisplayValue('https://example.com/banner.jpg')).toBeInTheDocument();
        });
    });

    it('shows a hero image field and a logo field', async () => {
        render(<StorefrontSettingsPage />);
        await waitFor(() => {
            expect(screen.getByLabelText('Hero Image')).toBeInTheDocument();
        });
        expect(screen.getByLabelText('Store Logo')).toBeInTheDocument();
    });

    it('populates the logo from settings', async () => {
        render(<StorefrontSettingsPage />);
        await waitFor(() => {
            expect(screen.getByLabelText('Store Logo')).toHaveValue('https://example.com/logo.png');
        });
    });

    it('offers the show-name choice once a logo is set', async () => {
        render(<StorefrontSettingsPage />);
        await waitFor(() => {
            expect(screen.getByLabelText(/show store name next to the logo/i)).toBeChecked();
        });
    });

    it('hides the show-name choice when there is no logo to stand alone', async () => {
        getFetchWithAuth().mockResolvedValue({ ...mockSettings, storefront_logo: null });

        render(<StorefrontSettingsPage />);
        await waitFor(() => screen.getByLabelText('Store Logo'));

        expect(screen.queryByLabelText(/show store name next to the logo/i)).not.toBeInTheDocument();
    });

    it('saves the logo and its name preference', async () => {
        const fetchWithAuth = getFetchWithAuth();
        fetchWithAuth.mockResolvedValueOnce(mockSettings).mockResolvedValueOnce(mockSettings);

        render(<StorefrontSettingsPage />);
        await waitFor(() => screen.getByLabelText(/show store name next to the logo/i));
        fireEvent.click(screen.getByLabelText(/show store name next to the logo/i));
        fireEvent.click(screen.getByRole('button', { name: /save/i }));

        await waitFor(() => {
            expect(fetchWithAuth).toHaveBeenCalledWith(
                '/tenants/storefront-settings',
                expect.objectContaining({
                    body: expect.stringContaining('"storefront_logo_show_name":false'),
                }),
            );
        });
        expect(fetchWithAuth).toHaveBeenCalledWith(
            '/tenants/storefront-settings',
            expect.objectContaining({
                body: expect.stringContaining('"storefront_logo":"https://example.com/logo.png"'),
            }),
        );
    });
});
