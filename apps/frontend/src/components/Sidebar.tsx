'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useNavRecentEnabled, useUiSidebar, useUiStyle } from '@/lib/ui-theme';
import { moduleIconTone } from '@/lib/ui/module-tone';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Banknote,
    ChevronLeft,
    ChevronRight,
    ChevronDown,
    Gift,
    LayoutDashboard,
    Search,
    UserRound,
    Users,
    Wallet,
    X,
    type LucideIcon,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import { useIsMdUp } from '@/hooks/useMediaQuery';
import { useDrawerFocusTrap } from '@/hooks/useDrawerFocusTrap';
import { BRAND_NAME } from '@/lib/brand';
import { useNavLayouts } from '@/contexts/NavLayoutContext';
import { useBranding } from '@/lib/branding';
import { useI18n } from '@/lib/i18n';
import { usePreferencesStore } from '@/lib/preferences/store';
import { usePreferenceSection } from '@/lib/preferences/use-preference-section';
import type { AppState, PlatformRole } from '@erp71/shared-types';
import type { ResolvedNavChild, ResolvedNavModule } from '@/lib/nav-resolver';
import { isNavSubgroup, resolveSidebarModules } from '@/lib/sidebar-modules';
import NavCountBadge from '@/components/sidebar/NavCountBadge';
import NavModuleChildren from '@/components/sidebar/NavModuleChildren';
import RecentNavSection from '@/components/sidebar/RecentNavSection';
import {
    accordionCloseState,
    accordionOpenState,
    buildOpenGroupsState,
    collectNavGroupKeys,
    filterNavModules,
    normalizeNavSearchQuery,
} from '@/lib/sidebar-nav-filter';
import { routes } from '@/lib/routes';
import { collectNavLinkTargets, isNavLinkActive } from '@/lib/app-shell';
import { useOverdueMeetingActionsCount } from '@/hooks/useOverdueMeetingActionsCount';
import { usePendingVoucherCount } from '@/hooks/usePendingVoucherCount';
import { useRecentNavItems } from '@/hooks/useRecentNavItems';

/* ------------------------------------------------------------------ */
/*  Navigation structure                                               */
/* ------------------------------------------------------------------ */

type NavChild = ResolvedNavChild;
type NavModule = ResolvedNavModule;

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

const SIDEBAR_COLLAPSED_WIDTH = 64;
const SIDEBAR_MIN_WIDTH = 176;
const SIDEBAR_MAX_WIDTH = 400;
const SIDEBAR_DEFAULT_WIDTH = { compact: 208, normal: 256 } as const;

function clampSidebarWidth(value: number) {
    return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, value));
}

export default function Sidebar({
    canAccessAccounting = true,
    canAccessInventoryReports = false,
    canAccessAccountingAdvanced = false,
    canAccessPremiumCrm = false,
    canAccessManufacturing = false,
    canAccessService = false,
    canAccessEducation = false,
    canAccessProjects = false,
    canAccessPlatformAccounting = false,
    canAccessAdmin = false,
    platformRole = null,
    canManageBilling = false,
    canManageTeam = false,
    canManageShortLinks = false,
    platformAdminMode = false,
    refereeMode = false,
    employeeMode = false,
    helpEnabled = false,
    supportEnabled = false,
    activePlanCode,
    accountingOnlyMode = false,
    chatUnreadCount = 0,
    posEnabled = true,
    compactNav = false,
    isOpen = false,
    onClose,
    planFeatures = {},
    memberPermissions,
    memberIsOwner = false,
    appStates,
}: {
    canAccessAccounting?: boolean;
    canAccessInventoryReports?: boolean;
    canAccessAccountingAdvanced?: boolean;
    canAccessPremiumCrm?: boolean;
    canAccessManufacturing?: boolean;
    canAccessService?: boolean;
    canAccessEducation?: boolean;
    canAccessProjects?: boolean;
    /** The platform's own books in the admin console — its own platform switch. */
    canAccessPlatformAccounting?: boolean;
    canAccessAdmin?: boolean;
    /** The viewer's admin-console seat; a support engineer sees only their pages. */
    platformRole?: PlatformRole | null;
    canManageBilling?: boolean;
    canManageTeam?: boolean;
    /** Owner or MANAGE_SHORT_LINKS. The plan half is the link's `urlShortener` entitlement. */
    canManageShortLinks?: boolean;
    /** When true, hide all shop modules and show only the admin console. */
    platformAdminMode?: boolean;
    /** When true, hide shop/admin modules and show only the referee portal. */
    refereeMode?: boolean;
    employeeMode?: boolean;
    helpEnabled?: boolean;
    supportEnabled?: boolean;
    activePlanCode?: string | null;
    /** When true, show only accounting-focused modules. */
    accountingOnlyMode?: boolean;
    /**
     * Unread team-chat messages, badged on the Chat link. The shell owns the
     * poll because the mobile menu button shows the same count.
     */
    chatUnreadCount?: number;
    /** When false, hide POS from sales navigation. */
    posEnabled?: boolean;
    /** Tighter nav when inside the accounting module trial */
    compactNav?: boolean;
    /** Mobile overlay open state */
    isOpen?: boolean;
    /** Called when mobile overlay should close */
    onClose?: () => void;
    /** Active tenant plan features, used for per-item entitlement gating */
    planFeatures?: Record<string, unknown>;
    /**
     * What the signed-in member holds in this workspace. When given, entries whose
     * `NAV_PERMISSIONS` tag they do not clear are left out; omit it to show every
     * entry (the admin console and the portals never pass it).
     */
    memberPermissions?: readonly string[];
    /** The workspace owner is never filtered. */
    memberIsOwner?: boolean;
    /**
     * The tenant shell's module gate, from `resolveAppStates`. The shell always
     * passes it; the per-module `canAccess*` props only decide when it is absent.
     */
    appStates?: Readonly<Record<string, AppState>>;
}) {
    const pathname = usePathname();
    const isMdUp = useIsMdUp();
    const { logoUrl, businessName, primaryColor } = useBranding();
    const { t, fmt } = useI18n();
    const { colorful } = useUiStyle();
    // The dark navy rail (Settings › Branding), in any style.
    const navy = useUiSidebar() === 'NAVY';
    // COLORFUL gives each module's icon its own hue; the active item stays solid blue.
    const toneFor = (key: string) => (colorful ? moduleIconTone(key, navy) : '');
    const { tenantLayout, platformAdminLayout } = useNavLayouts();
    const defaultWidth = compactNav ? SIDEBAR_DEFAULT_WIDTH.compact : SIDEBAR_DEFAULT_WIDTH.normal;
    const [collapsed, setCollapsed] = useState(false);
    // The profile's starting choice for collapsed. This browser's own answer wins, and
    // toggling is a device setting: it writes only this browser, never the person's
    // preferences. The open groups below stay in this browser too.
    const devicePrefs = usePreferenceSection('device');
    const profileCollapsed = devicePrefs.ready ? devicePrefs.value.sidebarCollapsed : undefined;
    const collapsedTouchedRef = useRef(false);
    // Whose preferences the store holds; the touched mark is that person's alone.
    const prefsScopeKey = usePreferencesStore((state) => state.scopeKey);
    const seenScopeRef = useRef(prefsScopeKey);
    const [width, setWidth] = useState<number>(defaultWidth);
    const [isResizing, setIsResizing] = useState(false);
    // The referee portal has exactly one module holding all of its navigation, so
    // unlike other modules it starts expanded — collapsing it would hide the
    // entire nav behind an extra click.
    const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(
        () => (refereeMode ? { referrals: true } : employeeMode ? { my: true } : {}),
    );
    const [searchQuery, setSearchQuery] = useState('');
    const searchInputRef = useRef<HTMLInputElement>(null);
    const modules = useMemo(() => {
        // The employee portal is a single page. It still gets a nav entry so the
        // shell does not render an empty sidebar, and so "where am I" is
        // answerable at a glance — the same reason the referee portal has one.
        if (employeeMode) {
            const portal = (t as { employeePortal?: { breadcrumb?: string } }).employeePortal;
            return [{
                key: 'my',
                label: portal?.breadcrumb ?? 'My workspace',
                icon: UserRound,
                children: [
                    {
                        href: routes.employeePortal.root,
                        label: portal?.breadcrumb ?? 'My workspace',
                        icon: LayoutDashboard,
                        exact: true,
                    },
                ],
            }] as NavModule[];
        }

        if (refereeMode) {
            const portal = (t as { referralPortal?: {
                breadcrumb?: string;
                dashboard?: string;
                nav?: { signups?: string; payments?: string; payouts?: string };
            } }).referralPortal;
            return [{
                key: 'referrals',
                label: portal?.breadcrumb ?? 'Referrals',
                icon: Gift,
                children: [
                    {
                        href: routes.referralsPortal.root,
                        label: portal?.dashboard ?? 'Dashboard',
                        icon: LayoutDashboard,
                        exact: true,
                    },
                    {
                        href: routes.referralsPortal.signups,
                        label: portal?.nav?.signups ?? 'Signups',
                        icon: Users,
                    },
                    {
                        href: routes.referralsPortal.payouts,
                        label: portal?.nav?.payouts ?? 'Payouts',
                        icon: Banknote,
                    },
                    {
                        href: routes.referralsPortal.payments,
                        label: portal?.nav?.payments ?? 'Payment history',
                        icon: Wallet,
                    },
                ],
            }] as NavModule[];
        }

        return resolveSidebarModules({
            tenantLayout,
            platformAdminLayout,
            messages: t as Record<string, unknown>,
            appStates,
            canAccessAccounting,
            canAccessInventoryReports,
            canAccessAccountingAdvanced,
            canAccessPremiumCrm,
            canAccessManufacturing,
            canAccessService,
            canAccessEducation,
            canAccessProjects,
            canAccessPlatformAccounting,
            canAccessAdmin,
            platformRole,
            canManageBilling,
            canManageTeam,
            canManageShortLinks,
            platformAdminMode,
            helpEnabled,
            supportEnabled,
            accountingOnlyMode,
            posEnabled,
            planFeatures,
            memberPermissions,
            memberIsOwner,
        });
    }, [
        appStates,
        memberPermissions,
        memberIsOwner,
        refereeMode,
        employeeMode,
        platformAdminMode,
        platformAdminLayout,
        tenantLayout,
        t,
        accountingOnlyMode,
        canAccessAccounting,
        canAccessInventoryReports,
        canAccessAccountingAdvanced,
        canAccessPremiumCrm,
        canAccessManufacturing,
        canAccessService,
        canAccessEducation,
        canAccessProjects,
        canAccessPlatformAccounting,
        canAccessAdmin,
        platformRole,
        canManageBilling,
        canManageTeam,
        canManageShortLinks,
        helpEnabled,
        supportEnabled,
        posEnabled,
        planFeatures,
    ]);

    /**
     * Where the brand mark sends you. Each shell mode has its own landing page,
     * so the logo lands a platform admin, a referral partner or an employee on
     * the home screen they actually hold — `/dashboard` is the shop's, and the
     * layout only bounces the other three straight back out of it.
     */
    const homeHref = employeeMode
        ? routes.employeePortal.root
        : refereeMode
            ? routes.referralsPortal.root
            : platformAdminMode
                ? routes.admin.root
                : routes.home;

    const normalizedSearchQuery = normalizeNavSearchQuery(searchQuery);
    const isSearching = normalizedSearchQuery.length > 0;
    const displayModules = useMemo(
        () => filterNavModules(modules, searchQuery),
        [modules, searchQuery],
    );
    const expandableGroupKeys = useMemo(
        () => collectNavGroupKeys(displayModules),
        [displayModules],
    );
    const hasExpandableGroups = expandableGroupKeys.length > 0;

    // The longest link holding the page is the one lit — see `isNavLinkActive`.
    const navTargets = collectNavLinkTargets(modules);
    const isActive = (href: string, exact = false) => isNavLinkActive(href, pathname, navTargets, exact);

    // The workspace's switch (Settings › Branding). The single-module portals
    // have nothing worth a shortcut, so they never get the list.
    const navRecentEnabled = useNavRecentEnabled() && !refereeMode && !employeeMode;
    const recentItems = useRecentNavItems(modules, pathname, navRecentEnabled);

    useEffect(() => {
        const saved = localStorage.getItem('sidebar-collapsed');
        if (saved !== null) setCollapsed(saved === 'true');

        const savedWidth = localStorage.getItem('sidebar-width');
        if (savedWidth !== null) {
            const parsed = Number(savedWidth);
            if (!Number.isNaN(parsed)) {
                setWidth(clampSidebarWidth(parsed));
            }
        }

        // auto-open the group whose child is currently active
        const groups = localStorage.getItem('sidebar-open-groups');
        if (groups) {
            try { setOpenGroups(JSON.parse(groups)); } catch { /* ignore */ }
        }
    }, []);

    // The store moved to someone else's preferences without this sidebar unmounting:
    // the last person's collapsed starting value goes and the next person's profile
    // applies as on a fresh mount. Declared first so the effect below runs after it.
    useEffect(() => {
        const previous = seenScopeRef.current;
        seenScopeRef.current = prefsScopeKey;
        if (previous === null || previous === prefsScopeKey) return;
        collapsedTouchedRef.current = false;
        setCollapsed(localStorage.getItem('sidebar-collapsed') === 'true');
    }, [prefsScopeKey]);

    useEffect(() => {
        if (profileCollapsed === undefined || collapsedTouchedRef.current) return;
        if (localStorage.getItem('sidebar-collapsed') !== null) return;
        setCollapsed(profileCollapsed);
    }, [profileCollapsed, prefsScopeKey]);

    // Tracks the last pathname we auto-opened a section for, so re-renders that
    // change `modules` (locale switch, async nav-layout load, permission change)
    // don't clobber a section the user manually opened on the current page.
    const lastAutoOpenPathRef = useRef<string | null>(null);

    // auto-expand the module and any nested subgroup that contains the current page
    useEffect(() => {
        const toOpen: Record<string, boolean> = {};

        for (const mod of modules) {
            if (!mod.children) continue;

            for (const child of mod.children) {
                if (isNavSubgroup(child)) {
                    if (child.children.some((link) => isActive(link.href, link.exact))) {
                        toOpen[mod.key] = true;
                        toOpen[`${mod.key}:${child.key}`] = true;
                    }
                    continue;
                }

                if (!child.section && isActive(child.href, child.exact)) {
                    toOpen[mod.key] = true;
                }
            }
        }

        if (Object.keys(toOpen).length === 0) return;

        // Auto-open applies once per distinct route (real navigation), not on
        // every re-render that rebuilds `modules`.
        if (lastAutoOpenPathRef.current === pathname) return;
        lastAutoOpenPathRef.current = pathname;

        setOpenGroups((prev) => {
            const prevKeys = Object.keys(prev).filter((key) => prev[key]);
            const nextKeys = Object.keys(toOpen);
            // Already showing exactly this chain? Return prev to skip a redundant write/re-render.
            const unchanged =
                prevKeys.length === nextKeys.length &&
                nextKeys.every((key) => prev[key]);
            if (unchanged) return prev;
            localStorage.setItem('sidebar-open-groups', JSON.stringify(toOpen));
            return toOpen;
        });
    }, [canAccessAccounting, pathname, modules]);

    const asideRef = useRef<HTMLElement>(null);
    const touchStartXRef = useRef(0);

    // Close mobile drawer on navigation
    useEffect(() => {
        onClose?.();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathname]);

    useDrawerFocusTrap(asideRef, isOpen, onClose);

    const toggleSidebar = () => {
        collapsedTouchedRef.current = true;
        setCollapsed((prev) => {
            localStorage.setItem('sidebar-collapsed', String(!prev));
            return !prev;
        });
    };

    const startResize = useCallback((event: React.MouseEvent) => {
        event.preventDefault();

        const startX = event.clientX;
        const startWidth = width;

        setIsResizing(true);
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';

        const onMove = (moveEvent: MouseEvent) => {
            const delta = moveEvent.clientX - startX;
            setWidth(clampSidebarWidth(startWidth + delta));
        };

        const onUp = () => {
            setIsResizing(false);
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
            setWidth((current) => {
                localStorage.setItem('sidebar-width', String(current));
                return current;
            });
        };

        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
    }, [width]);

    const sidebarWidth = isMdUp
        ? (collapsed ? SIDEBAR_COLLAPSED_WIDTH : width)
        : defaultWidth;

    const toggleGroup = (key: string) => {
        setOpenGroups((prev) => {
            const next = prev[key]
                ? accordionCloseState(prev, key)
                : accordionOpenState(key);
            localStorage.setItem('sidebar-open-groups', JSON.stringify(next));
            return next;
        });
    };

    const expandAllGroups = () => {
        setOpenGroups((prev) => {
            const next = { ...prev, ...buildOpenGroupsState(expandableGroupKeys, true) };
            localStorage.setItem('sidebar-open-groups', JSON.stringify(next));
            return next;
        });
    };

    const collapseAllGroups = () => {
        setOpenGroups((prev) => {
            const next = { ...prev };
            for (const key of expandableGroupKeys) {
                next[key] = false;
            }
            localStorage.setItem('sidebar-open-groups', JSON.stringify(next));
            return next;
        });
    };

    const isGroupActive = (mod: NavModule) =>
        mod.children?.some((child) => {
            if (isNavSubgroup(child)) {
                return child.children.some((link) => isActive(link.href, link.exact));
            }
            if (child.section) return false;
            return isActive(child.href, child.exact);
        }) ?? false;

    /* ---- Shared link styles ---- */
    const navPad = compactNav ? 'py-1.5' : 'py-2';
    const navText = compactNav ? 'text-[13px]' : 'text-sm';
    const navLabelCls = `${navText} font-normal tracking-tight whitespace-nowrap`;

    // The approval queue is just the voucher list filtered to PENDING, so the
    // badge hangs off the vouchers link rather than a nav entry of its own.
    const { count: pendingVoucherCount } = usePendingVoucherCount();
    const { count: overdueMeetingActions } = useOverdueMeetingActionsCount();
    const pendingBadgeFor = (href: string) => {
        if (href === routes.accounting.vouchers) return pendingVoucherCount;
        if (href === routes.meetings.actions) return overdueMeetingActions;
        return 0;
    };
    const pendingBadgeTitle = (href: string) =>
        href === routes.meetings.actions ? t.meetings.overdueBadge : t.vouchers.approval.queueBadge;

    const linkCls = (active: boolean) =>
        `relative flex items-center rounded-xl transition-all duration-150 group ${
            collapsed
                ? `justify-center ${compactNav ? 'w-9 h-9' : 'w-10 h-10'} mx-auto`
                : `space-x-2.5 rtl:space-x-reverse px-2.5 ${navPad}`
        } ${navText} ${
            active
                ? `bg-blue-600 text-white ${compactNav ? 'shadow-sm' : 'shadow-lg'} ${navy ? 'shadow-black/30' : 'shadow-blue-200'}`
                : navy
                    ? 'text-slate-300 hover:bg-white/5 hover:text-white'
                    : 'text-gray-500 hover:bg-gray-100 hover:text-gray-900'
        }`;

    return (
        <>
            {/* Mobile backdrop */}
            {isOpen && (
                <div
                    className="md:hidden fixed inset-0 z-30 bg-black/50"
                    onClick={onClose}
                />
            )}

            <aside
                ref={asideRef}
                role={onClose ? 'dialog' : undefined}
                aria-modal={onClose && isOpen ? true : undefined}
                aria-label={onClose ? t.sidebar.navigation : undefined}
                style={{ width: sidebarWidth }}
                className={`
                    fixed inset-y-0 start-0 z-40 flex flex-col border-e flex-shrink-0 pt-safe
                    ${navy ? 'bg-slate-900 border-slate-800' : 'bg-white border-gray-200'}
                    ${isResizing ? '' : 'transition-[width] duration-300'}
                    ${isOpen ? 'translate-x-0' : '-translate-x-full rtl:translate-x-full'}
                    md:relative md:inset-y-auto md:start-auto md:z-auto md:translate-x-0
                    ${/* The drawer's hidden transform must be undone on desktop in BOTH
                        directions. `md:translate-x-0` alone loses to `rtl:translate-x-full`
                        in the cascade, which parked the whole sidebar off the right edge
                        in Arabic and Urdu at desktop widths. */ ''}
                    md:rtl:translate-x-0
                `}
                onTouchStart={(event) => {
                    touchStartXRef.current = event.touches[0]?.clientX ?? 0;
                }}
                onTouchEnd={(event) => {
                    if (!isOpen || !onClose) return;
                    const endX = event.changedTouches[0]?.clientX ?? 0;
                    if (touchStartXRef.current - endX > 72) {
                        onClose();
                    }
                }}
            >
                {/* Logo — height matches app header (layout.tsx) */}
                <div className={`flex items-center ${compactNav ? 'min-h-[3.25rem]' : 'h-14'} border-b ${navy ? 'border-slate-800' : 'border-gray-100'} flex-shrink-0 ${collapsed ? 'justify-center px-0' : compactNav ? 'px-3 gap-2' : 'px-5 gap-3'}`}>
                    {/* The mark is the way home, the way every app's logo is. The
                        negative margin keeps it optically where it sat before the
                        hover target grew around it. */}
                    <Link
                        href={homeHref}
                        aria-label={t.sidebar.goToDashboard}
                        className={`-mx-1 flex items-center min-w-0 rounded-xl px-1 py-1 transition-colors ${navy ? 'hover:bg-white/5' : 'hover:bg-gray-50'} ${collapsed ? '' : 'flex-1 space-x-3 rtl:space-x-reverse'}`}
                    >
                        {logoUrl ? (
                            <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 overflow-hidden" style={{ backgroundColor: primaryColor }}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={logoUrl} alt="Logo" className="w-full h-full object-contain" />
                            </div>
                        ) : (
                            // No tenant logo — the full lockup on the expanded rail, the
                            // square mark when collapsed (64px cannot fit 2200×860).
                            <BrandLogo
                                variant={collapsed ? 'mark' : 'lockup'}
                                tone={navy ? 'reverse' : 'default'}
                                height={collapsed ? 28 : 32}
                                decorative={Boolean(!collapsed && businessName)}
                            />
                        )}
                        {!collapsed && (logoUrl || businessName) && (
                            <span className={`min-w-0 truncate text-[15px] font-extrabold tracking-tight leading-tight ${navy ? 'text-white' : 'text-gray-950'}`}>
                                {businessName || BRAND_NAME}
                            </span>
                        )}
                    </Link>
                    {onClose && isOpen ? (
                        <button
                            type="button"
                            onClick={onClose}
                            className={`md:hidden min-h-touch min-w-touch flex items-center justify-center rounded-xl transition-colors flex-shrink-0 ${navy ? 'text-slate-300 hover:bg-white/10 hover:text-white' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-900'}`}
                            aria-label={t.sidebar.closeNavigation}
                        >
                            <X className="w-5 h-5" />
                        </button>
                    ) : null}
                </div>

                {!collapsed ? (
                    <div className={`flex-shrink-0 space-y-1.5 border-b ${navy ? 'border-slate-800' : 'border-gray-100'} ${compactNav ? 'px-2 py-2' : 'px-2 py-2.5'}`}>
                        <label className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 ${navy ? 'border-white/10 bg-white/5' : 'border-gray-100 bg-gray-50'}`}>
                            <Search className="h-4 w-4 flex-shrink-0 text-gray-400" aria-hidden />
                            <input
                                ref={searchInputRef}
                                type="search"
                                value={searchQuery}
                                onChange={(event) => setSearchQuery(event.target.value)}
                                onKeyDown={(event) => {
                                    if (event.key === 'Escape') {
                                        setSearchQuery('');
                                        searchInputRef.current?.blur();
                                    }
                                }}
                                placeholder={t.sidebar.searchPlaceholder}
                                aria-label={t.sidebar.searchPlaceholder}
                                className={`min-w-0 flex-1 bg-transparent outline-none ${compactNav ? 'text-[13px]' : 'text-sm'} ${navy ? 'text-white placeholder:text-slate-400' : 'text-gray-900 placeholder:text-gray-400'}`}
                            />
                            {isSearching ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSearchQuery('');
                                        searchInputRef.current?.focus();
                                    }}
                                    className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-lg text-gray-400 transition-colors ${navy ? 'hover:bg-white/10 hover:text-white' : 'hover:bg-gray-100 hover:text-gray-700'}`}
                                    aria-label={t.sidebar.clearSearch}
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            ) : null}
                        </label>
                        {hasExpandableGroups ? (
                            <div className="flex items-center justify-end gap-2 px-1">
                                <button
                                    type="button"
                                    onClick={expandAllGroups}
                                    className={`font-semibold transition-colors ${navy ? 'text-slate-400 hover:text-white' : 'text-gray-500 hover:text-blue-600'} ${compactNav ? 'text-[11px]' : 'text-xs'}`}
                                >
                                    {t.sidebar.expandAll}
                                </button>
                                <span className={navy ? 'text-slate-600' : 'text-gray-300'} aria-hidden>·</span>
                                <button
                                    type="button"
                                    onClick={collapseAllGroups}
                                    className={`font-semibold transition-colors ${navy ? 'text-slate-400 hover:text-white' : 'text-gray-500 hover:text-blue-600'} ${compactNav ? 'text-[11px]' : 'text-xs'}`}
                                >
                                    {t.sidebar.collapseAll}
                                </button>
                            </div>
                        ) : null}
                    </div>
                ) : null}

                {/* Navigation */}
                <nav className={`flex-1 overflow-y-auto ${compactNav ? 'py-2' : 'py-4'} px-2 space-y-0.5`}>
                    {isSearching && displayModules.length === 0 ? (
                        <p className={`px-3 py-6 text-center ${compactNav ? 'text-[13px]' : 'text-sm'} text-gray-400`}>
                            {t.sidebar.noSearchResults}
                        </p>
                    ) : null}
                    {!collapsed && !isSearching ? (
                        <RecentNavSection items={recentItems} compactNav={compactNav} navy={navy} />
                    ) : null}
                    {displayModules.map((mod) => {
                        const Icon = mod.icon;
                        const hasChildren = !!mod.children?.length;
                        const groupOpen = isSearching || (openGroups[mod.key] ?? false);
                        const groupActive = isGroupActive(mod);

                        /* --- Direct link (Dashboard, Inventory, Settings) --- */
                        if (mod.href) {
                            const active = isActive(mod.href);
                            // Team chat's unread count lives here rather than as a
                            // header icon of its own (UI spec §2.12).
                            const unread = mod.key === 'chat' ? chatUnreadCount : 0;
                            const unreadLabel = unread > 0 ? fmt(t.chat.badge.unread, { count: unread }) : '';
                            return (
                                <Link
                                    key={mod.key}
                                    href={mod.href}
                                    title={collapsed ? [mod.label, unreadLabel].filter(Boolean).join(' · ') : undefined}
                                    className={linkCls(active)}
                                >
                                    <Icon className={`flex-shrink-0 w-5 h-5 ${active ? 'text-white' : `${toneFor(mod.key)} group-hover:scale-110 transition-transform`}`} />
                                    {!collapsed && <span className={navLabelCls}>{mod.label}</span>}
                                    {!collapsed && <NavCountBadge count={unread} title={unreadLabel} tone="blue" />}
                                    {collapsed && unread > 0 ? (
                                        <span
                                            aria-hidden
                                            className={`absolute end-1.5 top-1.5 h-2 w-2 rounded-full ring-2 ${
                                                active ? 'bg-white ring-blue-600' : `bg-blue-600 ${navy ? 'ring-slate-900' : 'ring-white'}`
                                            }`}
                                        />
                                    ) : null}
                                </Link>
                            );
                        }

                        /* --- "Coming soon" placeholder --- */
                        if (mod.soon) {
                            return (
                                <div
                                    key={mod.key}
                                    title={collapsed ? `${mod.label} (coming soon)` : undefined}
                                    className={`flex items-center rounded-xl cursor-default ${
                                        collapsed ? 'justify-center w-10 h-10 mx-auto' : 'space-x-3 rtl:space-x-reverse px-3 py-2'
                                    } ${navy ? 'text-slate-600' : 'text-gray-300'}`}
                                >
                                    <Icon className="flex-shrink-0 w-5 h-5" />
                                    {!collapsed && (
                                        <>
                                            <span className={navLabelCls}>{mod.label}</span>
                                            <span className={`ms-auto text-[9px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded-md ${navy ? 'bg-white/10 text-slate-400' : 'bg-gray-100 text-gray-400'}`}>Soon</span>
                                        </>
                                    )}
                                </div>
                            );
                        }

                        /* --- Group with children (Sales) --- */
                        return (
                            <div key={mod.key}>
                                {/* Group header */}
                                {collapsed ? (
                                    /* In collapsed mode, navigate to first link child */
                                    <Link
                                        href={
                                            isNavSubgroup(mod.children![0])
                                                ? mod.children![0].children[0].href
                                                : mod.children![0].href
                                        }
                                        title={mod.label}
                                        className={linkCls(groupActive)}
                                    >
                                        <Icon className={`flex-shrink-0 w-5 h-5 ${groupActive ? 'text-white' : `${toneFor(mod.key)} group-hover:scale-110 transition-transform`}`} />
                                    </Link>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => toggleGroup(mod.key)}
                                        disabled={isSearching}
                                        aria-expanded={groupOpen}
                                        className={`flex items-center w-full rounded-xl transition-all duration-150 space-x-3 rtl:space-x-reverse px-3 py-2 ${
                                            isSearching ? 'cursor-default' : ''
                                        } ${
                                            groupActive
                                                ? navy ? 'text-white bg-white/10' : 'text-blue-700 bg-blue-50'
                                                : navy ? 'text-slate-300 hover:bg-white/5 hover:text-white' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-900'
                                        }`}
                                    >
                                        <Icon className={`flex-shrink-0 w-5 h-5 ${toneFor(mod.key) || (groupActive ? (navy ? 'text-blue-400' : 'text-blue-600') : '')}`} />
                                        <span className={navLabelCls}>{mod.label}</span>
                                        <ChevronDown
                                            className={`ms-auto w-4 h-4 transition-transform duration-200 ${
                                                groupOpen ? 'rotate-180' : ''
                                            } ${groupActive ? (navy ? 'text-slate-300' : 'text-blue-400') : (navy ? 'text-slate-500' : 'text-gray-300')}`}
                                        />
                                    </button>
                                )}

                                {/* Children */}
                                {!collapsed && groupOpen && hasChildren && (
                                    <NavModuleChildren
                                        moduleKey={mod.key}
                                        items={mod.children!}
                                        openGroups={openGroups}
                                        onToggleGroup={toggleGroup}
                                        isActive={isActive}
                                        isSearching={isSearching}
                                        compactNav={compactNav}
                                        badgeFor={pendingBadgeFor}
                                        badgeTitle={pendingBadgeTitle}
                                        navy={navy}
                                    />
                                )}
                            </div>
                        );
                    })}
                </nav>

                {/* Width resize handle (desktop, expanded only) */}
                {isMdUp && !collapsed ? (
                    <div
                        role="separator"
                        aria-orientation="vertical"
                        aria-label={t.sidebar.resizeNavigation}
                        aria-valuenow={width}
                        aria-valuemin={SIDEBAR_MIN_WIDTH}
                        aria-valuemax={SIDEBAR_MAX_WIDTH}
                        onMouseDown={startResize}
                        className={`absolute end-0 top-0 bottom-0 z-20 hidden w-1.5 cursor-col-resize select-none touch-none md:block hover:bg-blue-400/60 ${
                            isResizing ? 'bg-blue-500/70' : 'bg-transparent'
                        }`}
                    />
                ) : null}

                {/* Collapse toggle (desktop only) */}
                <button
                    type="button"
                    onClick={toggleSidebar}
                    className={`absolute -end-3 z-10 mt-4 hidden h-6 w-6 items-center justify-center rounded-full border border-gray-200 bg-white shadow-sm transition-all hover:border-blue-300 hover:text-blue-600 hover:shadow-md md:flex ${
                        collapsed ? 'top-[3.5rem]' : 'top-[6.75rem]'
                    }`}
                    title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                >
                    {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                </button>
            </aside>
        </>
    );
}
