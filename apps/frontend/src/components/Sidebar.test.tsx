'use client';

import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DEFAULT_SECTION_VALUES } from '@erp71/shared-types';
import Sidebar from './Sidebar';
import { NavRecentContext, UiSidebarContext, UiThemeContext } from '@/lib/ui-theme';
import { api } from '@/lib/api';
import { useBranding } from '@/lib/branding';
import { SAVE_DEBOUNCE_MS, usePreferencesStore } from '@/lib/preferences/store';
import { signInForPreferences } from '@/test-utils/preferences-scope';

jest.mock('@/lib/api', () => ({
    api: {
        saveMyPreferenceSection: jest.fn(),
        resetMyPreferenceSection: jest.fn(),
    },
}));
const saveApi = api.saveMyPreferenceSection as jest.Mock;

jest.mock('next/link', () => {
    // Everything else on the props is spread through — the brand mark's
    // `aria-label` is how its test finds it, and a mock that drops it would
    // quietly make that assertion unreachable.
    return ({ children, href, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { children: React.ReactNode; href: string }) => (
        <a href={href} {...rest}>{children}</a>
    );
});

jest.mock('next/navigation', () => ({
    usePathname: () => '/accounting',
}));

jest.mock('lucide-react', () => {
    const icon = () => <span data-testid="icon" />;
    return {
        LayoutDashboard: icon,
        ShoppingCart: icon,
        Package: icon,
        Users: icon,
        UserRound: icon,
        FileText: icon,
        ClipboardList: icon,
        ArrowLeftRight: icon,
        Undo2: icon,
        FileSearch: icon,
        TrendingUp: icon,
        Clock: icon,
        Settings: icon,
        LogOut: icon,
        ChevronLeft: icon,
        ChevronRight: icon,
        ChevronDown: icon,
        ShoppingBag: icon,
        Truck: icon,
        Calculator: icon,
        FolderTree: icon,
        MapPin: icon,
        ClipboardCheck: icon,
        AlertTriangle: icon,
        BookOpen: icon,
        ShieldCheck: icon,
        CreditCard: icon,
        Crown: icon,
        BarChart3: icon,
        Globe: icon,
        Palette: icon,
        Factory: icon,
        Cog: icon,
        Receipt: icon,
        HelpCircle: icon,
        Boxes: icon,
        Gift: icon,
        Tag: icon,
        MessageSquare: icon,
        UserCog: icon,
        CalendarOff: icon,
        Landmark: icon,
        Megaphone: icon,
        CheckSquare: icon,
        Wallet: icon,
        HandCoins: icon,
        Sparkles: icon,
        Layers: icon,
        BadgeCheck: icon,
        Banknote: icon,
        Building2: icon,
        Cpu: icon,
        GitMerge: icon,
        Lock: icon,
        RefreshCw: icon,
        Scale: icon,
        Target: icon,
        Upload: icon,
        Waves: icon,
        Search: icon,
        X: icon,
        Link2: icon,
        Video: icon,
        FilePen: icon,
        History: icon,
    };
});

// No `virtual: true` here — that registers the mock under the literal specifier
// and leaves Sidebar importing the real hook, which silently made this a no-op.
jest.mock('@/lib/branding', () => ({
    useBranding: jest.fn(),
}));

const mockUseBranding = useBranding as jest.Mock;

/** Resets branding to an un-customised tenant; pass overrides for the branded cases. */
function setBranding(overrides: { logoUrl?: string | null; businessName?: string | null } = {}) {
    mockUseBranding.mockReturnValue({
        logoUrl: null,
        faviconUrl: null,
        businessName: null,
        primaryColor: '#2563eb',
        ...overrides,
    });
}

jest.mock('@/lib/i18n', () => {
    const { enMessages } = require('../lib/localization/messages/en');

    const { formatMessage } = jest.requireActual('@/lib/i18n');

    return {
        useI18n: () => ({
            t: enMessages,
            fmt: (template: string, values: Record<string, string | number>) => formatMessage(template, values, 'en'),
        }),
    };
}, { virtual: true });

jest.mock('@/hooks/useMediaQuery', () => ({
    useIsMdUp: () => true,
}));

jest.mock('@/contexts/NavLayoutContext', () => {
    const {
        DEFAULT_PLATFORM_ADMIN_NAV_LAYOUT,
        DEFAULT_TENANT_NAV_LAYOUT,
    } = require('@erp71/shared-types');

    return {
        useNavLayouts: () => ({
            tenantLayout: DEFAULT_TENANT_NAV_LAYOUT,
            platformAdminLayout: DEFAULT_PLATFORM_ADMIN_NAV_LAYOUT,
        }),
    };
});

describe('Sidebar — dark navy rail', () => {
    beforeEach(() => {
        localStorage.clear();
        setBranding();
    });

    const renderIn = (sidebar: 'LIGHT' | 'NAVY', theme: 'CLASSIC' | 'COLORFUL' = 'CLASSIC') => render(
        <UiThemeContext.Provider value={theme}>
            <UiSidebarContext.Provider value={sidebar}>
                <Sidebar canAccessAccounting />
            </UiSidebarContext.Provider>
        </UiThemeContext.Provider>,
    );

    it('stays white with the usual logo when the workspace keeps the light rail', () => {
        const { container } = renderIn('LIGHT');
        const aside = container.querySelector('aside')!;
        expect(aside).toHaveClass('bg-white');
        expect(container.querySelector('img[src*="/logo/logo.svg"]')).toBeInTheDocument();
    });

    it('turns navy and swaps to the light-on-dark logo', () => {
        const { container } = renderIn('NAVY');
        const aside = container.querySelector('aside')!;
        expect(aside).toHaveClass('bg-slate-900');
        expect(aside).not.toHaveClass('bg-white');
        expect(container.querySelector('img[src*="/logo/reverse-logo.svg"]')).toBeInTheDocument();
        expect(container.querySelector('img[src*="/logo/logo.svg"]')).not.toBeInTheDocument();
    });

    it('uses the reverse square mark on a collapsed navy rail', () => {
        const { container } = renderIn('NAVY');
        fireEvent.click(screen.getByTitle('Collapse sidebar'));
        expect(container.querySelector('img[src*="/logo/reverse-icon.svg"]')).toBeInTheDocument();
    });

    it('draws inactive items light on navy, not grey on white', () => {
        renderIn('NAVY');
        const dashboard = screen.getAllByRole('link').find((link) => link.getAttribute('href') === '/dashboard' && link.textContent?.trim() === 'Dashboard');
        expect(dashboard).toHaveClass('text-slate-300');
        expect(dashboard).not.toHaveClass('text-gray-500');
    });
});

describe('Sidebar — brand mark', () => {
    beforeEach(() => {
        localStorage.clear();
        setBranding();
    });

    it('falls back to the ERP71 lockup when the tenant has uploaded no logo', () => {
        const { container } = render(<Sidebar canAccessAccounting />);

        const lockup = container.querySelector('img[src*="/logo/logo.svg"]');
        expect(lockup).toBeInTheDocument();
        expect(container.querySelector('img[src*="/logo/icon.svg"]')).not.toBeInTheDocument();
        expect(screen.queryByText('ERP71')).not.toBeInTheDocument();
    });

    it('uses the square mark when the sidebar is collapsed', () => {
        const { container } = render(<Sidebar canAccessAccounting />);

        fireEvent.click(screen.getByTitle('Collapse sidebar'));

        expect(container.querySelector('img[src*="/logo/icon.svg"]')).toBeInTheDocument();
        expect(container.querySelector('img[src*="/logo/logo.svg"]')).not.toBeInTheDocument();
    });

    it('shows the tenant logo instead of the ERP71 lockup once one is uploaded', () => {
        setBranding({ logoUrl: 'https://cdn.example.com/tenant-logo.png' });
        const { container } = render(<Sidebar canAccessAccounting />);

        expect(container.querySelector('img[src="https://cdn.example.com/tenant-logo.png"]')).toBeInTheDocument();
        expect(container.querySelector('img[src*="/logo/logo.svg"]')).not.toBeInTheDocument();
        expect(container.querySelector('img[src*="/logo/icon.svg"]')).not.toBeInTheDocument();
    });

    it('shows the tenant business name over the platform brand name', () => {
        setBranding({ businessName: 'Karim Traders' });
        render(<Sidebar canAccessAccounting />);

        expect(screen.getByText('Karim Traders')).toBeInTheDocument();
        expect(screen.queryByText('ERP71')).not.toBeInTheDocument();
    });

    it('links the brand mark to the dashboard', () => {
        render(<Sidebar canAccessAccounting />);

        expect(screen.getByRole('link', { name: 'Go to dashboard' })).toHaveAttribute('href', '/dashboard');
    });

    it('keeps the brand mark a link once the tenant has its own logo and name', () => {
        setBranding({ logoUrl: 'https://cdn.example.com/tenant-logo.png', businessName: 'Karim Traders' });
        render(<Sidebar canAccessAccounting />);

        const home = screen.getByRole('link', { name: 'Go to dashboard' });
        expect(home).toHaveAttribute('href', '/dashboard');
        expect(home).toContainElement(screen.getByText('Karim Traders'));
    });

    it('still links home when the sidebar is collapsed to the square mark', () => {
        render(<Sidebar canAccessAccounting />);

        fireEvent.click(screen.getByTitle('Collapse sidebar'));

        expect(screen.getByRole('link', { name: 'Go to dashboard' })).toHaveAttribute('href', '/dashboard');
    });

    it('sends the brand mark to the console in platform admin mode, not the shop dashboard', () => {
        render(<Sidebar platformAdminMode />);

        expect(screen.getByRole('link', { name: 'Go to dashboard' })).toHaveAttribute('href', '/admin');
    });

    it('sends the brand mark to the referral portal in referee mode', () => {
        render(<Sidebar refereeMode />);

        expect(screen.getByRole('link', { name: 'Go to dashboard' })).toHaveAttribute('href', '/referrals');
    });

    it('sends the brand mark to the employee portal in employee mode', () => {
        render(<Sidebar employeeMode />);

        expect(screen.getByRole('link', { name: 'Go to dashboard' })).toHaveAttribute('href', '/my');
    });
});

describe('Sidebar — Story 30.1', () => {
    beforeEach(() => {
        localStorage.clear();
        setBranding();
    });

    it('shows accounting navigation when access is allowed', () => {
        render(<Sidebar canAccessAccounting />);

        expect(screen.getByText('Accounting')).toBeInTheDocument();
    });

    it('hides accounting navigation when access is not allowed', () => {
        render(<Sidebar canAccessAccounting={false} />);

        expect(screen.queryByText('Accounting')).not.toBeInTheDocument();
    });

    it('shows Expenses as its own module alongside Accounting', () => {
        render(<Sidebar canAccessAccounting />);

        expect(screen.getByText('Expenses')).toBeInTheDocument();
    });

    it('hides Expenses when accounting access is not allowed', () => {
        // Expenses split out of Accounting but its pages still live under
        // /accounting/expenses, so it stays behind the same gate.
        render(<Sidebar canAccessAccounting={false} />);

        expect(screen.queryByText('Expenses')).not.toBeInTheDocument();
    });

    it('hides retail modules in accounting-only mode', () => {
        render(<Sidebar canAccessAccounting accountingOnlyMode />);

        expect(screen.getByText('Accounting')).toBeInTheDocument();
        expect(screen.getByText('Expenses')).toBeInTheDocument();
        expect(screen.getByText('Admin')).toBeInTheDocument();
        expect(screen.queryByText('Sales')).not.toBeInTheDocument();
        expect(screen.queryByText('Inventory')).not.toBeInTheDocument();
    });

    it('keeps the core Admin links in accounting-only mode', () => {
        render(<Sidebar canAccessAccounting accountingOnlyMode canManageBilling canManageTeam />);

        fireEvent.click(screen.getByText('Admin'));

        // After the menu reorg the tenant Admin sidebar is a slim set of direct links;
        // the long tail of settings pages lives on the /settings hub. In accounting-only
        // mode the core links (profile, team, billing) remain reachable.
        expect(screen.getByText('My Profile')).toBeInTheDocument();
        expect(screen.getByText('Team & Permissions')).toBeInTheDocument();
        expect(screen.getByText('Billing')).toBeInTheDocument();

        // The moved settings pages are not in the sidebar (they render on the hub,
        // which itself hides retail cards under accounting-only mode).
        expect(screen.queryByText('Audit Logs')).not.toBeInTheDocument();
        expect(screen.queryByText('Localization')).not.toBeInTheDocument();
        expect(screen.queryByText('Loyalty Program')).not.toBeInTheDocument();
        expect(screen.queryByText('Payment Methods')).not.toBeInTheDocument();
        expect(screen.queryByText('Branding')).not.toBeInTheDocument();
    });

    it('shows the slimmed Admin menu with direct links (settings tail lives on the hub)', () => {
        render(<Sidebar canAccessAccounting canManageBilling canManageTeam />);

        fireEvent.click(screen.getByText('Admin'));

        // Direct links that remain in the sidebar after the menu reorg.
        expect(screen.getByText('My Profile')).toBeInTheDocument();
        expect(screen.getByText('Team & Permissions')).toBeInTheDocument();
        expect(screen.getByText('Billing')).toBeInTheDocument();

        // The long tail of settings pages moved to the /settings hub — not the sidebar.
        expect(screen.queryByText('Loyalty Program')).not.toBeInTheDocument();
        expect(screen.queryByText('Payment Methods')).not.toBeInTheDocument();
        expect(screen.queryByText('Branding')).not.toBeInTheDocument();
    });

    it('shows grouped platform admin navigation in platform admin mode', () => {
        render(<Sidebar platformAdminMode helpEnabled />);

        fireEvent.click(screen.getByText('Platform Admin'));
        expect(screen.getByText('Tenant Management')).toBeInTheDocument();
        expect(screen.getByText('Inbox')).toBeInTheDocument();
        expect(screen.getByText('Growth')).toBeInTheDocument();
        expect(screen.getByText('Plans & billing')).toBeInTheDocument();
        expect(screen.getByText('Channels')).toBeInTheDocument();
        expect(screen.getByText('Platform')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Inbox'));
        expect(screen.getByText('Support')).toBeInTheDocument();
        expect(screen.getByText('Feedback')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Channels'));
        expect(screen.getByText('SMS Gateway')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Platform'));
        expect(screen.getByText('System Health')).toBeInTheDocument();
        expect(screen.getByText('Deploy')).toBeInTheDocument();
        expect(screen.getByText('Staff')).toBeInTheDocument();
        expect(screen.getByText('Public status')).toBeInTheDocument();

        // The settings hub stays a page; it is no longer the only sidebar entry
        // for fifteen buried screens.
        expect(screen.queryByText('Platform Settings')).not.toBeInTheDocument();
    });

    it('keeps Project Management out of the admin console until the platform switch is on', () => {
        render(<Sidebar platformAdminMode helpEnabled />);

        expect(screen.queryByText('Project Management')).not.toBeInTheDocument();
    });

    it('shows the platform team its own project module in platform admin mode', () => {
        render(<Sidebar platformAdminMode helpEnabled canAccessProjects />);

        fireEvent.click(screen.getByText('Project Management'));
        expect(screen.getByText('Boards')).toBeInTheDocument();
        expect(screen.getByText('Sprints')).toBeInTheDocument();
        expect(screen.getByText('Hour Logs')).toBeInTheDocument();

        // Still the admin console: no shop module rides in alongside it.
        expect(screen.queryByText('Sales')).not.toBeInTheDocument();
        expect(screen.queryByText('Inventory')).not.toBeInTheDocument();
    });

    it('shows platform admin and billing items when enabled', () => {
        render(<Sidebar canAccessAccounting canAccessAdmin canManageBilling canAccessInventoryReports activePlanCode="STANDARD" />);

        expect(screen.getByText('Platform Admin')).toBeInTheDocument();
        expect(screen.getByText('Admin')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Admin'));
        expect(screen.getByText('Billing')).toBeInTheDocument();

        // Open Sales group
        fireEvent.click(screen.getByText('Sales'));
        expect(screen.getByText('Sales Reports')).toBeInTheDocument();

        // Open Purchase group
        fireEvent.click(screen.getByText('Purchase'));
        expect(screen.getByText('Purchase Reports')).toBeInTheDocument();
        // Payables was dissolved — its links hang directly off the module.
        expect(screen.getByText('Supplier Payment')).toBeInTheDocument();

        // Open Inventory group
        fireEvent.click(screen.getByText('Inventory'));
        expect(screen.getByText('Inventory Reports')).toBeInTheDocument();
    });

    it('hides advanced inventory reports for tenants without report entitlement', () => {
        render(<Sidebar canAccessAccounting canAccessInventoryReports={false} />);

        // Open Sales group
        fireEvent.click(screen.getByText('Sales'));
        expect(screen.queryByText('Sales Reports')).not.toBeInTheDocument();

        // Open Purchase group
        fireEvent.click(screen.getByText('Purchase'));
        expect(screen.queryByText('Purchase Reports')).not.toBeInTheDocument();
        expect(screen.getByText('Supplier Payment')).toBeInTheDocument();

        // Open Inventory group
        fireEvent.click(screen.getByText('Inventory'));
        fireEvent.click(screen.getByText('Inventory Reports'));
        expect(screen.queryByText('Reorder Report')).not.toBeInTheDocument();
        expect(screen.queryByText('Stock Discrepancy Report')).not.toBeInTheDocument();
        expect(screen.getByText('Stock Ledger')).toBeInTheDocument();
    });

    it('shows full accounting navigation with subgroups when access is allowed', async () => {
        render(<Sidebar canAccessAccounting canAccessInventoryReports canAccessAccountingAdvanced />);

        await waitFor(() => {
            // Reconciliation was dissolved — its links hang directly off the module.
            expect(screen.getByText('Bank Reconciliation')).toBeInTheDocument();
        });
        expect(screen.getByText('Loans')).toBeInTheDocument();
        expect(screen.getByText('Accounting Reports')).toBeInTheDocument();
        expect(screen.getByText('Accounting Setup')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Accounting Reports'));
        expect(screen.getByText('Trial Balance')).toBeInTheDocument();
        expect(screen.getByText('Comparative P&L')).toBeInTheDocument();
    });

    it('hides advanced accounting reports for tenants without report entitlement', async () => {
        render(<Sidebar canAccessAccounting canAccessAccountingAdvanced={false} />);

        await waitFor(() => {
            expect(screen.getByText('Accounting Reports')).toBeInTheDocument();
        });
        fireEvent.click(screen.getByText('Accounting Reports'));
        expect(screen.getByText('Profit & Loss')).toBeInTheDocument();
        expect(screen.queryByText('Comparative P&L')).not.toBeInTheDocument();
        expect(screen.queryByText('Budget vs. Actual')).not.toBeInTheDocument();
        expect(screen.queryByText('Cash Flow Statement')).not.toBeInTheDocument();
        expect(screen.queryByText('Financial Ratios')).not.toBeInTheDocument();
    });

    it('shows mobile close button when drawer is open', () => {
        const onClose = jest.fn();
        render(<Sidebar canAccessAccounting isOpen onClose={onClose} />);

        const closeButton = screen.getByRole('button', { name: /close navigation/i });
        fireEvent.click(closeButton);
        expect(onClose).toHaveBeenCalled();
    });

    it('restores and persists custom sidebar width on desktop', () => {
        localStorage.setItem('sidebar-width', '320');

        const { container } = render(<Sidebar canAccessAccounting />);
        const aside = container.querySelector('aside');

        expect(aside).toHaveStyle({ width: '320px' });
        expect(screen.getByRole('separator', { name: /resize navigation panel/i })).toBeInTheDocument();
    });

    it('filters navigation items from the search box', () => {
        render(<Sidebar canAccessAccounting canAccessInventoryReports canAccessAccountingAdvanced />);

        const search = screen.getByRole('searchbox', { name: /search menu/i });
        fireEvent.change(search, { target: { value: 'trial balance' } });

        expect(screen.getByText('Trial Balance')).toBeInTheDocument();
        expect(screen.queryByText('Purchase')).not.toBeInTheDocument();
    });

    it('shows an empty state when search has no matches', () => {
        render(<Sidebar canAccessAccounting />);

        const search = screen.getByRole('searchbox', { name: /search menu/i });
        fireEvent.change(search, { target: { value: 'zzzz-no-match' } });

        expect(screen.getByText(/no menu items match your search/i)).toBeInTheDocument();
    });

    it('expands and collapses all menu groups', () => {
        render(<Sidebar canAccessAccounting canAccessInventoryReports canAccessAccountingAdvanced />);

        expect(screen.queryByRole('link', { name: /^Sales$/ })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /expand all/i }));
        expect(screen.getByRole('link', { name: /^Sales$/ })).toHaveAttribute('href', '/sales/list');
        expect(screen.getByText('Trial Balance')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /collapse all/i }));
        expect(screen.queryByRole('link', { name: /^Sales$/ })).not.toBeInTheDocument();
        expect(screen.queryByText('Trial Balance')).not.toBeInTheDocument();
    });

    it('opening one subgroup closes a sibling subgroup (accordion)', async () => {
        render(<Sidebar canAccessAccounting canAccessInventoryReports canAccessAccountingAdvanced />);

        await waitFor(() => {
            expect(screen.getByText('Accounting Setup')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByText('Accounting Setup'));
        expect(screen.getByText('Chart of Accounts')).toBeInTheDocument();

        // Opening Accounting Reports must collapse Accounting Setup.
        fireEvent.click(screen.getByText('Accounting Reports'));
        expect(screen.getByText('Trial Balance')).toBeInTheDocument();
        expect(screen.queryByText('Chart of Accounts')).not.toBeInTheDocument();
    });

    it('opening one top-level module closes another top-level module (accordion)', () => {
        render(<Sidebar canAccessAccounting canAccessInventoryReports canAccessAccountingAdvanced />);

        fireEvent.click(screen.getByText('Inventory'));
        expect(screen.getByText('Inventory Reports')).toBeInTheDocument();

        // Opening Purchase must collapse Inventory.
        fireEvent.click(screen.getByText('Purchase'));
        expect(screen.getByText('Purchase Reports')).toBeInTheDocument();
        expect(screen.queryByText('Inventory Reports')).not.toBeInTheDocument();
    });

    it('opens the Manufacturing submenu onto its four screens', () => {
        render(<Sidebar canAccessManufacturing />);

        // The module is an accordion header, not a link — clicking it must reveal
        // the four screens that used to be tabs rather than navigate anywhere.
        fireEvent.click(screen.getByText('Manufacturing'));

        const href = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
        expect(href('Bill of Materials')).toBe('/manufacturing');
        expect(href('Production Jobs')).toBe('/manufacturing/jobs');
        expect(href('Production Analytics')).toBe('/manufacturing/analytics');
        expect(href('Product P&L')).toBe('/manufacturing/product-pl');
    });

    it('hides Manufacturing when the tenant cannot access it', () => {
        render(<Sidebar canAccessManufacturing={false} />);

        expect(screen.queryByText('Manufacturing')).not.toBeInTheDocument();
    });

    it('shows the three referee portal destinations in referee mode', () => {
        render(<Sidebar refereeMode />);

        expect(screen.getByText('Dashboard')).toBeInTheDocument();
        expect(screen.getByText('Signups')).toBeInTheDocument();
        expect(screen.getByText('Payment history')).toBeInTheDocument();
    });

    it('hides the referee portal destinations outside referee mode', () => {
        render(<Sidebar canAccessAccounting />);

        expect(screen.queryByText('Payment history')).not.toBeInTheDocument();
    });

    it('persists the single open subgroup to localStorage', async () => {
        render(<Sidebar canAccessAccounting canAccessInventoryReports canAccessAccountingAdvanced />);

        await waitFor(() => {
            expect(screen.getByText('Accounting Reports')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByText('Accounting Reports'));

        const saved = JSON.parse(localStorage.getItem('sidebar-open-groups') ?? '{}');
        const openKeys = Object.entries(saved).filter(([, v]) => v).map(([k]) => k);
        // Only the Reports subgroup chain (parent + subgroup) should be open.
        expect(openKeys.some((k) => k.endsWith(':reports'))).toBe(true);
        expect(openKeys.filter((k) => k.includes(':')).length).toBe(1);
    });
});

/**
 * The URL shortener is a Business-plan tool inside the tenant Tools module.
 * Notes is asserted beside each hidden case to prove the menu actually opened —
 * otherwise "not in the document" would also pass for a menu that never rendered.
 */
describe('Sidebar — URL shortener under Tools', () => {
    beforeEach(() => {
        localStorage.clear();
        setBranding();
    });

    it('shows the URL Shortener to a short-link manager on a plan that includes it', () => {
        render(<Sidebar canManageBilling canManageShortLinks planFeatures={{ urlShortener: true }} />);

        fireEvent.click(screen.getByText('Tools'));

        expect(screen.getByRole('link', { name: 'URL Shortener' })).toHaveAttribute('href', '/settings/url-shortener');
    });

    it('hides it from a tenant whose plan does not include it', () => {
        render(<Sidebar canManageBilling canManageShortLinks planFeatures={{ urlShortener: false }} />);

        fireEvent.click(screen.getByText('Tools'));

        expect(screen.getByText('Notes')).toBeInTheDocument();
        expect(screen.queryByText('URL Shortener')).not.toBeInTheDocument();
    });

    it('hides it from staff without short-link permission, even on a plan that includes it', () => {
        render(<Sidebar canManageBilling planFeatures={{ urlShortener: true }} />);

        fireEvent.click(screen.getByText('Tools'));

        expect(screen.getByText('Notes')).toBeInTheDocument();
        expect(screen.queryByText('URL Shortener')).not.toBeInTheDocument();
    });
});

describe('Sidebar — Meet71 under Tools', () => {
    beforeEach(() => {
        localStorage.clear();
        setBranding();
    });

    it('opens the separate Meet71 app from Tools in a new tab', () => {
        render(<Sidebar canAccessAccounting />);

        fireEvent.click(screen.getByText('Tools'));

        const meet71 = screen.getByRole('link', { name: 'Meet71' });
        expect(meet71).toHaveAttribute('href', 'https://meet.erp71.com/');
        expect(meet71).toHaveAttribute('target', '_blank');
        expect(meet71).toHaveAttribute('rel', 'noopener noreferrer');
    });
});

describe('Sidebar — Sign71 under Tools', () => {
    beforeEach(() => {
        localStorage.clear();
        setBranding();
    });

    it('opens the separate Sign71 app from Tools in a new tab', () => {
        render(<Sidebar canAccessAccounting />);
        fireEvent.click(screen.getByText('Tools'));
        const sign71 = screen.getByRole('link', { name: 'Sign' });
        expect(sign71).toHaveAttribute('href', 'https://sign.erp71.com/');
        expect(sign71).toHaveAttribute('target', '_blank');
        expect(sign71).toHaveAttribute('rel', 'noopener noreferrer');
    });
});

describe('Sidebar — Meetings under Tools', () => {
    beforeEach(() => {
        localStorage.clear();
        setBranding();
    });

    it('files the minutes screens under Tools instead of a menu of their own', () => {
        render(<Sidebar canAccessAccounting />);

        // No top-level Meetings menu any more.
        expect(screen.queryByText('Meetings')).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('Tools'));
        // The subgroup is closed until asked for, then the three screens appear.
        expect(screen.queryByRole('link', { name: 'My action points' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('Meetings'));

        expect(screen.getByRole('link', { name: 'Meetings' })).toHaveAttribute('href', '/meetings');
        expect(screen.getByRole('link', { name: 'My action points' })).toHaveAttribute('href', '/meetings/actions');
        expect(screen.getByRole('link', { name: 'All action points' })).toHaveAttribute('href', '/meetings/actions/all');
    });

    it('hides the whole group from a member without VIEW_MEETINGS, as the module gate used to', () => {
        render(<Sidebar canAccessAccounting memberPermissions={['CREATE_SALE']} memberIsOwner={false} />);

        fireEvent.click(screen.getByText('Tools'));

        // Notes proves the menu opened — absence alone could mean it never did.
        expect(screen.getByText('Notes')).toBeInTheDocument();
        expect(screen.queryByText('Meetings')).not.toBeInTheDocument();
    });
});

describe('Sidebar — team chat unread badge', () => {
    beforeEach(() => {
        localStorage.clear();
        setBranding();
    });

    it('badges the Chat link with the unread count that used to be a header icon', () => {
        render(<Sidebar planFeatures={{ teamChat: true }} chatUnreadCount={3} />);

        const chat = screen.getByRole('link', { name: /Chat/ });
        expect(chat).toHaveTextContent('3');
        expect(screen.getByTitle('3 unread messages')).toBeInTheDocument();
    });

    it('stays quiet at zero', () => {
        render(<Sidebar planFeatures={{ teamChat: true }} chatUnreadCount={0} />);

        expect(screen.getByRole('link', { name: /Chat/ })).not.toHaveTextContent(/\d/);
    });

    it('puts the count in the tooltip when the sidebar is collapsed to icons', () => {
        render(<Sidebar planFeatures={{ teamChat: true }} chatUnreadCount={1} />);

        fireEvent.click(screen.getByTitle('Collapse sidebar'));

        expect(screen.getByTitle('Chat · 1 unread message')).toBeInTheDocument();
    });
});

describe('Sidebar — preferences', () => {
    const hydrate = (device: { sidebarCollapsed?: boolean }, openGroups: string[] = [], scopeKey = 't1:u1') =>
        act(() =>
            usePreferencesStore.getState().hydrate(scopeKey, {
                profile: { id: 'p1', name: 'Cashier' },
                legacy_browser_sections: [],
                sections: {
                    invoicePrint: { value: DEFAULT_SECTION_VALUES.invoicePrint, source: 'default' },
                    tableView: { value: DEFAULT_SECTION_VALUES.tableView, source: 'default' },
                    tableColumns: { value: DEFAULT_SECTION_VALUES.tableColumns, source: 'default' },
                    sidebar: { value: { appShellOpenGroups: openGroups }, source: 'profile' },
                    alerts: { value: DEFAULT_SECTION_VALUES.alerts, source: 'default' },
                    device: { value: device, source: 'profile' },
                },
            }),
        );
    const isCollapsed = () => screen.queryByTitle('Expand sidebar') !== null;
    const settle = () =>
        act(async () => {
            jest.advanceTimersByTime(SAVE_DEBOUNCE_MS * 2);
        });

    beforeEach(() => {
        jest.useFakeTimers();
        localStorage.clear();
        sessionStorage.clear();
        signInForPreferences('t1:u1');
        usePreferencesStore.getState().clear();
        saveApi.mockReset();
        setBranding();
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    describe('collapsed: browser value wins, else device.sidebarCollapsed, else expanded', () => {
        it('is expanded by default', () => {
            hydrate({});
            render(<Sidebar canAccessAccounting />);
            expect(isCollapsed()).toBe(false);
        });

        it("starts collapsed from the profile's device setting when this browser has no value", () => {
            hydrate({ sidebarCollapsed: true });
            render(<Sidebar canAccessAccounting />);
            expect(isCollapsed()).toBe(true);
        });

        it("this browser's stored expanded wins over the profile", () => {
            localStorage.setItem('sidebar-collapsed', 'false');
            hydrate({ sidebarCollapsed: true });
            render(<Sidebar canAccessAccounting />);
            expect(isCollapsed()).toBe(false);
        });

        it("this browser's stored collapsed wins over a profile that expands", () => {
            localStorage.setItem('sidebar-collapsed', 'true');
            hydrate({ sidebarCollapsed: false });
            render(<Sidebar canAccessAccounting />);
            expect(isCollapsed()).toBe(true);
        });

        it('applies the profile when preferences finish loading after mount', () => {
            render(<Sidebar canAccessAccounting />);
            expect(isCollapsed()).toBe(false);

            hydrate({ sidebarCollapsed: true });

            expect(isCollapsed()).toBe(true);
        });

        it('does not apply the profile after loading when this browser has a value', () => {
            localStorage.setItem('sidebar-collapsed', 'false');
            render(<Sidebar canAccessAccounting />);

            hydrate({ sidebarCollapsed: true });

            expect(isCollapsed()).toBe(false);
        });

        it("drops the last person's collapsed starting value when the store moves to someone else", () => {
            hydrate({ sidebarCollapsed: true });
            render(<Sidebar canAccessAccounting />);
            expect(isCollapsed()).toBe(true);

            signInForPreferences('t1:u2');
            hydrate({}, [], 't1:u2');

            expect(isCollapsed()).toBe(false);
        });

        it("ignores a profile still in the store from someone else", () => {
            hydrate({ sidebarCollapsed: true });
            signInForPreferences('t1:u2');

            render(<Sidebar canAccessAccounting />);

            expect(isCollapsed()).toBe(false);
        });

        it('toggling writes only the browser key, never the server', async () => {
            hydrate({ sidebarCollapsed: true });
            render(<Sidebar canAccessAccounting />);

            fireEvent.click(screen.getByTitle('Expand sidebar'));
            await settle();

            expect(isCollapsed()).toBe(false);
            expect(localStorage.getItem('sidebar-collapsed')).toBe('false');
            expect(saveApi).not.toHaveBeenCalled();
        });
    });

    it('classic Sidebar open groups unchanged (still sidebar-open-groups)', async () => {
        // Even with the person's app-shell groups loaded, the classic sidebar neither
        // reads them nor saves to them: its groups stay in this browser.
        hydrate({}, ['accounting:setup']);
        render(<Sidebar canAccessAccounting canAccessInventoryReports canAccessAccountingAdvanced />);
        expect(screen.queryByText('Chart of Accounts')).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('Accounting Reports'));
        await settle();

        const saved = JSON.parse(localStorage.getItem('sidebar-open-groups') ?? '{}');
        expect(Object.keys(saved).some((key) => key.endsWith(':reports'))).toBe(true);
        expect(saveApi).not.toHaveBeenCalled();
    });
});

describe('Sidebar — Recent menu items', () => {
    const seed = (hrefs: string[]) => localStorage.setItem('erp71:nav-recent:t1:u1', JSON.stringify(hrefs));
    const recentHrefs = () => {
        const list = screen.queryByRole('list', { name: 'Recent' });
        return list ? Array.from(list.querySelectorAll('a')).map((a) => a.getAttribute('href')) : null;
    };
    const renderWith = (props: Partial<React.ComponentProps<typeof Sidebar>> = {}, enabled = true) => render(
        <NavRecentContext.Provider value={enabled}>
            <Sidebar canAccessAccounting {...props} />
        </NavRecentContext.Provider>,
    );

    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
        signInForPreferences('t1:u1');
        usePreferencesStore.getState().clear();
        setBranding();
    });

    it('opens the nav with the member\'s recent items, then records the page they are on', () => {
        seed(['/dashboard', '/no-longer-in-the-nav']);
        renderWith();

        expect(recentHrefs()).toEqual(['/dashboard']);
        expect(screen.getByTestId('recent-nav').parentElement?.firstElementChild).toBe(screen.getByTestId('recent-nav'));
        expect(JSON.parse(localStorage.getItem('erp71:nav-recent:t1:u1')!)[0]).toBe('/accounting');
    });

    it('is not drawn on the collapsed rail', () => {
        seed(['/dashboard']);
        localStorage.setItem('sidebar-collapsed', 'true');
        renderWith();
        expect(screen.queryByTestId('recent-nav')).not.toBeInTheDocument();
    });

    it('is left out of the referee portal, which has one page worth of nav', () => {
        seed(['/dashboard']);
        renderWith({ refereeMode: true });
        expect(screen.queryByTestId('recent-nav')).not.toBeInTheDocument();
    });

    it('is not shown when the workspace switched it off', () => {
        seed(['/dashboard']);
        renderWith({}, false);
        expect(screen.queryByTestId('recent-nav')).not.toBeInTheDocument();
    });
});
