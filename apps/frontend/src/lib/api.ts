import type {
    AiChatConversationDetail,
    AiChatConversationSummary,
    AiChatResponse,
    BoardBackgroundColor,
    DashboardPreference,
    MyPreferencesResponse,
    PasswordPolicy,
    PaymentLayoutContext,
    PaymentLayoutEntry,
    PaymentLayoutResponse,
    PlatformFeatureKey,
    PlatformFeatures,
    PlatformRole,
    PersonSectionKey,
    PreferenceProfileDetail,
    PreferenceProfileSummary,
    PreferenceSource,
    SectionPartials,
    SupportedLocaleCode,
    TenantFeatureOverrides,
    KpiScorecard,
} from '@erp71/shared-types';
import type {
    RefereePayoutMethod,
    RefereePayoutRequestStatus,
    ReferralCommissionStatus,
} from '@/components/admin/referrals/types';
import type { CloudinaryUpload, UploadPurpose, UploadSignature } from '@/lib/uploads/direct-upload';
import { pageTiming, type ApiCallHandle, type NavType, type PageTimingSample } from '@/lib/page-timing/collector';
import type { PageTimingSummary, PageTimingWindow } from '@/lib/page-timing/dashboard-types';
import type { CandidateRow, MatchManifest } from '@/types/match';
import type {
    AdminCreditTopupRequest,
    CreditTopupRequestRecord,
    CreditTopupStatus,
    MessagingChannel,
    MessagingCreditPackage,
    MessagingCreditSummary,
} from './messaging-credits';
import type {
    LeadSourceReport,
    ScorecardReport,
    FollowUpComplianceReport,
    ColdCustomersReport,
    LeadAgingReport,
    CrmActivitySummaryReport,
    CampaignPerformanceReport,
    BirthdaysReport,
    ContactCoverageReport,
    RfmReport,
    LeadFunnelReport,
    LeadMovementReport,
    LostLeadsReport,
} from '@/components/crm/reports/types';
import type { DailyReport } from '@/lib/daily-report';
import type { Note, NoteInput, NoteSummary } from '@/components/notes/types';
import type {
    BillScanResult,
    BillScanTarget,
    BusinessDocument,
    BusinessDocumentInput,
    Cheque,
    ChequeInput,
    ChequeListQuery,
    ChequeRegister,
    PriceCheckResult,
} from '@/components/tools/types';
import type { Department, Designation, DesignationLevel, OrgImportResult } from '@/lib/org-structure';
import { numberConditionParam, type NumberCondition } from '@/lib/number-condition';
import { browserApiBase } from './api-base';
import { getQueryClient, ME_QUERY_KEY, readMe } from './query-client';
import { readSseFrames, type SseFrame } from './sse';
import { handleExpiredSession, handleMissingSession } from './session-expiry';
import {
    getAccessToken,
    getRefreshToken,
    getWorkspaceItem,
    hasStoredSession,
    isAccessTokenNearExpiry,
    updateCredentials,
} from './session-store';

export interface DepartmentInput {
    name: string;
    code?: string | null;
    description?: string | null;
    reports_to?: string | null;
    is_active?: boolean;
}

export interface DesignationInput {
    name: string;
    code?: string | null;
    department_id?: string | null;
    level_id?: string | null;
    reports_to_id?: string | null;
    reports_to_note?: string | null;
    remarks?: string | null;
    is_active?: boolean;
}

export interface SkillInput {
    name: string;
    description?: string | null;
    category?: string;
    is_active?: boolean;
    sort_order?: number;
}

export interface SkillRecord {
    id: string;
    name: string;
    description?: string | null;
    category: string;
    is_active: boolean;
    sort_order: number;
    created_at?: string;
    _count?: { personSkills: number; projectSkills: number };
}

export interface PersonSkillAssignment {
    id: string;
    proficiency: string;
    notes?: string | null;
    skill: { id: string; name: string; category: string; is_active: boolean };
}

export interface ProjectSkillAssignment {
    id: string;
    requirement: string;
    min_proficiency?: string | null;
    skill: { id: string; name: string; category: string; is_active: boolean };
}

/** Per-tenant feature state: platform defaults, this tenant's overrides, and the result. */
export type AdminTenantFeatures = {
    platform_defaults: PlatformFeatures;
    overrides: TenantFeatureOverrides;
    effective: PlatformFeatures;
};

/**
 * One tenant's own outbound sender, as a platform admin sees it. Everything
 * blank plus both switches off means "this tenant sends from the platform
 * sender", which is the state every workspace starts in. The access token comes
 * back masked — sending the mask straight back leaves the stored value alone.
 */
export type AdminTenantMessagingIdentity = {
    email_enabled: boolean;
    email_from: string;
    email_from_name: string;
    email_reply_to: string;
    whatsapp_enabled: boolean;
    whatsapp_phone_number_id: string;
    whatsapp_access_token: string;
    whatsapp_api_version: string;
    notes: string;
    updated_at: string | null;
    updated_by: string | null;
};

/**
 * The platform's own internal workspace — the tenant the admin console's project
 * pages are scoped to. Not a shop: it never appears in `/auth/me`'s tenant list.
 */
export type PlatformWorkspace = {
    id: string;
    name: string;
    timezone: string;
};

/** A tenant's active/trialing add-on subscription, as shown to a platform admin. */
export type AdminTenantAddonSubscription = {
    addon: {
        id: string;
        code: string;
        name: string;
        features_json: Record<string, boolean | number>;
    };
    status: 'ACTIVE' | 'PAST_DUE' | 'CANCELLED' | 'TRIALING';
    current_period_start: string;
    current_period_end: string;
    cancel_at_period_end: boolean;
};

/** How a workspace can pay for its first period while no gateway is live. */
export type ActivationPaymentMethod = 'BKASH' | 'NAGAD' | 'BANK_TRANSFER';

export type {
    MessagingChannel,
    MessagingCreditPackage,
    MessagingCreditSummary,
    CreditTopupRequestRecord,
    CreditTopupStatus,
    AdminCreditTopupRequest,
} from './messaging-credits';
export type ActivationRequestRecord = {
    id: string;
    method: ActivationPaymentMethod;
    transaction_id: string;
    sender_number: string | null;
    amount: number;
    note: string | null;
    status: 'PENDING' | 'VERIFIED' | 'REJECTED';
    plan_code: string;
    billing_cycle: string;
    /** The admin's reason, shown verbatim when a submission was rejected. */
    review_note: string | null;
    reviewed_at: string | null;
    created_at: string;
};

/**
 * What the activation screen renders. `pending_activation` is the one field the
 * shell branches on: true means this workspace has never been paid for, which is
 * a different state from a paying tenant that fell behind.
 */
export type ActivationStatus = {
    pending_activation: boolean;
    /** Whether *this* member may submit a payment, as opposed to only read the screen. */
    can_submit: boolean;
    subscription_status: 'ACTIVE' | 'PAST_DUE' | 'CANCELLED' | 'TRIALING' | null;
    plan: { code: string; name: string } | null;
    billing_cycle: string;
    amount_due: number | null;
    setup_fee: number | null;
    currency: string;
    instructions: {
        methods: ActivationPaymentMethod[];
        bkash_number: string | null;
        nagad_number: string | null;
        bank_details: string | null;
        support_phone: string | null;
        support_whatsapp: string | null;
        sla_hours: number;
        extra_instructions: string | null;
    };
    latest_request: ActivationRequestRecord | null;
};

// The app's own origin in production, `/api/v1` on the page's origin when
// unset — `browserApiBase` says why same-origin is worth having. It lives in
// ./api-base so the server-side public routes (/s, /q, /store/../p, /r) apply
// the identical `/api/v1` rule instead of each re-deriving it — see that file
// for why that mattered.
const API_BASE = browserApiBase();

/**
 * An API failure that keeps its HTTP status.
 *
 * Callers used to branch on substrings of the server's message, which silently
 * stops working the moment that copy is reworded. Extends `Error`, so existing
 * `error.message` handling is unaffected.
 */
export class ApiError extends Error {
    constructor(
        message: string,
        public readonly status: number,
        /**
         * Machine-readable discriminator when the backend sends one, e.g.
         * `WORKSPACE_SUSPENDED` for a workspace frozen over an unpaid balance.
         * Lets a caller tell that apart from an ordinary permission 403, whose
         * body carries no code.
         */
        public readonly code?: string,
        /**
         * Seconds to wait before retrying, when the backend rate-limited the
         * call. Read from the body rather than the `Retry-After` header: the
         * app now calls its own origin, where the header is readable, but the
         * marketing host and any deployment configured with a separate API host
         * still call cross-origin, and there the browser hides every header the
         * API does not list in `Access-Control-Expose-Headers` — it lists none.
         */
        public readonly retryAfter?: number,
    ) {
        super(message);
        this.name = 'ApiError';
    }
}

/** Reads the backend's error `code`, whether it sits at the top level or inside `error`. */
function readErrorCode(body: unknown): string | undefined {
    if (typeof body !== 'object' || body === null) return undefined;
    const record = body as Record<string, unknown>;
    if (typeof record.code === 'string') return record.code;
    const nested = record.error;
    if (typeof nested === 'object' && nested !== null && typeof (nested as Record<string, unknown>).code === 'string') {
        return (nested as Record<string, string>).code;
    }
    return undefined;
}

/** Reads the wait a rate-limited response asks for, in seconds. */
function readRetryAfter(body: unknown): number | undefined {
    if (typeof body !== 'object' || body === null) return undefined;
    const record = body as Record<string, unknown>;
    const nested = record.error;
    const raw = typeof nested === 'object' && nested !== null
        ? (nested as Record<string, unknown>).retry_after
        : record.retry_after;
    return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : undefined;
}

/**
 * How a renewal attempt settled.
 *
 * Only `rejected` means the session is over. The distinction is the whole point
 * of this type: every outcome used to collapse into `false`, so a rate limit, a
 * 502 or a dropped connection ended the session exactly as a revoked token did
 * — and took the still-valid refresh token with it, so the recovery was to type
 * a password rather than to try again a second later.
 */
export type RenewalOutcome = 'renewed' | 'rejected' | 'unavailable';

/** The tab's single outstanding renewal, if one is running. See `renewSession`. */
let renewalInFlight: Promise<RenewalOutcome> | null = null;

/**
 * How long to leave `/auth/refresh` alone after an attempt that got no verdict.
 *
 * Without a pause here, one tab whose access token has lapsed asks again on
 * *every* request it makes: the stored expiry stays in the past, so
 * `renewIfNearExpiry` keeps firing and nothing records that the last answer was
 * "not now". That tab alone can drain a shared address's refresh budget in
 * seconds — and the neighbours it locks out are then signed out too, which is
 * how a single stale tab in a shop empties the whole floor.
 */
const RENEWAL_BACKOFF_MS = 5_000;

/** Ceiling on a server-suggested wait, so a large `Retry-After` cannot park the tab. */
const MAX_RENEWAL_BACKOFF_MS = 60_000;

/** When the next renewal may be attempted. Epoch ms; 0 means "now". */
let renewalBlockedUntil = 0;

/** Test-only: forget an in-progress renewal backoff between cases. */
export function resetSessionRenewalForTests(): void {
    renewalBlockedUntil = 0;
    renewalInFlight = null;
}

/** How long to wait after a refusal that carried no verdict on the token. */
async function renewalBackoffFrom(response: Response): Promise<number> {
    try {
        const seconds = readRetryAfter(await response.json());
        if (seconds) return Math.min(seconds * 1000, MAX_RENEWAL_BACKOFF_MS);
    } catch {
        // No body, or not JSON. The fixed backoff below is the answer either way.
    }
    return RENEWAL_BACKOFF_MS;
}

/**
 * Name of the cross-tab lock every renewal queues behind.
 *
 * `renewalInFlight` only de-dupes within one tab. Every tab shares one refresh
 * token and it is good for a single exchange, so two of them renewing at once is
 * two uses of the same token — which is exactly what the backend's replay
 * detection exists to catch, and it ends the session it fires on. The lock makes
 * them take turns; the loser then finds the winner's token already in storage
 * and skips its own exchange entirely.
 */
const RENEWAL_LOCK = 'erp71:session-renewal';

/**
 * Run `exchange` with the cross-tab renewal lock held.
 *
 * Falls back to running it directly where the Web Locks API is missing — Safari
 * before 15.4, and any non-secure origin. That is what this did before the lock
 * existed, so the fallback is no worse than the status quo and not worth
 * refusing to renew over.
 */
async function withRenewalLock(exchange: () => Promise<RenewalOutcome>): Promise<RenewalOutcome> {
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
    if (!locks?.request) return exchange();
    return (await locks.request(RENEWAL_LOCK, exchange)) as RenewalOutcome;
}

async function performRenewal(): Promise<RenewalOutcome> {
    const refreshToken = getRefreshToken();
    if (!refreshToken) return 'rejected';

    return withRenewalLock(async () => {
        // Re-read inside the lock. Whoever held it before us may have renewed
        // already, in which case the token we queued with is spent — presenting
        // it is the replay — and theirs is in shared storage, which is what the
        // caller's retry picks up.
        const current = getRefreshToken();
        if (!current) return 'rejected';
        if (current !== refreshToken) return 'renewed';
        // Likewise for a backoff the winner just started: the server refused
        // *this* session moments ago, so asking again now learns nothing.
        if (Date.now() < renewalBlockedUntil) return 'unavailable';

        return exchangeRefreshToken(current);
    });
}

/** The exchange itself. Only ever called with the renewal lock held. */
async function exchangeRefreshToken(refreshToken: string): Promise<RenewalOutcome> {
    let response: Response;
    try {
        response = await fetch(`${API_BASE}/auth/refresh`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refresh_token: refreshToken }),
        });
    } catch {
        // Offline, DNS, a connection dropped mid-flight — the request never
        // reached a verdict, so it says nothing about whether the session is
        // still good. Holding on to the credentials means the attempt after the
        // network comes back renews, instead of asking for a password.
        renewalBlockedUntil = Date.now() + RENEWAL_BACKOFF_MS;
        return 'unavailable';
    }

    // The one answer that ends a session, and the only one: `refreshSession`
    // throws `UnauthorizedException` for every way a token can be no good —
    // unknown, revoked, expired, replayed — and nothing else on this route
    // judges the token at all. A 403 here is the CSRF middleware refusing the
    // Origin; a 404 is a route missing mid-deploy. Reading either as "your
    // session ended" would empty every shop on the platform over a
    // misconfiguration, which is the failure this whole triage exists to stop.
    if (response.status === 401) return 'rejected';

    if (!response.ok) {
        // A 429, a 5xx, or one of the above. The token was never judged, only
        // unheard.
        const backoff = await renewalBackoffFrom(response);
        renewalBlockedUntil = Date.now() + backoff;
        return 'unavailable';
    }

    const body = await response.json().catch(() => null);
    const tokens = body && typeof body === 'object' && 'data' in body ? body.data : body;
    if (!tokens?.access_token) {
        // A 200 with nothing in it is a server fault, not a verdict on the token.
        renewalBlockedUntil = Date.now() + RENEWAL_BACKOFF_MS;
        return 'unavailable';
    }

    renewalBlockedUntil = 0;
    updateCredentials(tokens);
    return 'renewed';
}

/**
 * The backend's answer when this tab's `x-tenant-id` names a workspace the
 * signed-in user is not in — a resumed shop they have since left, or a hint
 * left behind by a different account on the same browser.
 */
const INVALID_TENANT_MESSAGE = 'Invalid tenant context';

/**
 * Forget a workspace the server just rejected, once per page load.
 *
 * Once, because the app shell re-resolves the workspace from `GET /auth/me`
 * straight afterwards; retrying every request would otherwise keep clearing
 * whatever it settles on.
 */
let workspaceCleared = false;

/** Test-only: forget that a rejected workspace was already cleared. */
export function resetWorkspaceRecoveryForTests(): void {
    workspaceCleared = false;
}

function clearRejectedWorkspace(): boolean {
    if (workspaceCleared || typeof window === 'undefined') return false;
    workspaceCleared = true;

    sessionStorage.removeItem('tenant_id');
    sessionStorage.removeItem('store_id');
    sessionStorage.removeItem('subscription_plan_code');
    // Also the platform workspace, which is what the header carried if the tab
    // is in the admin console. The shell re-fetches it from
    // `GET /platform/workspace`, which re-provisions it if it has gone.
    sessionStorage.removeItem('platform_workspace_id');
    localStorage.removeItem('last_tenant_id');
    return true;
}

/**
 * The tenant this request is scoped to.
 *
 * Normally the shop the tab is in. In the platform-admin console there is no
 * shop — the sidebar there is the admin console, not a workspace — but the
 * project module is tenant-scoped end to end, so those pages run against the
 * platform's own internal workspace instead. Its id is not in `/auth/me`'s
 * tenant list (it is not a shop anyone can enter); the app shell fetches it from
 * `GET /platform/workspace` and parks it here.
 *
 * Admin endpoints ignore the header entirely — they are guarded by
 * `PlatformAdminGuard` and never run `TenantInterceptor` — so sending it
 * console-wide changes nothing for them and saves every project call having to
 * opt in by hand.
 */
function resolveTenantHeader(): string | null {
    const tenantId = getWorkspaceItem('tenant_id');
    if (tenantId) return tenantId;
    if (getWorkspaceItem('active_context') !== 'platform-admin') return null;
    return getWorkspaceItem('platform_workspace_id');
}

/**
 * Renew the access token, sharing one exchange across the whole tab.
 *
 * A page routinely has half a dozen requests in flight, they all notice the
 * expiry at the same instant, and a refresh token is good for a single
 * exchange — firing six of them would look exactly like a replay and get the
 * session revoked.
 *
 * Resolves rather than throwing, so the caller decides what each outcome means.
 * While a backoff is running it answers `unavailable` without a round trip: the
 * point of the pause is that nothing is sent, not that the answer is ignored.
 */
export function renewSession(): Promise<RenewalOutcome> {
    if (Date.now() < renewalBlockedUntil) return Promise.resolve('unavailable');

    if (!renewalInFlight) {
        renewalInFlight = performRenewal().finally(() => {
            renewalInFlight = null;
        });
    }
    return renewalInFlight;
}

/**
 * What a caller gets instead of being signed out when the renewal never reached
 * a verdict. `503` rather than the `401` that prompted it: the session has not
 * been judged dead, the server merely could not be asked.
 */
const RENEWAL_UNAVAILABLE_MESSAGE =
    'Could not renew your sign-in — the server is unreachable or busy. Please try again in a moment.';

function renewalUnavailableError(): ApiError {
    const waitMs = renewalBlockedUntil - Date.now();
    return new ApiError(
        RENEWAL_UNAVAILABLE_MESSAGE,
        503,
        'SESSION_RENEWAL_UNAVAILABLE',
        waitMs > 0 ? Math.ceil(waitMs / 1000) : undefined,
    );
}

/**
 * Renew before sending when the token is about to lapse, so the common case
 * costs no failed round-trip. Silent on failure: the 401 path below is still
 * there to catch it.
 */
async function renewIfNearExpiry(): Promise<void> {
    if (isAccessTokenNearExpiry()) await renewSession();
}

/**
 * What an authenticated call does in a browser holding no session at all.
 *
 * Sending it anyway produces a 401, and every 401 out of these helpers is read
 * as "your session ended" — which is how opening the app in a signed-out browser
 * came to announce an expiry that never happened, and to run the teardown that
 * goes with one over shared localStorage. Answering here keeps that story
 * straight and saves the round trip.
 */
function signedOutError(): ApiError {
    handleMissingSession();
    return new ApiError('You are not signed in.', 401, 'NOT_AUTHENTICATED');
}

export async function fetchBlobWithAuth(
    endpoint: string,
    options: RequestInit = {},
    isRetry = false,
): Promise<{ blob: Blob; filename: string }> {
    if (!isRetry) {
        if (!hasStoredSession()) throw signedOutError();
        await renewIfNearExpiry();
    }

    const token = getAccessToken();
    const tenantId = resolveTenantHeader();
    const storeId = getWorkspaceItem('store_id');

    const headers = new Headers(options.headers);
    if (token) {
        headers.set('Authorization', `Bearer ${token}`);
    }
    if (tenantId) {
        headers.set('x-tenant-id', tenantId);
    }
    if (storeId) {
        headers.set('x-store-id', storeId);
    }

    const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers,
    });

    if (!response.ok) {
        if (response.status === 401) {
            // Only authenticated endpoints reach here, so a 401 is always an
            // expired or revoked token. Try to renew once; only a renewal the
            // server actually *refused* is the end of the session.
            if (!isRetry) {
                const outcome = await renewSession();
                if (outcome === 'renewed') return fetchBlobWithAuth(endpoint, options, true);
                if (outcome === 'unavailable') throw renewalUnavailableError();
            }
            handleExpiredSession();
        }
        if (response.status === 403 && !isRetry && (await isInvalidTenant(response))) {
            if (clearRejectedWorkspace()) return fetchBlobWithAuth(endpoint, options, true);
        }
        let message = `API error: ${response.statusText}`;
        let code: string | undefined;
        try {
            const errorBody = await response.json();
            const apiMessage = Array.isArray(errorBody?.message)
                ? errorBody.message.join(', ')
                : errorBody?.message || errorBody?.error;
            if (apiMessage) {
                message = apiMessage;
            }
            code = readErrorCode(errorBody);
        } catch {
            // Fall back to the response status text when no JSON error payload is available.
        }
        throw new ApiError(message, response.status, code);
    }

    // Only readable same-origin: the API exposes no headers to cross-origin
    // callers, so a deployment that calls a separate API host gets the
    // `'export'` fallback name instead of the server's.
    const disposition = response.headers.get('Content-Disposition') ?? '';
    const filenameMatch = disposition.match(/filename="([^"]+)"/);
    const filename = filenameMatch ? filenameMatch[1] : 'export';

    const blob = await response.blob();
    return { blob, filename };
}

/**
 * Core authenticated request. Returns the FULL parsed response body, including
 * the `{ data, meta }` envelope the backend's TransformInterceptor produces for
 * paginated endpoints. Most callers should use `fetchWithAuth` (which unwraps
 * `.data`); paginated callers use `fetchPaginated` (which also reads `meta`).
 */
/**
 * Peek at a 403's body without consuming it for the error path below —
 * `clone()` because a Response body can only be read once.
 */
async function isInvalidTenant(response: Response): Promise<boolean> {
    try {
        const body = await response.clone().json();
        return body?.message === INVALID_TENANT_MESSAGE;
    } catch {
        return false;
    }
}

/**
 * Every authenticated request, timed for the page-timing panel and dashboard:
 * the token check, the network and the server's own split (`Server-Timing`).
 * One call covers its retries, since the page waits for all of them.
 */
async function requestWithAuth(endpoint: string, options: RequestInit = {}): Promise<any> {
    const timing = pageTiming.apiCallStarted(options.method, endpoint);
    try {
        return await sendWithAuth(endpoint, options, false, timing);
    } finally {
        timing?.finish();
    }
}

async function sendWithAuth(
    endpoint: string,
    options: RequestInit,
    isRetry: boolean,
    timing: ApiCallHandle | null,
): Promise<any> {
    if (!isRetry) {
        if (!hasStoredSession()) throw signedOutError();
        await renewIfNearExpiry();
    }
    timing?.sent();

    const token = getAccessToken();
    const tenantId = resolveTenantHeader();
    const storeId = getWorkspaceItem('store_id');

    const headers = new Headers(options.headers);
    if (token) {
        headers.set('Authorization', `Bearer ${token}`);
    }
    if (tenantId) {
        headers.set('x-tenant-id', tenantId);
    }
    if (storeId) {
        headers.set('x-store-id', storeId);
    }
    if (options.body && !headers.has('Content-Type') && !(options.body instanceof FormData)) {
        headers.set('Content-Type', 'application/json');
    }

    const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers,
    });
    timing?.headers(response.status, response.headers?.get?.('server-timing') ?? null);

    if (!response.ok) {
        if (response.status === 401) {
            // Only authenticated endpoints reach here, so a 401 is always an
            // expired or revoked token. Try to renew once; only a renewal the
            // server actually *refused* is the end of the session.
            if (!isRetry) {
                const outcome = await renewSession();
                if (outcome === 'renewed') return sendWithAuth(endpoint, options, true, timing);
                if (outcome === 'unavailable') throw renewalUnavailableError();
            }
            handleExpiredSession();
        }

        if (response.status === 403 && !isRetry && (await isInvalidTenant(response))) {
            if (clearRejectedWorkspace()) return sendWithAuth(endpoint, options, true, timing);
        }

        let message = `API error: ${response.statusText}`;
        let code: string | undefined;

        try {
            const errorBody = await response.json();
            code = readErrorCode(errorBody);
            const nested = errorBody?.error;
            const apiMessage = typeof nested === 'object' && nested !== null && nested.message
                ? (Array.isArray(nested.message) ? nested.message.join(', ') : nested.message)
                : Array.isArray(errorBody?.message)
                    ? errorBody.message.join(', ')
                    : typeof errorBody?.message === 'string'
                        ? errorBody.message
                        : typeof errorBody?.error === 'string'
                            ? errorBody.error
                            : undefined;

            if (apiMessage) {
                message = apiMessage;
            }
        } catch {
            // Fall back to the response status text when no JSON error payload is available.
        }

        throw new ApiError(message, response.status, code);
    }

    if (response.status === 204) return {};
    return response.json();
}

/**
 * Endpoints whose writes change what `GET /auth/me` returns: the profile,
 * password and 2FA (`/auth`); roles, grants and store access (`/team`); the
 * per-workspace settings carried on each tenant row — dashboard, locales,
 * timezone, storefront slug (`/tenants`); the branch list (`/stores`); the plan,
 * its activation and add-ons; invitations, which add a workspace; and the
 * platform switches and workspace edits a platform admin makes.
 *
 * Deliberately broad. Missing one leaves a screen showing a permission or a plan
 * the user no longer has until the cache ages out; matching one too many costs a
 * single background request.
 */
const ME_AFFECTING_PATHS = [
    '/auth',
    '/team',
    '/tenants',
    '/stores',
    '/billing',
    '/activation',
    '/addon-modules',
    '/invitations',
    '/admin/platform-settings',
    '/admin/tenants',
];

/**
 * Writes that end the session they are made on. A password change bumps
 * `token_version` and revokes every refresh token, so by the time it returns
 * this tab's token is dead: re-reading `me` would only 401, fail to renew, and
 * race the caller's own move to the login page with an "expired" one.
 */
const SESSION_ENDING_PATHS = ['/auth/change-password', '/auth/logout'];

/** Whether a successful request of this method to this endpoint leaves the cached `me` out of date. */
export function invalidatesMe(endpoint: string, method: string | undefined): boolean {
    const verb = (method ?? 'GET').toUpperCase();
    if (verb === 'GET' || verb === 'HEAD') return false;
    const path = endpoint.split('?')[0];
    if (SESSION_ENDING_PATHS.includes(path)) return false;
    return ME_AFFECTING_PATHS.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

export async function fetchWithAuth(endpoint: string, options: RequestInit = {}) {
    const json = await requestWithAuth(endpoint, options);
    if (invalidatesMe(endpoint, options.method)) {
        // Done here, once, rather than at each of the dozens of call sites that
        // write one of these: whatever is on screen re-reads `me` in the
        // background, and a `fetchMe` straight after this write waits for the
        // new answer instead of serving the one from before it.
        void getQueryClient().invalidateQueries({ queryKey: ME_QUERY_KEY });
    }
    // Backend wraps all responses in { data: T } — unwrap transparently
    return json && typeof json === 'object' && 'data' in json ? json.data : json;
}

/** A frame from an authenticated event stream, already split and parsed. */
export type StreamHandlers = {
    onFrame: (frame: SseFrame) => void;
    /** Called with `true` once frames are flowing, `false` when the stream drops. */
    onConnected?: (connected: boolean) => void;
};

/** Backoff between reconnects, in ms — each step, then holding at the last. */
const STREAM_RETRY_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

/**
 * How long a connection has to have lasted before the backoff is forgiven. A
 * server or proxy that accepts the request and drops it straight away would
 * otherwise be retried once a second forever, since "connected" on its own says
 * nothing about whether the stream works.
 */
const STREAM_HEALTHY_MS = 10_000;

/**
 * Holds an authenticated Server-Sent Events stream open, reconnecting for as
 * long as the caller wants it.
 *
 * Lives here rather than in a component because the session plumbing does: the
 * bearer token, the tenant header and the API base are all module state in this
 * file, and an `EventSource` cannot carry the first two anyway (it sends no
 * headers), which is why this reads the body with `fetch` instead.
 *
 * Errors are deliberately quiet. Every caller re-reads the same data over
 * ordinary requests as a fallback, so a stream that cannot be established is a
 * screen that updates a little later — not a screen that shows an error. The
 * returned function stops the stream and the reconnecting.
 */
export function openAuthedStream(endpoint: string, handlers: StreamHandlers): () => void {
    const controller = new AbortController();
    let stopped = false;
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleRetry = () => {
        if (stopped) return;
        const wait = STREAM_RETRY_MS[Math.min(attempt, STREAM_RETRY_MS.length - 1)];
        attempt += 1;
        retryTimer = setTimeout(() => void connect(), wait);
    };

    const connect = async () => {
        if (stopped) return;
        if (!hasStoredSession()) {
            scheduleRetry();
            return;
        }
        try {
            await renewIfNearExpiry();
            const headers = new Headers({ Accept: 'text/event-stream' });
            const token = getAccessToken();
            if (token) headers.set('Authorization', `Bearer ${token}`);
            const tenantId = resolveTenantHeader();
            if (tenantId) headers.set('x-tenant-id', tenantId);

            const response = await fetch(`${API_BASE}${endpoint}`, {
                headers,
                signal: controller.signal,
                cache: 'no-store',
            });
            if (!response.ok || !response.body) {
                // A 401 here is not treated as the end of the session: the
                // fallback requests go through `requestWithAuth`, which renews
                // or signs out on its own terms. Streams only ever retry.
                handlers.onConnected?.(false);
                scheduleRetry();
                return;
            }

            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            const openedAt = Date.now();
            let buffer = '';
            // Connected: the server opens with a frame of its own, but say so
            // now so the caller can relax its poll even if that frame is late.
            handlers.onConnected?.(true);

            for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const { frames, rest } = readSseFrames(buffer);
                buffer = rest;
                for (const frame of frames) handlers.onFrame(frame);
            }

            // The server caps how long one connection lives, so a clean end is
            // routine rather than a failure — a stream that lasted reconnects
            // from the top of the backoff instead of being treated as an error.
            if (Date.now() - openedAt >= STREAM_HEALTHY_MS) attempt = 0;
            handlers.onConnected?.(false);
            scheduleRetry();
        } catch {
            if (stopped) return;
            handlers.onConnected?.(false);
            scheduleRetry();
        }
    };

    void connect();

    return () => {
        stopped = true;
        if (retryTimer) clearTimeout(retryTimer);
        controller.abort();
    };
}

/**
 * What the HR screen knows about an employee's login. Everything here is
 * derivable from the employee row, which is why there is no endpoint to read it
 * — it comes back from whichever call last changed it.
 */
export interface ProjectCostingSettings {
    standardMonthlyHours: number;
    overheadPct: number;
    /** The service product project invoices bill as. */
    billingProductId?: string | null;
}

export type ProjectBillingType = 'FIXED_PRICE' | 'TIME_AND_MATERIALS' | 'INTERNAL';

export interface ProjectBilling {
    project: {
        billingType: ProjectBillingType;
        contractValue: number | null;
        billRate: number | null;
        customer: { id: string; name: string } | null;
    };
    billingProductId: string | null;
    invoices: Array<{ id: string; serialNumber: string; date: string; totalAmount: number; amountPaid: number; status: string; note: string | null }>;
    milestones: Array<{
        id: string;
        name: string;
        targetDate: string | null;
        completed: boolean;
        amount: number | null;
        invoice: { id: string; serialNumber: string } | null;
    }>;
    unbilledHours: {
        hours: number;
        amount: number;
        unratedHours: number;
        people: Array<{
            key: string;
            name: string;
            memberId: string | null;
            hours: number;
            rate: number | null;
            rateSource: 'MEMBER' | 'PROJECT' | null;
            amount: number;
        }>;
    };
}

export interface EmployeeCostRates {
    rates: Array<{ id: string; hourlyCost: number; effectiveFrom: string; note: string | null; createdAt: string }>;
    current: { hourlyCost: number; source: 'RATE' | 'SALARY' } | null;
    derivedFromSalary: number | null;
    settings: ProjectCostingSettings;
}

export interface ProjectFinancials {
    project: { id: string; code: string; name: string };
    settings: ProjectCostingSettings;
    totals: {
        hours: number;
        costedHours: number;
        uncostedHours: number;
        labourCost: number;
        /** Expenses, cost entries and issued materials (Phase B). */
        directCost: number;
        totalCost: number;
        budget: number | null;
        budgetUsedPct: number | null;
        budgetRemaining: number | null;
        averageRate: number | null;
    };
    uncosted: { noEmployeeHours: number; noRateHours: number; materialLines: number };
    /** Phase D: true once the budget is split by category — the project form then leaves it alone. */
    budgetByCategory: boolean;
    /** Budget vs actual: every category with a cost or a budget line. */
    byCategory: Array<{
        category: ProjectCostCategoryKey;
        amount: number;
        budget: number | null;
        remaining: number | null;
        usedPct: number | null;
    }>;
    forecast: {
        remainingHours: number;
        /** Labour still to come, at each assignee's rate (or the project average). */
        estimatedRemainingCost: number;
        /** Remaining hours nothing can price yet — counted apart, never as free. */
        unratedHours: number;
        /** What each budgeted non-labour category has left. */
        remainingDirectCost: number;
        estimateAtCompletion: number;
        byPerson: ProjectForecastPerson[];
    };
    byPerson: Array<{
        key: string;
        employeeId: string | null;
        userId: string | null;
        name: string;
        employeeCode: string | null;
        hours: number;
        labourCost: number;
        uncostedHours: number;
    }>;
    byMonth: Array<{ month: string; hours: number; labourCost: number; directCost: number; totalCost: number; revenue: number }>;
    /** Phase C: what the project billed, and how it should finish. */
    revenue: {
        billingType: ProjectBillingType;
        contractValue: number | null;
        invoiced: number;
        revenue: number;
        margin: number;
        marginPct: number | null;
        leftToInvoice: number | null;
        unbilledHours: number | null;
        unbilledAmount: number | null;
        unratedHours: number | null;
        expectedRevenue: number | null;
        expectedCost: number;
        expectedMargin: number | null;
        /** Phase D, fixed price only: cost so far ÷ cost at completion. */
        percentComplete: number | null;
        earnedRevenue: number | null;
        earnedMargin: number | null;
        /** Positive: invoiced ahead of the work; negative: work not yet invoiced. */
        billedAheadOfWork: number | null;
    };
}

export interface ProjectForecastPerson {
    key: string;
    name: string;
    employeeId: string | null;
    remainingHours: number;
    rate: number | null;
    rateSource: 'PERSON' | 'AVERAGE' | null;
    cost: number | null;
}

export interface ProjectProfitabilityRow {
    id: string;
    code: string;
    name: string;
    status: string;
    billingType: ProjectBillingType;
    customer: string | null;
    budget: number | null;
    labourCost: number;
    directCost: number;
    cost: number;
    budgetUsedPct: number | null;
    contractValue: number | null;
    revenue: number;
    /** Null on an internal project, which bills nothing. */
    margin: number | null;
    marginPct: number | null;
    uncostedHours: number;
}

export interface ProjectProfitability {
    rows: ProjectProfitabilityRow[];
    totals: {
        projects: number;
        cost: number;
        internalCost: number;
        revenue: number;
        billedCost: number;
        margin: number;
        marginPct: number | null;
        uncostedHours: number;
    };
    truncated: boolean;
}

export type ProjectCostCategoryKey = 'LABOUR' | 'MATERIAL' | 'SERVICES' | 'EXPENSE' | 'OVERHEAD' | 'OTHER';

/** One line of a project's direct costs, whichever document it came from. */
export interface ProjectDirectCost {
    kind: 'ENTRY' | 'ISSUE' | 'EXPENSE';
    id: string;
    date: string;
    category: ProjectCostCategoryKey;
    description: string;
    source: string | null;
    amount: number;
    uncosted: boolean;
}

export interface ProjectCostSource {
    id: string;
    productName: string;
    purchaseNumber: string | null;
    supplierName: string | null;
    purchaseDate: string;
    lineTotal: number;
    remainingAmount: number;
}

/** Why a login and an employee card look like the same person. Mobile and email are strong; name is a hint. */
export type EmployeeLinkMatch = 'mobile' | 'email' | 'name';

export interface EmployeeLoginCandidate {
    userId: string;
    name: string | null;
    email: string | null;
    mobile: string | null;
    matches: EmployeeLinkMatch[];
}

export interface EmployeeLinkCandidate {
    employeeId: string;
    employeeCode: string;
    name: string;
    phone: string;
    email: string | null;
    matches: EmployeeLinkMatch[];
}

export interface EmployeeLinkSuggestion {
    employee: { id: string; employeeCode: string; name: string; phone: string; email: string | null };
    user: { id: string; name: string | null; email: string | null; mobile: string | null };
    matches: EmployeeLinkMatch[];
}

export interface EmployeeBulkLinkResult {
    linked: number;
    results: Array<{ employeeId: string; userId: string; ok: boolean; error?: string }>;
}

export type EmployeeLoginState = {
    employee_id: string;
    has_login: boolean;
    portal_access: boolean;
    /** The mobile number they type into the sign-in form. */
    sign_in_identifier: string | null;
    must_change_password: boolean;
};

/**
 * One change set for the board's bulk edit. An absent field is left alone and
 * `null` clears it; labels are added and removed rather than replaced, since a
 * selection rarely shares one label set. Boards are additive the same way.
 */
export interface BulkTaskChanges {
    projectId?: string;
    /** A column name; each task takes its own project's column of that name. */
    status?: string;
    sprintId?: string | null;
    /** A story of the tasks' one project; `null` takes them out of theirs. */
    userStoryId?: string | null;
    /** `user:<id>` / `employee:<id>`; `null` unassigns. */
    assignee?: string | null;
    priority?: string;
    dueDate?: string | null;
    addLabelIds?: string[];
    removeLabelIds?: string[];
    /** Boards to put every selected task on; already-on-board is a no-op. */
    addBoardIds?: string[];
}

/** The leads list's "Edit field": one or more fields to set on every selected lead. */
export interface BulkLeadChanges {
    /** A stage id — open stages only. */
    status_id?: string;
    /** `null` unassigns. */
    assigned_to?: string | null;
    /** A category row id; `''` clears it. */
    category?: string;
    /** A source row id. */
    source?: string;
    priority?: string;
    /** Merged into each lead's own values; `''` clears a field. */
    custom_fields?: Record<string, string>;
}

/** Converted leads cannot be edited, so a bulk edit skips them. */
export interface BulkLeadOutcome {
    count: number;
    skipped: number;
}

export interface BulkTaskOutcome {
    updated: number;
    /** The tasks that refused, each with the server's reason. */
    skipped: { id: string; reason: string }[];
}

/** A row of `GET /customers/reports/dues-summary`. */
export interface CustomerDuesRow {
    id: string;
    name: string;
    customer_code: string | null;
    phone: string | null;
    /** What the customer owes now; negative when they have paid in advance. */
    due_balance: number;
    store: { id: string; name: string } | null;
    sales_rep: { id: string; name: string } | null;
}

export interface CustomerDuesSummary {
    /** The viewer's own employee record; null when their login is linked to none. */
    me: { id: string; name: string } | null;
    rows: CustomerDuesRow[];
}

export interface CustomerDueAgingRow {
    customer: { id: string; name: string; phone: string | null; customer_code: string | null };
    store: { id: string; name: string } | null;
    sales_rep: { id: string; name: string } | null;
    customer_group: { id: string; name: string } | null;
    territory: { id: string; name: string } | null;
    /** The latest payment up to the report date; null when the customer has never paid. */
    last_payment: { date: string; amount: number; days_ago: number } | null;
    bucket_0_30: number;
    bucket_31_60: number;
    bucket_61_90: number;
    bucket_90_plus: number;
    total: number;
}

export interface CustomerDueAging {
    /** The viewer's own employee record; null when their login is linked to none. */
    me: { id: string; name: string } | null;
    rows: CustomerDueAgingRow[];
}

export interface Paginated<T = any> {
    items: T[];
    total: number;
    page: number;
    limit: number;
    pages: number;
    /** Per-option counts, when a list asked for them. Absent on every other list. */
    counts?: Record<string, Record<string, number>>;
}

/**
 * A server-paginated table's advanced column filters, `{ columnId: text }`, as
 * the list endpoints take them: one JSON `filters` param, left off when empty.
 */
export function setColumnFilterParam(query: URLSearchParams, filters?: Record<string, string>) {
    if (filters && Object.keys(filters).length) query.set('filters', JSON.stringify(filters));
}

/**
 * Fetch a paginated list endpoint, preserving the server total.
 *
 * The backend's TransformInterceptor reshapes a `{ items, total, page, limit, pages }`
 * result into `{ data: items, meta: { total, page, limit, pages } }`. Plain
 * `fetchWithAuth` unwraps `.data` and DROPS `meta`, so the caller loses the real
 * total (and can only ever see one page's worth of rows). This helper reads
 * `meta` back into a normal `{ items, total, page, limit, pages }` envelope for
 * server-side pagination. Falls back gracefully for endpoints that return a bare
 * array or an un-wrapped paginated object.
 */
export async function fetchPaginated<T = any>(endpoint: string, options: RequestInit = {}): Promise<Paginated<T>> {
    const json = await requestWithAuth(endpoint, options);

    // `{ data: { items } }` is what the interceptor produces for a service that returns an
    // `{ items }` object without pagination meta — the totals below then fall back to the
    // row count, which is correct for those endpoints since they return the whole set.
    const items: T[] = Array.isArray(json?.data)
        ? json.data
        : Array.isArray(json?.data?.items)
            ? json.data.items
            : Array.isArray(json?.items)
                ? json.items
                : Array.isArray(json)
                    ? json
                    : [];
    const meta = (json && typeof json === 'object' && json.meta) ? json.meta : {};
    const inner = (json && typeof json === 'object' && json.data && typeof json.data === 'object') ? json.data : {};
    const total = typeof meta.total === 'number'
        ? meta.total
        : typeof json?.total === 'number'
            ? json.total
            : typeof inner.total === 'number'
                ? inner.total
                : items.length;
    const page = meta.page ?? json?.page ?? inner.page ?? 1;
    const limit = meta.limit ?? json?.limit ?? inner.limit ?? items.length;
    const pages = meta.pages ?? json?.pages ?? inner.pages ?? 1;
    const counts = meta.counts ?? json?.counts ?? inner.counts;

    return counts && typeof counts === 'object' ? { items, total, page, limit, pages, counts } : { items, total, page, limit, pages };
}

/** Backend `PaginationDto` caps `limit` at 100, so that is the largest useful page. */
const MAX_PAGE_SIZE = 100;
/** Backstop against an endpoint that never reports a shrinking remainder. */
const MAX_PAGES_FETCHED = 100;
/** Pages `fetchAllPages` requests at once after the first. */
const FETCH_ALL_CONCURRENCY = 5;

/**
 * Fetch every page of a paginated list endpoint and return the rows as one flat array.
 *
 * For lookup data — dropdown options, autocomplete sources, id→name maps — where the
 * caller genuinely needs the whole set. Previously these called the endpoint once with
 * `limit=100` and silently dropped row 101 onward, so a tenant with 400 suppliers saw
 * 100 in the supplier picker with nothing indicating the rest existed.
 *
 * Do NOT use this to populate a table. Tables should page against the server via
 * `fetchPaginated` + `useServerList`; pulling every row to count them defeats the point.
 */
type CreatedRangeParams = { createdFrom?: string; createdTo?: string };

/**
 * A transaction list the page-level branch filter narrows: `storeId` is one
 * branch or `'all'` (see `useBranchScope`). Only the endpoints typed with this
 * accept it — the API rejects unknown query params — so it stays opt-in.
 */
type BranchListParams = CreatedRangeParams & { storeId?: string };

function withCreatedRange(endpoint: string, params?: BranchListParams): string {
    const query = new URLSearchParams();
    if (params?.createdFrom) query.set('createdFrom', params.createdFrom);
    if (params?.createdTo) query.set('createdTo', params.createdTo);
    if (params?.storeId) query.set('storeId', params.storeId);
    const qs = query.toString();
    return qs ? `${endpoint}?${qs}` : endpoint;
}

export async function fetchAllPages<T = any>(endpoint: string): Promise<T[]> {
    const join = endpoint.includes('?') ? '&' : '?';
    const first = await fetchPaginated<T>(`${endpoint}${join}page=1&limit=${MAX_PAGE_SIZE}`);
    const all = [...first.items];

    // A non-paginated endpoint reports total === items.length, so this loop never runs.
    const pages = Math.min(first.pages || 1, MAX_PAGES_FETCHED);
    // Pages 2..n are independent once the first reports the count, so fetch them in
    // small parallel batches (order preserved) instead of one round trip at a time.
    for (let start = 2; start <= pages; start += FETCH_ALL_CONCURRENCY) {
        const batch: number[] = [];
        for (let page = start; page <= pages && batch.length < FETCH_ALL_CONCURRENCY; page++) batch.push(page);
        const results = await Promise.all(
            batch.map((page) => fetchPaginated<T>(`${endpoint}${join}page=${page}&limit=${MAX_PAGE_SIZE}`)),
        );
        let exhausted = false;
        for (const next of results) {
            if (!next.items.length) {
                exhausted = true;
                break;
            }
            all.push(...next.items);
        }
        if (exhausted) break;
    }
    return all;
}

/**
 * Cursor-pagination equivalent of `fetchAllPages`, for endpoints built on
 * `cursorPaginate` ({ items, nextCursor, hasMore }) rather than page/limit.
 */
export async function fetchAllCursorPages<T = any>(endpoint: string): Promise<T[]> {
    const join = endpoint.includes('?') ? '&' : '?';
    const all: T[] = [];
    let cursor: string | null = null;

    for (let fetched = 0; fetched < MAX_PAGES_FETCHED; fetched++) {
        const qs = `${join}limit=${MAX_PAGE_SIZE}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
        const page = await fetchWithAuth(`${endpoint}${qs}`);
        const items: T[] = Array.isArray(page) ? page : (page?.items ?? []);
        all.push(...items);
        if (!page?.hasMore || !page?.nextCursor || !items.length) break;
        cursor = page.nextCursor;
    }
    return all;
}

export type ReportScope = 'branch' | 'company' | 'compare';

export type ReportScopeParams = {
    scope?: ReportScope;
    storeId?: string;
    storeIds?: string[];
    includeCompanyBucket?: boolean;
};

/** Row granularity, supported by the COA-grained reports (P&L, balance sheet, trial balance). */
export type ReportLevel = 'account' | 'subgroup' | 'group';

export type ReportLevelParams = { level?: ReportLevel };

/**
 * Per-request override of the tenant's `reports_approved_only` setting. Omitted,
 * the server falls back to that setting — so `undefined` is meaningful and must
 * not be coerced to false.
 */
export type ApprovedOnlyParams = { approvedOnly?: boolean };

/**
 * Filters shared by the sales and purchase line-item searches. Dates are
 * `YYYY-MM-DD` calendar days, read in the workspace's own zone.
 */
export type LineItemSearchParams = {
    from?: string;
    to?: string;
    storeId?: string;
    productId?: string;
    search?: string;
    page?: number;
    limit?: number;
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
    /** The table's advanced column filters. */
    filters?: Record<string, string>;
};

export type SalesLineItemParams = LineItemSearchParams & {
    /** One customer id or a comma-separated set; `none` is a walk-in sale. */
    customerId?: string;
    /** `gt:100`, `between:100,500` — see `numberConditionParam`. */
    unitPrice?: string;
    quantity?: string;
    /** Lines with something returned against them (`yes`) or nothing (`no`). */
    returned?: 'yes' | 'no';
};
export type PurchaseLineItemParams = LineItemSearchParams & {
    /** One supplier id or a comma-separated set; `none` is a bill with no supplier. */
    supplierId?: string;
    /** `gt:100`, `between:100,500` — see `numberConditionParam`. */
    unitCost?: string;
    quantity?: string;
    /** Lines with something returned against them (`yes`) or nothing (`no`). */
    returned?: 'yes' | 'no';
};

type LineItemProduct = { id: string; name: string; sku: string | null; unit_type?: string | null };
type LineItemBranch = { id: string; name: string };

/** One invoice line. `amount` is quantity × unit price, before any invoice-level discount. */
export interface SalesLineItemRow {
    id: string;
    saleId: string;
    invoiceNumber: string;
    referenceNumber: string | null;
    date: string;
    store: LineItemBranch | null;
    customer: { id: string; name: string; phone: string | null; customer_code: string | null } | null;
    product: LineItemProduct;
    quantity: number;
    unitPrice: number;
    amount: number;
    /** Everything returned against this line so far, whenever it came back. */
    returnedQuantity: number;
    returnedAmount: number;
}

/** One bill line, as entered — before bill-level discount, tax or freight. */
export interface PurchaseLineItemRow {
    id: string;
    purchaseId: string;
    purchaseNumber: string;
    referenceNumber: string | null;
    date: string;
    store: LineItemBranch | null;
    supplier: { id: string; name: string; phone: string | null } | null;
    product: LineItemProduct;
    quantity: number;
    unitCost: number;
    amount: number;
    returnedQuantity: number;
    returnedAmount: number;
}

type LineItemTotals = {
    lineCount: number;
    quantity: number;
    amount: number;
    returnedQuantity: number;
    returnedAmount: number;
};

type LineItemFilters = {
    from: string | null;
    to: string | null;
    store: LineItemBranch | null;
    product: { id: string; name: string; sku: string | null } | null;
};

/** A page of lines plus totals over every line that matched, not just the page. */
export interface SalesLineItemsReport {
    summary: LineItemTotals & { invoiceCount: number };
    filters: LineItemFilters & {
        customer: SalesLineItemRow['customer'];
        /** Every customer and product the search was narrowed by, named. */
        customers?: NonNullable<SalesLineItemRow['customer']>[];
        products?: { id: string; name: string; sku: string | null }[];
    };
    rows: SalesLineItemRow[];
    pagination: { page: number; limit: number; total: number; pages: number };
}

export interface PurchaseLineItemsReport {
    summary: LineItemTotals & { billCount: number };
    filters: LineItemFilters & {
        supplier: PurchaseLineItemRow['supplier'];
        suppliers?: NonNullable<PurchaseLineItemRow['supplier']>[];
        products?: PurchaseLineItemRow['product'][];
    };
    rows: PurchaseLineItemRow[];
    pagination: { page: number; limit: number; total: number; pages: number };
}

/** Only the filters that are set: the API rejects an empty `from=` as a malformed date. */
function lineItemQuery({
    filters,
    ...params
}: { filters?: Record<string, string>; [key: string]: string | number | undefined | Record<string, string> }): string {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== '') query.set(key, String(value));
    }
    setColumnFilterParam(query, filters);
    return query.toString();
}

export type CustomFieldDef = { key: string; label: string; order: number };

/**
 * The tenant-managed CRM lookup lists, all served by `/crm/lead-taxonomy/:kind`
 * and all edited from the CRM Setup screen.
 */
export type CrmListKind = 'sources' | 'categories' | 'channels' | 'purposes' | 'statuses';

/**
 * A CRM message template as the API accepts it. `channel_id` / `purpose_id` are
 * nullable rather than optional because clearing either — "offer this on every
 * channel" — is a real edit that has to reach the column.
 */
export type CrmMessageTemplatePayload = {
    name: string;
    body: string;
    subject?: string;
    usage?: 'LOG' | 'SCHEDULE' | 'BOTH';
    channel_id?: string | null;
    purpose_id?: string | null;
    sort_order?: number;
};

export type ExternalSyncTally = { created: number; updated: number; skipped: number };

export type ExternalSyncWarning = {
    entity: string;
    externalId: string;
    code: string;
    message: string;
    /** Present only when the record was not imported; the run keeps every one of these. */
    skipped?: {
        number: string | null;
        date: string | null;
        party: string | null;
        amount: number | null;
        lines: number | null;
        error?: string;
    };
};

export type ExternalSyncConnection = {
    id: string;
    tenant_id: string;
    provider: string;
    base_url: string;
    username: string;
    external_org_id: string | null;
    store_id: string;
    store?: { id: string; name: string };
    document_prefix: string;
    enabled: boolean;
    post_impacts: boolean;
    window_days: number;
    history_start_date: string | null;
    last_run_at: string | null;
    last_success_at: string | null;
    hasPassword: boolean;
    nextWindowFrom: string;
};

export type ExternalSyncProvider = {
    provider: string;
    label: string;
    defaultBaseUrl: string;
    defaultDocumentPrefix: string;
};

export type ExternalSyncStep =
    | 'MASTERS'
    | 'SALES'
    | 'QUOTATIONS'
    | 'PURCHASES'
    | 'CUSTOMER_PAYMENTS'
    | 'SUPPLIER_PAYMENTS'
    | 'SALE_RETURNS'
    | 'PURCHASE_RETURNS';

export type ExternalSyncSnapshot = {
    id: string;
    tenant_id: string;
    connection_id: string;
    status: 'EXTRACTING' | 'READY' | 'FAILED';
    window_from: string;
    window_to: string;
    counts: Record<string, number> | null;
    byte_size: number | null;
    sha256: string | null;
    error_message: string | null;
    phase: string | null;
    progress: { done: number; total: number } | null;
    created_at: string;
    finished_at: string | null;
};

export type ExternalSyncRun = {
    id: string;
    trigger: 'MANUAL' | 'SCHEDULED';
    status: 'RUNNING' | 'SUCCESS' | 'PARTIAL' | 'FAILED' | 'CANCELLED';
    /** What the run is doing right now; null once finished. */
    phase: string | null;
    /** `warnings` and `codes` count every warning raised, not only the ones stored. */
    progress: { done: number; total: number; warnings: number; codes?: Record<string, number> } | null;
    steps: ExternalSyncStep[] | null;
    window_from: string;
    window_to: string;
    dry_run: boolean;
    stats: Record<
        | 'products'
        | 'customers'
        | 'suppliers'
        | 'sales'
        | 'purchases'
        | 'customerPayments'
        | 'supplierPayments'
        | 'saleReturns',
        ExternalSyncTally
    > & {
        /** Absent on runs from before quotations were imported. */
        quotations?: ExternalSyncTally;
        /** Absent on runs from before purchase returns were imported. */
        purchaseReturns?: ExternalSyncTally;
    } | null;
    warnings: ExternalSyncWarning[] | null;
    error_message: string | null;
    started_at: string;
    finished_at: string | null;
};

function appendReportScopeParams(
    query: URLSearchParams,
    params?: ReportScopeParams & ReportLevelParams & ApprovedOnlyParams,
) {
    if (params?.scope) query.set('scope', params.scope);
    if (params?.storeId) query.set('storeId', params.storeId);
    if (params?.storeIds?.length) query.set('storeIds', params.storeIds.join(','));
    if (params?.includeCompanyBucket) query.set('includeCompanyBucket', 'true');
    if (params?.level) query.set('level', params.level);
    appendApprovedOnly(query, params);
}

/** `false` is a real instruction ("include pending"), so only undefined is dropped. */
function appendApprovedOnly(query: URLSearchParams, params?: ApprovedOnlyParams) {
    if (params?.approvedOnly !== undefined) query.set('approvedOnly', String(params.approvedOnly));
}

/**
 * Serialises a flat report filter object, dropping empty values.
 *
 * `offset: 0` and `includeX: false` are meaningful and must survive, so this
 * tests for null/undefined/'' rather than falsiness — the shorthand would
 * silently drop the first page of every paged report.
 */
function buildReportQuery(params: Record<string, string | number | boolean | undefined | null>): string {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value === undefined || value === null || value === '') continue;
        query.set(key, String(value));
    }
    return query.toString();
}

/** Filters shared by the conversations list and its summary tiles. */
export type LeadConversationFilters = {
    leadId?: string;
    search?: string;
    type?: string;
    direction?: string;
    createdBy?: string;
    /** `true` narrows to the caller's own conversations; the server resolves the id. */
    mine?: boolean;
    dateFrom?: string;
    dateTo?: string;
    leadStatus?: string;
    leadAssignedTo?: string;
    sortBy?: string;
    sortDir?: string;
};

/** Filters shared by the activities list and its summary tiles. */
export type CrmActivityFilters = {
    leadId?: string;
    customerId?: string;
    target?: 'lead' | 'customer';
    status?: string;
    /** Free text over the subject, summary, and the target's name and number. */
    search?: string;
    /** Who has to do the activity. */
    assignedTo?: string;
    /** `true` narrows to the caller's own activities; the server resolves the id. */
    mine?: boolean;
    /** Who owns the related lead — a user id, or 'unassigned'. */
    leadOwner?: string;
    purposeId?: string;
    channelId?: string;
    /** Reviewer sign-off: 'approved' or 'pending'. Unset means both. */
    approval?: 'approved' | 'pending';
    dueToday?: boolean;
    overdue?: boolean;
    dueFrom?: string;
    dueTo?: string;
    createdFrom?: string;
    createdTo?: string;
    sortBy?: string;
    sortDir?: string;
};

function crmActivityQuery(
    params?: CrmActivityFilters & { page?: number; limit?: number },
): string {
    if (!params) return '';
    const { dueToday, overdue, mine, ...rest } = params;
    // The API reads these three as the literal string 'true'; sending 'false'
    // would still switch the filter on, so an unset flag has to be dropped
    // entirely.
    const query = buildReportQuery({
        ...rest,
        dueToday: dueToday ? 'true' : undefined,
        overdue: overdue ? 'true' : undefined,
        mine: mine ? 'true' : undefined,
    });
    return query ? `?${query}` : '';
}

function leadConversationQuery(
    params?: LeadConversationFilters & { page?: number; limit?: number },
): string {
    if (!params) return '';
    const { mine, ...rest } = params;
    const query = buildReportQuery({ ...rest, mine: mine ? 'true' : undefined });
    return query ? `?${query}` : '';
}

/**
 * Every module dashboard endpoint takes the same optional window and answers in
 * one payload, so they share one caller rather than seven copies of this.
 */
function dashboardWindowFetcher<T = any>(path: string) {
    return (params?: { from?: string; to?: string; mine?: boolean; storeId?: string }): Promise<T> => {
        const query = new URLSearchParams();
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        // A branch or `all`, from the page's branch filter. Like `mine`, only the
        // dashboards that declare it send it (sales, purchases, inventory).
        if (params?.storeId) query.set('storeId', params.storeId);
        // Only `CrmDashboardQueryDto` declares `mine`, and only the CRM dashboard
        // ever passes it. The API validates with `forbidNonWhitelisted`, so
        // sending it to one of the other module dashboards would be a 400 rather
        // than a no-op — this stays opt-in per caller for that reason.
        if (params?.mine) query.set('mine', 'true');
        return fetchWithAuth(`${path}${query.toString() ? `?${query.toString()}` : ''}`);
    };
}

/** What narrows the sales list — sent alike to the list and to its stats strip. */
export interface SalesListFilterParams {
    search?: string;
    /** One status or a comma-separated set. */
    status?: string;
    /** Every status but those in `status`. */
    statusExclude?: boolean;
    mine?: boolean;
    createdFrom?: string;
    createdTo?: string;
    /** The sale's own date (`sale_date`), `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm`. */
    dateFrom?: string;
    dateTo?: string;
    /** A branch or `'all'`, from the page's branch filter. */
    storeId?: string;
    filters?: Record<string, string>;
    /** Customer ids; `none` is a walk-in sale. */
    customerIds?: readonly string[];
    /** Sales rep ids; `none` is a sale with no rep. */
    salesRepIds?: readonly string[];
    paymentMethodIds?: readonly string[];
    paymentStatus?: readonly SalePaymentStatus[];
    total?: NumberCondition | null;
    paid?: NumberCondition | null;
}

export type SalePaymentStatus = 'paid' | 'partial' | 'unpaid';

/** `GET /sales/summary`: every matching sale counted, amounts over those that took money. */
export interface SalesListSummary {
    count: number;
    cancelledCount: number;
    revenueCount: number;
    gross: number;
    collected: number;
    due: number;
    average: number;
    returns: { count: number; amount: number };
}

function setSalesListFilterParams(query: URLSearchParams, params: SalesListFilterParams): void {
    const list = (key: string, values: readonly string[] | undefined) => {
        if (values?.length) query.set(key, values.join(','));
    };
    if (params.search) query.set('search', params.search);
    if (params.status) query.set('status', params.status);
    if (params.status && params.statusExclude) query.set('statusExclude', 'true');
    if (params.mine) query.set('mine', 'true');
    if (params.createdFrom) query.set('createdFrom', params.createdFrom);
    if (params.createdTo) query.set('createdTo', params.createdTo);
    if (params.dateFrom) query.set('dateFrom', params.dateFrom);
    if (params.dateTo) query.set('dateTo', params.dateTo);
    if (params.storeId) query.set('storeId', params.storeId);
    list('customerId', params.customerIds);
    list('salesRepId', params.salesRepIds);
    list('paymentMethodId', params.paymentMethodIds);
    list('paymentStatus', params.paymentStatus);
    const total = numberConditionParam(params.total);
    if (total) query.set('total', total);
    const paid = numberConditionParam(params.paid);
    if (paid) query.set('paid', paid);
    setColumnFilterParam(query, params.filters);
}

/**
 * What narrows a purchase-side list — purchases, purchase returns, purchase
 * orders, purchase quotations — sent alike to the list and its stats strip.
 */
export interface PurchaseDocumentListFilterParams {
    search?: string;
    /** One status or a comma-separated set. */
    status?: string;
    /** Every status but those in `status`. */
    statusExclude?: boolean;
    /** Supplier ids; `none` is a document with no supplier. */
    supplierIds?: readonly string[];
    total?: NumberCondition | null;
    createdFrom?: string;
    createdTo?: string;
    /** The document's own date — bill date, expected date or valid-until. */
    dateFrom?: string;
    dateTo?: string;
    /** A branch or `'all'`, from the page's branch filter. */
    storeId?: string;
}

export type PurchasePaymentStatus = 'PAID' | 'PARTIAL' | 'UNPAID';

export interface PurchaseListFilterParams extends PurchaseDocumentListFilterParams {
    paid?: NumberCondition | null;
    paymentStatus?: readonly PurchasePaymentStatus[];
}

/** `GET /purchases/summary`: every matching bill counted, amounts over the ones not cancelled. */
export interface PurchaseListSummary {
    count: number;
    cancelledCount: number;
    total: number;
    paid: number;
    due: number;
    average: number;
    returns: { count: number; amount: number };
}

/** `GET /purchase-returns/summary`. */
export interface PurchaseReturnListSummary {
    count: number;
    amount: number;
    /** Paid back by the supplier in money. */
    refunded: number;
    /** The rest, taken off the payable. */
    adjusted: number;
    average: number;
}

/** `GET /purchase-orders/summary`. */
export interface PurchaseOrderListSummary {
    count: number;
    cancelledCount: number;
    value: number;
    open: { count: number; amount: number };
    received: { count: number; amount: number };
    overdue: number;
}

/** `GET /purchase-quotations/summary`. */
export interface PurchaseQuotationListSummary {
    count: number;
    value: number;
    pending: number;
    accepted: { count: number; amount: number };
    converted: number;
    expired: number;
}

/** One server page of a purchase-side list, for `useServerList`. */
export type PurchaseDocumentPageParams = {
    page?: number;
    limit?: number;
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
};

function setPurchaseDocumentListParams(query: URLSearchParams, params: PurchaseListFilterParams): void {
    if (params.search) query.set('search', params.search);
    if (params.status) query.set('status', params.status);
    if (params.status && params.statusExclude) query.set('statusExclude', 'true');
    if (params.supplierIds?.length) query.set('supplierId', params.supplierIds.join(','));
    const total = numberConditionParam(params.total);
    if (total) query.set('total', total);
    const paid = numberConditionParam(params.paid);
    if (paid) query.set('paid', paid);
    if (params.paymentStatus?.length) query.set('paymentStatus', params.paymentStatus.join(','));
    if (params.createdFrom) query.set('createdFrom', params.createdFrom);
    if (params.createdTo) query.set('createdTo', params.createdTo);
    if (params.dateFrom) query.set('dateFrom', params.dateFrom);
    if (params.dateTo) query.set('dateTo', params.dateTo);
    if (params.storeId) query.set('storeId', params.storeId);
}

/** The list page and summary callers for one purchase-side endpoint. */
function purchaseDocumentList<P extends PurchaseDocumentListFilterParams, S>(path: string) {
    return {
        list: (params: P & PurchaseDocumentPageParams) => {
            const query = new URLSearchParams();
            if (params.page) query.set('page', String(params.page));
            if (params.limit) query.set('limit', String(params.limit));
            if (params.sortBy) query.set('sortBy', params.sortBy);
            if (params.sortDir) query.set('sortDir', params.sortDir);
            setPurchaseDocumentListParams(query, params);
            return fetchPaginated(`${path}?${query.toString()}`);
        },
        summary: (params: P): Promise<S> => {
            const query = new URLSearchParams();
            setPurchaseDocumentListParams(query, params);
            return fetchWithAuth(`${path}/summary?${query.toString()}`);
        },
    };
}

const purchasesList = purchaseDocumentList<PurchaseListFilterParams, PurchaseListSummary>('/purchases');
const purchaseReturnsList = purchaseDocumentList<PurchaseDocumentListFilterParams, PurchaseReturnListSummary>('/purchase-returns');
const purchaseOrdersList = purchaseDocumentList<PurchaseDocumentListFilterParams, PurchaseOrderListSummary>('/purchase-orders');
const purchaseQuotationsList = purchaseDocumentList<PurchaseDocumentListFilterParams, PurchaseQuotationListSummary>('/purchase-quotations');

/** What narrows the voucher list — sent alike to the list and to its stats strip. */
export interface VoucherListFilterParams {
    /** Voucher number, reference or narration. */
    search?: string;
    /** One voucher type, or several (any of them). */
    voucherType?: string | readonly string[];
    /** The voucher date, whole days. */
    from?: string;
    to?: string;
    createdFrom?: string;
    createdTo?: string;
    /** One approval status, or several. `PENDING` alone is the approval queue. */
    approvalStatus?: string | readonly string[];
    /** The voucher's total. */
    amount?: NumberCondition | null;
    /** Keyed in by hand, or posted by another module. */
    source?: 'manual' | 'system';
    /** A branch or `'all'`, from the page's branch filter. */
    storeId?: string;
}

/**
 * What narrows a customer-side document list — sales returns, exchanges,
 * quotations, sales orders, customer payments — sent alike to the list and
 * its stats strip. The backend reads it with `SalesDocumentListQueryDto`.
 */
export interface SalesDocumentListFilterParams {
    search?: string;
    /** One status or a comma-separated set. */
    status?: string;
    /** Every status but those in `status`. */
    statusExclude?: boolean;
    /** Customer ids; `none` is a walk-in document with no customer. */
    customerIds?: readonly string[];
    total?: NumberCondition | null;
    createdFrom?: string;
    createdTo?: string;
    /** The document's own date — return date, valid-until, delivery date. */
    dateFrom?: string;
    dateTo?: string;
    /** A branch or `'all'`, from the page's branch filter. */
    storeId?: string;
}

/** One server page of the voucher list. */
export type VoucherListPageParams = {
    page?: number;
    limit?: number;
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
};

/** `GET /accounting/vouchers/summary`. */
export interface VoucherListSummary {
    count: number;
    totalAmount: number;
    pending: number;
    approved: number;
    rejected: number;
    /** Posted by another module — a sale, a purchase, payroll. */
    systemCount: number;
    /** Keyed in by hand. */
    manualCount: number;
}

/** The posting-exceptions list's filters, shared by the list and its summary. */
export interface PostingExceptionFilterParams {
    /** One status, or several. */
    status?: string | readonly string[];
    /** With `status`: every status but those. */
    statusExclude?: boolean;
    /** One source module, or several. */
    module?: string | readonly string[];
    /** Source id/type/module, voucher number, error text or event type. */
    search?: string;
    /** Last activity, whole days. */
    from?: string;
    to?: string;
}

/** `GET /accounting/reconciliation/posting-exceptions/summary`. */
export interface PostingExceptionSummary {
    count: number;
    pending: number;
    posted: number;
    failed: number;
    skipped: number;
}

function setPostingExceptionParams(query: URLSearchParams, params: PostingExceptionFilterParams): void {
    const list = (value: string | readonly string[] | undefined) =>
        (typeof value === 'string' ? value : value?.join(',')) || undefined;
    const status = list(params.status);
    const modules = list(params.module);
    if (status) query.set('status', status);
    if (status && params.statusExclude) query.set('statusExclude', 'true');
    if (modules) query.set('module', modules);
    if (params.search) query.set('search', params.search);
    if (params.from) query.set('from', params.from);
    if (params.to) query.set('to', params.to);
}

function setVoucherListParams(query: URLSearchParams, params: VoucherListFilterParams): void {
    const list = (value: string | readonly string[] | undefined) =>
        (typeof value === 'string' ? value : value?.join(',')) || undefined;
    const voucherType = list(params.voucherType);
    const approvalStatus = list(params.approvalStatus);
    if (params.search) query.set('search', params.search);
    if (voucherType) query.set('voucherType', voucherType);
    if (params.from) query.set('from', params.from);
    if (params.to) query.set('to', params.to);
    if (params.createdFrom) query.set('createdFrom', params.createdFrom);
    if (params.createdTo) query.set('createdTo', params.createdTo);
    if (approvalStatus) query.set('approvalStatus', approvalStatus);
    const amount = numberConditionParam(params.amount);
    if (amount) query.set('amount', amount);
    if (params.source) query.set('source', params.source);
    if (params.storeId) query.set('storeId', params.storeId);
}

function setSalesDocumentListParams(query: URLSearchParams, params: SalesDocumentListFilterParams): void {
    if (params.search) query.set('search', params.search);
    if (params.status) query.set('status', params.status);
    if (params.status && params.statusExclude) query.set('statusExclude', 'true');
    if (params.customerIds?.length) query.set('customerId', params.customerIds.join(','));
    const total = numberConditionParam(params.total);
    if (total) query.set('total', total);
    if (params.createdFrom) query.set('createdFrom', params.createdFrom);
    if (params.createdTo) query.set('createdTo', params.createdTo);
    if (params.dateFrom) query.set('dateFrom', params.dateFrom);
    if (params.dateTo) query.set('dateTo', params.dateTo);
    if (params.storeId) query.set('storeId', params.storeId);
}

/**
 * The list page and summary callers for one customer-side endpoint. A list
 * with keys of its own passes `extra` to write them onto the query.
 */
function salesDocumentList<P extends SalesDocumentListFilterParams, S>(
    path: string,
    extra?: (query: URLSearchParams, params: P) => void,
) {
    const build = (query: URLSearchParams, params: P) => {
        setSalesDocumentListParams(query, params);
        extra?.(query, params);
    };
    return {
        list: (params: P & PurchaseDocumentPageParams) => {
            const query = new URLSearchParams();
            if (params.page) query.set('page', String(params.page));
            if (params.limit) query.set('limit', String(params.limit));
            if (params.sortBy) query.set('sortBy', params.sortBy);
            if (params.sortDir) query.set('sortDir', params.sortDir);
            build(query, params);
            return fetchPaginated(`${path}?${query.toString()}`);
        },
        summary: (params: P): Promise<S> => {
            const query = new URLSearchParams();
            build(query, params);
            return fetchWithAuth(`${path}/summary?${query.toString()}`);
        },
    };
}
// Each sales-side list declares its caller here, e.g.
// const salesReturnsList = salesDocumentList<SalesDocumentListFilterParams, SalesReturnListSummary>('/sales-returns');

/**
 * What narrows the customers list, sent alike to `GET /customers` and its
 * stats strip, `GET /customers/summary`.
 */
export interface CustomerListFilterParams {
    search?: string;
    /** Segments (`VIP`, `At-Risk`, `New`, `Regular`). */
    segments?: readonly string[];
    /** Every segment but those in `segments`. */
    segmentExclude?: boolean;
    /** `INDIVIDUAL`, `ORGANIZATION`. */
    customerTypes?: readonly string[];
    /** Customer-group ids; `none` is a customer in no group. */
    groupIds?: readonly string[];
    /** Territory ids; `none` is a customer in no territory. */
    territoryIds?: readonly string[];
    /** What the customer owes. */
    due?: NumberCondition | null;
    totalSpent?: NumberCondition | null;
    points?: NumberCondition | null;
    createdFrom?: string;
    createdTo?: string;
    /** A branch id or `all`; omitted, the server shows every customer the member may see. */
    storeId?: string;
}

/** `GET /customers/summary`. */
export interface CustomerListSummary {
    count: number;
    /** Added since the start of this month. */
    newThisMonth: number;
    /** Customers owing money, and what they owe in all. */
    withDue: number;
    receivable: number;
    totalSpent: number;
    vip: number;
    atRisk: number;
}

function setCustomerListParams(query: URLSearchParams, params: CustomerListFilterParams): void {
    if (params.search) query.set('search', params.search);
    if (params.storeId) query.set('storeId', params.storeId);
    if (params.segments?.length) query.set('segment', params.segments.join(','));
    if (params.segments?.length && params.segmentExclude) query.set('segmentExclude', 'true');
    if (params.customerTypes?.length) query.set('customerType', params.customerTypes.join(','));
    if (params.groupIds?.length) query.set('groupId', params.groupIds.join(','));
    if (params.territoryIds?.length) query.set('territoryId', params.territoryIds.join(','));
    const due = numberConditionParam(params.due);
    if (due) query.set('due', due);
    const totalSpent = numberConditionParam(params.totalSpent);
    if (totalSpent) query.set('totalSpent', totalSpent);
    const points = numberConditionParam(params.points);
    if (points) query.set('points', points);
    if (params.createdFrom) query.set('createdFrom', params.createdFrom);
    if (params.createdTo) query.set('createdTo', params.createdTo);
}

/** What narrows the loyalty list and its stats strip. */
export interface LoyaltyCustomerListFilterParams {
    search?: string;
    /** The points balance. */
    points?: NumberCondition | null;
    /** Customers with points activity within these days. */
    activeFrom?: string;
    activeTo?: string;
    /** `EARN`, `REDEEM`, `ADJUST`: activity of those kinds only. */
    activityTypes?: readonly string[];
    storeId?: string;
}

/** `GET /loyalty/customers/summary`. */
export interface LoyaltyCustomerListSummary {
    count: number;
    /** Customers holding points, and how many points that is. */
    members: number;
    points: number;
    /** Earned and redeemed in the activity days picked, else this month. */
    earned: number;
    redeemed: number;
    /** True when `earned`/`redeemed` cover the activity days picked rather than this month. */
    windowed: boolean;
}

function setLoyaltyCustomerListParams(query: URLSearchParams, params: LoyaltyCustomerListFilterParams): void {
    if (params.search) query.set('search', params.search);
    if (params.storeId) query.set('storeId', params.storeId);
    const points = numberConditionParam(params.points);
    if (points) query.set('points', points);
    if (params.activeFrom) query.set('activeFrom', params.activeFrom);
    if (params.activeTo) query.set('activeTo', params.activeTo);
    if (params.activityTypes?.length) query.set('activityType', params.activityTypes.join(','));
}

/** `GET /sales-returns/summary`. */
export interface SalesReturnListSummary {
    count: number;
    amount: number;
    /** Handed back to the customer in money — cash, bKash, bank. */
    refunded: number;
    /** The rest, taken off what the customer owes. */
    adjusted: number;
    average: number;
}
const salesReturnsList = salesDocumentList<SalesDocumentListFilterParams, SalesReturnListSummary>('/sales-returns');

/** Exchanges: `total` is the difference (positive when the customer paid), plus how it was settled. */
export interface SalesExchangeListFilterParams extends SalesDocumentListFilterParams {
    /** `cash`, `bank`, `bkash`, `nagad`, `credit`. */
    settlementModes?: readonly string[];
}

/** `GET /sales-exchanges/summary`: every match counted, money over the ones not cancelled. */
export interface SalesExchangeListSummary {
    count: number;
    cancelledCount: number;
    /** Goods that came back. */
    returned: number;
    /** Goods that went out in their place. */
    replacement: number;
    /** Exchanges where the customer paid the difference. */
    charged: { count: number; amount: number };
    /** Exchanges where the customer got the difference back. */
    refunded: { count: number; amount: number };
}
const salesExchangesList = salesDocumentList<SalesExchangeListFilterParams, SalesExchangeListSummary>(
    '/sales-exchanges',
    (query, params) => {
        if (params.settlementModes?.length) query.set('settlement', params.settlementModes.join(','));
    },
);

/** `GET /warranty-claims/summary` — the claims the list's filters match, by where they stand. */
export interface WarrantyClaimListSummary {
    count: number;
    /** Lodged, waiting on approve or reject. */
    awaiting: number;
    /** Approved, repair or replacement still to come. */
    inProgress: number;
    repaired: number;
    replaced: number;
    completed: number;
    rejected: number;
}
/** Warranty claims: `dateFrom`/`dateTo` are the day a claim was resolved. */
const warrantyClaimsList = salesDocumentList<SalesDocumentListFilterParams, WarrantyClaimListSummary>('/warranty-claims');

/** Quotations: `dateFrom`/`dateTo` are the valid-until date; `docKind` keeps quotes or proformas alone. */
export interface QuotationListFilterParams extends SalesDocumentListFilterParams {
    docKind?: 'QUOTE' | 'PROFORMA';
}

/** `GET /sales-quotations/summary` — amounts in taka, a foreign-currency proforma at its own rate. */
export interface QuotationListSummary {
    count: number;
    /** Rejected, expired and revised quotations left out. */
    value: number;
    /** Drafted or sent, not yet answered. */
    awaiting: number;
    accepted: { count: number; amount: number };
    converted: number;
    /** Marked expired, or still live past their valid-until date. */
    expired: number;
}
const quotationsList = salesDocumentList<QuotationListFilterParams, QuotationListSummary>(
    '/sales-quotations',
    (query, params) => {
        if (params.docKind) query.set('docKind', params.docKind);
    },
);

export type SalesOrderPaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID';

/** Sales orders: `dateFrom`/`dateTo` are the delivery date. */
export interface SalesOrderListFilterParams extends SalesDocumentListFilterParams {
    paymentStatus?: readonly SalesOrderPaymentStatus[];
}

/** `GET /sales-orders/summary`. */
export interface SalesOrderListSummary {
    count: number;
    cancelledCount: number;
    /** Order totals, cancelled orders left out. */
    value: number;
    /** Deposits taken against those orders. */
    advance: number;
    open: { count: number; amount: number };
    delivered: { count: number; amount: number };
    /** Open orders whose delivery date has passed. */
    overdue: number;
}
const salesOrdersList = salesDocumentList<SalesOrderListFilterParams, SalesOrderListSummary>(
    '/sales-orders',
    (query, params) => {
        if (params.paymentStatus?.length) query.set('paymentStatus', params.paymentStatus.join(','));
    },
);

/** What narrows the delivery list and its strip. Deliveries are the tenant's, so no branch. */
export interface DeliveryListFilterParams {
    search?: string;
    /** One status or a comma-separated set. */
    status?: string;
    statusExclude?: boolean;
    /** Driver names; `none` is a delivery with no driver yet. */
    drivers?: readonly string[];
    /** The scheduled day. */
    dateFrom?: string;
    dateTo?: string;
    createdFrom?: string;
    createdTo?: string;
}

/** `GET /delivery/summary`. */
export interface DeliveryListSummary {
    count: number;
    pending: number;
    inTransit: number;
    delivered: number;
    failed: number;
    cancelled: number;
    /** Still open with the scheduled time past. */
    overdue: number;
    /** Still open with no driver. */
    unassigned: number;
}

function setDeliveryListParams(query: URLSearchParams, params: DeliveryListFilterParams): void {
    if (params.search) query.set('search', params.search);
    if (params.status) query.set('status', params.status);
    if (params.status && params.statusExclude) query.set('statusExclude', 'true');
    if (params.drivers?.length) query.set('driver', params.drivers.join(','));
    if (params.dateFrom) query.set('dateFrom', params.dateFrom);
    if (params.dateTo) query.set('dateTo', params.dateTo);
    if (params.createdFrom) query.set('createdFrom', params.createdFrom);
    if (params.createdTo) query.set('createdTo', params.createdTo);
}

/** A delivery as the create and update forms send it. */
export interface DeliveryInput {
    saleId?: string;
    customerName?: string;
    customerPhone?: string;
    deliveryAddress?: string;
    driverName?: string;
    driverPhone?: string;
    notes?: string;
    scheduledAt?: string;
    status?: string;
}

/** `GET /cashier-sessions/overview` — tills open now and shifts closed today. */
export interface CashierOverviewRow {
    id: string;
    status: 'OPEN' | 'CLOSED' | string;
    store?: { id: string; name: string } | null;
    counter?: { id: string; name: string; counter_number: number | string } | null;
    cashier?: { id: string; name: string } | null;
    opened_at: string;
    closed_at: string | null;
    opening_cash: number;
    sales_count: number;
    sales_total: number;
    cash_takings: number | null;
    expected_cash: number | null;
    closing_cash: number | null;
    /** Counted less expected: negative is short. Null while open, or on a shift never reconciled. */
    variance: number | null;
}
export interface CashierOverview {
    store_id: string | null;
    open: CashierOverviewRow[];
    closed_today: CashierOverviewRow[];
}

/** A payment method as `/payment-methods` and its layout routes return it. */
export interface PaymentMethodRow {
    id: string;
    name: string;
    type: string;
    account_id?: string | null;
    is_active: boolean;
    sort_order: number;
    show_on_entry: boolean;
    all_branches: boolean;
    store_ids: string[];
}

/** Account row returned by the payment-method account picker (no balances). */
export interface PaymentMethodAccount {
    id: string;
    name: string;
    code: string | null;
    type: string;
    category: string;
    /** Set when the account is one branch's cash drawer. */
    store_id?: string | null;
}

/** What `POST /admin/tenants/:id/restore` reports back. */
export type AdminTenantRestoreSummary = {
    backup_created_at: string;
    tables: number;
    rows_deleted: number;
    rows_restored: number;
    rows_skipped: Record<string, number>;
    references_cleared: Record<string, number>;
    unknown_tables: string[];
    unknown_columns: string[];
};

function paymentLayoutQuery(storeId: string, context: PaymentLayoutContext): string {
    return new URLSearchParams({ storeId, context }).toString();
}

export type ProductFamilyMember = {
    id: string;
    name: string;
    sku: string | null;
    price: number;
    image_url: string | null;
    option_values: Record<string, string>;
    stock_quantity: number;
};

export type ProductFamily = {
    id: string;
    name: string;
    description: string | null;
    image_url: string | null;
    images_gallery: string[];
    option_names: string[];
    is_featured: boolean;
    members: ProductFamilyMember[];
};

export type ProductFamilyInput = {
    name: string;
    description?: string;
    imageUrl?: string;
    isFeatured?: boolean;
    optionNames: string[];
    members: Array<{ productId: string; optionValues: Record<string, string> }>;
};

export type GenerateVariantsInput = {
    baseProductId: string;
    name?: string;
    optionNames?: string[];
    baseOptionValues?: Record<string, string>;
    variants: Array<{ optionValues: Record<string, string>; sku?: string; price: number; initialStock?: number }>;
};

export type ProductFamilySuggestion = {
    name: string;
    optionName: string;
    members: Array<{ productId: string; name: string; sku: string | null; price: number; value: string }>;
};

export const api = {
    /**
     * Every product as a flat array — for pickers, POS and id→product maps.
     * Use `getProductsPaged` for the products table; this walks all pages.
     */
    getProducts: (params?: { groupId?: string; subgroupId?: string; uncategorized?: boolean }) => {
        const query = new URLSearchParams();
        if (params?.groupId) query.set('groupId', params.groupId);
        if (params?.subgroupId) query.set('subgroupId', params.subgroupId);
        if (params?.uncategorized) query.set('uncategorized', 'true');
        return fetchAllPages(`/products${query.toString() ? `?${query.toString()}` : ''}`);
    },
    /**
     * How many products sit at or below their reorder level. Counted by the
     * server so the dashboard tile does not have to walk the whole catalog.
     */
    getLowStockCount: (params?: { storeId?: string }): Promise<{ count: number }> =>
        fetchWithAuth(`/products/low-stock-count${params?.storeId ? `?storeId=${encodeURIComponent(params.storeId)}` : ''}`),
    getProductsPaged: (params?: {
        groupId?: string;
        subgroupId?: string;
        uncategorized?: boolean;
        /** Only products in no storefront variant group. */
        ungrouped?: boolean;
        search?: string;
        stockStatus?: string;
        page?: number;
        limit?: number;
        sortBy?: string;
        sortDir?: string;
        createdFrom?: string;
        createdTo?: string;
        filters?: Record<string, string>;
    }) => {
        const query = new URLSearchParams();
        if (params?.groupId) query.set('groupId', params.groupId);
        if (params?.subgroupId) query.set('subgroupId', params.subgroupId);
        if (params?.uncategorized) query.set('uncategorized', 'true');
        if (params?.ungrouped) query.set('ungrouped', 'true');
        if (params?.search) query.set('search', params.search);
        if (params?.stockStatus) query.set('stockStatus', params.stockStatus);
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        if (params?.sortBy) query.set('sortBy', params.sortBy);
        if (params?.sortDir) query.set('sortDir', params.sortDir);
        if (params?.createdFrom) query.set('createdFrom', params.createdFrom);
        if (params?.createdTo) query.set('createdTo', params.createdTo);
        setColumnFilterParam(query, params?.filters);
        return fetchPaginated(`/products${query.toString() ? `?${query.toString()}` : ''}`);
    },
    /** One product with its stock rows — used to seed an entry form from a link. */
    getProduct: (id: string) => fetchWithAuth(`/products/${id}`),
    createProduct: (data: any) => fetchWithAuth('/products', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    previewProductMerge: (sourceId: string, targetId: string) =>
        fetchWithAuth(`/products/${sourceId}/merge-preview?targetId=${encodeURIComponent(targetId)}`),
    mergeProduct: (sourceId: string, body: { targetId: string; takeFields: string[] }) =>
        fetchWithAuth(`/products/${sourceId}/merge`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        }),
    updateProduct: (id: string, data: any) => fetchWithAuth(`/products/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteProduct: (id: string) => fetchWithAuth(`/products/${id}`, {
        method: 'DELETE',
    }),
    /** Storefront variant families: products shown on the shop as one product in several sizes/colours. */
    getProductFamilies: (): Promise<ProductFamily[]> => fetchWithAuth('/product-families'),
    getProductFamily: (id: string): Promise<ProductFamily> => fetchWithAuth(`/product-families/${id}`),
    getProductFamilySuggestions: (): Promise<ProductFamilySuggestion[]> => fetchWithAuth('/product-families/suggestions'),
    createProductFamily: (data: ProductFamilyInput): Promise<ProductFamily> => fetchWithAuth('/product-families', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateProductFamily: (id: string, data: Partial<ProductFamilyInput>): Promise<ProductFamily> =>
        fetchWithAuth(`/product-families/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteProductFamily: (id: string) => fetchWithAuth(`/product-families/${id}`, { method: 'DELETE' }),
    /** Options and values the shop already uses, offered as suggestions. */
    getProductFamilyOptionValues: (): Promise<Record<string, string[]>> => fetchWithAuth('/product-families/option-values'),
    /** "Create variants": new products from a base product, one per combination, grouped. */
    generateProductVariants: (data: GenerateVariantsInput): Promise<ProductFamily> => fetchWithAuth('/product-families/generate', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getProductGroups: () => fetchAllPages('/product-groups'),
    getProductGroup: (id: string) => fetchWithAuth(`/product-groups/${id}`),
    createProductGroup: (data: any) => fetchWithAuth('/product-groups', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateProductGroup: (id: string, data: any) => fetchWithAuth(`/product-groups/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteProductGroup: (id: string) => fetchWithAuth(`/product-groups/${id}`, {
        method: 'DELETE',
    }),
    importProductGroups: (rows: Record<string, unknown>[], mode: 'skip' | 'upsert') =>
        fetchWithAuth('/product-groups/import', {
            method: 'POST',
            body: JSON.stringify({ rows, mode }),
            headers: { 'Content-Type': 'application/json' },
        }),
    getProductSubgroups: (params?: { groupId?: string }) => {
        const query = new URLSearchParams();
        if (params?.groupId) query.set('groupId', params.groupId);
        return fetchAllPages(`/product-subgroups${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getProductSubgroup: (id: string) => fetchWithAuth(`/product-subgroups/${id}`),
    createProductSubgroup: (data: any) => fetchWithAuth('/product-subgroups', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateProductSubgroup: (id: string, data: any) => fetchWithAuth(`/product-subgroups/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteProductSubgroup: (id: string) => fetchWithAuth(`/product-subgroups/${id}`, {
        method: 'DELETE',
    }),
    importProductSubgroups: (rows: Record<string, unknown>[], mode: 'skip' | 'upsert') =>
        fetchWithAuth('/product-subgroups/import', {
            method: 'POST',
            body: JSON.stringify({ rows, mode }),
            headers: { 'Content-Type': 'application/json' },
        }),
    getInventoryWarehouses: () => fetchWithAuth('/inventory/warehouses'),
    createInventoryWarehouse: (data: any) => fetchWithAuth('/inventory/warehouses', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateInventoryWarehouse: (id: string, data: any) => fetchWithAuth(`/inventory/warehouses/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    importWarehouses: (rows: Record<string, unknown>[], mode: 'skip' | 'upsert') =>
        fetchWithAuth('/inventory/warehouses/import', {
            method: 'POST',
            body: JSON.stringify({ rows, mode }),
            headers: { 'Content-Type': 'application/json' },
        }),
    getInventorySettings: () => fetchWithAuth('/inventory/settings'),
    updateInventorySettings: (data: any) => fetchWithAuth('/inventory/settings', {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getInventoryReasons: (params?: { type?: string }) => {
        const query = new URLSearchParams();
        if (params?.type) query.set('type', params.type);
        return fetchWithAuth(`/inventory/reasons${query.toString() ? `?${query.toString()}` : ''}`);
    },
    createInventoryReason: (data: any) => fetchWithAuth('/inventory/reasons', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateInventoryReason: (id: string, data: any) => fetchWithAuth(`/inventory/reasons/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getInventoryLedger: (params?: {
        productId?: string;
        warehouseId?: string;
        movementType?: string;
        from?: string;
        to?: string;
        page?: number;
        limit?: number;
        sortBy?: string;
        sortDir?: string;
        /** A branch or `'all'`, from the page's branch filter. */
        storeId?: string;
        filters?: Record<string, string>;
    }) => {
        const query = new URLSearchParams();
        if (params?.productId) query.set('productId', params.productId);
        if (params?.warehouseId) query.set('warehouseId', params.warehouseId);
        if (params?.movementType) query.set('movementType', params.movementType);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        if (params?.sortBy) query.set('sortBy', params.sortBy);
        if (params?.sortDir) query.set('sortDir', params.sortDir);
        if (params?.storeId) query.set('storeId', params.storeId);
        setColumnFilterParam(query, params?.filters);
        return fetchPaginated(`/inventory/ledger${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getWarehouseTransfers: (params?: { status?: string; sourceWarehouseId?: string; destinationWarehouseId?: string; productId?: string; isCrossBranch?: boolean; from?: string; to?: string; storeId?: string }) => {
        const query = new URLSearchParams();
        if (params?.status) query.set('status', params.status);
        if (params?.sourceWarehouseId) query.set('sourceWarehouseId', params.sourceWarehouseId);
        if (params?.destinationWarehouseId) query.set('destinationWarehouseId', params.destinationWarehouseId);
        if (params?.productId) query.set('productId', params.productId);
        // Explicit undefined check: `false` is a real filter (intra-branch only).
        if (params?.isCrossBranch !== undefined) query.set('isCrossBranch', String(params.isCrossBranch));
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        if (params?.storeId) query.set('storeId', params.storeId);
        return fetchWithAuth(`/warehouse-transfers${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getWarehouseTransfer: (id: string) => fetchWithAuth(`/warehouse-transfers/${id}`),
    /** The number a new transfer would get. A preview, not a reservation. */
    getWarehouseTransferNumberPreview: (params: { sourceWarehouseId: string; transferDate?: string }) => {
        const query = new URLSearchParams({ sourceWarehouseId: params.sourceWarehouseId });
        if (params.transferDate) query.set('transferDate', params.transferDate);
        return fetchWithAuth(`/warehouse-transfers/next-number?${query.toString()}`);
    },
    createWarehouseTransfer: (data: any) => fetchWithAuth('/warehouse-transfers', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateWarehouseTransfer: (id: string, data: any) => fetchWithAuth(`/warehouse-transfers/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteWarehouseTransfer: (id: string) => fetchWithAuth(`/warehouse-transfers/${id}`, {
        method: 'DELETE',
    }),
    sendWarehouseTransfer: (id: string) => fetchWithAuth(`/warehouse-transfers/${id}/send`, {
        method: 'POST',
    }),
    approveWarehouseTransfer: (id: string) => fetchWithAuth(`/warehouse-transfers/${id}/approve`, {
        method: 'POST',
    }),
    rejectWarehouseTransfer: (id: string, data: { reason?: string }) => fetchWithAuth(`/warehouse-transfers/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    receiveWarehouseTransfer: (id: string, data: any) => fetchWithAuth(`/warehouse-transfers/${id}/receive`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getProductDemands: (params?: {
        status?: string;
        warehouseId?: string;
        productId?: string;
        priority?: string;
        mine?: boolean;
        from?: string;
        to?: string;
        /** A branch or `'all'`, from the page's branch filter. */
        storeId?: string;
    }) => {
        const query = new URLSearchParams();
        if (params?.status) query.set('status', params.status);
        if (params?.warehouseId) query.set('warehouseId', params.warehouseId);
        if (params?.productId) query.set('productId', params.productId);
        if (params?.priority) query.set('priority', params.priority);
        if (params?.mine) query.set('mine', 'true');
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        if (params?.storeId) query.set('storeId', params.storeId);
        return fetchWithAuth(`/product-demands${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getProductDemand: (id: string) => fetchWithAuth(`/product-demands/${id}`),
    createProductDemand: (data: any) => fetchWithAuth('/product-demands', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateProductDemand: (id: string, data: any) => fetchWithAuth(`/product-demands/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    submitProductDemand: (id: string) => fetchWithAuth(`/product-demands/${id}/submit`, {
        method: 'POST',
    }),
    cancelProductDemand: (id: string) => fetchWithAuth(`/product-demands/${id}/cancel`, {
        method: 'POST',
    }),
    reviewProductDemand: (id: string, data: any) => fetchWithAuth(`/product-demands/${id}/review`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    fulfilProductDemand: (id: string, data: any) => fetchWithAuth(`/product-demands/${id}/fulfil`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    /** Omit `direction` for the whole adjustment log; 'LOSS' or 'FOUND' narrows it to one side. */
    getInventoryShrinkage: (params?: BranchListParams & { direction?: 'LOSS' | 'FOUND' }) => {
        const endpoint = withCreatedRange('/inventory-shrinkage', params);
        if (!params?.direction) return fetchWithAuth(endpoint);
        return fetchWithAuth(`${endpoint}${endpoint.includes('?') ? '&' : '?'}direction=${params.direction}`);
    },
    getInventoryShrinkageRecord: (id: string) => fetchWithAuth(`/inventory-shrinkage/${id}`),
    createInventoryShrinkage: (data: any) => fetchWithAuth('/inventory-shrinkage', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    /**
     * Correct a posted entry. Direction and warehouse are fixed by the stored
     * row, so only reason, note and lines are sent.
     */
    updateInventoryShrinkage: (id: string, data: any) => fetchWithAuth(`/inventory-shrinkage/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    /** Puts the stock and the voucher back, then removes the entry. */
    deleteInventoryShrinkage: (id: string) => fetchWithAuth(`/inventory-shrinkage/${id}`, {
        method: 'DELETE',
    }),
    getStockTakes: (params?: BranchListParams) => fetchAllPages(withCreatedRange('/stock-takes', params)),
    getStockTake: (id: string) => fetchWithAuth(`/stock-takes/${id}`),
    createStockTake: (data: any) => fetchWithAuth('/stock-takes', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateStockTakeCounts: (id: string, data: any) => fetchWithAuth(`/stock-takes/${id}/counts`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateStockTakeStatus: (id: string, data: any) => fetchWithAuth(`/stock-takes/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    postStockTake: (id: string) => fetchWithAuth(`/stock-takes/${id}/post`, {
        method: 'POST',
    }),
    getReorderSuggestions: (params?: { storeId?: string; warehouseId?: string; groupId?: string; subgroupId?: string }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.warehouseId) query.set('warehouseId', params.warehouseId);
        if (params?.groupId) query.set('groupId', params.groupId);
        if (params?.subgroupId) query.set('subgroupId', params.subgroupId);
        return fetchWithAuth(`/inventory-reports/reorder-suggestions${query.toString() ? `?${query.toString()}` : ''}`);
    },
    /**
     * What every stock product costs, with tenant-wide counts of the ones that
     * have no cost on file. Not a bare paginated list — the page and its
     * totals sit under `pagination`, next to `summary` and `costingMethod`.
     */
    getProductCosts: (params?: { search?: string; groupId?: string; status?: 'ALL' | 'UNCOSTED' | 'COSTED'; inStockOnly?: boolean; page?: number; limit?: number }) => {
        const query = new URLSearchParams();
        if (params?.search) query.set('search', params.search);
        if (params?.groupId) query.set('groupId', params.groupId);
        if (params?.status) query.set('status', params.status);
        if (params?.inStockOnly) query.set('inStockOnly', 'true');
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        return fetchWithAuth(`/product-costs${query.toString() ? `?${query.toString()}` : ''}`);
    },
    /** Every cost set by hand, newest first. */
    getProductCostAdjustments: (params?: { productId?: string; page?: number; limit?: number }) => {
        const query = new URLSearchParams();
        if (params?.productId) query.set('productId', params.productId);
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        return fetchPaginated(`/product-costs/adjustments${query.toString() ? `?${query.toString()}` : ''}`);
    },
    /**
     * Set one or more product costs, all-or-nothing. `reason` applies to the
     * products that already have a cost on file; the rest are opening costs.
     */
    createProductCostAdjustments: (body: {
        items: { productId: string; unitCost: number }[];
        reason?: 'CORRECTION' | 'WRITE_DOWN';
        note?: string;
    }) => fetchWithAuth('/product-costs/adjustments', { method: 'POST', body: JSON.stringify(body) }),
    getStockOnHand: (params?: { storeId?: string; warehouseId?: string; groupId?: string; subgroupId?: string; brandId?: string; includeZeroStock?: boolean }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.warehouseId) query.set('warehouseId', params.warehouseId);
        if (params?.groupId) query.set('groupId', params.groupId);
        if (params?.subgroupId) query.set('subgroupId', params.subgroupId);
        if (params?.brandId) query.set('brandId', params.brandId);
        if (params?.includeZeroStock) query.set('includeZeroStock', 'true');
        return fetchWithAuth(`/inventory-reports/stock-on-hand${query.toString() ? `?${query.toString()}` : ''}`);
    },
    /**
     * The stock card for one product: movements in and out of a warehouse in
     * date order, with the quantity it opened on and a running balance.
     * `productId` is required — a running balance over two products is a sum of
     * unlike things.
     */
    getProductTransactionHistory: (params: {
        productId: string;
        warehouseId?: string;
        storeId?: string;
        from?: string;
        to?: string;
        page?: number;
        limit?: number;
    }) => {
        const query = new URLSearchParams();
        query.set('productId', params.productId);
        if (params.warehouseId) query.set('warehouseId', params.warehouseId);
        if (params.storeId) query.set('storeId', params.storeId);
        if (params.from) query.set('from', params.from);
        if (params.to) query.set('to', params.to);
        if (params.page) query.set('page', String(params.page));
        if (params.limit) query.set('limit', String(params.limit));
        return fetchWithAuth(`/inventory-reports/product-transaction-history?${query.toString()}`);
    },
    getInventoryValuation: (params?: { storeId?: string; warehouseId?: string; groupId?: string; subgroupId?: string }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.warehouseId) query.set('warehouseId', params.warehouseId);
        if (params?.groupId) query.set('groupId', params.groupId);
        if (params?.subgroupId) query.set('subgroupId', params.subgroupId);
        return fetchWithAuth(`/inventory-reports/valuation${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getDailyReport: (params?: { date?: string; storeId?: string; locale?: string }): Promise<DailyReport> => {
        const query = new URLSearchParams();
        if (params?.date) query.set('date', params.date);
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.locale) query.set('locale', params.locale);
        return fetchWithAuth(`/daily-report${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getSalesSummary: (params?: { storeId?: string; from?: string; to?: string }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        return fetchWithAuth(`/sales-reports/summary${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getSalesByProduct: (params?: { storeId?: string; groupId?: string; subgroupId?: string; from?: string; to?: string }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.groupId) query.set('groupId', params.groupId);
        if (params?.subgroupId) query.set('subgroupId', params.subgroupId);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        return fetchWithAuth(`/sales-reports/by-product${query.toString() ? `?${query.toString()}` : ''}`);
    },
    /** Every completed sale line matching the filters, a page at a time, with period totals. */
    getSalesLineItems: (params: SalesLineItemParams = {}): Promise<SalesLineItemsReport> =>
        fetchWithAuth(`/sales-reports/line-items?${lineItemQuery(params)}`),
    getSalesByCategory: (params?: { storeId?: string; from?: string; to?: string }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        return fetchWithAuth(`/sales-reports/by-category${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getSalesTrend: (params: {
        from: string;
        to: string;
        storeId?: string;
        granularity?: 'day' | 'week' | 'month';
        compareTo?: 'previous_period' | 'previous_year';
    }) => {
        const query = buildReportQuery(params);
        return fetchWithAuth(`/sales-reports/trend?${query}`);
    },
    getSalesBreakdown: (params: {
        from: string;
        to: string;
        groupBy: 'product' | 'category' | 'brand' | 'branch' | 'customer' | 'payment_method' | 'staff' | 'hour_of_day' | 'day_of_week';
        storeId?: string;
        compareTo?: 'previous_period' | 'previous_year';
        limit?: number;
        offset?: number;
    }) => {
        const query = buildReportQuery(params);
        return fetchWithAuth(`/sales-reports/breakdown?${query}`);
    },
    getTopMovers: (params: {
        from: string;
        to: string;
        dimension?: 'product' | 'category' | 'brand' | 'branch' | 'customer';
        storeId?: string;
        compareTo?: 'previous_period' | 'previous_year';
        limit?: number;
    }) => {
        const query = buildReportQuery(params);
        return fetchWithAuth(`/sales-reports/top-movers?${query}`);
    },
    getReturnsAnalysis: (params: { from: string; to: string; storeId?: string }) => {
        const query = buildReportQuery(params);
        return fetchWithAuth(`/sales-reports/returns-analysis?${query}`);
    },
    getCustomerRetention: (params: { from: string; to: string; storeId?: string; lapsedAfterDays?: number }) => {
        const query = buildReportQuery(params);
        return fetchWithAuth(`/sales-reports/customer-retention?${query}`);
    },
    getStockAging: (params?: { storeId?: string; warehouseId?: string; groupId?: string; subgroupId?: string; slowMovingAfterDays?: number }) => {
        const query = buildReportQuery(params ?? {});
        return fetchWithAuth(`/inventory-reports/stock-aging${query ? `?${query}` : ''}`);
    },
    getPurchaseTrend: (params: {
        from: string;
        to: string;
        storeId?: string;
        granularity?: 'day' | 'week' | 'month';
        compareTo?: 'previous_period' | 'previous_year';
    }) => {
        const query = buildReportQuery(params);
        return fetchWithAuth(`/purchase-reports/trend?${query}`);
    },
    getConsolidatedReport: (params?: { from?: string; to?: string }) => {
        const query = new URLSearchParams();
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        return fetchWithAuth(`/sales-reports/consolidated${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getShrinkageSummary: (params?: { storeId?: string; warehouseId?: string; reasonId?: string; productId?: string; groupId?: string; subgroupId?: string; from?: string; to?: string; direction?: 'LOSS' | 'FOUND' }) => {
        const query = new URLSearchParams();
        if (params?.direction) query.set('direction', params.direction);
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.warehouseId) query.set('warehouseId', params.warehouseId);
        if (params?.reasonId) query.set('reasonId', params.reasonId);
        if (params?.productId) query.set('productId', params.productId);
        if (params?.groupId) query.set('groupId', params.groupId);
        if (params?.subgroupId) query.set('subgroupId', params.subgroupId);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        return fetchWithAuth(`/inventory-reports/shrinkage-summary${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getPrintTemplates: () => fetchWithAuth('/print-templates'),
    createPrintTemplate: (data: any) => fetchWithAuth('/print-templates', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updatePrintTemplate: (id: string, data: any) => fetchWithAuth(`/print-templates/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deletePrintTemplate: (id: string) => fetchWithAuth(`/print-templates/${id}`, {
        method: 'DELETE',
    }),
    getPrintTemplateAssignments: () => fetchWithAuth('/print-templates/assignments'),
    upsertPrintTemplateAssignment: (data: { storeId: string; docType: string; templateId: string | null }) =>
        fetchWithAuth('/print-templates/assignments', {
            method: 'PUT',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    uploadFile: (file: File) => {
        const formData = new FormData();
        formData.append('file', file);
        return fetchWithAuth('/assets/upload', {
            method: 'POST',
            body: formData,
        });
    },
    /**
     * Ask the API to sign one browser → Cloudinary upload for `purpose`. The
     * folder is fixed inside the signature; see `lib/uploads/direct-upload.ts`,
     * which is the only caller that should need this.
     */
    getUploadSignature: (purpose: UploadPurpose): Promise<UploadSignature> =>
        fetchWithAuth('/assets/upload-signature', {
            method: 'POST',
            body: JSON.stringify({ purpose }),
            headers: { 'Content-Type': 'application/json' },
        }),
    /**
     * Save an avatar the browser already uploaded to Cloudinary. Same route as
     * `updateProfileAvatar`, with the upload's result in place of the file; the
     * API checks it is in this user's own avatar folder before storing it.
     */
    setProfileAvatarFromUpload: (upload: CloudinaryUpload): Promise<{ avatarUrl?: string }> =>
        fetchWithAuth('/auth/me/avatar', {
            method: 'PATCH',
            body: JSON.stringify(upload),
            headers: { 'Content-Type': 'application/json' },
        }),
    /**
     * Store a cropped lead/contact photo and get back both its URL and
     * Cloudinary's public_id. The record it belongs to may not exist yet, which
     * is why this is not a route on /crm/leads or /crm/contacts.
     */
    uploadCrmPhoto: (body: { imageBase64: string; mimeType?: string; fileName?: string }) =>
        fetchWithAuth('/crm/photos', {
            method: 'POST',
            body: JSON.stringify(body),
            headers: { 'Content-Type': 'application/json' },
        }),
    /**
     * Store a cropped storefront hero image or logo. Returns the CDN URL, which
     * the caller then saves through the storefront settings PATCH.
     */
    uploadStorefrontImage: (body: {
        imageBase64: string;
        kind: 'hero' | 'logo';
        mimeType?: string;
        fileName?: string;
    }): Promise<{ url: string }> =>
        fetchWithAuth('/tenants/storefront-image', {
            method: 'POST',
            body: JSON.stringify(body),
            headers: { 'Content-Type': 'application/json' },
        }),
    createSale: (data: any) => fetchWithAuth('/sales', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    /**
     * Every sale as a flat array. `/sales` is cursor-paginated at 20 per page, so a single
     * request returned 20 rows and the list footer reported "of 20" regardless of how many
     * sales existed; this walks the cursor to the end.
     */
    /**
     * Every sale, flattened. For callers that genuinely need the whole set
     * (dashboard aggregates, the return picker). NOT for tables — the sales
     * list pages against the server via `getSalesList`, because a migrated
     * tenant can have thousands of sales and pulling them all to render 20
     * rows is what made the list appear empty.
     */
    getSales: (params?: { mine?: boolean }) =>
        fetchAllPages(`/sales${params?.mine ? '?mine=true' : ''}`),
    /** One server-paginated page, for `useServerList`. */
    getSalesList: (params: SalesListFilterParams & {
        page?: number;
        limit?: number;
        sortBy?: string;
        sortDir?: 'asc' | 'desc';
    }) => {
        const query = new URLSearchParams();
        if (params.page) query.set('page', String(params.page));
        if (params.limit) query.set('limit', String(params.limit));
        if (params.sortBy) query.set('sortBy', params.sortBy);
        if (params.sortDir) query.set('sortDir', params.sortDir);
        setSalesListFilterParams(query, params);
        return fetchPaginated(`/sales?${query.toString()}`);
    },
    /** The stats strip over the sales list: the same filters, counted and summed. */
    getSalesListSummary: (params: SalesListFilterParams): Promise<SalesListSummary> => {
        const query = new URLSearchParams();
        setSalesListFilterParams(query, params);
        return fetchWithAuth(`/sales/summary?${query.toString()}`);
    },
    /** The most recent few sales — callers that do not need the whole history. */
    getSalesPage: (params?: { page?: number; limit?: number; mine?: boolean }) => {
        const query = new URLSearchParams();
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        if (params?.mine) query.set('mine', 'true');
        const qs = query.toString();
        // fetchPaginated, not fetchWithAuth: the interceptor moves `items` up to
        // `data`, so unwrapping would hand callers a bare array and drop the total.
        return fetchPaginated(`/sales${qs ? `?${qs}` : ''}`);
    },
    /** Every customer as a flat array — for pickers and id→customer maps. */
    /** Employees a customer's (or a sale's) sales rep can be picked from: id and name. */
    getSalesReps: (): Promise<{ id: string; name: string }[]> => fetchWithAuth('/customers/sales-reps'),
    getCustomers: (params?: {
        search?: string;
        createdFrom?: string;
        createdTo?: string;
        /** A branch id or `all`; omitted, every customer the member may see. */
        storeId?: string;
    }) => {
        const query = new URLSearchParams();
        if (params?.search) query.set('search', params.search);
        if (params?.createdFrom) query.set('createdFrom', params.createdFrom);
        if (params?.createdTo) query.set('createdTo', params.createdTo);
        if (params?.storeId) query.set('storeId', params.storeId);
        return fetchAllPages(`/customers${query.toString() ? `?${query.toString()}` : ''}`);
    },
    /**
     * Bounded typeahead lookup — deliberately capped, unlike `getCustomers`.
     * `storeId` narrows it to one branch's customers.
     */
    searchCustomers: (search: string, limit = 8, storeId?: string) =>
        fetchPaginated(
            `/customers?search=${encodeURIComponent(search)}&limit=${limit}${storeId ? `&storeId=${encodeURIComponent(storeId)}` : ''}`,
        ).then((r) => r.items),
    getCustomersPaged: (params?: CustomerListFilterParams & {
        page?: number;
        limit?: number;
        /** One segment; `segments` sends a set. */
        segment?: string;
        /** One type; `customerTypes` sends a set. */
        customerType?: string;
        sortBy?: string;
        sortDir?: string;
        filters?: Record<string, string>;
    }) => {
        const query = new URLSearchParams();
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        if (params) setCustomerListParams(query, params);
        if (params?.segment && !params.segments?.length) query.set('segment', params.segment);
        if (params?.customerType && !params.customerTypes?.length) query.set('customerType', params.customerType);
        if (params?.sortBy) query.set('sortBy', params.sortBy);
        if (params?.sortDir) query.set('sortDir', params.sortDir);
        setColumnFilterParam(query, params?.filters);
        return fetchPaginated(`/customers${query.toString() ? `?${query.toString()}` : ''}`);
    },
    /** The stats strip above the customers list, over the same filters. */
    getCustomersListSummary: (params: CustomerListFilterParams): Promise<CustomerListSummary> => {
        const query = new URLSearchParams();
        setCustomerListParams(query, params);
        return fetchWithAuth(`/customers/summary${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getCustomer: (id: string) => fetchWithAuth(`/customers/${id}`),
    getCustomerPurchaseHistory: (id: string, params?: { page?: number; limit?: number; from?: string; to?: string }) => {
        const query = new URLSearchParams();
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        return fetchWithAuth(`/customers/${id}/history${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getCustomerHistory: (id: string) => fetchWithAuth(`/customers/${id}/history`),
    getCustomerSegmentStats: (storeId?: string) =>
        fetchWithAuth(`/customers/segment-stats${storeId ? `?storeId=${encodeURIComponent(storeId)}` : ''}`),
    runCustomerSegmentation: () => fetchWithAuth('/customers/run-segmentation', { method: 'POST' }),
    evaluateCustomerSegments: () => fetchWithAuth('/customers/segments/evaluate', { method: 'POST' }),
    getCustomerSegmentSettings: () => fetchWithAuth('/customers/segment-settings'),
    updateCustomerSegmentSettings: (data: {
        vip_spend_bdt: number;
        at_risk_days: number;
        new_account_days: number;
    }) => fetchWithAuth('/customers/segment-settings', {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    createCustomer: (data: any) => fetchWithAuth('/customers', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    /** `storeId`: the branch rows without a `branch` column go to; omitted, the header branch. */
    importCustomers: (rows: Record<string, unknown>[], mode: 'skip' | 'upsert', storeId?: string) =>
        fetchWithAuth('/customers/import', {
            method: 'POST',
            body: JSON.stringify({ rows, mode, ...(storeId ? { storeId } : {}) }),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateCustomer: (id: string, data: any) => fetchWithAuth(`/customers/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getCustomerAnalytics: (id: string) => fetchWithAuth(`/customers/${id}/analytics`),
    getCustomerCreditLedger: (id: string, params?: { page?: number; limit?: number; from?: string; to?: string }) => {
        const query = new URLSearchParams();
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        return fetchWithAuth(`/customers/${id}/credit${query.toString() ? `?${query.toString()}` : ''}`).then(
            (r: { transactions?: unknown[]; items?: unknown[] } | unknown[]) => {
                if (Array.isArray(r)) {
                    return { transactions: r, opening_balance: 0, closing_balance: 0, due_balance: 0 };
                }
                const transactions = r?.transactions ?? r?.items ?? [];
                return { ...r, transactions: Array.isArray(transactions) ? transactions : [] };
            },
        );
    },
    // The GL-derived customer ledger (AR voucher lines tagged to the customer).
    // Same shape as getCustomerCreditLedger, so the ledger page can read either.
    getCustomerGlLedger: (id: string, params?: { from?: string; to?: string }) => {
        const query = new URLSearchParams();
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        return fetchWithAuth(`/customers/${id}/gl-ledger${query.toString() ? `?${query.toString()}` : ''}`).then(
            (r: { transactions?: unknown[]; customer?: { id: string; name: string; phone: string } } | unknown[]) => {
                if (Array.isArray(r)) return { transactions: r, opening_balance: 0, closing_balance: 0, due_balance: 0 };
                const transactions = r?.transactions ?? [];
                return { ...r, transactions: Array.isArray(transactions) ? transactions : [] };
            },
        );
    },
    recordCreditPayment: (id: string, data: { amount: number; discount?: number; direction?: 'receive' | 'pay'; notes?: string; date?: string; paymentNumber?: string; paymentMethodId?: string }) => fetchWithAuth(`/customers/${id}/credit/payment`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getCustomerCreditPayments: (params?: {
        from?: string;
        to?: string;
        customerId?: string;
        search?: string;
        /** The page's branch filter: a branch id or `all`. */
        storeId?: string;
    }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        if (params?.customerId) query.set('customerId', params.customerId);
        if (params?.search) query.set('search', params.search);
        return fetchAllPages(`/customers/credit/payments${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getCustomerCreditPayment: (paymentId: string) => fetchWithAuth(`/customers/credit/payments/${paymentId}`),
    /** The serial a new payment would get; a preview, not a reservation. */
    getNextCustomerPaymentNumber: (direction: 'receive' | 'pay'): Promise<{ payment_number: string }> =>
        fetchWithAuth(`/customers/credit/payments/next-number?direction=${direction}`),
    updateCustomerCreditPayment: (paymentId: string, data: { amount?: number; discount?: number; direction?: 'receive' | 'pay'; notes?: string; date?: string; paymentNumber?: string; paymentMethodId?: string }) =>
        fetchWithAuth(`/customers/credit/payments/${paymentId}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteCustomerCreditPayment: (paymentId: string) =>
        fetchWithAuth(`/customers/credit/payments/${paymentId}`, { method: 'DELETE' }),
    writeOffCustomerDebt: (
        id: string,
        data: {
            amount: number;
            reason: string;
            notes: string;
            date?: string;
            disableCredit?: boolean;
        },
    ) => fetchWithAuth(`/customers/${id}/credit/write-off`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getCustomerWriteOffs: (params?: {
        customerId?: string;
        reason?: string;
        from?: string;
        to?: string;
    }) => {
        const query = new URLSearchParams();
        if (params?.customerId) query.set('customerId', params.customerId);
        if (params?.reason) query.set('reason', params.reason);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        return fetchAllPages(`/customers/credit/write-offs${query.toString() ? `?${query.toString()}` : ''}`);
    },
    reverseCustomerWriteOff: (writeOffId: string) =>
        fetchWithAuth(`/customers/credit/write-offs/${writeOffId}/reverse`, { method: 'POST' }),
    /** `asOf` is a `YYYY-MM-DD` to age the ledger as it stood that day; omitted, today. */
    getDueAgingReport: (params?: { storeId?: string; asOf?: string }): Promise<CustomerDueAging> => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.asOf) query.set('asOf', params.asOf);
        return fetchWithAuth(`/customers/reports/due-aging${query.toString() ? `?${query.toString()}` : ''}`);
    },
    /** Every customer of the branch (`storeId`, or `all`) with their current due. */
    getCustomerDuesSummary: (params?: { storeId?: string }): Promise<CustomerDuesSummary> => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        return fetchWithAuth(`/customers/reports/dues-summary${query.toString() ? `?${query.toString()}` : ''}`);
    },
    // CRM Interactions
    getCrmInteractions: (params?: { customerId?: string; page?: number; limit?: number }) => {
        const query = new URLSearchParams();
        if (params?.customerId) query.set('customerId', params.customerId);
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        return fetchWithAuth(`/crm/interactions${query.toString() ? `?${query.toString()}` : ''}`);
    },
    createCrmInteraction: (data: any) => fetchWithAuth('/crm/interactions', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteCrmInteraction: (id: string) => fetchWithAuth(`/crm/interactions/${id}`, { method: 'DELETE' }),
    // CRM Leads
    /** `mine` narrows to the caller's own leads; the server resolves the id. */
    getLeads: (params?: { status?: string; statusId?: string; source?: string; category?: string; priority?: string; assignedTo?: string; mine?: boolean; emailPresence?: string; staleDays?: number; myActionsToday?: boolean; search?: string; page?: number; limit?: number; sortBy?: string; sortDir?: string; createdFrom?: string; createdTo?: string; filters?: Record<string, string> }) => {
        const query = new URLSearchParams();
        if (params?.status) query.set('status', params.status);
        if (params?.statusId) query.set('statusId', params.statusId);
        if (params?.source) query.set('source', params.source);
        if (params?.category) query.set('category', params.category);
        if (params?.priority) query.set('priority', params.priority);
        if (params?.assignedTo) query.set('assignedTo', params.assignedTo);
        if (params?.mine) query.set('mine', 'true');
        if (params?.emailPresence) query.set('emailPresence', params.emailPresence);
        if (params?.staleDays) query.set('staleDays', String(params.staleDays));
        if (params?.myActionsToday) query.set('myActionsToday', 'true');
        if (params?.search) query.set('search', params.search);
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        if (params?.sortBy) query.set('sortBy', params.sortBy);
        if (params?.sortDir) query.set('sortDir', params.sortDir);
        if (params?.createdFrom) query.set('createdFrom', params.createdFrom);
        if (params?.createdTo) query.set('createdTo', params.createdTo);
        setColumnFilterParam(query, params?.filters);
        return fetchPaginated(`/crm/leads${query.toString() ? `?${query.toString()}` : ''}`);
    },
    // Every CRM person-picker reads this, not `getTeamMembers`: that one is the Team
    // admin list and needs MANAGE_USERS, so for anyone else the pickers came up empty.
    getCrmAssignees: () => fetchWithAuth('/crm/leads/assignees'),
    getLead: (id: string) => fetchWithAuth(`/crm/leads/${id}`),
    getLeadsSummary: () => fetchWithAuth('/crm/leads/summary'),
    createLead: (data: any) => fetchWithAuth('/crm/leads', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateLead: (id: string, data: any) => fetchWithAuth(`/crm/leads/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    convertLead: (id: string) => fetchWithAuth(`/crm/leads/${id}/convert`, { method: 'POST' }),
    deleteLead: (id: string) => fetchWithAuth(`/crm/leads/${id}`, { method: 'DELETE' }),
    bulkLeadAction: (ids: string[], action: 'delete' | 'status' | 'assign', value?: string) =>
        fetchWithAuth('/crm/leads/bulk-actions', {
            method: 'POST',
            body: JSON.stringify({ ids, action, ...(value !== undefined ? { value } : {}) }),
            headers: { 'Content-Type': 'application/json' },
        }),
    bulkUpdateLeads: (ids: string[], changes: BulkLeadChanges): Promise<BulkLeadOutcome> =>
        fetchWithAuth('/crm/leads/bulk-actions', {
            method: 'POST',
            body: JSON.stringify({ ids, action: 'update', changes }),
            headers: { 'Content-Type': 'application/json' },
        }),
    importLeads: (rows: Record<string, unknown>[], mode: 'skip' | 'upsert') =>
        fetchWithAuth('/crm/leads/import', {
            method: 'POST',
            body: JSON.stringify({ rows, mode }),
            headers: { 'Content-Type': 'application/json' },
        }),
    searchLeadGeneration: (data: {
        niche?: string;
        location?: string;
        companySize?: string;
        keywords?: string;
        limit?: number;
    }) =>
        fetchWithAuth('/crm/lead-generation/search', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    importLeadGeneration: (candidates: Array<Record<string, unknown>>) =>
        fetchWithAuth('/crm/lead-generation/import', {
            method: 'POST',
            body: JSON.stringify({ candidates }),
            headers: { 'Content-Type': 'application/json' },
        }),
    // CRM Contacts
    /** `mine` narrows to the caller's own contacts; the server resolves the id. */
    getContacts: (params?: { search?: string; company?: string; assignedTo?: string; mine?: boolean; captureSource?: string; page?: number; limit?: number; sortBy?: string; sortDir?: string; createdFrom?: string; createdTo?: string; filters?: Record<string, string> }) => {
        const query = new URLSearchParams();
        if (params?.search) query.set('search', params.search);
        if (params?.company) query.set('company', params.company);
        if (params?.assignedTo) query.set('assignedTo', params.assignedTo);
        if (params?.mine) query.set('mine', 'true');
        if (params?.captureSource) query.set('captureSource', params.captureSource);
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        if (params?.sortBy) query.set('sortBy', params.sortBy);
        if (params?.sortDir) query.set('sortDir', params.sortDir);
        if (params?.createdFrom) query.set('createdFrom', params.createdFrom);
        if (params?.createdTo) query.set('createdTo', params.createdTo);
        setColumnFilterParam(query, params?.filters);
        return fetchPaginated(`/crm/contacts${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getContact: (id: string) => fetchWithAuth(`/crm/contacts/${id}`),
    createContact: (data: any) => fetchWithAuth('/crm/contacts', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateContact: (id: string, data: any) => fetchWithAuth(`/crm/contacts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteContact: (id: string) => fetchWithAuth(`/crm/contacts/${id}`, { method: 'DELETE' }),
    bulkContactAction: (ids: string[], action: 'delete' | 'assign', value?: string) =>
        fetchWithAuth('/crm/contacts/bulk-actions', {
            method: 'POST',
            body: JSON.stringify({ ids, action, ...(value !== undefined ? { value } : {}) }),
            headers: { 'Content-Type': 'application/json' },
        }),
    importContacts: (rows: Record<string, unknown>[], mode: 'skip' | 'upsert') =>
        fetchWithAuth('/crm/contacts/import', {
            method: 'POST',
            body: JSON.stringify({ rows, mode }),
            headers: { 'Content-Type': 'application/json' },
        }),
    /** Reads a business-card photo and returns the fields on it — nothing is saved. */
    scanBusinessCard: (imageBase64: string, mimeType?: string) =>
        fetchWithAuth('/crm/contacts/scan-card', {
            method: 'POST',
            body: JSON.stringify({ imageBase64, ...(mimeType ? { mimeType } : {}) }),
            headers: { 'Content-Type': 'application/json' },
        }),
    getContactAttachments: (id: string) => fetchWithAuth(`/crm/contacts/${id}/attachments`),
    /** Sent only after the contact exists, so an abandoned scan stores nothing. */
    addContactAttachment: (
        id: string,
        payload: { imageBase64: string; mimeType?: string; fileName?: string },
    ) =>
        fetchWithAuth(`/crm/contacts/${id}/attachments`, {
            method: 'POST',
            body: JSON.stringify(payload),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteContactAttachment: (id: string, attachmentId: string) =>
        fetchWithAuth(`/crm/contacts/${id}/attachments/${attachmentId}`, { method: 'DELETE' }),
    // CRM lookup lists (tenant-managed lead sources / categories / conversation channels)
    getLeadTaxonomy: (kind: CrmListKind, includeInactive = false) =>
        fetchWithAuth(`/crm/lead-taxonomy/${kind}${includeInactive ? '?includeInactive=true' : ''}`),
    getLeadTaxonomyUsage: (kind: CrmListKind) =>
        fetchWithAuth(`/crm/lead-taxonomy/${kind}/usage`),
    createLeadTaxonomy: (
        kind: CrmListKind,
        data: { name: string; score_weight?: number; icon?: string; sort_order?: number },
    ) => fetchWithAuth(`/crm/lead-taxonomy/${kind}`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateLeadTaxonomy: (
        kind: CrmListKind,
        id: string,
        data: { name?: string; score_weight?: number; icon?: string; sort_order?: number; is_active?: boolean },
    ) => fetchWithAuth(`/crm/lead-taxonomy/${kind}/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteLeadTaxonomy: (kind: CrmListKind, id: string, reassignTo?: string) =>
        fetchWithAuth(
            `/crm/lead-taxonomy/${kind}/${id}${reassignTo ? `?reassignTo=${encodeURIComponent(reassignTo)}` : ''}`,
            { method: 'DELETE' },
        ),
    // CRM message templates (canned messages offered in Log activity / Schedule)
    getCrmMessageTemplates: (params?: {
        usage?: 'LOG' | 'SCHEDULE';
        channelId?: string;
        includeInactive?: boolean;
    }) => {
        const query = new URLSearchParams();
        if (params?.usage) query.set('usage', params.usage);
        if (params?.channelId) query.set('channelId', params.channelId);
        if (params?.includeInactive) query.set('includeInactive', 'true');
        const qs = query.toString();
        return fetchWithAuth(`/crm/message-templates${qs ? `?${qs}` : ''}`);
    },
    createCrmMessageTemplate: (data: CrmMessageTemplatePayload) =>
        fetchWithAuth('/crm/message-templates', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateCrmMessageTemplate: (
        id: string,
        data: Partial<CrmMessageTemplatePayload> & { is_active?: boolean },
    ) => fetchWithAuth(`/crm/message-templates/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteCrmMessageTemplate: (id: string) =>
        fetchWithAuth(`/crm/message-templates/${id}`, { method: 'DELETE' }),
    // Custom Fields
    getCustomFields: (entity: string) =>
        fetchWithAuth(`/custom-fields?entity=${encodeURIComponent(entity)}`),
    saveCustomFields: (entity: string, fields: { key?: string; label: string; order?: number }[]) =>
        fetchWithAuth(`/custom-fields?entity=${encodeURIComponent(entity)}`, {
            method: 'PUT',
            body: JSON.stringify({ fields }),
        }),
    // CRM Lead Conversations
    // Every key here must be declared on QueryLeadConversationsDto: the API runs
    // ValidationPipe with `forbidNonWhitelisted`, so an undeclared param is a 400.
    getLeadConversations: (params?: LeadConversationFilters & { page?: number; limit?: number }) =>
        // fetchPaginated, not fetchWithAuth — the latter unwraps `.data` and drops `meta`,
        // which loses `total` and leaves DataTable's server-mode footer at zero rows.
        fetchPaginated(`/crm/lead-conversations${leadConversationQuery(params)}`),
    getLeadConversationSummary: (params?: LeadConversationFilters) =>
        fetchWithAuth(`/crm/lead-conversations/summary${leadConversationQuery(params)}`),
    createLeadConversation: (data: any) => fetchWithAuth('/crm/lead-conversations', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteLeadConversation: (id: string) => fetchWithAuth(`/crm/lead-conversations/${id}`, { method: 'DELETE' }),
    // CRM Follow-ups (named to leave "Task" for the Project Management module)
    // CRM activities — the merged table. `/crm/follow-ups` and
    // `/crm/lead-conversations` below are the legacy pair it replaces; they stay
    // until R3 drops them, but nothing in the UI calls them any more.
    getCrmActivities: (params?: CrmActivityFilters & { page?: number; limit?: number }) =>
        fetchPaginated(`/crm/activities${crmActivityQuery(params)}`),
    getAllCrmActivities: (params?: CrmActivityFilters) =>
        fetchAllPages(`/crm/activities${crmActivityQuery(params)}`),
    /** Takes `mine` so the tiles cannot disagree with the list beneath them. */
    getCrmActivitySummary: (params?: { mine?: boolean }) =>
        fetchWithAuth(`/crm/activities/summary${params?.mine ? '?mine=true' : ''}`),
    /** Overdue LinkedIn follow-up drafts, with grade (cf_4) and History. */
    getApprovalsInbox: () => fetchWithAuth('/crm/activities/approvals-inbox'),
    createCrmActivity: (data: any) => fetchWithAuth('/crm/activities', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateCrmActivity: (id: string, data: any) => fetchWithAuth(`/crm/activities/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    /** Marks done, records what happened, and optionally schedules the next one. */
    completeCrmActivity: (id: string, data: any) =>
        fetchWithAuth(`/crm/activities/${id}/complete`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    /** The reviewer's switch on a planned activity. */
    setCrmActivityApproval: (id: string, approved: boolean) =>
        fetchWithAuth(`/crm/activities/${id}/approval`, {
            method: 'PATCH',
            body: JSON.stringify({ approved }),
            headers: { 'Content-Type': 'application/json' },
        }),
    cancelCrmActivity: (id: string) =>
        fetchWithAuth(`/crm/activities/${id}/cancel`, { method: 'POST' }),
    deleteCrmActivity: (id: string) => fetchWithAuth(`/crm/activities/${id}`, { method: 'DELETE' }),

    getCrmFollowUps: (params?: {
        customerId?: string;
        leadId?: string;
        target?: 'customer' | 'lead';
        status?: string;
        dueToday?: boolean;
    }) => {
        const query = new URLSearchParams();
        if (params?.customerId) query.set('customerId', params.customerId);
        if (params?.leadId) query.set('leadId', params.leadId);
        if (params?.target) query.set('target', params.target);
        if (params?.status) query.set('status', params.status);
        if (params?.dueToday) query.set('dueToday', 'true');
        return fetchAllPages(`/crm/follow-ups${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getCrmFollowUpSummary: () => fetchWithAuth('/crm/follow-ups/summary'),
    createCrmFollowUp: (data: any) => fetchWithAuth('/crm/follow-ups', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateCrmFollowUp: (id: string, data: any) => fetchWithAuth(`/crm/follow-ups/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteCrmFollowUp: (id: string) => fetchWithAuth(`/crm/follow-ups/${id}`, { method: 'DELETE' }),
    // CRM dashboard — one aggregate per paint. The per-page summary endpoints
    // (`/crm/leads/summary` and friends) still serve their own list screens.
    getCrmDashboardOverview: dashboardWindowFetcher('/crm/dashboard/overview'),
    getCrmDashboardTrends: dashboardWindowFetcher('/crm/dashboard/trends'),
    // Its own window rather than the range switcher's: a calendar of "today" is
    // one square, so the heatmap always asks for its own trailing weeks.
    getCrmDashboardActivityHeatmap: dashboardWindowFetcher('/crm/dashboard/activity-heatmap'),
    getCrmLeadSourceReport: dashboardWindowFetcher<LeadSourceReport>('/crm/reports/lead-sources'),
    getCrmScorecard: dashboardWindowFetcher<ScorecardReport>('/crm/reports/scorecard'),
    // No window: aging is a snapshot of the open pipeline, so it sends only `mine`.
    getCrmLeadAging: (p?: { mine?: boolean }): Promise<LeadAgingReport> => {
        const query = p?.mine ? '?mine=true' : '';
        return fetchWithAuth(`/crm/reports/lead-aging${query}`);
    },
    getCrmFollowUpCompliance: dashboardWindowFetcher<FollowUpComplianceReport>('/crm/reports/follow-up-compliance'),
    getCrmActivitySummaryReport: dashboardWindowFetcher<CrmActivitySummaryReport>('/crm/reports/activity-summary'),
    getCrmCampaignPerformance: dashboardWindowFetcher<CampaignPerformanceReport>('/crm/reports/campaigns'),
    getCrmLeadFunnel: dashboardWindowFetcher<LeadFunnelReport>('/crm/reports/lead-funnel'),
    getCrmLeadMovement: (p?: {
        from?: string; to?: string; mine?: boolean; statusIds?: readonly string[];
    }): Promise<LeadMovementReport> => {
        const query = new URLSearchParams();
        if (p?.from) query.set('from', p.from);
        if (p?.to) query.set('to', p.to);
        if (p?.mine) query.set('mine', 'true');
        if (p?.statusIds?.length) query.set('statusIds', p.statusIds.join(','));
        return fetchWithAuth(`/crm/reports/lead-movement${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getCrmLostLeads: dashboardWindowFetcher<LostLeadsReport>('/crm/reports/lost-leads'),
    // Snapshots: no window, so they are not on the shared window fetcher.
    getCrmBirthdays: (p?: { days?: number }): Promise<BirthdaysReport> => {
        const query = p?.days ? `?days=${p.days}` : '';
        return fetchWithAuth(`/crm/reports/birthdays${query}`);
    },
    getCrmContactCoverage: (): Promise<ContactCoverageReport> => fetchWithAuth('/crm/reports/contact-coverage'),
    getCrmRfm: (): Promise<RfmReport> => fetchWithAuth('/crm/reports/rfm'),
    getColdCustomers: (p: { storeId?: string; factor?: number; minGapDays?: number }): Promise<ColdCustomersReport> => {
        const query = buildReportQuery(p);
        return fetchWithAuth(`/sales-reports/cold-customers${query ? `?${query}` : ''}`);
    },
    // Module Overview dashboards — same contract, one per module.
    getInventoryDashboardOverview: dashboardWindowFetcher('/inventory/dashboard/overview'),
    getInventoryDashboardTrends: dashboardWindowFetcher('/inventory/dashboard/trends'),
    getPurchaseDashboardOverview: dashboardWindowFetcher('/purchases/dashboard/overview'),
    getPurchaseDashboardTrends: dashboardWindowFetcher('/purchases/dashboard/trends'),
    getSalesDashboardOverview: dashboardWindowFetcher('/sales/dashboard/overview'),
    getSalesDashboardTrends: dashboardWindowFetcher('/sales/dashboard/trends'),
    getHrDashboardOverview: dashboardWindowFetcher('/hr/dashboard/overview'),
    getHrDashboardTrends: dashboardWindowFetcher('/hr/dashboard/trends'),
    getAdminDashboardOverview: dashboardWindowFetcher('/admin/dashboard/overview'),
    getAdminDashboardTrends: dashboardWindowFetcher('/admin/dashboard/trends'),
    // CEO KPI scorecard: a shop's own (`/kpis`, branch-aware) and the platform's.
    getKpiScorecard: dashboardWindowFetcher<KpiScorecard>('/kpis'),
    getPlatformKpiScorecard: dashboardWindowFetcher<KpiScorecard>('/admin/kpis'),
    // The owner's "would you recommend ERP71" question (platform NPS).
    getOwnerNpsPrompt: (): Promise<{ ask: boolean }> => fetchWithAuth('/nps/platform/prompt'),
    submitOwnerNps: (body: { score?: number; comment?: string; dismissed?: boolean }) => fetchWithAuth('/nps/platform', {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'Content-Type': 'application/json' },
    }),
    // CRM Campaigns
    getCrmCampaigns: (params?: CreatedRangeParams) => fetchAllPages(withCreatedRange('/crm/campaigns', params)),
    getCrmCampaign: (id: string) => fetchWithAuth(`/crm/campaigns/${id}`),
    previewCampaignRecipients: (id: string) => fetchWithAuth(`/crm/campaigns/${id}/preview`),
    createCrmCampaign: (data: any) => fetchWithAuth('/crm/campaigns', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateCrmCampaign: (id: string, data: any) => fetchWithAuth(`/crm/campaigns/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    sendCrmCampaign: (id: string) => fetchWithAuth(`/crm/campaigns/${id}/send`, { method: 'POST' }),
    cancelCrmCampaign: (id: string) => fetchWithAuth(`/crm/campaigns/${id}/cancel`, { method: 'POST' }),
    deleteCrmCampaign: (id: string) => fetchWithAuth(`/crm/campaigns/${id}`, { method: 'DELETE' }),
    // Customer Groups
    getCustomerGroups: () => fetchAllPages('/customer-groups'),
    getCustomerGroup: (id: string) => fetchWithAuth(`/customer-groups/${id}`),
    createCustomerGroup: (data: any) => fetchWithAuth('/customer-groups', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateCustomerGroup: (id: string, data: any) => fetchWithAuth(`/customer-groups/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteCustomerGroup: (id: string) => fetchWithAuth(`/customer-groups/${id}`, {
        method: 'DELETE',
    }),
    importCustomerGroups: (rows: Record<string, unknown>[], mode: 'skip' | 'upsert') =>
        fetchWithAuth('/customer-groups/import', {
            method: 'POST',
            body: JSON.stringify({ rows, mode }),
            headers: { 'Content-Type': 'application/json' },
        }),
    // Price Lists
    getPriceLists: () => fetchAllPages('/price-lists'),
    getPriceList: (id: string) => fetchWithAuth(`/price-lists/${id}`),
    createPriceList: (data: any) => fetchWithAuth('/price-lists', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updatePriceList: (id: string, data: any) => fetchWithAuth(`/price-lists/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deletePriceList: (id: string) => fetchWithAuth(`/price-lists/${id}`, { method: 'DELETE' }),
    importPriceLists: (rows: Record<string, unknown>[], mode: 'skip' | 'upsert') =>
        fetchWithAuth('/price-lists/import', {
            method: 'POST',
            body: JSON.stringify({ rows, mode }),
            headers: { 'Content-Type': 'application/json' },
        }),
    getPriceListItems: (id: string, params?: { page?: number; limit?: number; search?: string }) => {
        const query = new URLSearchParams();
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        if (params?.search) query.set('search', params.search);
        const qs = query.toString();
        return fetchWithAuth(`/price-lists/${id}/items${qs ? `?${qs}` : ''}`);
    },
    updatePriceListItem: (listId: string, productId: string, data: any) => fetchWithAuth(`/price-lists/${listId}/items/${productId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    syncPriceListProducts: (id: string) => fetchWithAuth(`/price-lists/${id}/sync`, { method: 'POST' }),
    // Territories
    getTerritories: () => fetchAllPages('/territories'),
    getTerritory: (id: string) => fetchWithAuth(`/territories/${id}`),
    createTerritory: (data: any) => fetchWithAuth('/territories', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateTerritory: (id: string, data: any) => fetchWithAuth(`/territories/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteTerritory: (id: string) => fetchWithAuth(`/territories/${id}`, {
        method: 'DELETE',
    }),
    importTerritories: (rows: Record<string, unknown>[], mode: 'skip' | 'upsert') =>
        fetchWithAuth('/territories/import', {
            method: 'POST',
            body: JSON.stringify({ rows, mode }),
            headers: { 'Content-Type': 'application/json' },
        }),
    // Accounting
    getAccountingOverview: () => fetchWithAuth('/accounting'),
    getAccountGroups: () => fetchWithAuth('/accounting/account-groups'),
    createAccountGroup: (data: any) => fetchWithAuth('/accounting/account-groups', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateAccountGroup: (id: string, data: { name: string }) => fetchWithAuth(`/accounting/account-groups/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteAccountGroup: (id: string) => fetchWithAuth(`/accounting/account-groups/${id}`, { method: 'DELETE' }),
    getNextAccountGroupCode: (type: string) =>
        fetchWithAuth(`/accounting/account-groups/next-code?type=${encodeURIComponent(type)}`),
    getAccountSubgroups: (params?: { groupId?: string }) => {
        const query = new URLSearchParams();
        if (params?.groupId) query.set('groupId', params.groupId);
        return fetchWithAuth(`/accounting/account-subgroups${query.toString() ? `?${query.toString()}` : ''}`);
    },
    createAccountSubgroup: (data: any) => fetchWithAuth('/accounting/account-subgroups', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateAccountSubgroup: (id: string, data: { name: string }) => fetchWithAuth(`/accounting/account-subgroups/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteAccountSubgroup: (id: string) => fetchWithAuth(`/accounting/account-subgroups/${id}`, { method: 'DELETE' }),
    getNextAccountSubgroupCode: (groupId: string) =>
        fetchWithAuth(`/accounting/account-subgroups/next-code?groupId=${encodeURIComponent(groupId)}`),
    getAccounts: (params?: { search?: string; groupId?: string; type?: string; category?: string; storeId?: string }) => {
        const query = new URLSearchParams();
        if (params?.search) query.set('search', params.search);
        if (params?.groupId) query.set('groupId', params.groupId);
        if (params?.type) query.set('type', params.type);
        if (params?.category) query.set('category', params.category);
        if (params?.storeId) query.set('storeId', params.storeId);
        return fetchWithAuth(`/accounting/accounts${query.toString() ? `?${query.toString()}` : ''}`);
    },
    createAccount: (data: any) => fetchWithAuth('/accounting/accounts', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateAccount: (id: string, data: any) => fetchWithAuth(`/accounting/accounts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteAccount: (id: string) => fetchWithAuth(`/accounting/accounts/${id}`, { method: 'DELETE' }),
    getNextAccountCode: (groupId: string, subgroupId?: string) => {
        const query = new URLSearchParams({ groupId });
        if (subgroupId) query.set('subgroupId', subgroupId);
        return fetchWithAuth(`/accounting/accounts/next-code?${query.toString()}`);
    },
    getVoucherNumberPreview: (voucherType: string) => fetchWithAuth(`/accounting/vouchers/next-number?voucherType=${encodeURIComponent(voucherType)}`),
    getVouchers: (params?: VoucherListFilterParams & VoucherListPageParams) => {
        const query = new URLSearchParams();
        setVoucherListParams(query, params ?? {});
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        if (params?.sortBy) query.set('sortBy', params.sortBy);
        if (params?.sortDir) query.set('sortDir', params.sortDir);
        return fetchWithAuth(`/accounting/vouchers${query.toString() ? `?${query.toString()}` : ''}`);
    },
    /** The stats strip above the voucher list — the list's own filters, every matching voucher counted. */
    getVouchersSummary: (params: VoucherListFilterParams = {}): Promise<VoucherListSummary> => {
        const query = new URLSearchParams();
        setVoucherListParams(query, params);
        return fetchWithAuth(`/accounting/vouchers/summary${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getVoucher: (id: string) => fetchWithAuth(`/accounting/vouchers/${id}`),
    getLedger: (accountId: string, params?: { from?: string; to?: string; storeId?: string } & ApprovedOnlyParams) => {
        const query = new URLSearchParams();
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        if (params?.storeId) query.set('storeId', params.storeId);
        appendApprovedOnly(query, params);
        return fetchWithAuth(`/accounting/reports/ledger/${accountId}${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getFinancialKpis: (params?: { from?: string; to?: string; storeId?: string } & ApprovedOnlyParams) => {
        const query = new URLSearchParams();
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        if (params?.storeId) query.set('storeId', params.storeId);
        appendApprovedOnly(query, params);
        return fetchWithAuth(`/accounting/dashboard/kpis${query.toString() ? `?${query.toString()}` : ''}`);
    },
    // One request for the whole accounting dashboard. The equivalent report
    // endpoints each rescan the tenant's voucher details, so this exists to keep
    // the page to a single pass over them.
    getAccountingDashboardOverview: (params?: { from?: string; to?: string; storeId?: string } & ApprovedOnlyParams) => {
        const query = new URLSearchParams();
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        if (params?.storeId) query.set('storeId', params.storeId);
        appendApprovedOnly(query, params);
        return fetchWithAuth(`/accounting/dashboard/overview${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getFinancialTrends: (params?: { from?: string; to?: string; storeId?: string } & ApprovedOnlyParams) => {
        const query = new URLSearchParams();
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        if (params?.storeId) query.set('storeId', params.storeId);
        appendApprovedOnly(query, params);
        return fetchWithAuth(`/accounting/dashboard/trends${query.toString() ? `?${query.toString()}` : ''}`);
    },
    createVoucher: (data: any) => fetchWithAuth('/accounting/vouchers', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateVoucher: (id: string, data: any) => fetchWithAuth(`/accounting/vouchers/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteVoucher: (id: string) => fetchWithAuth(`/accounting/vouchers/${id}`, {
        method: 'DELETE',
    }),
    approveVoucher: (id: string) => fetchWithAuth(`/accounting/vouchers/${id}/approve`, {
        method: 'POST',
    }),
    rejectVoucher: (id: string, reason?: string) => fetchWithAuth(`/accounting/vouchers/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
        headers: { 'Content-Type': 'application/json' },
    }),
    bulkApproveVouchers: (ids: string[]) => fetchWithAuth('/accounting/vouchers/bulk-approve', {
        method: 'POST',
        body: JSON.stringify({ ids }),
        headers: { 'Content-Type': 'application/json' },
    }),
    bulkRejectVouchers: (ids: string[], reason?: string) => fetchWithAuth('/accounting/vouchers/bulk-reject', {
        method: 'POST',
        body: JSON.stringify({ ids, reason }),
        headers: { 'Content-Type': 'application/json' },
    }),
    getPendingVoucherCount: () => fetchWithAuth('/accounting/vouchers/pending-count'),
    getAccountingSettings: () => fetchWithAuth('/accounting/settings/accounting'),
    updateAccountingSettings: (data: {
        requireVoucherApproval?: boolean;
        autoApproveSystemVouchers?: boolean;
        reportsApprovedOnly?: boolean;
    }) => fetchWithAuth('/accounting/settings/accounting', {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getPostingRules: (params?: { eventType?: string; isActive?: boolean }) => {
        const query = new URLSearchParams();
        if (params?.eventType) query.set('eventType', params.eventType);
        if (params?.isActive !== undefined) query.set('isActive', String(params.isActive));
        return fetchWithAuth(`/accounting/settings/posting-rules${query.toString() ? `?${query.toString()}` : ''}`);
    },
    updatePostingRule: (id: string, data: {
        debitAccountId: string;
        creditAccountId: string;
        conditionKey: string;
        conditionValue?: string | null;
        priority: number;
        isActive: boolean;
    }) => fetchWithAuth(`/accounting/settings/posting-rules/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getPostingExceptions: (params?: PostingExceptionFilterParams & { page?: number; limit?: number }) => {
        const query = new URLSearchParams();
        setPostingExceptionParams(query, params ?? {});
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        return fetchWithAuth(`/accounting/reconciliation/posting-exceptions${query.toString() ? `?${query.toString()}` : ''}`);
    },
    /** The stats strip above the posting-exceptions list — the list's own filters, counted per status. */
    getPostingExceptionsSummary: (params: PostingExceptionFilterParams = {}): Promise<PostingExceptionSummary> => {
        const query = new URLSearchParams();
        setPostingExceptionParams(query, params);
        return fetchWithAuth(`/accounting/reconciliation/posting-exceptions/summary${query.toString() ? `?${query.toString()}` : ''}`);
    },
    retryPostingException: (id: string) => fetchWithAuth(`/accounting/reconciliation/posting-exceptions/${id}/retry`, {
        method: 'POST',
    }),
    getProfitLoss: (params?: { from?: string; to?: string } & ReportScopeParams & ReportLevelParams & ApprovedOnlyParams) => {
        const query = new URLSearchParams();
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        appendReportScopeParams(query, params);
        return fetchWithAuth(`/accounting/reports/profit-loss${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getBalanceSheet: (params?: { asOfDate?: string } & ReportScopeParams & ReportLevelParams & ApprovedOnlyParams) => {
        const query = new URLSearchParams();
        if (params?.asOfDate) query.set('asOfDate', params.asOfDate);
        appendReportScopeParams(query, params);
        return fetchWithAuth(`/accounting/reports/balance-sheet${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getCashbook: (params?: { from?: string; to?: string; accountId?: string; storeId?: string } & ApprovedOnlyParams) => {
        const query = new URLSearchParams();
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        if (params?.accountId) query.set('accountId', params.accountId);
        if (params?.storeId) query.set('storeId', params.storeId);
        appendApprovedOnly(query, params);
        return fetchWithAuth(`/accounting/reports/cashbook${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getBankbook: (params?: { from?: string; to?: string; accountId?: string; storeId?: string } & ApprovedOnlyParams) => {
        const query = new URLSearchParams();
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        if (params?.accountId) query.set('accountId', params.accountId);
        if (params?.storeId) query.set('storeId', params.storeId);
        appendApprovedOnly(query, params);
        return fetchWithAuth(`/accounting/reports/bankbook${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getSalesByCustomer: (params?: { storeId?: string; from?: string; to?: string }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        return fetchWithAuth(`/sales-reports/by-customer${query.toString() ? `?${query.toString()}` : ''}`);
    },

    // ── Gross profit ─────────────────────────────────────────────────────────

    getGrossProfitByProduct: (params?: { storeId?: string; groupId?: string; subgroupId?: string; from?: string; to?: string }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.groupId) query.set('groupId', params.groupId);
        if (params?.subgroupId) query.set('subgroupId', params.subgroupId);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        return fetchWithAuth(`/sales-reports/gross-profit/by-product${query.toString() ? `?${query.toString()}` : ''}`);
    },

    getGrossProfitBySalesperson: (params?: { storeId?: string; from?: string; to?: string; groupBy?: 'salesRep' | 'user' | 'counter' }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        if (params?.groupBy) query.set('groupBy', params.groupBy);
        return fetchWithAuth(`/sales-reports/gross-profit/by-salesperson${query.toString() ? `?${query.toString()}` : ''}`);
    },

    getMarginExceptions: (params?: { storeId?: string; from?: string; to?: string; marginFloorPct?: number; limit?: number }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        if (params?.marginFloorPct !== undefined) query.set('marginFloorPct', String(params.marginFloorPct));
        if (params?.limit !== undefined) query.set('limit', String(params.limit));
        return fetchWithAuth(`/sales-reports/gross-profit/exceptions${query.toString() ? `?${query.toString()}` : ''}`);
    },

    getMarginBridge: (params: { storeId?: string; from: string; to: string; compareFrom: string; compareTo: string }) => {
        const query = new URLSearchParams();
        if (params.storeId) query.set('storeId', params.storeId);
        query.set('from', params.from);
        query.set('to', params.to);
        query.set('compareFrom', params.compareFrom);
        query.set('compareTo', params.compareTo);
        return fetchWithAuth(`/sales-reports/gross-profit/bridge?${query.toString()}`);
    },

    getCostCoverage: (params?: { storeId?: string; from?: string; to?: string }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        return fetchWithAuth(`/sales-reports/gross-profit/cost-coverage${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getMonthlySalesByCustomer: (params?: { storeId?: string; from?: string; to?: string; customerId?: string }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        if (params?.customerId) query.set('customerId', params.customerId);
        return fetchWithAuth(`/sales-reports/monthly-by-customer${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getBranchReport: (params: { storeId: string; from?: string; to?: string }) => {
        const query = new URLSearchParams();
        query.set('storeId', params.storeId);
        if (params.from) query.set('from', params.from);
        if (params.to) query.set('to', params.to);
        return fetchWithAuth(`/sales-reports/branch-report?${query.toString()}`);
    },
    /**
     * The branches of the workspace this tab is in. They are part of `/auth/me`,
     * so this reads the shared cache (`readMe`) instead of asking for the whole
     * profile again — a page that wants its stores costs no request when the
     * app shell already has them.
     */
    getStores: () => {
        const tenantId = getWorkspaceItem('tenant_id');
        return readMe(() => api.getMe()).then((me: any) => {
            if (!tenantId || !me?.tenants) return [];
            const tenant = me.tenants.find((t: any) => t.id === tenantId);
            return tenant?.stores ?? [];
        });
    },
    createStore: (data: { name: string; address?: string }) =>
        fetchWithAuth('/stores', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateStore: (id: string, data: { name: string }) =>
        fetchWithAuth(`/stores/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    exportAccountingLedger: (params: { format: 'tally' | 'quickbooks'; from?: string; to?: string }) => {
        const query = new URLSearchParams();
        query.set('format', params.format);
        if (params.from) query.set('from', params.from);
        if (params.to) query.set('to', params.to);
        return fetchBlobWithAuth(`/accounting/export?${query.toString()}`);
    },
    getReturns: (params?: BranchListParams) => fetchAllPages(withCreatedRange('/sales-returns', params)),
    /** One server page of the sales-returns list, with its filter row applied. */
    getReturnsList: salesReturnsList.list,
    getReturnsListSummary: salesReturnsList.summary,
    getReturn: (id: string) => fetchWithAuth(`/sales-returns/${id}`),
    createReturn: (data: any) => fetchWithAuth('/sales-returns', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteReturn: (id: string) => fetchWithAuth(`/sales-returns/${id}`, {
        method: 'DELETE',
    }),
    updateReturn: (id: string, data: any) => fetchWithAuth(`/sales-returns/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getExchanges: (params?: BranchListParams) => fetchAllPages(withCreatedRange('/sales-exchanges', params)),
    /** One server page of the exchanges list, with its filter row applied. */
    getExchangesList: salesExchangesList.list,
    getExchangesListSummary: salesExchangesList.summary,
    getExchange: (id: string) => fetchWithAuth(`/sales-exchanges/${id}`),
    createExchange: (data: {
        saleId: string;
        reason?: string;
        lines: Array<{
            saleItemId: string;
            quantity: number;
            replacementProductId: string;
            replacementQuantity: number;
            unitPrice: number;
        }>;
    }) => fetchWithAuth('/sales-exchanges', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    cancelExchange: (id: string, note: string) => fetchWithAuth(`/sales-exchanges/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ note }),
        headers: { 'Content-Type': 'application/json' },
    }),
    getExchangeMushak: (id: string) => fetchWithAuth(`/sales-exchanges/${id}/mushak`),
    getExchangeCreditNote: (id: string) => fetchWithAuth(`/sales-exchanges/${id}/credit-note`),
    getOrders: (params?: BranchListParams) => fetchAllPages(withCreatedRange('/sales-orders', params)),
    /** One server page of the sales-orders list, with its filter row applied. */
    getOrdersList: salesOrdersList.list,
    getOrdersListSummary: salesOrdersList.summary,
    getOrder: (id: string) => fetchWithAuth(`/sales-orders/${id}`),
    createOrder: (data: any) => fetchWithAuth('/sales-orders', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateOrder: (id: string, data: any) => fetchWithAuth(`/sales-orders/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteOrder: (id: string) => fetchWithAuth(`/sales-orders/${id}`, {
        method: 'DELETE',
    }),
    updateOrderStatus: (id: string, status: string) => fetchWithAuth(`/sales-orders/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
        headers: { 'Content-Type': 'application/json' },
    }),
    addOrderDeposit: (id: string, data: any) => fetchWithAuth(`/sales-orders/${id}/deposits`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getBrands: () => fetchAllPages('/brands'),
    createBrand: (data: any) => fetchWithAuth('/brands', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    updateBrand: (id: string, data: any) => fetchWithAuth(`/brands/${id}`, { method: 'PATCH', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    deleteBrand: (id: string) => fetchWithAuth(`/brands/${id}`, { method: 'DELETE' }),
    importBrands: (rows: Record<string, unknown>[], mode: 'skip' | 'upsert') =>
        fetchWithAuth('/brands/import', {
            method: 'POST',
            body: JSON.stringify({ rows, mode }),
            headers: { 'Content-Type': 'application/json' },
        }),
    /** Every supplier as a flat array — for pickers and id→supplier maps. */
    getSuppliers: (params?: {
        /** A branch id or `all`; omitted, every supplier the member may see. */
        storeId?: string;
    }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        return fetchAllPages(`/suppliers${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getSuppliersPaged: (params?: {
        page?: number;
        limit?: number;
        search?: string;
        sortBy?: string;
        sortDir?: string;
        /** The list's branch filter: a branch id or `all`. */
        storeId?: string;
        filters?: Record<string, string>;
    }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        if (params?.search) query.set('search', params.search);
        if (params?.sortBy) query.set('sortBy', params.sortBy);
        if (params?.sortDir) query.set('sortDir', params.sortDir);
        setColumnFilterParam(query, params?.filters);
        return fetchPaginated(`/suppliers${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getSupplierCreditLedger: (id: string, params?: { page?: number; limit?: number; from?: string; to?: string }) => {
        const query = new URLSearchParams();
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        return fetchWithAuth(`/suppliers/${id}/credit${query.toString() ? `?${query.toString()}` : ''}`).then(
            (r: { transactions?: unknown[]; items?: unknown[] } | unknown[]) => {
                if (Array.isArray(r)) {
                    return { transactions: r, opening_balance: 0, closing_balance: 0, due_balance: 0 };
                }
                const transactions = r?.transactions ?? r?.items ?? [];
                return { ...r, transactions: Array.isArray(transactions) ? transactions : [] };
            },
        );
    },
    // The GL-derived supplier ledger (Purchase Payable voucher lines tagged to the
    // supplier). Same shape as getSupplierCreditLedger.
    getSupplierGlLedger: (id: string, params?: { from?: string; to?: string }) => {
        const query = new URLSearchParams();
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        return fetchWithAuth(`/suppliers/${id}/gl-ledger${query.toString() ? `?${query.toString()}` : ''}`).then(
            (r: { transactions?: unknown[]; supplier?: { id: string; name: string; phone?: string | null } } | unknown[]) => {
                if (Array.isArray(r)) return { transactions: r, opening_balance: 0, closing_balance: 0, due_balance: 0 };
                const transactions = r?.transactions ?? [];
                return { ...r, transactions: Array.isArray(transactions) ? transactions : [] };
            },
        );
    },
    recordSupplierCreditPayment: (id: string, data: {
        amount: number;
        discount?: number;
        direction?: 'pay' | 'receive';
        notes?: string;
        date?: string;
        paymentNumber?: string;
        paymentMethodId?: string;
        allocations?: { purchaseId: string; amount: number }[];
    }) =>
        fetchWithAuth(`/suppliers/${id}/credit/payment`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    getSupplierBillingSummary: (id: string) => fetchWithAuth(`/suppliers/${id}/billing-summary`),
    allocateSupplierPayment: (paymentId: string, allocations: { purchaseId: string; amount: number }[]) =>
        fetchWithAuth(`/suppliers/credit/payments/${paymentId}/allocate`, {
            method: 'POST',
            body: JSON.stringify({ allocations }),
            headers: { 'Content-Type': 'application/json' },
        }),
    removeSupplierPaymentAllocation: (allocationId: string) =>
        fetchWithAuth(`/suppliers/credit/allocations/${allocationId}`, { method: 'DELETE' }),
    getSupplierCreditPayments: (params?: {
        from?: string;
        to?: string;
        supplierId?: string;
        search?: string;
        /** The page's branch filter: a branch id or `all`. */
        storeId?: string;
    }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        if (params?.supplierId) query.set('supplierId', params.supplierId);
        if (params?.search) query.set('search', params.search);
        return fetchAllPages(`/suppliers/credit/payments${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getSupplierCreditPayment: (paymentId: string) => fetchWithAuth(`/suppliers/credit/payments/${paymentId}`),
    /** The serial a new payment would get; a preview, not a reservation. */
    getNextSupplierPaymentNumber: (direction: 'pay' | 'receive'): Promise<{ payment_number: string }> =>
        fetchWithAuth(`/suppliers/credit/payments/next-number?direction=${direction}`),
    updateSupplierCreditPayment: (paymentId: string, data: { amount?: number; discount?: number; direction?: 'pay' | 'receive'; notes?: string; date?: string; paymentNumber?: string; paymentMethodId?: string }) =>
        fetchWithAuth(`/suppliers/credit/payments/${paymentId}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteSupplierCreditPayment: (paymentId: string) =>
        fetchWithAuth(`/suppliers/credit/payments/${paymentId}`, { method: 'DELETE' }),
    createSupplier: (data: any) => fetchWithAuth('/suppliers', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    /** `storeId`: the branch rows without a `branch` column go to; omitted, the header branch. */
    importSuppliers: (rows: Record<string, unknown>[], mode: 'skip' | 'upsert', storeId?: string) =>
        fetchWithAuth('/suppliers/import', {
            method: 'POST',
            body: JSON.stringify({ rows, mode, ...(storeId ? { storeId } : {}) }),
            headers: { 'Content-Type': 'application/json' },
        }),
    getPurchaseSummary: (params?: { storeId?: string; from?: string; to?: string }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        return fetchWithAuth(`/purchase-reports/summary${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getPurchasesByProduct: (params?: { storeId?: string; groupId?: string; subgroupId?: string; from?: string; to?: string }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.groupId) query.set('groupId', params.groupId);
        if (params?.subgroupId) query.set('subgroupId', params.subgroupId);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        return fetchWithAuth(`/purchase-reports/by-product${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getPurchasesBySupplier: (params?: { storeId?: string; from?: string; to?: string }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        return fetchWithAuth(`/purchase-reports/by-supplier${query.toString() ? `?${query.toString()}` : ''}`);
    },
    /** Every line of the purchases that still stand, matching the filters, with period totals. */
    getPurchaseLineItems: (params: PurchaseLineItemParams = {}): Promise<PurchaseLineItemsReport> =>
        fetchWithAuth(`/purchase-reports/line-items?${lineItemQuery(params)}`),
    updateSupplier: (id: string, data: any) => fetchWithAuth(`/suppliers/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    deleteSupplier: (id: string) => fetchWithAuth(`/suppliers/${id}`, { method: 'DELETE' }),
    getPurchaseInvoice: (id: string) => fetchWithAuth(`/purchases/${id}/invoice`),
    getPurchaseOrders: (params?: BranchListParams) => fetchAllPages(withCreatedRange('/purchase-orders', params)),
    /** One server page of the purchase-orders list, with its filter row applied. */
    getPurchaseOrdersList: purchaseOrdersList.list,
    /** The stats strip over the purchase-orders list: the same filters, counted and summed. */
    getPurchaseOrdersListSummary: purchaseOrdersList.summary,
    getPurchaseOrder: (id: string) => fetchWithAuth(`/purchase-orders/${id}`),
    createPurchaseOrder: (data: any) => fetchWithAuth('/purchase-orders', { method: 'POST', body: JSON.stringify(data) }),
    updatePurchaseOrderStatus: (id: string, status: string) => fetchWithAuth(`/purchase-orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    getPurchaseOrderInvoice: (id: string) => fetchWithAuth(`/purchase-orders/${id}/invoice`),
    getPurchaseQuotations: (params?: BranchListParams) => fetchAllPages(withCreatedRange('/purchase-quotations', params)),
    /** One server page of the purchase-quotations list, with its filter row applied. */
    getPurchaseQuotationsList: purchaseQuotationsList.list,
    getPurchaseQuotationsListSummary: purchaseQuotationsList.summary,
    getPurchaseQuotation: (id: string) => fetchWithAuth(`/purchase-quotations/${id}`),
    createPurchaseQuotation: (data: any) => fetchWithAuth('/purchase-quotations', { method: 'POST', body: JSON.stringify(data) }),
    updatePurchaseQuotationStatus: (id: string, status: string) => fetchWithAuth(`/purchase-quotations/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    convertPurchaseQuotation: (id: string) => fetchWithAuth(`/purchase-quotations/${id}/convert`, { method: 'POST' }),
    deletePurchaseQuotation: (id: string) => fetchWithAuth(`/purchase-quotations/${id}`, { method: 'DELETE' }),
    getPurchases: (params?: BranchListParams & { dateFrom?: string; dateTo?: string }) => {
        const query = new URLSearchParams();
        if (params?.createdFrom) query.set('createdFrom', params.createdFrom);
        if (params?.createdTo) query.set('createdTo', params.createdTo);
        if (params?.dateFrom) query.set('dateFrom', params.dateFrom);
        if (params?.dateTo) query.set('dateTo', params.dateTo);
        if (params?.storeId) query.set('storeId', params.storeId);
        return fetchAllPages(`/purchases${query.toString() ? `?${query.toString()}` : ''}`);
    },
    /**
     * One server page of the purchases list, with its filter row applied —
     * the list itself; `getPurchases` stays for pickers that need every bill.
     */
    getPurchasesList: purchasesList.list,
    /** The stats strip over the purchases list: the same filters, counted and summed. */
    getPurchasesListSummary: purchasesList.summary,
    getPurchase: (id: string) => fetchWithAuth(`/purchases/${id}`),
    /** Cancel a posted purchase and reverse its impacts. Tenant-admin only. */
    cancelPurchase: (id: string, note: string) => fetchWithAuth(`/purchases/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ note }),
        headers: { 'Content-Type': 'application/json' },
    }),
    createPurchase: (data: any) => fetchWithAuth('/purchases', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    /**
     * Save a corrected purchase — the whole bill again, as the entry screen
     * holds it. Stock, the supplier's account and the vouchers follow.
     */
    updatePurchase: (id: string, data: any) => fetchWithAuth(`/purchases/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getPurchaseReturns: (params?: BranchListParams) => fetchAllPages(withCreatedRange('/purchase-returns', params)),
    /** One server page of the purchase-returns list, with its filter row applied. */
    getPurchaseReturnsList: purchaseReturnsList.list,
    getPurchaseReturnsListSummary: purchaseReturnsList.summary,
    getPurchaseReturn: (id: string) => fetchWithAuth(`/purchase-returns/${id}`),
    createPurchaseReturn: (data: any) => fetchWithAuth('/purchase-returns', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updatePurchaseReturn: (id: string, data: any) => fetchWithAuth(`/purchase-returns/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deletePurchaseReturn: (id: string) => fetchWithAuth(`/purchase-returns/${id}`, {
        method: 'DELETE',
    }),
    // ── Imports (LC) ────────────────────────────────────────────────────────
    /** One server-paginated page, for `useServerList`. */
    getImportShipments: (params?: {
        page?: number;
        limit?: number;
        status?: string;
        supplierId?: string;
        openOnly?: boolean;
        search?: string;
        etaFrom?: string;
        etaTo?: string;
        sortBy?: string;
        sortDir?: 'asc' | 'desc';
        /** A branch or `'all'`, from the page's branch filter. */
        storeId?: string;
        filters?: Record<string, string>;
    }): Promise<Paginated<any>> => {
        const { filters, ...rest } = params ?? {};
        const query = new URLSearchParams();
        for (const [key, value] of Object.entries(rest)) {
            if (value === undefined || value === null || value === '') continue;
            query.set(key, String(value));
        }
        setColumnFilterParam(query, filters);
        const suffix = query.toString();
        return fetchPaginated(`/imports${suffix ? `?${suffix}` : ''}`);
    },
    getImportShipment: (id: string) => fetchWithAuth(`/imports/${id}`),
    createImportShipment: (data: any) =>
        fetchWithAuth('/imports', { method: 'POST', body: JSON.stringify(data) }),
    updateImportShipment: (id: string, data: any) =>
        fetchWithAuth(`/imports/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    updateImportShipmentStatus: (id: string, status: string) =>
        fetchWithAuth(`/imports/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    deleteImportShipment: (id: string) => fetchWithAuth(`/imports/${id}`, { method: 'DELETE' }),

    getImportCostSheet: (id: string) => fetchWithAuth(`/imports/${id}/cost-sheet`),
    addImportCost: (id: string, data: any) =>
        fetchWithAuth(`/imports/${id}/costs`, { method: 'POST', body: JSON.stringify(data) }),
    updateImportCost: (id: string, costId: string, data: any) =>
        fetchWithAuth(`/imports/${id}/costs/${costId}`, { method: 'PATCH', body: JSON.stringify(data) }),
    deleteImportCost: (id: string, costId: string) =>
        fetchWithAuth(`/imports/${id}/costs/${costId}`, { method: 'DELETE' }),
    /**
     * Settles a charge recorded before the money left — the C&F agent's bill
     * that arrives weeks after the goods. Works after receipt, where editing a
     * cost does not: the landed cost is already fixed, only the cash leg is not.
     */
    payImportCost: (id: string, costId: string, data: { paidFromAccountId: string; paidAt?: string }) =>
        fetchWithAuth(`/imports/${id}/costs/${costId}/pay`, { method: 'POST', body: JSON.stringify(data) }),

    /** Emits an ordinary Purchase at landed cost and moves the stock. */
    receiveImportShipment: (id: string, data: any = {}) =>
        fetchWithAuth(`/imports/${id}/receive`, { method: 'POST', body: JSON.stringify(data) }),
    /** Moves the debt from the supplier to the bank. See ImportsService.accept. */
    acceptImportShipment: (id: string, data: { acceptedAt?: string } = {}) =>
        fetchWithAuth(`/imports/${id}/accept`, { method: 'POST', body: JSON.stringify(data) }),
    settleImportShipment: (id: string, data: any) =>
        fetchWithAuth(`/imports/${id}/settle`, { method: 'POST', body: JSON.stringify(data) }),
    /** Writes any capitalised charges off to expense — the goods never arrive. */
    cancelImportShipment: (id: string, data: { reason?: string; cancelledAt?: string } = {}) =>
        fetchWithAuth(`/imports/${id}/cancel`, { method: 'POST', body: JSON.stringify(data) }),

    addImportDocument: (
        id: string,
        data: { docType: string; fileBase64: string; fileName?: string; mimeType?: string },
    ) => fetchWithAuth(`/imports/${id}/documents`, { method: 'POST', body: JSON.stringify(data) }),
    deleteImportDocument: (id: string, documentId: string) =>
        fetchWithAuth(`/imports/${id}/documents/${documentId}`, { method: 'DELETE' }),

    getLcRegister: (days?: number, params?: { storeId?: string }) => {
        const query = new URLSearchParams();
        if (days) query.set('days', String(days));
        if (params?.storeId) query.set('storeId', params.storeId);
        const suffix = query.toString();
        return fetchWithAuth(`/imports/lc-register${suffix ? `?${suffix}` : ''}`);
    },
    getImportDutyReport: (params?: { from?: string; to?: string; includeUnpaid?: boolean; storeId?: string }) => {
        const query = new URLSearchParams();
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        if (params?.includeUnpaid) query.set('includeUnpaid', 'true');
        if (params?.storeId) query.set('storeId', params.storeId);
        const suffix = query.toString();
        return fetchWithAuth(`/imports/duty-report${suffix ? `?${suffix}` : ''}`);
    },
    getImportBankLimits: () => fetchWithAuth('/imports/bank-limits'),

    getQuotations: (params?: BranchListParams) => fetchAllPages(withCreatedRange('/sales-quotations', params)),
    /** One server page of the quotations list, with its filter row applied. */
    getQuotationsList: quotationsList.list,
    getQuotationsListSummary: quotationsList.summary,
    getQuotation: (id: string) => fetchWithAuth(`/sales-quotations/${id}`),
    createQuotation: (data: any) => fetchWithAuth('/sales-quotations', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateQuotation: (id: string, data: any) => fetchWithAuth(`/sales-quotations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteQuotation: (id: string) => fetchWithAuth(`/sales-quotations/${id}`, {
        method: 'DELETE',
    }),
    updateQuotationStatus: (id: string, status: string) => fetchWithAuth(`/sales-quotations/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
        headers: { 'Content-Type': 'application/json' },
    }),
    reviseQuotation: (id: string) => fetchWithAuth(`/sales-quotations/${id}/revise`, {
        method: 'POST',
    }),
    convertQuotation: (id: string) => fetchWithAuth(`/sales-quotations/${id}/convert`, {
        method: 'POST',
    }),
    /**
     * Invoices each quotation as a credit sale. Never throws for a quotation it
     * could not convert — those come back under `skipped` / `failed` with why.
     */
    createSalesFromQuotations: (quotationIds: string[]) => fetchWithAuth('/sales/from-quotations', {
        method: 'POST',
        body: JSON.stringify({ quotationIds }),
    }),
    /** Idempotent — calling this again returns the same live code rather than minting a new one. */
    shareQuotation: (id: string) => fetchWithAuth(`/sales-quotations/${id}/share`, { method: 'POST' }),
    /** Clears the share token, killing every link ever sent for this quotation. */
    revokeQuotationShare: (id: string) => fetchWithAuth(`/sales-quotations/${id}/share`, { method: 'DELETE' }),

    /** Tools → Notes. Every route is the signed-in member's own notes only. */
    getNotes: (params?: { search?: string }): Promise<NoteSummary[]> => {
        const query = new URLSearchParams();
        if (params?.search) query.set('search', params.search);
        const qs = query.toString();
        return fetchWithAuth(`/notes${qs ? `?${qs}` : ''}`);
    },
    getNote: (id: string): Promise<Note> => fetchWithAuth(`/notes/${id}`),
    createNote: (body: NoteInput = {}): Promise<Note> =>
        fetchWithAuth('/notes', {
            method: 'POST',
            body: JSON.stringify(body),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateNote: (id: string, body: NoteInput): Promise<Note> =>
        fetchWithAuth(`/notes/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(body),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteNote: (id: string): Promise<{ id: string }> => fetchWithAuth(`/notes/${id}`, { method: 'DELETE' }),
    /** The server route for a note picture, used when the direct Cloudinary upload fails. */
    uploadNoteImage: (body: { imageBase64: string; mimeType?: string; fileName?: string }): Promise<{ url: string; storageKey: string }> =>
        fetchWithAuth('/notes/images', {
            method: 'POST',
            body: JSON.stringify(body),
            headers: { 'Content-Type': 'application/json' },
        }),

    /** Tools → Cheques: the register of cheques written and received. */
    getCheques: (params: ChequeListQuery = {}): Promise<ChequeRegister> => {
        const query = new URLSearchParams();
        if (params.direction) query.set('direction', params.direction);
        if (params.status) query.set('status', params.status);
        if (params.search) query.set('search', params.search);
        const qs = query.toString();
        return fetchWithAuth(`/cheques${qs ? `?${qs}` : ''}`);
    },
    createCheque: (body: ChequeInput): Promise<Cheque> =>
        fetchWithAuth('/cheques', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
    updateCheque: (id: string, body: Partial<ChequeInput>): Promise<Cheque> =>
        fetchWithAuth(`/cheques/${id}`, { method: 'PATCH', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
    deleteCheque: (id: string): Promise<{ id: string }> => fetchWithAuth(`/cheques/${id}`, { method: 'DELETE' }),

    /** Tools → Documents: licences and registrations with their expiry dates. */
    getBusinessDocuments: (): Promise<BusinessDocument[]> => fetchWithAuth('/business-documents'),
    createBusinessDocument: (body: BusinessDocumentInput): Promise<BusinessDocument> =>
        fetchWithAuth('/business-documents', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
    updateBusinessDocument: (id: string, body: Partial<BusinessDocumentInput>): Promise<BusinessDocument> =>
        fetchWithAuth(`/business-documents/${id}`, { method: 'PATCH', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
    deleteBusinessDocument: (id: string): Promise<{ id: string }> => fetchWithAuth(`/business-documents/${id}`, { method: 'DELETE' }),
    uploadBusinessDocumentFile: (id: string, body: { fileBase64: string; mimeType?: string; fileName?: string }): Promise<BusinessDocument> =>
        fetchWithAuth(`/business-documents/${id}/file`, { method: 'PUT', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
    removeBusinessDocumentFile: (id: string): Promise<BusinessDocument> =>
        fetchWithAuth(`/business-documents/${id}/file`, { method: 'DELETE' }),

    /** Tools → Price checker: price and stock by barcode, SKU or name. */
    priceCheck: (code: string): Promise<PriceCheckResult> =>
        fetchWithAuth(`/tools/price-check?code=${encodeURIComponent(code)}`),

    /** Tools → Scan a bill. Spends AI credits — the screen shows the estimate first. */
    scanBill: (body: { target: BillScanTarget; imageBase64: string; mimeType?: string; width?: number; height?: number }): Promise<BillScanResult> =>
        fetchWithAuth('/tools/bill-scan', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),

    getMeetings: (params?: { status?: string; type?: string; search?: string; from?: string; to?: string }) => {
        const query = new URLSearchParams();
        if (params?.status) query.set('status', params.status);
        if (params?.type) query.set('type', params.type);
        if (params?.search) query.set('search', params.search);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        const suffix = query.toString();
        return fetchWithAuth(`/meetings${suffix ? `?${suffix}` : ''}`);
    },
    getMeeting: (id: string) => fetchWithAuth(`/meetings/${id}`),
    createMeeting: (data: unknown) => fetchWithAuth('/meetings', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateMeeting: (id: string, data: unknown) => fetchWithAuth(`/meetings/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    finalizeMeeting: (id: string) => fetchWithAuth(`/meetings/${id}/finalize`, { method: 'POST' }),
    cancelMeeting: (id: string) => fetchWithAuth(`/meetings/${id}/cancel`, { method: 'POST' }),
    shareMeeting: (id: string) => fetchWithAuth(`/meetings/${id}/share`, { method: 'POST' }),
    revokeMeetingShare: (id: string) => fetchWithAuth(`/meetings/${id}/share`, { method: 'DELETE' }),
    emailMeeting: (id: string, data: { attendeeIds?: string[] } = {}) => fetchWithAuth(`/meetings/${id}/email`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getMeetingActions: (params?: { scope?: 'mine' | 'all'; status?: string; overdue?: boolean; assignee?: string; meeting?: string }) => {
        const query = new URLSearchParams();
        if (params?.scope) query.set('scope', params.scope);
        if (params?.status) query.set('status', params.status);
        if (params?.overdue !== undefined) query.set('overdue', String(params.overdue));
        if (params?.assignee) query.set('assignee', params.assignee);
        if (params?.meeting) query.set('meeting', params.meeting);
        const suffix = query.toString();
        return fetchWithAuth(`/meeting-actions${suffix ? `?${suffix}` : ''}`);
    },
    getMeetingActionsOverdueCount: () => fetchWithAuth('/meeting-actions/overdue-count'),
    updateMeetingAction: (id: string, data: { status?: string; completionNote?: string }) => fetchWithAuth(`/meeting-actions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getShortLinks: () => fetchWithAuth('/short-links'),
    createShortLink: (data: { target_url: string; label?: string }) =>
        fetchWithAuth('/short-links', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    revokeShortLink: (id: string) => fetchWithAuth(`/short-links/${id}`, { method: 'DELETE' }),
    getAdminShortLinks: () => fetchWithAuth('/admin/short-links'),
    createAdminShortLink: (data: { target_url: string; label?: string }) =>
        fetchWithAuth('/admin/short-links', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    revokeAdminShortLink: (id: string) => fetchWithAuth(`/admin/short-links/${id}`, { method: 'DELETE' }),

    // ---- Platform blog (platform admin authoring, plus the in-app feed) ----
    getAdminBlogPosts: (params: { status?: string; search?: string; page?: number; limit?: number } = {}) => {
        const query = new URLSearchParams();
        if (params.status) query.set('status', params.status);
        if (params.search) query.set('search', params.search);
        if (params.page) query.set('page', String(params.page));
        if (params.limit) query.set('limit', String(params.limit));
        return fetchWithAuth(`/admin/blog/posts${query.size ? `?${query}` : ''}`);
    },
    getAdminBlogPost: (id: string) => fetchWithAuth(`/admin/blog/posts/${id}`),
    createAdminBlogPost: (data: any) =>
        fetchWithAuth('/admin/blog/posts', { method: 'POST', body: JSON.stringify(data) }),
    updateAdminBlogPost: (id: string, data: any) =>
        fetchWithAuth(`/admin/blog/posts/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    publishAdminBlogPost: (id: string) =>
        fetchWithAuth(`/admin/blog/posts/${id}/publish`, { method: 'POST', body: JSON.stringify({}) }),
    unpublishAdminBlogPost: (id: string) =>
        fetchWithAuth(`/admin/blog/posts/${id}/unpublish`, { method: 'POST', body: JSON.stringify({}) }),
    archiveAdminBlogPost: (id: string) =>
        fetchWithAuth(`/admin/blog/posts/${id}/archive`, { method: 'POST', body: JSON.stringify({}) }),
    deleteAdminBlogPost: (id: string) => fetchWithAuth(`/admin/blog/posts/${id}`, { method: 'DELETE' }),
    /** FormData, so Content-Type is left to the browser to set with its boundary. */
    uploadAdminBlogCover: (id: string, file: File) => {
        const body = new FormData();
        body.append('cover', file);
        return fetchWithAuth(`/admin/blog/posts/${id}/cover`, { method: 'POST', body });
    },
    removeAdminBlogCover: (id: string) => fetchWithAuth(`/admin/blog/posts/${id}/cover`, { method: 'DELETE' }),
    getAdminBlogCategories: () => fetchWithAuth('/admin/blog/categories'),
    draftAdminBlogPost: (data: { prompt: string; locale?: string; locales?: string[] }) =>
        fetchWithAuth('/admin/blog/ai-draft', { method: 'POST', body: JSON.stringify(data) }),
    translateAdminBlogPost: (data: {
        source_locale: string;
        target_locales: string[];
        title: string;
        body_md: string;
        excerpt?: string;
        seo_title?: string;
        seo_description?: string;
    }) => fetchWithAuth('/admin/blog/ai-translate', { method: 'POST', body: JSON.stringify(data) }),
    createAdminBlogCategory: (data: any) =>
        fetchWithAuth('/admin/blog/categories', { method: 'POST', body: JSON.stringify(data) }),
    updateAdminBlogCategory: (id: string, data: any) =>
        fetchWithAuth(`/admin/blog/categories/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    deleteAdminBlogCategory: (id: string) => fetchWithAuth(`/admin/blog/categories/${id}`, { method: 'DELETE' }),

    // --- Platform social media (Admin → Social Media, published via Buffer) ---
    getAdminSocialPosts: (params: { status?: string; search?: string; page?: number; limit?: number } = {}) => {
        const query = new URLSearchParams();
        if (params.status) query.set('status', params.status);
        if (params.search) query.set('search', params.search);
        if (params.page) query.set('page', String(params.page));
        if (params.limit) query.set('limit', String(params.limit));
        return fetchWithAuth(`/admin/social-media/posts${query.size ? `?${query}` : ''}`);
    },
    getAdminSocialPost: (id: string) => fetchWithAuth(`/admin/social-media/posts/${id}`),
    createAdminSocialPost: (data: any) =>
        fetchWithAuth('/admin/social-media/posts', { method: 'POST', body: JSON.stringify(data) }),
    updateAdminSocialPost: (id: string, data: any) =>
        fetchWithAuth(`/admin/social-media/posts/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    duplicateAdminSocialPost: (id: string) =>
        fetchWithAuth(`/admin/social-media/posts/${id}/duplicate`, { method: 'POST', body: JSON.stringify({}) }),
    pushAdminSocialPost: (id: string, data: { channel_ids?: string[]; mode?: string; due_at?: string | null }) =>
        fetchWithAuth(`/admin/social-media/posts/${id}/push`, { method: 'POST', body: JSON.stringify(data) }),
    deleteAdminSocialPost: (id: string) => fetchWithAuth(`/admin/social-media/posts/${id}`, { method: 'DELETE' }),
    getBufferStatus: () => fetchWithAuth('/admin/social-media/buffer/status'),
    getBufferChannels: () => fetchWithAuth('/admin/social-media/buffer/channels'),
    testBufferConnection: () =>
        fetchWithAuth('/admin/social-media/buffer/test', { method: 'POST', body: JSON.stringify({}) }),

    getBlogUpdates: (params: { locale?: string; page?: number; limit?: number } = {}) => {
        const query = new URLSearchParams();
        if (params.locale) query.set('locale', params.locale);
        if (params.page) query.set('page', String(params.page));
        if (params.limit) query.set('limit', String(params.limit));
        return fetchWithAuth(`/blog/updates${query.size ? `?${query}` : ''}`);
    },
    getBlogUnread: () => fetchWithAuth('/blog/updates/unread'),
    markBlogSeen: () => fetchWithAuth('/blog/updates/seen', { method: 'POST', body: JSON.stringify({}) }),

    // ---- Storefront blog (a shop's own posts) ----
    getTenantBlogSettings: () => fetchWithAuth('/blog/manage/settings'),
    updateTenantBlogSettings: (data: any) =>
        fetchWithAuth('/blog/manage/settings', { method: 'PATCH', body: JSON.stringify(data) }),
    getTenantBlogPosts: (params: { status?: string; search?: string; page?: number; limit?: number } = {}) => {
        const query = new URLSearchParams();
        if (params.status) query.set('status', params.status);
        if (params.search) query.set('search', params.search);
        if (params.page) query.set('page', String(params.page));
        if (params.limit) query.set('limit', String(params.limit));
        return fetchWithAuth(`/blog/manage/posts${query.size ? `?${query}` : ''}`);
    },
    getTenantBlogPost: (id: string) => fetchWithAuth(`/blog/manage/posts/${id}`),
    createTenantBlogPost: (data: any) =>
        fetchWithAuth('/blog/manage/posts', { method: 'POST', body: JSON.stringify(data) }),
    updateTenantBlogPost: (id: string, data: any) =>
        fetchWithAuth(`/blog/manage/posts/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    publishTenantBlogPost: (id: string) =>
        fetchWithAuth(`/blog/manage/posts/${id}/publish`, { method: 'POST', body: JSON.stringify({}) }),
    setTenantBlogPostStatus: (id: string, status: string) =>
        fetchWithAuth(`/blog/manage/posts/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    deleteTenantBlogPost: (id: string) => fetchWithAuth(`/blog/manage/posts/${id}`, { method: 'DELETE' }),
    uploadTenantBlogCover: (id: string, file: File) => {
        const body = new FormData();
        body.append('cover', file);
        return fetchWithAuth(`/blog/manage/posts/${id}/cover`, { method: 'POST', body });
    },
    removeTenantBlogCover: (id: string) => fetchWithAuth(`/blog/manage/posts/${id}/cover`, { method: 'DELETE' }),
    getTenantBlogCategories: () => fetchWithAuth('/blog/manage/categories'),
    draftTenantBlogPost: (data: { prompt: string; locale?: string }) =>
        fetchWithAuth('/blog/manage/ai-draft', { method: 'POST', body: JSON.stringify(data) }),
    translateTenantBlogPost: (data: {
        source_locale: string;
        target_locales: string[];
        title: string;
        body_md: string;
        excerpt?: string;
        seo_title?: string;
        seo_description?: string;
    }) => fetchWithAuth('/blog/manage/ai-translate', { method: 'POST', body: JSON.stringify(data) }),
    createTenantBlogCategory: (data: any) =>
        fetchWithAuth('/blog/manage/categories', { method: 'POST', body: JSON.stringify(data) }),
    updateTenantBlogCategory: (id: string, data: any) =>
        fetchWithAuth(`/blog/manage/categories/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    deleteTenantBlogCategory: (id: string) => fetchWithAuth(`/blog/manage/categories/${id}`, { method: 'DELETE' }),

    // ---- Storefront pages & menu (a shop's standing pages and header links) ----
    getStorefrontPages: () => fetchWithAuth('/storefront-pages'),
    getStorefrontPage: (id: string) => fetchWithAuth(`/storefront-pages/${id}`),
    createStorefrontPage: (data: any) =>
        fetchWithAuth('/storefront-pages', { method: 'POST', body: JSON.stringify(data) }),
    updateStorefrontPage: (id: string, data: any) =>
        fetchWithAuth(`/storefront-pages/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    setStorefrontPageStatus: (id: string, status: string) =>
        fetchWithAuth(`/storefront-pages/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    deleteStorefrontPage: (id: string) => fetchWithAuth(`/storefront-pages/${id}`, { method: 'DELETE' }),
    getStorefrontMenuLinks: () => fetchWithAuth('/storefront-pages/menu'),
    createStorefrontMenuLink: (data: any) =>
        fetchWithAuth('/storefront-pages/menu', { method: 'POST', body: JSON.stringify(data) }),
    updateStorefrontMenuLink: (id: string, data: any) =>
        fetchWithAuth(`/storefront-pages/menu/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    setStorefrontMenuLinkVisibility: (id: string, visible: boolean) =>
        fetchWithAuth(`/storefront-pages/menu/${id}/visibility`, {
            method: 'PATCH',
            body: JSON.stringify({ visible }),
        }),
    deleteStorefrontMenuLink: (id: string) =>
        fetchWithAuth(`/storefront-pages/menu/${id}`, { method: 'DELETE' }),
    reorderStorefrontMenu: (links: { id: string; sort_order: number }[]) =>
        fetchWithAuth('/storefront-pages/menu/reorder', { method: 'PATCH', body: JSON.stringify({ links }) }),
    // Sales detail
    getSale: (id: string) => fetchWithAuth(`/sales/${id}`),
    /** The checked sales, in the order given, ready to print as one job. */
    printSalesBatch: (ids: string[]) =>
        fetchWithAuth('/sales/print-batch', {
            method: 'POST',
            body: JSON.stringify({ ids }),
            headers: { 'Content-Type': 'application/json' },
        }),
    getSaleInvoice: (id: string) => fetchWithAuth(`/sales/${id}/invoice`),

    // ── NBR Mushak 6.x ──────────────────────────────────────────────────
    // Routes are named after the forms because that is how they are asked
    // for: "print the 6.3", "pull the 6.2 for this month".
    getMushakForms: () => fetchWithAuth('/mushak/forms'),
    /** মূসক-৬.৩ · কর চালানপত্র — the tax invoice for one sale. */
    getMushakTaxInvoice: (saleId: string) => fetchWithAuth(`/mushak/6.3/${saleId}`),
    /** মূসক-৬.৭ · ক্রেডিট নোট — the credit note for one sales return. */
    getMushakCreditNote: (returnId: string) => fetchWithAuth(`/mushak/6.7/${returnId}`),
    /** মূসক-৬.২ · বিক্রয় হিসাব পুস্তক — the sales book for a tax period. */
    getMushakSalesBook: (params: { from?: string; to?: string; storeId?: string; taxableOnly?: boolean }) => {
        const query = new URLSearchParams();
        if (params.from) query.set('from', params.from);
        if (params.to) query.set('to', params.to);
        if (params.storeId) query.set('storeId', params.storeId);
        if (params.taxableOnly) query.set('taxableOnly', 'true');
        return fetchWithAuth(`/mushak/6.2?${query.toString()}`);
    },
    /** মূসক-৬.১০ · supplies over two lakh taka to unregistered buyers. */
    getMushakLargeSupplyStatement: (params: { from?: string; to?: string; storeId?: string }) => {
        const query = new URLSearchParams();
        if (params.from) query.set('from', params.from);
        if (params.to) query.set('to', params.to);
        if (params.storeId) query.set('storeId', params.storeId);
        return fetchWithAuth(`/mushak/6.10?${query.toString()}`);
    },
    getDiscountCodes: () => fetchAllPages('/discount-codes'),
    createDiscountCode: (data: any) => fetchWithAuth('/discount-codes', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    toggleDiscountCode: (id: string) => fetchWithAuth(`/discount-codes/${id}/toggle`, { method: 'PATCH' }),
    deleteDiscountCode: (id: string) => fetchWithAuth(`/discount-codes/${id}`, { method: 'DELETE' }),
    validateDiscountCode: (code: string, cartTotal: number) => fetchWithAuth('/discount-codes/validate', {
        method: 'POST',
        body: JSON.stringify({ code, cart_total: cartTotal }),
        headers: { 'Content-Type': 'application/json' },
    }),
    useDiscountCode: (code: string) => fetchWithAuth(`/discount-codes/${encodeURIComponent(code)}/use`, { method: 'POST' }),
    updateSale: (id: string, data: any) => fetchWithAuth(`/sales/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteSale: (id: string) => fetchWithAuth(`/sales/${id}`, { method: 'DELETE' }),
    /**
     * Cancel a posted sale and reverse its impacts. Tenant-admin only — the
     * backend gates it on CANCEL_ENTRY and 403s everyone else, so callers hide
     * the action rather than letting it fail.
     */
    cancelSale: (id: string, note: string) => fetchWithAuth(`/sales/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ note }),
        headers: { 'Content-Type': 'application/json' },
    }),
    // Cashier sessions
    openCashierSession: (data: any) => fetchWithAuth('/cashier-sessions/open', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    closeCashierSession: (sessionId: string, data: any) => fetchWithAuth(`/cashier-sessions/${sessionId}/close`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getOpenCashierSession: () => fetchWithAuth('/cashier-sessions/open'),
    getCashierSession: (sessionId: string) => fetchWithAuth(`/cashier-sessions/${sessionId}`),
    addCashTransaction: (sessionId: string, data: any) => fetchWithAuth(`/cashier-sessions/${sessionId}/cash-transaction`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getCashTransactions: (sessionId: string) => fetchWithAuth(`/cashier-sessions/${sessionId}/cash-transactions`),
    /** Takings, payment-method breakdown and expected cash for one shift. */
    getCashierSessionSummary: (sessionId: string) => fetchWithAuth(`/cashier-sessions/${sessionId}/summary`),
    /** Every till open in a store right now, each with its own summary. */
    getOpenCashierSessionsByStore: (storeId: string) => fetchWithAuth(`/cashier-sessions/store/${storeId}/open`),
    /** Tills open now and shifts closed today, in one branch (or `all`). */
    getCashierSessionOverview: (storeId?: string): Promise<CashierOverview> =>
        fetchWithAuth(`/cashier-sessions/overview${storeId ? `?storeId=${encodeURIComponent(storeId)}` : ''}`),
    // POS Counters
    getCounters: (storeId: string) => fetchWithAuth(`/counters?storeId=${storeId}`),
    getActiveCounters: (storeId: string) => fetchWithAuth(`/counters/active?storeId=${storeId}`),
    createCounter: (data: any) => fetchWithAuth('/counters', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateCounter: (id: string, data: any) => fetchWithAuth(`/counters/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteCounter: (id: string) => fetchWithAuth(`/counters/${id}`, { method: 'DELETE' }),
    // Whether the platform admin has left "Try Demo" on. Runtime-configured
    // rather than a NEXT_PUBLIC_ build arg, for the same reason as the Google
    // and Firebase configs: flipping the switch is a settings save, not a
    // frontend rebuild.
    getDemoConfig: () => fetch(`${API_BASE}/auth/demo/config`).then(async res => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.message || 'Failed to load demo config');
        return body && 'data' in body ? body.data : body;
    }),
    demoLogin: () => fetch(`${API_BASE}/auth/demo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
    }).then(async res => {
        const body = await res.json().catch(() => null);
        // An `ApiError` rather than a bare `Error`: a demo the platform admin
        // switched off comes back as `DEMO_DISABLED`, which the pages word for a
        // visitor instead of repeating the backend's sentence.
        if (!res.ok) {
            throw new ApiError(
                body?.error?.message || body?.message || 'Demo account not available',
                res.status,
                readErrorCode(body),
                readRetryAfter(body),
            );
        }
        return body && 'data' in body ? body.data : body;
    }),
    login: (data: any) => fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }).then(async res => {
        const body = await res.json().catch(() => null);
        // An `ApiError` rather than a bare `Error` so the sign-in page can tell a
        // rate limit (429, with a wait to quote) from a wrong password, instead
        // of showing whatever sentence the server happened to send.
        if (!res.ok) {
            throw new ApiError(
                body?.error?.message || body?.message || 'Login failed',
                res.status,
                readErrorCode(body),
                readRetryAfter(body),
            );
        }
        return body && 'data' in body ? body.data : body;
    }),
    verify2FALogin: (userId: string, code: string, rememberMe = true) => fetch(`${API_BASE}/auth/2fa/verify`, {
        method: 'POST',
        body: JSON.stringify({ userId, code, remember_me: rememberMe }),
        headers: { 'Content-Type': 'application/json' },
    }).then(async res => {
        const body = await res.json().catch(() => null);
        if (!res.ok) {
            throw new ApiError(
                body?.error?.message || body?.message || '2FA verification failed',
                res.status,
                readErrorCode(body),
                readRetryAfter(body),
            );
        }
        return body && 'data' in body ? body.data : body;
    }),
    // Runtime-configured rather than a NEXT_PUBLIC_ build arg, so turning Google
    // sign-in on is a backend restart instead of a frontend rebuild.
    getGoogleAuthConfig: () => fetch(`${API_BASE}/auth/google/config`).then(async res => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.message || 'Failed to load Google sign-in config');
        return body && 'data' in body ? body.data : body;
    }),
    googleSignIn: (data: { credential: string; tenantName?: string; storeName?: string; planCode?: string; referralCode?: string; mobile?: string; mobile_country_code?: string; acceptedTermsVersion?: string; remember_me?: boolean }) =>
        fetch(`${API_BASE}/auth/google`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }).then(async res => {
            const body = await res.json().catch(() => null);
            if (!res.ok) {
                const raw = body?.error?.message ?? body?.message;
                throw new Error(Array.isArray(raw) ? raw[0] : (raw || 'Google sign-in failed'));
            }
            return body && 'data' in body ? body.data : body;
        }),
    // Runtime-configured for the same reason as the Google config above: the
    // Firebase web keys are public client identifiers, but baking them in as
    // NEXT_PUBLIC_ values would make enabling mobile sign-in a frontend rebuild.
    getFirebaseAuthConfig: () => fetch(`${API_BASE}/auth/firebase/config`).then(async res => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.message || 'Failed to load mobile sign-in config');
        return body && 'data' in body ? body.data : body;
    }),
    mobileSignIn: (data: { idToken: string; email?: string; name?: string; tenantName?: string; storeName?: string; planCode?: string; referralCode?: string; acceptedTermsVersion?: string; remember_me?: boolean }) =>
        fetch(`${API_BASE}/auth/mobile`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }).then(async res => {
            const body = await res.json().catch(() => null);
            if (!res.ok) {
                const raw = body?.error?.message ?? body?.message;
                throw new Error(Array.isArray(raw) ? raw[0] : (raw || 'Mobile sign-in failed'));
            }
            return body && 'data' in body ? body.data : body;
        }),
    resendVerificationEmail: () => fetchWithAuth('/auth/resend-verification', { method: 'POST' }),
    signup: (data: any) => fetch(`${API_BASE}/auth/signup`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }).then(async res => {
        const body = await res.json().catch(() => null);
        if (!res.ok) {
            const raw = body?.message;
            throw new Error(Array.isArray(raw) ? raw[0] : (raw || 'Signup failed'));
        }
        return body && 'data' in body ? body.data : body;
    }),
    getSubscriptionPlans: () => fetch(`${API_BASE}/auth/plans`).then(async res => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.message || 'Failed to load plans');
        return body && 'data' in body ? body.data : body;
    }),
    getSignupDefaults: () => fetch(`${API_BASE}/auth/signup-defaults`).then(async res => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.message || 'Failed to load signup defaults');
        return body && 'data' in body ? body.data : body;
    }),
    validateReferralCode: (code: string) => fetch(`${API_BASE}/auth/referral-code/${encodeURIComponent(code.trim())}`).then(async res => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.message || 'Failed to validate referral code');
        return body && 'data' in body ? body.data : body;
    }),
    setupTenant: (data: { tenantName: string; name: string; address?: string; planCode?: string; businessType?: string }) =>
        fetchWithAuth('/auth/setup-tenant', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    // Records "setup finished/skipped" on the workspace so the wizard stays gone for
    // every member on every device — localStorage alone can't survive a new browser.
    dismissOnboarding: () => fetchWithAuth('/auth/onboarding/dismiss', { method: 'POST' }),
    getBillingSummary: () => fetchWithAuth('/billing/summary'),
    createBillingCheckoutSession: (data: any) => fetchWithAuth('/billing/checkout-session', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    confirmBillingCheckout: (data: any) => fetchWithAuth('/billing/confirm', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    cancelBillingAtPeriodEnd: () => fetchWithAuth('/billing/cancel-at-period-end', {
        method: 'POST',
    }),

    // ── Manual activation ──────────────────────────────────────────────────────
    // The path a workspace takes from signup to working while no payment gateway
    // is live: it is told what it owes and where to send it, submits the bKash or
    // Nagad transaction, and the platform team verifies and activates.
    getActivationStatus: (): Promise<ActivationStatus> => fetchWithAuth('/activation/status'),
    submitActivationRequest: (data: {
        method: ActivationPaymentMethod;
        transactionId: string;
        senderNumber?: string;
        amount: number;
        note?: string;
    }) => fetchWithAuth('/activation/requests', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getAdminActivationRequests: (params?: { status?: 'PENDING' | 'VERIFIED' | 'REJECTED' }) => {
        const query = params?.status ? `?status=${encodeURIComponent(params.status)}` : '';
        return fetchWithAuth(`/admin/activation-requests${query}`);
    },
    approveActivationRequest: (id: string, data: { amount?: number; note?: string }) =>
        fetchWithAuth(`/admin/activation-requests/${id}/approve`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    rejectActivationRequest: (id: string, data: { reason: string }) =>
        fetchWithAuth(`/admin/activation-requests/${id}/reject`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    // ── Messaging credits (SMS, WhatsApp, email) ───────────────────────────────
    // A shop never adds credits itself: it pays by bKash and submits the TrxID,
    // and a platform admin approves the request after checking the payment.
    getSmsCreditSummary: (): Promise<MessagingCreditSummary> => fetchWithAuth('/sms-credits/summary'),
    submitCreditTopupRequest: (data: {
        packageId: string;
        transactionId: string;
        senderNumber: string;
        note?: string;
    }): Promise<CreditTopupRequestRecord> => fetchWithAuth('/sms-credits/topup-requests', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getAdminCreditTopups: (params?: { status?: CreditTopupStatus }): Promise<AdminCreditTopupRequest[]> => {
        const query = params?.status ? `?status=${params.status}` : '';
        return fetchWithAuth(`/admin/credit-topups${query}`);
    },
    approveCreditTopup: (id: string, data: { amount?: number; credits?: number; note?: string }) =>
        fetchWithAuth(`/admin/credit-topups/${id}/approve`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    rejectCreditTopup: (id: string, data: { reason: string }) =>
        fetchWithAuth(`/admin/credit-topups/${id}/reject`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    getAdminCreditPackages: (): Promise<MessagingCreditPackage[]> => fetchWithAuth('/admin/credit-topups/packages'),
    createAdminCreditPackage: (data: {
        channel: MessagingChannel;
        name: string;
        credits: number;
        price: number;
        sort_order?: number;
        is_active?: boolean;
    }): Promise<MessagingCreditPackage> => fetchWithAuth('/admin/credit-topups/packages', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateAdminCreditPackage: (
        id: string,
        data: { name?: string; credits?: number; price?: number; sort_order?: number; is_active?: boolean },
    ): Promise<MessagingCreditPackage> => fetchWithAuth(`/admin/credit-topups/packages/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getAdminTenants: (params?: { search?: string; planCode?: string; status?: string }) => {
        const query = new URLSearchParams();
        if (params?.search) query.set('search', params.search);
        if (params?.planCode) query.set('planCode', params.planCode);
        if (params?.status) query.set('status', params.status);
        return fetchWithAuth(`/admin/tenants${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getAdminTenant: (tenantId: string) => fetchWithAuth(`/admin/tenants/${tenantId}`),
    updateAdminTenantSubscription: (tenantId: string, data: any) => fetchWithAuth(`/admin/tenants/${tenantId}/subscription`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateAdminTenantLocalization: (
        tenantId: string,
        data: { localization_enabled?: boolean; secondary_locale?: SupportedLocaleCode | null },
    ) => fetchWithAuth(`/admin/tenants/${tenantId}/localization`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getAdminTenantFeatures: (tenantId: string): Promise<AdminTenantFeatures> =>
        fetchWithAuth(`/admin/tenants/${tenantId}/features`),
    /** `null` for a feature clears the override so the tenant inherits the platform default. */
    updateAdminTenantFeatures: (
        tenantId: string,
        data: Partial<Record<PlatformFeatureKey, boolean | null>>,
    ): Promise<AdminTenantFeatures> => fetchWithAuth(`/admin/tenants/${tenantId}/features`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getAdminTenantMessagingIdentity: (tenantId: string): Promise<AdminTenantMessagingIdentity> =>
        fetchWithAuth(`/admin/tenants/${tenantId}/messaging-identity`),
    /** Omit a field to keep it; send an empty string to clear it. */
    updateAdminTenantMessagingIdentity: (
        tenantId: string,
        data: Partial<Omit<AdminTenantMessagingIdentity, 'updated_at' | 'updated_by'>>,
    ): Promise<AdminTenantMessagingIdentity> =>
        fetchWithAuth(`/admin/tenants/${tenantId}/messaging-identity`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    testAdminTenantMessagingEmail: (
        tenantId: string,
        to: string,
    ): Promise<{ sender: 'tenant' | 'platform'; from: string | null }> =>
        fetchWithAuth(`/admin/tenants/${tenantId}/messaging-identity/test-email`, {
            method: 'POST',
            body: JSON.stringify({ to }),
            headers: { 'Content-Type': 'application/json' },
        }),
    testAdminTenantMessagingWhatsApp: (
        tenantId: string,
        to: string,
    ): Promise<{ sender: 'tenant' | 'platform'; phone_number_id: string | null }> =>
        fetchWithAuth(`/admin/tenants/${tenantId}/messaging-identity/test-whatsapp`, {
            method: 'POST',
            body: JSON.stringify({ to }),
            headers: { 'Content-Type': 'application/json' },
        }),
    setAdminTenantBusinessType: (tenantId: string, businessType: string) => fetchWithAuth(`/admin/tenants/${tenantId}/business-type`, {
        method: 'PATCH',
        body: JSON.stringify({ businessType }),
        headers: { 'Content-Type': 'application/json' },
    }),
    importAdminTenantCatalog: (tenantId: string): Promise<{
        business_type: string;
        created: number;
        skipped: number;
        groups: number;
        subgroups: number;
        brands: number;
    }> => fetchWithAuth(`/admin/tenants/${tenantId}/catalog-import`, {
        method: 'POST',
    }),
    loadAdminTenantDemoData: (tenantId: string): Promise<{ batchId: string; batchNumber: number }> =>
        fetchWithAuth(`/admin/tenants/${tenantId}/demo-data`, { method: 'POST' }),
    getAdminTenantDemoDataStatus: (tenantId: string): Promise<{
        status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';
        phase?: string | null;
        processed: number;
        total: number;
        batch_number: number;
        error?: string | null;
    } | null> => fetchWithAuth(`/admin/tenants/${tenantId}/demo-data/status`),
    // --- External ERP sync (platform admin only) ---
    listExternalSyncProviders: (tenantId: string): Promise<ExternalSyncProvider[]> =>
        fetchWithAuth(`/admin/tenants/${tenantId}/external-sync/providers`),
    getExternalSync: (tenantId: string, provider?: string): Promise<ExternalSyncConnection | null> =>
        fetchWithAuth(`/admin/tenants/${tenantId}/external-sync${provider ? `?provider=${encodeURIComponent(provider)}` : ''}`),
    saveExternalSync: (tenantId: string, data: {
        provider?: string;
        baseUrl: string;
        username: string;
        password?: string;
        storeId: string;
        documentPrefix?: string;
        enabled?: boolean;
        postImpacts?: boolean;
        windowDays?: number;
        historyStartDate?: string;
    }): Promise<ExternalSyncConnection> => fetchWithAuth(`/admin/tenants/${tenantId}/external-sync`, {
        method: 'PUT',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteExternalSync: (tenantId: string, provider?: string) =>
        fetchWithAuth(`/admin/tenants/${tenantId}/external-sync${provider ? `?provider=${encodeURIComponent(provider)}` : ''}`, { method: 'DELETE' }),
    testExternalSync: (tenantId: string, data: { provider?: string; baseUrl: string; username: string; password?: string }): Promise<{
        ok: boolean;
        provider: string;
        organizationId: string;
        user: { name: string; username: string; role: string };
    }> => fetchWithAuth(`/admin/tenants/${tenantId}/external-sync/test`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    startExternalSyncRun: (tenantId: string, data: {
        provider?: string;
        snapshotId?: string;
        dateFrom?: string;
        dateTo?: string;
        dryRun?: boolean;
        fullResync?: boolean;
        steps?: ExternalSyncStep[];
    }): Promise<ExternalSyncRun> => fetchWithAuth(`/admin/tenants/${tenantId}/external-sync/runs`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    listExternalSyncRuns: (tenantId: string, limit = 20): Promise<ExternalSyncRun[]> =>
        fetchWithAuth(`/admin/tenants/${tenantId}/external-sync/runs?limit=${limit}`),
    cancelExternalSyncRun: (tenantId: string, runId: string): Promise<{ cancelling: boolean }> =>
        fetchWithAuth(`/admin/tenants/${tenantId}/external-sync/runs/${runId}/cancel`, { method: 'POST' }),
    startSnapshotExtract: (
        tenantId: string,
        data: { provider?: string; dateFrom?: string; dateTo?: string; fullResync?: boolean },
    ): Promise<ExternalSyncSnapshot> =>
        fetchWithAuth(`/admin/tenants/${tenantId}/external-sync/snapshots`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    listSnapshots: (tenantId: string, provider?: string): Promise<ExternalSyncSnapshot[]> =>
        fetchWithAuth(
            `/admin/tenants/${tenantId}/external-sync/snapshots${provider ? `?provider=${encodeURIComponent(provider)}` : ''}`,
        ),
    getSnapshot: (tenantId: string, id: string): Promise<ExternalSyncSnapshot> =>
        fetchWithAuth(`/admin/tenants/${tenantId}/external-sync/snapshots/${id}`),
    cancelSnapshotExtract: (tenantId: string, id: string): Promise<{ cancelling: boolean }> =>
        fetchWithAuth(`/admin/tenants/${tenantId}/external-sync/snapshots/${id}/cancel`, { method: 'POST' }),
    downloadSnapshotFile: (tenantId: string, id: string): Promise<{ blob: Blob; filename: string }> =>
        fetchBlobWithAuth(`/admin/tenants/${tenantId}/external-sync/snapshots/${id}/file`),
    uploadSnapshot: (tenantId: string, file: File, provider?: string): Promise<ExternalSyncSnapshot> => {
        const body = new FormData();
        body.append('file', file);
        const qs = provider ? `?provider=${encodeURIComponent(provider)}` : '';
        return fetchWithAuth(`/admin/tenants/${tenantId}/external-sync/snapshots/upload${qs}`, {
            method: 'POST',
            body,
        });
    },
    deleteSnapshot: (tenantId: string, id: string): Promise<{ deleted: boolean }> =>
        fetchWithAuth(`/admin/tenants/${tenantId}/external-sync/snapshots/${id}`, { method: 'DELETE' }),
    getMatchCandidates: (
        tenantId: string,
        snapshotId: string,
    ): Promise<{ manifest: MatchManifest; rows: CandidateRow[] }> =>
        fetchWithAuth(
            `/admin/tenants/${tenantId}/external-sync/match-candidates?snapshotId=${encodeURIComponent(snapshotId)}`,
        ),
    applyMatchDecisions: (
        tenantId: string,
        payload: {
            manifest: MatchManifest;
            rows: {
                entity: string;
                externalId: string;
                decision: string;
                matchId?: string | null;
                altIds?: string[];
                notes?: string;
            }[];
        },
    ): Promise<{ applied: number; skipped: number }> =>
        fetchWithAuth(`/admin/tenants/${tenantId}/external-sync/match-decisions`, {
            method: 'POST',
            body: JSON.stringify(payload),
            headers: { 'Content-Type': 'application/json' },
        }),
    // --- External ERP import, tenant-facing (Settings > Data Management).
    // Same shapes as the admin calls above; the tenant route resolves the
    // workspace from the session instead of taking a tenant id, and refuses
    // anything but the owner of a feature-enabled workspace.
    listMyExternalSyncProviders: (): Promise<ExternalSyncProvider[]> =>
        fetchWithAuth('/tenants/external-sync/providers'),
    getMyExternalSync: (provider?: string): Promise<ExternalSyncConnection | null> =>
        fetchWithAuth(`/tenants/external-sync${provider ? `?provider=${encodeURIComponent(provider)}` : ''}`),
    saveMyExternalSync: (data: {
        provider?: string;
        baseUrl: string;
        username: string;
        password?: string;
        storeId: string;
        documentPrefix?: string;
        enabled?: boolean;
        windowDays?: number;
        historyStartDate?: string;
    }): Promise<ExternalSyncConnection> => fetchWithAuth('/tenants/external-sync', {
        method: 'PUT',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteMyExternalSync: (provider?: string) =>
        fetchWithAuth(`/tenants/external-sync${provider ? `?provider=${encodeURIComponent(provider)}` : ''}`, { method: 'DELETE' }),
    testMyExternalSync: (data: { provider?: string; baseUrl: string; username: string; password?: string }): Promise<{
        ok: boolean;
        provider: string;
        organizationId: string;
        user: { name: string; username: string; role: string };
    }> => fetchWithAuth('/tenants/external-sync/test', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    startMyExternalSyncRun: (data: {
        provider?: string;
        snapshotId: string;
        dateFrom?: string;
        dateTo?: string;
        dryRun?: boolean;
        fullResync?: boolean;
        steps?: ExternalSyncStep[];
    }): Promise<ExternalSyncRun> => fetchWithAuth('/tenants/external-sync/runs', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    listMyExternalSyncRuns: (limit = 20): Promise<ExternalSyncRun[]> =>
        fetchWithAuth(`/tenants/external-sync/runs?limit=${limit}`),
    cancelMyExternalSyncRun: (runId: string): Promise<{ cancelling: boolean }> =>
        fetchWithAuth(`/tenants/external-sync/runs/${runId}/cancel`, { method: 'POST' }),
    startMySnapshotExtract: (data: {
        provider?: string;
        dateFrom?: string;
        dateTo?: string;
        fullResync?: boolean;
    }): Promise<ExternalSyncSnapshot> =>
        fetchWithAuth('/tenants/external-sync/snapshots', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    listMySnapshots: (provider?: string): Promise<ExternalSyncSnapshot[]> =>
        fetchWithAuth(`/tenants/external-sync/snapshots${provider ? `?provider=${encodeURIComponent(provider)}` : ''}`),
    getMySnapshot: (id: string): Promise<ExternalSyncSnapshot> =>
        fetchWithAuth(`/tenants/external-sync/snapshots/${id}`),
    cancelMySnapshotExtract: (id: string): Promise<{ cancelling: boolean }> =>
        fetchWithAuth(`/tenants/external-sync/snapshots/${id}/cancel`, { method: 'POST' }),
    downloadMySnapshotFile: (id: string): Promise<{ blob: Blob; filename: string }> =>
        fetchBlobWithAuth(`/tenants/external-sync/snapshots/${id}/file`),
    uploadMySnapshot: (file: File, provider?: string): Promise<ExternalSyncSnapshot> => {
        const body = new FormData();
        body.append('file', file);
        const qs = provider ? `?provider=${encodeURIComponent(provider)}` : '';
        return fetchWithAuth(`/tenants/external-sync/snapshots/upload${qs}`, { method: 'POST', body });
    },
    deleteMySnapshot: (id: string): Promise<{ deleted: boolean }> =>
        fetchWithAuth(`/tenants/external-sync/snapshots/${id}`, { method: 'DELETE' }),
    /** Proposed matches for the review. Reads the snapshot; writes nothing. */
    getMyMatchCandidates: (snapshotId: string): Promise<{ manifest: MatchManifest; rows: CandidateRow[] }> =>
        fetchWithAuth(`/tenants/external-sync/match-candidates?snapshotId=${encodeURIComponent(snapshotId)}`),
    /** The reviewed workbook. Rejected whole if any row is untrustworthy. */
    applyMyMatchDecisions: (payload: {
        manifest: MatchManifest;
        rows: { entity: string; externalId: string; decision: string; matchId?: string | null; altIds?: string[]; notes?: string }[];
    }): Promise<{ applied: number; skipped: number }> => fetchWithAuth('/tenants/external-sync/match-decisions', {
        method: 'POST',
        body: JSON.stringify(payload),
        headers: { 'Content-Type': 'application/json' },
    }),
    suspendTenant: (tenantId: string, reason?: string) => fetchWithAuth(`/admin/tenants/${tenantId}/suspend`, {
        method: 'PATCH',
        body: JSON.stringify({ reason }),
        headers: { 'Content-Type': 'application/json' },
    }),
    impersonateTenant: (tenantId: string) => fetchWithAuth(`/admin/tenants/${tenantId}/impersonate`, {
        method: 'POST',
    }),
    deleteAdminTenant: (tenantId: string, reason?: string) => fetchWithAuth(`/admin/tenants/${tenantId}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason }),
        headers: { 'Content-Type': 'application/json' },
    }),
    /**
     * `keep`: for `all`, the master data groups to leave alone (see `ClearDataGroups`).
     * `kept` comes back for a branch's `all`: its customers and suppliers a record elsewhere still names.
     */
    clearAdminTenantData: (
        tenantId: string,
        mode: 'transactions' | 'all',
        storeId?: string,
        keep: string[] = [],
    ): Promise<{
        cleared: 'transactions' | 'all';
        storeId?: string;
        storeName?: string;
        kept?: { customers: number; suppliers: number };
    }> => {
        const params = new URLSearchParams({ mode });
        if (storeId) params.set('storeId', storeId);
        if (keep.length) params.set('keep', keep.join(','));
        return fetchWithAuth(`/admin/tenants/${tenantId}/data?${params}`, {
            method: 'DELETE',
            body: JSON.stringify({ reason: 'Cleared by platform admin' }),
            headers: { 'Content-Type': 'application/json' },
        });
    },
    /** The whole workspace as one gzipped JSON file (`TenantBackupService`). */
    downloadAdminTenantBackup: (tenantId: string) => fetchBlobWithAuth(`/admin/tenants/${tenantId}/backup`),
    /**
     * Replace the workspace's data with a backup of the same workspace. `confirm`
     * is the workspace name as typed by the admin; the server checks it again.
     */
    restoreAdminTenantBackup: (tenantId: string, file: File, confirm: string): Promise<AdminTenantRestoreSummary> => {
        const body = new FormData();
        body.append('file', file);
        body.append('confirm', confirm);
        body.append('reason', 'Restored by platform admin');
        return fetchWithAuth(`/admin/tenants/${tenantId}/restore`, { method: 'POST', body });
    },
    createAdminTenant: (data: {
        ownerMode: 'new' | 'existing';
        ownerEmail?: string;
        ownerName?: string;
        ownerUserId?: string;
        tenantName: string;
        storeName: string;
        address?: string;
        businessType?: string;
        planCode: string;
        discountType?: 'PERCENTAGE' | 'FIXED';
        discountValue?: number;
    }) => fetchWithAuth('/admin/tenants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
    }),
    getTenantLedger: (tenantId: string) => fetchWithAuth(`/admin/tenants/${tenantId}/ledger`),
    getAdminTenantLedger: (params?: { tenantId?: string }) => {
        const query = new URLSearchParams();
        if (params?.tenantId) query.set('tenantId', params.tenantId);
        const suffix = query.toString() ? `?${query.toString()}` : '';
        return fetchWithAuth(`/admin/tenants/ledger${suffix}`);
    },
    // ── The platform's own books (Admin › Accounting) ────────────────────────
    // Separate from the `/accounting/*` calls below, which are a shop's ledger
    // and send a workspace header. These send none: the admin console has no
    // workspace, and the server resolves the platform's own books itself.
    getPlatformAccountingOverview: (params?: { from?: string; to?: string }) => {
        const query = new URLSearchParams();
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        const suffix = query.toString() ? `?${query.toString()}` : '';
        return fetchWithAuth(`/platform/accounting/overview${suffix}`);
    },
    syncPlatformAccounting: (data?: { from?: string; to?: string }) => fetchWithAuth('/platform/accounting/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data ?? {}),
    }),
    getPlatformExpenses: (params?: {
        categoryId?: string;
        from?: string;
        to?: string;
        search?: string;
        page?: number;
        limit?: number;
    }) => {
        const query = new URLSearchParams();
        if (params?.categoryId) query.set('categoryId', params.categoryId);
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        if (params?.search) query.set('search', params.search);
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        const suffix = query.toString() ? `?${query.toString()}` : '';
        return fetchWithAuth(`/platform/accounting/expenses${suffix}`);
    },
    createPlatformExpense: (data: {
        categoryId: string;
        amount: number;
        expenseDate: string;
        paidFrom?: string;
        vendor?: string;
        description?: string;
        reference?: string;
    }) => fetchWithAuth('/platform/accounting/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
    }),
    updatePlatformExpense: (id: string, data: Record<string, unknown>) => fetchWithAuth(`/platform/accounting/expenses/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
    }),
    deletePlatformExpense: (id: string) => fetchWithAuth(`/platform/accounting/expenses/${id}`, { method: 'DELETE' }),
    getPlatformExpenseCategories: () => fetchWithAuth('/platform/accounting/expense-categories'),
    createPlatformExpenseCategory: (data: { name: string; accountName: string; description?: string }) =>
        fetchWithAuth('/platform/accounting/expense-categories', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        }),
    updatePlatformExpenseCategory: (id: string, data: Record<string, unknown>) =>
        fetchWithAuth(`/platform/accounting/expense-categories/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        }),
    deletePlatformExpenseCategory: (id: string) =>
        fetchWithAuth(`/platform/accounting/expense-categories/${id}`, { method: 'DELETE' }),
    getPlatformAccountingAccounts: (params?: { type?: string; search?: string }) => {
        const query = new URLSearchParams();
        if (params?.type) query.set('type', params.type);
        if (params?.search) query.set('search', params.search);
        const suffix = query.toString() ? `?${query.toString()}` : '';
        return fetchWithAuth(`/platform/accounting/accounts${suffix}`);
    },
    getPlatformAccountingVouchers: (params?: { from?: string; to?: string; page?: number; limit?: number }) => {
        const query = new URLSearchParams();
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        const suffix = query.toString() ? `?${query.toString()}` : '';
        return fetchWithAuth(`/platform/accounting/vouchers${suffix}`);
    },
    getPlatformAccountingLedger: (accountId: string, params?: { from?: string; to?: string }) => {
        const query = new URLSearchParams();
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        const suffix = query.toString() ? `?${query.toString()}` : '';
        return fetchWithAuth(`/platform/accounting/ledger/${accountId}${suffix}`);
    },
    getPlatformAccountingReport: (
        report: 'profit-loss' | 'balance-sheet' | 'trial-balance',
        // `from`/`to` for the P&L, which covers a period; `asOfDate` for the
        // balance sheet and trial balance, which are a snapshot.
        params?: { from?: string; to?: string; asOfDate?: string },
    ) => {
        const query = new URLSearchParams();
        if (params?.from) query.set('from', params.from);
        if (params?.to) query.set('to', params.to);
        if (params?.asOfDate) query.set('asOfDate', params.asOfDate);
        const suffix = query.toString() ? `?${query.toString()}` : '';
        return fetchWithAuth(`/platform/accounting/reports/${report}${suffix}`);
    },
    getAdminTenantReminders: (params?: { tenantId?: string }) => {
        const query = new URLSearchParams();
        if (params?.tenantId) query.set('tenantId', params.tenantId);
        const suffix = query.toString() ? `?${query.toString()}` : '';
        return fetchWithAuth(`/admin/tenants/reminders${suffix}`);
    },
    recordTenantPayment: (
        tenantId: string,
        data: { amount: number; notes?: string; method?: string; occurredAt?: string },
    ) =>
        fetchWithAuth(`/admin/tenants/${tenantId}/payments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        }),
    recordTenantRefund: (
        tenantId: string,
        data: { amount: number; notes?: string; occurredAt?: string },
    ) =>
        fetchWithAuth(`/admin/tenants/${tenantId}/refunds`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        }),
    recordTenantFee: (
        tenantId: string,
        data: { amount: number; label?: string; notes?: string; occurredAt?: string },
    ) =>
        fetchWithAuth(`/admin/tenants/${tenantId}/fees`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        }),
    updateTenantLedgerEntry: (
        eventId: string,
        data: { amount?: number; label?: string; notes?: string; method?: string; occurredAt?: string },
    ) =>
        fetchWithAuth(`/admin/tenants/ledger/${eventId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        }),
    deleteTenantLedgerEntry: (eventId: string) =>
        fetchWithAuth(`/admin/tenants/ledger/${eventId}`, { method: 'DELETE' }),
    sellTenantSmsCredits: (tenantId: string, data: { credits: number; amount?: number; notes?: string }) =>
        fetchWithAuth(`/admin/tenants/${tenantId}/sms-credits`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        }),
    sellTenantMessagingCredits: (
        tenantId: string,
        data: { channel: MessagingChannel; credits: number; amount?: number; notes?: string },
    ) =>
        fetchWithAuth(`/admin/tenants/${tenantId}/messaging-credits`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        }),
    sellTenantAiCredits: (tenantId: string, data: { credits: number; amount?: number; notes?: string }) =>
        fetchWithAuth(`/admin/tenants/${tenantId}/ai-credits`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        }),
    getAdminTenantAddons: (tenantId: string): Promise<AdminTenantAddonSubscription[]> =>
        fetchWithAuth(`/admin/tenants/${tenantId}/addons`),
    grantAdminTenantAddon: (
        tenantId: string,
        data: { addonCode: string; durationDays?: number; notes?: string },
    ): Promise<AdminTenantAddonSubscription[]> => fetchWithAuth(`/admin/tenants/${tenantId}/addons`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
    }),
    revokeAdminTenantAddon: (tenantId: string, addonCode: string): Promise<AdminTenantAddonSubscription[]> =>
        fetchWithAuth(`/admin/tenants/${tenantId}/addons/${encodeURIComponent(addonCode)}`, {
            method: 'DELETE',
        }),
    lookupAdminUser: (email: string) =>
        fetchWithAuth(`/admin/users/lookup?email=${encodeURIComponent(email)}`),
    /**
     * The platform team's own workspace, provisioned on first call. Its id is
     * what scopes the project pages when the tab is in the admin console — see
     * `resolveTenantHeader`.
     */
    getPlatformWorkspace: (): Promise<PlatformWorkspace> => fetchWithAuth('/platform/workspace'),
    getAdminMetrics: () => fetchWithAuth('/admin/metrics'),
    getSystemHealth: () => fetchWithAuth('/admin/system-health'),
    getAdminAuditLogs: (params?: {
        scope?: 'platform' | 'tenant' | 'all';
        tenant_id?: string;
        entity?: string;
        action?: string;
        user_id?: string;
        from?: string;
        to?: string;
        limit?: number;
        offset?: number;
    }) => {
        const q = new URLSearchParams();
        if (params?.scope) q.set('scope', params.scope);
        if (params?.tenant_id) q.set('tenant_id', params.tenant_id);
        if (params?.entity) q.set('entity', params.entity);
        if (params?.action) q.set('action', params.action);
        if (params?.user_id) q.set('user_id', params.user_id);
        if (params?.from) q.set('from', params.from);
        if (params?.to) q.set('to', params.to);
        if (params?.limit) q.set('limit', String(params.limit));
        if (params?.offset) q.set('offset', String(params.offset));
        const query = q.toString();
        return fetchWithAuth(`/admin/audit-logs${query ? `?${query}` : ''}`);
    },
    getAdminRecordHistory: (params?: {
        tenant_id?: string;
        entity_type?: string;
        entity_id?: string;
        action?: string;
        q?: string;
        from?: string;
        to?: string;
        limit?: number;
        offset?: number;
    }) => {
        const q = new URLSearchParams();
        for (const [key, value] of Object.entries(params ?? {})) {
            if (value !== undefined && value !== '') q.set(key, String(value));
        }
        const query = q.toString();
        return fetchWithAuth(`/admin/record-history${query ? `?${query}` : ''}`);
    },
    getAdminRecordHistoryEntry: (id: string) => fetchWithAuth(`/admin/record-history/${id}`),
    getRecordHistorySettings: () => fetchWithAuth('/admin/platform-settings/record_history'),
    updateRecordHistorySettings: (settings: Record<string, string>) =>
        fetchWithAuth('/admin/platform-settings/record_history', {
            method: 'PATCH',
            body: JSON.stringify({ settings }),
            headers: { 'Content-Type': 'application/json' },
        }),
    getSystemHealthJobs: () => fetchWithAuth('/admin/system-health/jobs'),
    /** Page views this browser timed. `keepalive` lets the last batch out as the tab closes. */
    recordPageTimings: (samples: PageTimingSample[]) =>
        fetchWithAuth('/page-timings', { method: 'POST', body: JSON.stringify({ samples }), keepalive: true }),
    getPageTimingSummary: (params: { days: PageTimingWindow; navType?: NavType | null }): Promise<PageTimingSummary> => {
        const query = new URLSearchParams({ days: String(params.days) });
        if (params.navType) query.set('nav_type', params.navType);
        return fetchWithAuth(`/admin/page-timings?${query}`);
    },
    getAdminUsers: (params?: { search?: string; isAdmin?: boolean }) => {
        const query = new URLSearchParams();
        if (params?.search) query.set('search', params.search);
        if (params?.isAdmin !== undefined) query.set('isAdmin', String(params.isAdmin));
        return fetchAllPages(`/admin/users${query.toString() ? `?${query.toString()}` : ''}`);
    },
    promoteUser: (userId: string) => fetchWithAuth(`/admin/users/${userId}/promote`, { method: 'POST' }),
    demoteUser: (userId: string) => fetchWithAuth(`/admin/users/${userId}/promote`, { method: 'DELETE' }),
    createPlatformAdminUser: (data: {
        email: string;
        password: string;
        name?: string;
        mobile?: string;
        mobile_country_code?: string;
        platform_role?: PlatformRole;
    }) => fetchWithAuth('/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
    }),
    updatePlatformAdminUser: (userId: string, data: {
        email?: string;
        name?: string;
        mobile?: string;
        mobile_country_code?: string;
        platform_role?: PlatformRole;
    }) => fetchWithAuth(`/admin/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
    }),
    deletePlatformAdminUser: (userId: string) => fetchWithAuth(`/admin/users/${userId}`, { method: 'DELETE' }),
    resetPlatformAdminUserPassword: (userId: string, newPassword: string) =>
        fetchWithAuth(`/admin/users/${userId}/reset-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ newPassword }),
        }),
    sendPlatformAdminUserResetEmail: (userId: string) =>
        fetchWithAuth(`/admin/users/${userId}/send-reset-email`, { method: 'POST' }),
    getMeet71Directory: () => fetchWithAuth('/meet71/directory'),
    getMeet71Presence: () => fetchWithAuth('/meet71/presence'),
    startMeet71Call: (data: { to: string; mode?: 'voice' | 'video' }) =>
        fetchWithAuth('/meet71/calls', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        }),
    getMeet71Admin: () => fetchWithAuth('/admin/meet71'),
    addMeet71Allowlist: (pattern: string) =>
        fetchWithAuth('/admin/meet71/allowlist', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pattern }),
        }),
    deleteMeet71Allowlist: (id: string) =>
        fetchWithAuth(`/admin/meet71/allowlist/${id}`, { method: 'DELETE' }),
    patchMeet71Member: (
        email: string,
        data: { canCreateRoom?: boolean; inviteQuota?: number; isAdmin?: boolean },
    ) =>
        fetchWithAuth(`/admin/meet71/members/${encodeURIComponent(email)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        }),
    deleteMeet71Member: (email: string) =>
        fetchWithAuth(`/admin/meet71/members/${encodeURIComponent(email)}`, { method: 'DELETE' }),
    deleteMeet71Denial: (email: string) =>
        fetchWithAuth(`/admin/meet71/denials/${encodeURIComponent(email)}`, { method: 'DELETE' }),
    patchMeet71Room: (code: string, data: { createdByEmail?: string; coHostEmails?: string[] }) =>
        fetchWithAuth(`/admin/meet71/rooms/${encodeURIComponent(code)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        }),
    /** Archived referees are excluded unless `include_archived` is set. */
    getAdminReferees: (params?: { include_archived?: boolean }) => {
        const suffix = params?.include_archived ? '?include_archived=true' : '';
        return fetchWithAuth(`/admin/referrals/referees${suffix}`);
    },
    createAdminReferee: (data: {
        name: string;
        email: string;
        phone?: string;
        commission_rate: number;
        signup_discount: number;
        notes?: string;
    }) => fetchWithAuth('/admin/referrals/referees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
    }),
    getAdminReferee: (id: string) => fetchWithAuth(`/admin/referrals/referees/${id}`),
    updateAdminReferee: (id: string, data: {
        name?: string;
        email?: string;
        phone?: string;
        referral_code?: string;
        commission_rate?: number;
        signup_discount?: number;
        is_active?: boolean;
        notes?: string;
    }) => fetchWithAuth(`/admin/referrals/referees/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
    }),
    deleteAdminReferee: (id: string) =>
        fetchWithAuth(`/admin/referrals/referees/${id}`, { method: 'DELETE' }),
    getAdminRefereeLedger: (id: string) => fetchWithAuth(`/admin/referrals/referees/${id}/ledger`),
    recordAdminRefereePayment: (id: string, data: {
        /** Omit to settle exactly what the selected commissions are worth. */
        amount?: number;
        /** Required to record a payout that does not settle the full amount owed. */
        allow_partial?: boolean;
        method?: string;
        reference?: string;
        notes?: string;
        commission_ids?: string[];
        /** Settles the partner's own payout request in the same call. */
        payout_request_id?: string;
    }) => fetchWithAuth(`/admin/referrals/referees/${id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
    }),
    getRefereePortalLedger: () => fetchWithAuth('/referrals/me/ledger'),
    getRefereePayoutProfile: () => fetchWithAuth('/referrals/me/payout-profile'),
    updateRefereePayoutProfile: (data: {
        payout_method: RefereePayoutMethod;
        payout_account_name?: string;
        payout_account_number: string;
        payout_bank_name?: string;
        payout_branch?: string;
    }) => fetchWithAuth('/referrals/me/payout-profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
    }),
    getRefereePayoutRequests: () => fetchWithAuth('/referrals/me/payout-requests'),
    /** Omit `amount` to request the whole balance due. */
    createRefereePayoutRequest: (data: { amount?: number; note?: string }) =>
        fetchWithAuth('/referrals/me/payout-requests', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        }),
    cancelRefereePayoutRequest: (id: string) =>
        fetchWithAuth(`/referrals/me/payout-requests/${id}/cancel`, { method: 'POST' }),
    getAdminPayoutRequests: (params?: { status?: RefereePayoutRequestStatus; referee_id?: string }) => {
        const query = new URLSearchParams();
        if (params?.status) query.set('status', params.status);
        if (params?.referee_id) query.set('referee_id', params.referee_id);
        const suffix = query.toString() ? `?${query.toString()}` : '';
        return fetchWithAuth(`/admin/referrals/payout-requests${suffix}`);
    },
    approveAdminPayoutRequest: (id: string) =>
        fetchWithAuth(`/admin/referrals/payout-requests/${id}/approve`, { method: 'POST' }),
    rejectAdminPayoutRequest: (id: string, reason: string) =>
        fetchWithAuth(`/admin/referrals/payout-requests/${id}/reject`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason }),
        }),
    sendAdminRefereeInvite: (id: string) =>
        fetchWithAuth(`/admin/referrals/referees/${id}/send-invite`, { method: 'POST' }),
    /**
     * Businesses an admin can credit to a partner. Already-credited tenants come
     * back too, carrying `attached_to` — the picker shows who holds them rather
     * than pretending they do not exist.
     */
    getAdminAttachableTenants: (params?: { search?: string }) => {
        const query = new URLSearchParams();
        if (params?.search) query.set('search', params.search);
        const suffix = query.toString() ? `?${query.toString()}` : '';
        return fetchWithAuth(`/admin/referrals/attachable-tenants${suffix}`);
    },
    /** Credits an existing business to a partner. Omit the rates to use the partner's current terms. */
    attachAdminRefereeTenant: (id: string, data: {
        tenant_id: string;
        discount_pct?: number;
        commission_pct?: number;
    }) => fetchWithAuth(`/admin/referrals/referees/${id}/signups`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
    }),
    /** Undoes an attribution. Refused once the commission has left PENDING. */
    detachAdminReferralSignup: (signupId: string) =>
        fetchWithAuth(`/admin/referrals/signups/${signupId}`, { method: 'DELETE' }),
    /** Paged: returns `{ items, total, limit, offset, has_more }`, not a bare array. */
    getAdminReferralCommissions: (params?: {
        referee_id?: string;
        status?: ReferralCommissionStatus;
        limit?: number;
        offset?: number;
    }) => {
        const query = new URLSearchParams();
        if (params?.referee_id) query.set('referee_id', params.referee_id);
        if (params?.status) query.set('status', params.status);
        if (params?.limit !== undefined) query.set('limit', String(params.limit));
        if (params?.offset !== undefined) query.set('offset', String(params.offset));
        const suffix = query.toString() ? `?${query.toString()}` : '';
        return fetchWithAuth(`/admin/referrals/commissions${suffix}`);
    },
    getAdminFeedback: (params?: { type?: string; search?: string; page?: number; limit?: number }) => {
        const query = new URLSearchParams();
        if (params?.type) query.set('type', params.type);
        if (params?.search) query.set('search', params.search);
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        return fetchWithAuth(`/admin/feedback${query.toString() ? `?${query.toString()}` : ''}`);
    },
    // Feedback automation (propose plan -> admin approve -> implement -> PR -> rollback)
    getAdminFeedbackDetail: (id: string) => fetchWithAuth(`/admin/feedback/${id}`),
    saveFeedbackInstruction: (id: string, instruction: string) =>
        fetchWithAuth(`/admin/feedback/${id}/instruction`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ instruction }),
        }),
    proposeFeedbackPlan: (id: string) => fetchWithAuth(`/admin/feedback/${id}/propose-plan`, { method: 'POST' }),
    reviewFeedbackPlan: (
        planId: string,
        data: { decision: 'APPROVE' | 'REQUEST_CHANGES'; comment?: string; confirmMigration?: boolean },
    ) =>
        fetchWithAuth(`/admin/feedback/plans/${planId}/review`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        }),
    implementFeedbackNow: (id: string) => fetchWithAuth(`/admin/feedback/${id}/implement`, { method: 'POST' }),
    getFeedbackPrStatus: (id: string) => fetchWithAuth(`/admin/feedback/${id}/pr-status`),
    mergeFeedback: (id: string) => fetchWithAuth(`/admin/feedback/${id}/merge`, { method: 'POST' }),
    rollbackFeedback: (id: string) => fetchWithAuth(`/admin/feedback/${id}/rollback`, { method: 'POST' }),
    // Support chat (shop owner)
    getSupportThreads: (params?: { search?: string; status?: string; category?: string }) => {
        const query = new URLSearchParams();
        if (params?.search) query.set('search', params.search);
        if (params?.status) query.set('status', params.status);
        if (params?.category) query.set('category', params.category);
        return fetchWithAuth(`/support/threads${query.toString() ? `?${query.toString()}` : ''}`);
    },
    /**
     * JSON when there is nothing to attach; otherwise FormData, so the
     * browser sets the multipart boundary itself. Voice notes are just files
     * here — the server tells them apart by their audio type.
     */
    createSupportThread: (data: {
        category?: 'support' | 'bug' | 'feature' | 'general';
        subject?: string;
        body: string;
        page?: string;
        attachments?: File[];
    }) => {
        const { attachments, ...fields } = data;
        if (!attachments?.length) {
            return fetchWithAuth('/support/threads', {
                method: 'POST',
                body: JSON.stringify(fields),
                headers: { 'Content-Type': 'application/json' },
            });
        }
        const body = new FormData();
        for (const [key, value] of Object.entries(fields)) {
            if (value !== undefined && value !== '') body.append(key, value);
        }
        for (const file of attachments) body.append('attachments', file, file.name);
        return fetchWithAuth('/support/threads', { method: 'POST', body });
    },
    /**
     * Live thread changes for this workspace. Each frame is a nudge to re-read
     * a thread, never the thread itself — see `openAuthedStream`.
     */
    openSupportStream: (handlers: StreamHandlers) => openAuthedStream('/support/stream', handlers),
    getSupportMessages: (threadId: string) => fetchWithAuth(`/support/threads/${threadId}/messages`),
    sendSupportMessage: (threadId: string, body: string) =>
        fetchWithAuth(`/support/threads/${threadId}/messages`, {
            method: 'POST',
            body: JSON.stringify({ body }),
            headers: { 'Content-Type': 'application/json' },
        }),
    // Support chat (admin)
    getAdminSupportThreads: (params?: {
        status?: string;
        search?: string;
        category?: string;
        kind?: string;
        tenantId?: string;
        userId?: string;
        page?: number;
        limit?: number;
    }) => {
        const query = new URLSearchParams();
        if (params?.status) query.set('status', params.status);
        if (params?.search) query.set('search', params.search);
        if (params?.category) query.set('category', params.category);
        if (params?.kind) query.set('kind', params.kind);
        if (params?.tenantId) query.set('tenantId', params.tenantId);
        if (params?.userId) query.set('userId', params.userId);
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        return fetchWithAuth(`/admin/support/threads${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getAdminSupportFilters: (tenantId?: string) =>
        fetchWithAuth(`/admin/support/filters${tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''}`),
    getAdminSupportMessages: (threadId: string) =>
        fetchWithAuth(`/admin/support/threads/${threadId}/messages`),
    sendAdminSupportMessage: (threadId: string, body: string) =>
        fetchWithAuth(`/admin/support/threads/${threadId}/messages`, {
            method: 'POST',
            body: JSON.stringify({ body }),
            headers: { 'Content-Type': 'application/json' },
        }),
    resolveThread: (threadId: string) =>
        fetchWithAuth(`/admin/support/threads/${threadId}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: 'resolved' }),
            headers: { 'Content-Type': 'application/json' },
        }),
    reopenThread: (threadId: string) =>
        fetchWithAuth(`/admin/support/threads/${threadId}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: 'open' }),
            headers: { 'Content-Type': 'application/json' },
        }),
    // Team & permissions (tenant-scoped staff management)
    getTeamRoles: () => fetchWithAuth('/team/roles'),
    createTeamRole: (data: {
        name: string;
        description?: string;
        permissions: string[];
        recordScope?: 'ALL' | 'PROJECT' | 'OWN';
        /** null clears the role's profile; omitted leaves it as it is. */
        preference_profile_id?: string | null;
    }) =>
        fetchWithAuth('/team/roles', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateTeamRole: (
        id: string,
        data: {
            name?: string;
            description?: string;
            permissions?: string[];
            recordScope?: 'ALL' | 'PROJECT' | 'OWN';
            preference_profile_id?: string | null;
        },
    ) =>
        fetchWithAuth(`/team/roles/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteTeamRole: (id: string) => fetchWithAuth(`/team/roles/${id}`, { method: 'DELETE' }),
    getTeamMembers: () => fetchAllPages('/team/members'),
    getTeamMember: (userId: string) => fetchWithAuth(`/team/members/${userId}`),
    getTeamStores: () => fetchWithAuth('/team/stores'),
    getTeamInvitations: () => fetchWithAuth('/team/invitations'),
    // `tenantRoleIds` carries the whole set — the invitee's access is the union of
    // every role in it, and the first is their primary role.
    sendTeamInvitation: (data: { email: string; tenantRoleIds: string[]; employeeId?: string }) => fetchWithAuth('/team/invitations', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    revokeTeamInvitation: (id: string) => fetchWithAuth(`/team/invitations/${id}`, { method: 'DELETE' }),
    updateMemberRoles: (userId: string, data: { tenantRoleIds: string[] }) =>
        fetchWithAuth(`/team/members/${userId}/roles`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    grantMemberStoreAccess: (
        userId: string,
        data: { storeId: string; accessLevel: 'STORE_ONLY' | 'MULTI_STORE_CAPABLE'; seedDefaults?: boolean },
    ) =>
        fetchWithAuth(`/team/members/${userId}/stores`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    revokeMemberStoreAccess: (userId: string, storeId: string) =>
        fetchWithAuth(`/team/members/${userId}/stores/${storeId}`, { method: 'DELETE' }),
    setMemberStorePermissions: (userId: string, storeId: string, permissions: string[]) =>
        fetchWithAuth(`/team/members/${userId}/stores/${storeId}/permissions`, {
            method: 'PUT',
            body: JSON.stringify({ permissions }),
            headers: { 'Content-Type': 'application/json' },
        }),
    removeMember: (userId: string) => fetchWithAuth(`/team/members/${userId}`, { method: 'DELETE' }),
    /**
     * The network read behind the shared `me` cache. Call `useMe()` or
     * `fetchMe()` from `@/hooks/use-me` instead: this one always costs a round
     * trip, and the cache exists so that nobody pays it twice.
     */
    getMe: () => fetchWithAuth('/auth/me'),
    getNavLayout: (scope: 'tenant' | 'platform_admin') =>
        fetchWithAuth(`/navigation/layout?scope=${scope}`),
    getAdminNavLayout: (scope: 'tenant' | 'platform_admin') =>
        fetchWithAuth(`/admin/navigation/layout/${scope}`),
    getAdminNavRegistry: () => fetchWithAuth('/admin/navigation/registry'),
    saveAdminNavLayout: (scope: 'tenant' | 'platform_admin', layout: unknown[]) =>
        fetchWithAuth(`/admin/navigation/layout/${scope}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ layout }),
        }),
    resetAdminNavLayout: (scope: 'tenant' | 'platform_admin') =>
        fetchWithAuth(`/admin/navigation/layout/${scope}/reset`, { method: 'POST' }),
    getAdminTenantNavOverrides: () => fetchWithAuth('/admin/navigation/tenant-overrides'),
    getAdminTenantNavOverride: (tenantId: string) =>
        fetchWithAuth(`/admin/navigation/tenant-overrides/${tenantId}`),
    resetAdminTenantNavLayout: (tenantId: string) =>
        fetchWithAuth(`/admin/navigation/tenant-overrides/${tenantId}/reset`, { method: 'POST' }),
    resetAllAdminTenantNavLayouts: () =>
        fetchWithAuth('/admin/navigation/tenant-overrides/reset-all', { method: 'POST' }),
    getAdminSubscriptionPlans: () => fetchWithAuth('/admin/subscription-plans'),
    getAdminSubscriptionPlanRegistry: () => fetchWithAuth('/admin/subscription-plans/registry'),
    updateAdminSubscriptionPlan: (code: string, payload: unknown) =>
        fetchWithAuth(`/admin/subscription-plans/${code}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        }),
    getAdminAddonModules: () => fetchWithAuth('/admin/addon-modules'),
    getAdminAddonModule: (id: string) => fetchWithAuth(`/admin/addon-modules/${id}`),
    createAdminAddonModule: (payload: unknown) =>
        fetchWithAuth('/admin/addon-modules', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        }),
    updateAdminAddonModule: (id: string, payload: unknown) =>
        fetchWithAuth(`/admin/addon-modules/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        }),
    getAddonCatalog: () => fetchWithAuth('/addon-modules'),
    getMyAddonSubscriptions: () => fetchWithAuth('/addon-modules/mine'),
    cancelAddonAtPeriodEnd: (code: string) =>
        fetchWithAuth(`/addon-modules/${code}/cancel-at-period-end`, { method: 'POST' }),
    updateProfile: (data: { name?: string; preferred_locale?: SupportedLocaleCode }) => fetchWithAuth('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getTenantDashboardSettings: () => fetchWithAuth('/tenants/dashboard-settings'),
    // Typed off the shared list so a new variant cannot be added on one side only —
    // the backend DTO validates against the same constant.
    updateTenantDashboardSettings: (data: { dashboard_preference: DashboardPreference }) =>
        fetchWithAuth('/tenants/dashboard-settings', {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    // The business apps the owner hid from the rail and Home (app shell).
    getTenantAppSettings: (): Promise<{ hidden_apps: string[] }> => fetchWithAuth('/tenants/app-settings'),
    updateTenantAppSettings: (data: { hidden_apps: string[] }): Promise<{ hidden_apps: string[] }> =>
        fetchWithAuth('/tenants/app-settings', {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    // One count per app for the Home tiles; the header branch unless one is given.
    getHomePulse: (params?: { storeId?: string }): Promise<Record<string, { count: number; href: string }>> =>
        fetchWithAuth(`/home/pulse${params?.storeId ? `?storeId=${encodeURIComponent(params.storeId)}` : ''}`),
    getTenantLocalizationSettings: () => fetchWithAuth('/tenants/localization-settings'),
    updateTenantLocalizationSettings: (data: { default_locale?: SupportedLocaleCode; timezone?: string }) => fetchWithAuth('/tenants/localization-settings', {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    /** Readable by every member: the change-password form renders these rules. */
    getTenantPasswordPolicy: (): Promise<PasswordPolicy> => fetchWithAuth('/tenants/password-policy'),
    updateTenantPasswordPolicy: (data: Partial<PasswordPolicy>): Promise<PasswordPolicy> =>
        fetchWithAuth('/tenants/password-policy', {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    changePassword: (data: { currentPassword: string; newPassword: string }) => fetchWithAuth('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    setup2FA: () => fetchWithAuth('/auth/2fa/setup', { method: 'POST' }),
    enable2FA: (code: string) => fetchWithAuth('/auth/2fa/enable', {
        method: 'POST',
        body: JSON.stringify({ code }),
        headers: { 'Content-Type': 'application/json' },
    }),
    disable2FA: (code: string) => fetchWithAuth('/auth/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({ code }),
        headers: { 'Content-Type': 'application/json' },
    }),
    // Warranty Claims
    lookupWarrantySerial: (serialNumber: string) =>
        fetchWithAuth(`/warranty-claims/lookup?serialNumber=${encodeURIComponent(serialNumber)}`),
    getWarrantyClaims: (params?: BranchListParams) => fetchAllPages(withCreatedRange('/warranty-claims', params)),
    getWarrantyClaimsList: warrantyClaimsList.list,
    getWarrantyClaimsListSummary: warrantyClaimsList.summary,
    // Delivery orders
    getDeliveriesList: (params: DeliveryListFilterParams & PurchaseDocumentPageParams) => {
        const query = new URLSearchParams();
        if (params.page) query.set('page', String(params.page));
        if (params.limit) query.set('limit', String(params.limit));
        if (params.sortBy) query.set('sortBy', params.sortBy);
        if (params.sortDir) query.set('sortDir', params.sortDir);
        setDeliveryListParams(query, params);
        return fetchPaginated(`/delivery?${query.toString()}`);
    },
    getDeliveriesListSummary: (params: DeliveryListFilterParams): Promise<DeliveryListSummary> => {
        const query = new URLSearchParams();
        setDeliveryListParams(query, params);
        return fetchWithAuth(`/delivery/summary?${query.toString()}`);
    },
    /** Driver names used on earlier deliveries, for the Driver chip. */
    getDeliveryDrivers: (): Promise<string[]> => fetchWithAuth('/delivery/drivers'),
    createDelivery: (data: DeliveryInput) => fetchWithAuth('/delivery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
    }),
    updateDelivery: (id: string, data: DeliveryInput) => fetchWithAuth(`/delivery/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
    }),
    cancelDelivery: (id: string) => fetchWithAuth(`/delivery/${id}`, { method: 'DELETE' }),
    getWarrantyClaim: (id: string) => fetchWithAuth(`/warranty-claims/${id}`),
    createWarrantyClaim: (data: any) => fetchWithAuth('/warranty-claims', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateWarrantyClaimStatus: (id: string, data: { status: string; resolutionNotes?: string; replacementSerialNumber?: string }) =>
        fetchWithAuth(`/warranty-claims/${id}/status`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    // Employees
    getEmployees: (params?: { search?: string; status?: string; departmentId?: string; storeId?: string }) => {
        const query = new URLSearchParams();
        if (params?.search) query.set('search', params.search);
        if (params?.status) query.set('status', params.status);
        if (params?.departmentId) query.set('departmentId', params.departmentId);
        if (params?.storeId) query.set('storeId', params.storeId);
        return fetchAllPages(`/employees${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getEmployee: (id: string) => fetchWithAuth(`/employees/${id}`),
    createEmployee: (data: any) => fetchWithAuth('/employees', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateEmployee: (id: string, data: any) => fetchWithAuth(`/employees/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteEmployee: (id: string) => fetchWithAuth(`/employees/${id}`, { method: 'DELETE' }),
    grantEmployeePortalAccess: (id: string) =>
        fetchWithAuth(`/employees/${id}/portal-access`, { method: 'POST' }),
    revokeEmployeePortalAccess: (id: string) =>
        fetchWithAuth(`/employees/${id}/portal-access/revoke`, { method: 'PATCH' }),

    // Employee login. `password` comes back on create and reset only — it is
    // stored as a hash, so the response is the one place it can ever be read.
    createEmployeeLogin: (id: string): Promise<EmployeeLoginState & { password: string }> =>
        fetchWithAuth(`/employees/${id}/login`, { method: 'POST' }),
    resetEmployeeLoginPassword: (id: string): Promise<EmployeeLoginState & { password: string }> =>
        fetchWithAuth(`/employees/${id}/login/reset-password`, { method: 'POST' }),
    revokeEmployeeLogin: (id: string): Promise<EmployeeLoginState> =>
        fetchWithAuth(`/employees/${id}/login`, { method: 'DELETE' }),

    // Holidays & work schedules (HRIS Phase 2)
    getHolidays: (year?: number) =>
        fetchWithAuth(`/hr/holidays${year ? `?year=${year}` : ''}`),
    createHoliday: (data: { date: string; name: string }) => fetchWithAuth('/hr/holidays', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateHoliday: (id: string, data: { date?: string; name?: string }) =>
        fetchWithAuth(`/hr/holidays/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteHoliday: (id: string) => fetchWithAuth(`/hr/holidays/${id}`, { method: 'DELETE' }),

    // Whole-year holiday management
    getHolidaySuggestions: (year: number) => fetchWithAuth(`/hr/holidays/suggestions?year=${year}`),
    bulkCreateHolidays: (data: { items: { date: string; name: string }[]; overwrite?: boolean }) =>
        fetchWithAuth('/hr/holidays/bulk', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    copyHolidayYear: (data: { from_year: number; to_year: number; overwrite?: boolean }) =>
        fetchWithAuth('/hr/holidays/copy-year', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    clearHolidayYear: (year: number) =>
        fetchWithAuth(`/hr/holidays/year/${year}`, { method: 'DELETE' }),

    getWorkSchedules: () => fetchWithAuth('/hr/work-schedules'),
    getWorkSchedule: (id: string) => fetchWithAuth(`/hr/work-schedules/${id}`),
    createWorkSchedule: (data: any) => fetchWithAuth('/hr/work-schedules', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateWorkSchedule: (id: string, data: any) => fetchWithAuth(`/hr/work-schedules/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteWorkSchedule: (id: string) => fetchWithAuth(`/hr/work-schedules/${id}`, { method: 'DELETE' }),
    assignWorkSchedule: (data: { employee_id: string; schedule_id: string; effective_from: string }) =>
        fetchWithAuth('/hr/work-schedules/assign', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    getEmployeeSchedules: (employeeId: string) =>
        fetchWithAuth(`/hr/employees/${employeeId}/schedules`),

    // Recruitment — job posts, applicants, and the applications between them.
    getRecruitmentSummary: () => fetchWithAuth('/hr/recruitment/summary'),

    getJobPosts: (params?: { search?: string; status?: string; department_id?: string }) => {
        const query = new URLSearchParams();
        if (params?.search) query.set('search', params.search);
        if (params?.status) query.set('status', params.status);
        if (params?.department_id) query.set('department_id', params.department_id);
        const suffix = query.toString();
        return fetchWithAuth(`/hr/recruitment/job-posts${suffix ? `?${suffix}` : ''}`);
    },
    getJobPost: (id: string) => fetchWithAuth(`/hr/recruitment/job-posts/${id}`),
    createJobPost: (data: any) => fetchWithAuth('/hr/recruitment/job-posts', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateJobPost: (id: string, data: any) => fetchWithAuth(`/hr/recruitment/job-posts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteJobPost: (id: string) => fetchWithAuth(`/hr/recruitment/job-posts/${id}`, { method: 'DELETE' }),

    getApplicants: (search?: string) =>
        fetchWithAuth(`/hr/recruitment/applicants${search ? `?search=${encodeURIComponent(search)}` : ''}`),
    getApplicant: (id: string) => fetchWithAuth(`/hr/recruitment/applicants/${id}`),
    createApplicant: (data: any) => fetchWithAuth('/hr/recruitment/applicants', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateApplicant: (id: string, data: any) => fetchWithAuth(`/hr/recruitment/applicants/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteApplicant: (id: string) => fetchWithAuth(`/hr/recruitment/applicants/${id}`, { method: 'DELETE' }),

    getJobApplications: (params?: { job_post_id?: string; applicant_id?: string; stage?: string; stages?: string; search?: string }) => {
        const query = new URLSearchParams();
        for (const [key, value] of Object.entries(params ?? {})) {
            if (value) query.set(key, value);
        }
        const suffix = query.toString();
        return fetchWithAuth(`/hr/recruitment/applications${suffix ? `?${suffix}` : ''}`);
    },
    getJobApplication: (id: string) => fetchWithAuth(`/hr/recruitment/applications/${id}`),
    createJobApplication: (data: any) => fetchWithAuth('/hr/recruitment/applications', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateJobApplication: (id: string, data: any) => fetchWithAuth(`/hr/recruitment/applications/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    changeJobApplicationStage: (id: string, data: { stage: string; note?: string; rejection_reason?: string }) =>
        fetchWithAuth(`/hr/recruitment/applications/${id}/stage`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    hireJobApplicant: (id: string, data: any) => fetchWithAuth(`/hr/recruitment/applications/${id}/hire`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteJobApplication: (id: string) =>
        fetchWithAuth(`/hr/recruitment/applications/${id}`, { method: 'DELETE' }),

    // Employee self-service portal. Every endpoint resolves the employee from
    // the token, so none of these take an employee id.
    getMyProfile: () => fetchWithAuth('/employee-portal/me'),
    getMySummary: (params?: { year?: number; month?: number }) => {
        const query = new URLSearchParams();
        if (params?.year) query.set('year', String(params.year));
        if (params?.month) query.set('month', String(params.month));
        return fetchWithAuth(`/employee-portal/summary${query.toString() ? `?${query}` : ''}`);
    },
    getMyAttendance: (params?: { year?: number; month?: number }) => {
        const query = new URLSearchParams();
        if (params?.year) query.set('year', String(params.year));
        if (params?.month) query.set('month', String(params.month));
        return fetchWithAuth(`/employee-portal/attendance${query.toString() ? `?${query}` : ''}`);
    },
    getMyToday: () => fetchWithAuth('/employee-portal/attendance/today'),
    checkIn: (location?: { latitude: number; longitude: number }) =>
        fetchWithAuth('/employee-portal/attendance/check-in', {
            method: 'POST',
            body: JSON.stringify(location ?? {}),
            headers: { 'Content-Type': 'application/json' },
        }),
    checkOut: (location?: { latitude: number; longitude: number }) =>
        fetchWithAuth('/employee-portal/attendance/check-out', {
            method: 'POST',
            body: JSON.stringify(location ?? {}),
            headers: { 'Content-Type': 'application/json' },
        }),

    getAttendanceSettings: () => fetchWithAuth('/attendance/settings'),
    updateAttendanceSettings: (data: {
        self_service_enabled?: boolean;
        geofence_enabled?: boolean;
        geofence_radius_m?: number;
        grace_minutes?: number;
    }) => fetchWithAuth('/attendance/settings', {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),

    getMyLeaveBalances: (year?: number) =>
        fetchWithAuth(`/employee-portal/leave-balances${year ? `?year=${year}` : ''}`),
    getMyLeaveRequests: () => fetchWithAuth('/employee-portal/leave-requests'),
    applyForLeave: (data: {
        leave_type_id: string; start_date: string; end_date: string; days: number; reason?: string;
    }) => fetchWithAuth('/employee-portal/leave-requests', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    cancelMyLeaveRequest: (id: string) =>
        fetchWithAuth(`/employee-portal/leave-requests/${id}/cancel`, { method: 'PATCH' }),
    getMySalaryPayments: () => fetchWithAuth('/employee-portal/salary-payments'),
    importEmployees: (rows: Record<string, unknown>[], mode: 'skip' | 'upsert') =>
        fetchWithAuth('/employees/import', {
            method: 'POST',
            body: JSON.stringify({ rows, mode }),
            headers: { 'Content-Type': 'application/json' },
        }),
    getDepartments: (params?: { status?: 'active' | 'inactive' }): Promise<Department[]> =>
        fetchWithAuth(params?.status ? `/employees/departments?status=${params.status}` : '/employees/departments'),
    createDepartment: (data: DepartmentInput) => fetchWithAuth('/employees/departments', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateDepartment: (id: string, data: Partial<DepartmentInput>) => fetchWithAuth(`/employees/departments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteDepartment: (id: string) => fetchWithAuth(`/employees/departments/${id}`, { method: 'DELETE' }),
    getSkills: (params?: { status?: 'active' | 'inactive' }): Promise<SkillRecord[]> =>
        fetchWithAuth(params?.status ? `/skills?status=${params.status}` : '/skills'),
    createSkill: (data: SkillInput) => fetchWithAuth('/skills', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateSkill: (id: string, data: Partial<SkillInput>) => fetchWithAuth(`/skills/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteSkill: (id: string) => fetchWithAuth(`/skills/${id}`, { method: 'DELETE' }),
    addPersonSkill: (data: {
        employeeId?: string;
        userId?: string;
        skillId: string;
        proficiency?: string;
        notes?: string | null;
    }) => fetchWithAuth('/skills/people', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updatePersonSkill: (id: string, data: { proficiency?: string; notes?: string | null }) =>
        fetchWithAuth(`/skills/people/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    removePersonSkill: (id: string) => fetchWithAuth(`/skills/people/${id}`, { method: 'DELETE' }),
    getDesignations: (params?: { departmentId?: string; levelId?: string; status?: 'active' | 'inactive' }): Promise<Designation[]> => {
        const query = new URLSearchParams();
        if (params?.departmentId) query.set('departmentId', params.departmentId);
        if (params?.levelId) query.set('levelId', params.levelId);
        if (params?.status) query.set('status', params.status);
        const qs = query.toString();
        return fetchWithAuth(qs ? `/employees/designations?${qs}` : '/employees/designations');
    },
    createDesignation: (data: DesignationInput) => fetchWithAuth('/employees/designations', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateDesignation: (id: string, data: Partial<DesignationInput>) => fetchWithAuth(`/employees/designations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteDesignation: (id: string) => fetchWithAuth(`/employees/designations/${id}`, { method: 'DELETE' }),
    getDesignationLevels: (params?: { status?: 'active' | 'inactive' }): Promise<DesignationLevel[]> =>
        fetchWithAuth(params?.status ? `/employees/designation-levels?status=${params.status}` : '/employees/designation-levels'),
    createDesignationLevel: (data: { level: number; name: string; is_active?: boolean }) => fetchWithAuth('/employees/designation-levels', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateDesignationLevel: (id: string, data: { level?: number; name?: string; is_active?: boolean }) =>
        fetchWithAuth(`/employees/designation-levels/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteDesignationLevel: (id: string) => fetchWithAuth(`/employees/designation-levels/${id}`, { method: 'DELETE' }),
    /** Levels, departments and designations from one workbook. `dry_run` previews without writing. */
    importOrgStructure: (data: {
        levels?: Record<string, string>[];
        departments?: Record<string, string>[];
        designations?: Record<string, string>[];
        mode: 'skip' | 'upsert';
        dry_run?: boolean;
    }): Promise<OrgImportResult> => fetchWithAuth('/employees/org-structure/import', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    linkEmployeeUser: (id: string, user_id: string) => fetchWithAuth(`/employees/${id}/link-user`, {
        method: 'POST',
        body: JSON.stringify({ user_id }),
        headers: { 'Content-Type': 'application/json' },
    }),
    unlinkEmployeeUser: (id: string) => fetchWithAuth(`/employees/${id}/link-user`, { method: 'DELETE' }),
    /** Logins this employee could be linked to, likeliest first. Needs MANAGE_HR and MANAGE_USERS. */
    getEmployeeLoginCandidates: (id: string): Promise<EmployeeLoginCandidate[]> =>
        fetchWithAuth(`/employees/${id}/link-candidates`),
    /** Unlinked cards, ranked by likeness to a member or to an address being invited. */
    getEmployeeCandidates: (whom: { userId?: string; email?: string } = {}): Promise<EmployeeLinkCandidate[]> => {
        const q = new URLSearchParams();
        if (whom.userId) q.set('userId', whom.userId);
        if (whom.email) q.set('email', whom.email);
        return fetchWithAuth(`/employees/link-candidates${q.toString() ? `?${q}` : ''}`);
    },
    getEmployeeLinkSuggestions: (): Promise<EmployeeLinkSuggestion[]> => fetchWithAuth('/employees/link-suggestions'),
    // Cost rates — VIEW_PAYROLL to read, MANAGE_HR as well to change.
    getEmployeeCostRates: (id: string): Promise<EmployeeCostRates> => fetchWithAuth(`/employees/${id}/cost-rates`),
    createEmployeeCostRate: (id: string, data: { hourlyCost: number; effectiveFrom: string; note?: string }) =>
        fetchWithAuth(`/employees/${id}/cost-rates`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteEmployeeCostRate: (id: string, rateId: string) =>
        fetchWithAuth(`/employees/${id}/cost-rates/${rateId}`, { method: 'DELETE' }),
    // Project costing — VIEW_PROJECT_FINANCIALS throughout.
    getProjectFinancials: (projectId: string): Promise<ProjectFinancials> =>
        fetchWithAuth(`/project-costing/projects/${projectId}`),
    setProjectBudget: (
        projectId: string,
        lines: Array<{ category: ProjectCostCategoryKey; amount: number }>,
    ): Promise<{ lines: Array<{ category: ProjectCostCategoryKey; amount: number }>; total: number | null }> =>
        fetchWithAuth(`/project-costing/projects/${projectId}/budget`, { method: 'PUT', body: JSON.stringify({ lines }) }),
    getProjectProfitability: (params: { status?: string; billingType?: string } = {}): Promise<ProjectProfitability> => {
        const query = new URLSearchParams();
        if (params.status) query.set('status', params.status);
        if (params.billingType) query.set('billingType', params.billingType);
        const qs = query.toString();
        return fetchWithAuth(`/project-costing/report${qs ? `?${qs}` : ''}`);
    },
    priceProjectHours: (projectId: string): Promise<{ priced: number; stillUncosted: number }> =>
        fetchWithAuth(`/project-costing/projects/${projectId}/price-hours`, { method: 'POST' }),
    getProjectCostingSettings: (): Promise<ProjectCostingSettings> => fetchWithAuth('/project-costing/settings'),
    /** Projects an expense can be tagged with — visible, live ones. */
    getProjectBilling: (projectId: string, upTo?: string): Promise<ProjectBilling> =>
        fetchWithAuth(`/project-costing/projects/${projectId}/billing${upTo ? `?upTo=${upTo}` : ''}`),
    getProjectBillingProducts: (): Promise<Array<{ id: string; name: string; vatRate: number | null }>> =>
        fetchWithAuth('/project-costing/billing-products'),
    createProjectInvoice: (
        projectId: string,
        data: {
            kind: 'MILESTONE' | 'HOURS' | 'AMOUNT';
            milestoneId?: string;
            upTo?: string;
            amount?: number;
            description?: string;
            productId?: string;
            amountIncludesVat?: boolean;
            saleDate?: string;
        },
    ): Promise<{ saleId: string; serialNumber: string; totalAmount: number }> =>
        fetchWithAuth(`/project-costing/projects/${projectId}/invoices`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    setProjectMemberBillRate: (projectId: string, memberId: string, billRate: number | null) =>
        fetchWithAuth(`/project-costing/projects/${projectId}/members/${memberId}/bill-rate`, {
            method: 'PATCH',
            body: JSON.stringify({ billRate }),
            headers: { 'Content-Type': 'application/json' },
        }),
    getProjectOptions: (): Promise<Array<{ id: string; code: string; name: string }>> =>
        fetchWithAuth('/project-costing/project-options'),
    getProjectDirectCosts: (projectId: string): Promise<ProjectDirectCost[]> =>
        fetchWithAuth(`/project-costing/projects/${projectId}/costs`),
    getProjectCostSources: (search?: string): Promise<ProjectCostSource[]> =>
        fetchWithAuth(`/project-costing/cost-sources${search ? `?search=${encodeURIComponent(search)}` : ''}`),
    addProjectCost: (
        projectId: string,
        data: { category: Exclude<ProjectCostCategoryKey, 'LABOUR'>; amount: number; costDate: string; description: string; sourcePurchaseItemId?: string },
    ) => fetchWithAuth(`/project-costing/projects/${projectId}/costs`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    removeProjectCost: (projectId: string, costId: string) =>
        fetchWithAuth(`/project-costing/projects/${projectId}/costs/${costId}`, { method: 'DELETE' }),
    issueProjectMaterials: (
        projectId: string,
        data: { warehouseId: string; issueDate: string; note?: string; items: Array<{ productId: string; quantity: number }> },
    ) => fetchWithAuth(`/project-costing/projects/${projectId}/material-issues`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    reverseProjectMaterialIssue: (projectId: string, issueId: string) =>
        fetchWithAuth(`/project-costing/projects/${projectId}/material-issues/${issueId}`, { method: 'DELETE' }),
    updateProjectCostingSettings: (data: ProjectCostingSettings): Promise<ProjectCostingSettings> =>
        fetchWithAuth('/project-costing/settings', {
            method: 'PUT',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    linkEmployeesBulk: (links: Array<{ employeeId: string; userId: string }>): Promise<EmployeeBulkLinkResult> =>
        fetchWithAuth('/employees/link-bulk', {
            method: 'POST',
            body: JSON.stringify({ links }),
            headers: { 'Content-Type': 'application/json' },
        }),
    // Attendance
    getAttendance: (params?: { employeeId?: string; startDate?: string; endDate?: string; status?: string }) => {
        const q = new URLSearchParams();
        if (params?.employeeId) q.set('employeeId', params.employeeId);
        if (params?.startDate) q.set('startDate', params.startDate);
        if (params?.endDate) q.set('endDate', params.endDate);
        if (params?.status) q.set('status', params.status);
        return fetchAllPages(`/attendance${q.toString() ? `?${q}` : ''}`);
    },
    upsertAttendance: (data: any) => fetchWithAuth('/attendance', { method: 'POST', body: JSON.stringify(data) }),
    deleteAttendance: (id: string) => fetchWithAuth(`/attendance/${id}`, { method: 'DELETE' }),
    getAttendanceSummary: (employeeId: string, year: number, month: number) =>
        fetchWithAuth(`/attendance/summary/${employeeId}?year=${year}&month=${month}`),
    // In/out records — the raw punch log the day rows above are derived from.
    getAttendancePunches: (params?: {
        employeeId?: string;
        startDate?: string;
        endDate?: string;
        direction?: 'IN' | 'OUT';
    }) => {
        const q = new URLSearchParams();
        if (params?.employeeId) q.set('employeeId', params.employeeId);
        if (params?.startDate) q.set('startDate', params.startDate);
        if (params?.endDate) q.set('endDate', params.endDate);
        if (params?.direction) q.set('direction', params.direction);
        return fetchAllPages(`/attendance/punches${q.toString() ? `?${q}` : ''}`);
    },
    getAttendancePunchDay: (employeeId: string, date: string) =>
        fetchWithAuth(`/attendance/punches/day?employeeId=${employeeId}&date=${date}`),
    createAttendancePunch: (data: {
        employee_id: string;
        punched_at: string;
        direction: 'IN' | 'OUT';
        notes?: string;
    }) => fetchWithAuth('/attendance/punches', { method: 'POST', body: JSON.stringify(data) }),
    updateAttendancePunch: (id: string, data: { punched_at?: string; direction?: 'IN' | 'OUT'; notes?: string }) =>
        fetchWithAuth(`/attendance/punches/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    deleteAttendancePunch: (id: string) =>
        fetchWithAuth(`/attendance/punches/${id}`, { method: 'DELETE' }),
    // Leave Types
    getLeaveTypes: () => fetchWithAuth('/attendance/leave-types'),
    createLeaveType: (data: any) => fetchWithAuth('/attendance/leave-types', { method: 'POST', body: JSON.stringify(data) }),
    updateLeaveType: (id: string, data: any) => fetchWithAuth(`/attendance/leave-types/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    deleteLeaveType: (id: string) => fetchWithAuth(`/attendance/leave-types/${id}`, { method: 'DELETE' }),
    // Leave Balances
    getLeaveBalances: (employeeId: string) => fetchWithAuth(`/attendance/leave-balances/${employeeId}`),
    setLeaveBalance: (data: any) => fetchWithAuth('/attendance/leave-balances', { method: 'POST', body: JSON.stringify(data) }),
    // Leave Requests
    getLeaveRequests: (params?: { employeeId?: string; status?: string }) => {
        const q = new URLSearchParams();
        if (params?.employeeId) q.set('employeeId', params.employeeId);
        if (params?.status) q.set('status', params.status);
        return fetchAllPages(`/attendance/leave-requests${q.toString() ? `?${q}` : ''}`);
    },
    createLeaveRequest: (data: any) => fetchWithAuth('/attendance/leave-requests', { method: 'POST', body: JSON.stringify(data) }),
    reviewLeaveRequest: (id: string, data: { status: string; approver_note?: string }) =>
        fetchWithAuth(`/attendance/leave-requests/${id}/review`, { method: 'PATCH', body: JSON.stringify(data) }),
    cancelLeaveRequest: (id: string) =>
        fetchWithAuth(`/attendance/leave-requests/${id}/cancel`, { method: 'PATCH' }),
    // In-app notifications
    getNotifications: (params?: { page?: number; limit?: number }) => {
        const q = new URLSearchParams();
        if (params?.page) q.set('page', String(params.page));
        if (params?.limit) q.set('limit', String(params.limit));
        const query = q.toString();
        return fetchWithAuth(`/notifications${query ? `?${query}` : ''}`).then((r: any) => ({
            items: Array.isArray(r?.items) ? r.items : (Array.isArray(r) ? r : []),
            total: Number(r?.total ?? 0),
            page: Number(r?.page ?? 1),
            limit: Number(r?.limit ?? 20),
            pages: Number(r?.pages ?? 1),
        }));
    },
    getNotificationUnreadCount: () => fetchWithAuth('/notifications/unread-count'),
    markNotificationRead: (id: string) => fetchWithAuth(`/notifications/${id}/read`, { method: 'PATCH' }),
    markAllNotificationsRead: () => fetchWithAuth('/notifications/read-all', { method: 'PATCH' }),

    /* ── Team chat ─────────────────────────────────────────────────────── */
    getChatConversations: () => fetchWithAuth('/chat/conversations'),
    getChatConversation: (id: string) => fetchWithAuth(`/chat/conversations/${id}`),
    createChatConversation: (body: {
        kind: 'dm' | 'group';
        title?: string;
        participantIds: string[];
    }) => fetchWithAuth('/chat/conversations', { method: 'POST', body: JSON.stringify(body) }),
    updateChatConversation: (
        id: string,
        body: { title?: string; archived?: boolean; muteMinutes?: number },
    ) => fetchWithAuth(`/chat/conversations/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    getChatMessages: (id: string, params?: { before?: string; limit?: number }) => {
        const q = new URLSearchParams();
        if (params?.before) q.set('before', params.before);
        if (params?.limit) q.set('limit', String(params.limit));
        const query = q.toString();
        return fetchWithAuth(`/chat/conversations/${id}/messages${query ? `?${query}` : ''}`);
    },
    sendChatMessage: (
        id: string,
        body: {
            body: string;
            attachments?: { fileBase64: string; fileName?: string; mimeType?: string }[];
        },
    ) =>
        fetchWithAuth(`/chat/conversations/${id}/messages`, {
            method: 'POST',
            body: JSON.stringify(body),
        }),
    markChatConversationRead: (id: string) =>
        fetchWithAuth(`/chat/conversations/${id}/read`, { method: 'POST' }),
    addChatParticipants: (id: string, participantIds: string[]) =>
        fetchWithAuth(`/chat/conversations/${id}/participants`, {
            method: 'POST',
            body: JSON.stringify({ participantIds }),
        }),
    removeChatParticipant: (id: string, userId: string) =>
        fetchWithAuth(`/chat/conversations/${id}/participants/${userId}`, { method: 'DELETE' }),
    editChatMessage: (messageId: string, body: string) =>
        fetchWithAuth(`/chat/messages/${messageId}`, {
            method: 'PATCH',
            body: JSON.stringify({ body }),
        }),
    deleteChatMessage: (messageId: string) =>
        fetchWithAuth(`/chat/messages/${messageId}`, { method: 'DELETE' }),
    getChatUnreadCount: () => fetchWithAuth('/chat/unread-count'),
    getChatDirectory: () => fetchWithAuth('/chat/directory'),
    // Accounting — Mid-Size Features
    getTrialBalance: (params?: { asOfDate?: string } & ReportScopeParams & ReportLevelParams & ApprovedOnlyParams) => {
        const q = new URLSearchParams();
        if (params?.asOfDate) q.set('asOfDate', params.asOfDate);
        appendReportScopeParams(q, params);
        return fetchWithAuth(`/accounting/reports/trial-balance${q.toString() ? `?${q}` : ''}`);
    },
    listFundTransfers: (params?: { status?: string; storeId?: string; sourceStoreId?: string; destinationStoreId?: string; from?: string; to?: string }) => {
        const q = new URLSearchParams();
        // A branch (or `all`): transfers where it is the source or the destination.
        if (params?.storeId) q.set('storeId', params.storeId);
        if (params?.status) q.set('status', params.status);
        if (params?.sourceStoreId) q.set('sourceStoreId', params.sourceStoreId);
        if (params?.destinationStoreId) q.set('destinationStoreId', params.destinationStoreId);
        if (params?.from) q.set('from', params.from);
        if (params?.to) q.set('to', params.to);
        return fetchWithAuth(`/fund-transfers${q.toString() ? `?${q}` : ''}`);
    },
    getFundTransfer: (id: string) => fetchWithAuth(`/fund-transfers/${id}`),
    initiateFundTransfer: (data: {
        sourceStoreId: string;
        destinationStoreId: string;
        amount: number;
        method?: string;
        description?: string;
    }) => fetchWithAuth('/fund-transfers', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    receiveFundTransfer: (id: string) => fetchWithAuth(`/fund-transfers/${id}/receive`, { method: 'POST' }),
    getArAging: (params?: { asOfDate?: string } & ApprovedOnlyParams) => {
        const q = new URLSearchParams();
        if (params?.asOfDate) q.set('asOfDate', params.asOfDate);
        appendApprovedOnly(q, params);
        return fetchWithAuth(`/accounting/reports/ar-aging${q.toString() ? `?${q}` : ''}`);
    },
    getApAging: (params?: { asOfDate?: string } & ApprovedOnlyParams) => {
        const q = new URLSearchParams();
        if (params?.asOfDate) q.set('asOfDate', params.asOfDate);
        appendApprovedOnly(q, params);
        return fetchWithAuth(`/accounting/reports/ap-aging${q.toString() ? `?${q}` : ''}`);
    },
    getComparativePL: (params?: { from?: string; to?: string } & ApprovedOnlyParams) => {
        const q = new URLSearchParams();
        if (params?.from) q.set('from', params.from);
        if (params?.to) q.set('to', params.to);
        appendApprovedOnly(q, params);
        return fetchWithAuth(`/accounting/reports/comparative-pl${q.toString() ? `?${q}` : ''}`);
    },
    getVatTaxReport: (params?: { from?: string; to?: string } & ApprovedOnlyParams) => {
        const q = new URLSearchParams();
        if (params?.from) q.set('from', params.from);
        if (params?.to) q.set('to', params.to);
        appendApprovedOnly(q, params);
        return fetchWithAuth(`/accounting/reports/vat-tax${q.toString() ? `?${q}` : ''}`);
    },
    getFinancialRatios: (params?: { asOfDate?: string; from?: string; to?: string } & ApprovedOnlyParams) => {
        const q = new URLSearchParams();
        if (params?.asOfDate) q.set('asOfDate', params.asOfDate);
        if (params?.from) q.set('from', params.from);
        if (params?.to) q.set('to', params.to);
        appendApprovedOnly(q, params);
        return fetchWithAuth(`/accounting/reports/financial-ratios${q.toString() ? `?${q}` : ''}`);
    },
    getCashFlow: (params?: { from?: string; to?: string } & ApprovedOnlyParams) => {
        const q = new URLSearchParams();
        if (params?.from) q.set('from', params.from);
        if (params?.to) q.set('to', params.to);
        appendApprovedOnly(q, params);
        return fetchWithAuth(`/accounting/reports/cash-flow${q.toString() ? `?${q}` : ''}`);
    },
    // Fiscal Periods
    getFiscalPeriods: (params?: { year?: number }) => {
        const q = new URLSearchParams();
        if (params?.year) q.set('year', String(params.year));
        return fetchWithAuth(`/accounting/settings/fiscal-periods${q.toString() ? `?${q}` : ''}`);
    },
    lockFiscalPeriod: (data: { year: number; month: number }) =>
        fetchWithAuth('/accounting/settings/fiscal-periods/lock', { method: 'POST', body: JSON.stringify(data) }),
    unlockFiscalPeriod: (data: { year: number; month: number }) =>
        fetchWithAuth('/accounting/settings/fiscal-periods/unlock', { method: 'POST', body: JSON.stringify(data) }),
    // Opening Balances
    importOpeningBalances: (data: any) =>
        fetchWithAuth('/accounting/opening-balances', { method: 'POST', body: JSON.stringify(data) }),
    // Budget vs Actual
    upsertBudget: (data: any) =>
        fetchWithAuth('/accounting/budgets', { method: 'POST', body: JSON.stringify(data) }),
    getBudgetVsActual: (params: { fiscalYear: number; month?: number } & ApprovedOnlyParams) => {
        const q = new URLSearchParams();
        q.set('fiscalYear', String(params.fiscalYear));
        if (params.month) q.set('month', String(params.month));
        appendApprovedOnly(q, params);
        return fetchWithAuth(`/accounting/reports/budget-vs-actual?${q}`);
    },
    // Cost Centers
    listCostCenters: () => fetchWithAuth('/accounting/cost-centers'),
    createCostCenter: (data: any) =>
        fetchWithAuth('/accounting/cost-centers', { method: 'POST', body: JSON.stringify(data) }),
    getCostCenterPL: (params: { costCenterId: string; from?: string; to?: string } & ApprovedOnlyParams) => {
        const q = new URLSearchParams();
        q.set('costCenterId', params.costCenterId);
        if (params.from) q.set('from', params.from);
        if (params.to) q.set('to', params.to);
        appendApprovedOnly(q, params);
        return fetchWithAuth(`/accounting/reports/cost-center-pl?${q}`);
    },
    // Fixed Assets
    listFixedAssets: () => fetchWithAuth('/accounting/fixed-assets'),
    createFixedAsset: (data: any) =>
        fetchWithAuth('/accounting/fixed-assets', { method: 'POST', body: JSON.stringify(data) }),
    /** Only the category can change after an asset is recorded; null clears it. */
    updateFixedAsset: (id: string, data: { category: string | null }) =>
        fetchWithAuth(`/accounting/fixed-assets/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    runDepreciation: (data: { year: number; month: number }) =>
        fetchWithAuth('/accounting/fixed-assets/run-depreciation', { method: 'POST', body: JSON.stringify(data) }),
    getDepreciationSchedule: (id: string) => fetchWithAuth(`/accounting/fixed-assets/${id}/schedule`),
    // Recurring Journals
    listRecurringJournals: () => fetchWithAuth('/accounting/recurring-journals'),
    createRecurringJournal: (data: any) =>
        fetchWithAuth('/accounting/recurring-journals', { method: 'POST', body: JSON.stringify(data) }),
    postRecurringJournal: (id: string) =>
        fetchWithAuth(`/accounting/recurring-journals/${id}/post`, { method: 'POST' }),
    // Recurring Vouchers (any voucher type)
    listRecurringVouchers: (params?: { voucherType?: string }) => {
        const query = new URLSearchParams();
        if (params?.voucherType) query.set('voucherType', params.voucherType);
        return fetchWithAuth(`/accounting/recurring-vouchers${query.toString() ? `?${query.toString()}` : ''}`);
    },
    createRecurringVoucher: (data: any) =>
        fetchWithAuth('/accounting/recurring-vouchers', { method: 'POST', body: JSON.stringify(data) }),
    postRecurringVoucher: (id: string) =>
        fetchWithAuth(`/accounting/recurring-vouchers/${id}/post`, { method: 'POST' }),
    deleteRecurringVoucher: (id: string) =>
        fetchWithAuth(`/accounting/recurring-vouchers/${id}`, { method: 'DELETE' }),
    // Voucher Templates
    listVoucherTemplates: (params?: { voucherType?: string }) => {
        const query = new URLSearchParams();
        if (params?.voucherType) query.set('voucherType', params.voucherType);
        return fetchWithAuth(`/accounting/voucher-templates${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getVoucherTemplate: (id: string) => fetchWithAuth(`/accounting/voucher-templates/${id}`),
    createVoucherTemplate: (data: any) =>
        fetchWithAuth('/accounting/voucher-templates', { method: 'POST', body: JSON.stringify(data) }),
    deleteVoucherTemplate: (id: string) =>
        fetchWithAuth(`/accounting/voucher-templates/${id}`, { method: 'DELETE' }),
    // Bank Reconciliation
    createBankReconciliation: (data: any) =>
        fetchWithAuth('/accounting/bank-reconciliations', { method: 'POST', body: JSON.stringify(data) }),
    importBankStatementEntries: (data: any) =>
        fetchWithAuth('/accounting/bank-reconciliations/import', { method: 'POST', body: JSON.stringify(data) }),
    autoMatchBankEntries: (id: string) =>
        fetchWithAuth(`/accounting/bank-reconciliations/${id}/auto-match`, { method: 'POST' }),
    matchBankEntry: (data: any) =>
        fetchWithAuth('/accounting/bank-reconciliations/match-entry', { method: 'POST', body: JSON.stringify(data) }),
    getBankReconciliationReport: (id: string) => fetchWithAuth(`/accounting/bank-reconciliations/${id}/report`),
    // Team invitations (settings flow)
    getPendingInvitations: () => fetchWithAuth('/invitations/pending'),
    sendInvitation: (data: { email: string; role: string }) => fetchWithAuth('/invitations/send', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    cancelInvitation: (id: string) => fetchWithAuth(`/invitations/${id}`, { method: 'DELETE' }),
    getInvitationInfo: (token: string) => fetch(`${API_BASE}/invitations/info?token=${encodeURIComponent(token)}`).then(async (response) => {
        if (!response.ok) {
            let message = 'Invalid or expired invitation';
            try {
                const errorBody = await response.json();
                const apiMessage = Array.isArray(errorBody?.message)
                    ? errorBody.message.join(', ')
                    : errorBody?.message || errorBody?.error;
                if (apiMessage) message = apiMessage;
            } catch {
                // ignore
            }
            throw new Error(message);
        }
        return response.json().then((body) => (body?.data !== undefined ? body.data : body));
    }),
    getLoyaltySettings: () => fetchWithAuth('/loyalty/settings'),
    /** One page of the loyalty list — highest balance first unless sorted. */
    getLoyaltyCustomersPaged: (
        params: LoyaltyCustomerListFilterParams & { page?: number; limit?: number; sortBy?: string; sortDir?: string },
    ) => {
        const query = new URLSearchParams();
        if (params.page) query.set('page', String(params.page));
        if (params.limit) query.set('limit', String(params.limit));
        if (params.sortBy) query.set('sortBy', params.sortBy);
        if (params.sortDir) query.set('sortDir', params.sortDir);
        setLoyaltyCustomerListParams(query, params);
        return fetchPaginated(`/loyalty/customers${query.toString() ? `?${query.toString()}` : ''}`);
    },
    /** The stats strip above the loyalty list, over the same filters. */
    getLoyaltyCustomersSummary: (params: LoyaltyCustomerListFilterParams): Promise<LoyaltyCustomerListSummary> => {
        const query = new URLSearchParams();
        setLoyaltyCustomerListParams(query, params);
        return fetchWithAuth(`/loyalty/customers/summary${query.toString() ? `?${query.toString()}` : ''}`);
    },
    getCustomerLoyaltyPoints: (customerId: string) => fetchWithAuth(`/loyalty/customers/${customerId}/points`),
    getAuditLogs: (params?: {
        entity?: string;
        action?: string;
        from?: string;
        to?: string;
        limit?: number;
        offset?: number;
    }) => {
        const q = new URLSearchParams();
        if (params?.entity) q.set('entity', params.entity);
        if (params?.action) q.set('action', params.action);
        if (params?.from) q.set('from', params.from);
        if (params?.to) q.set('to', params.to);
        if (params?.limit) q.set('limit', String(params.limit));
        if (params?.offset) q.set('offset', String(params.offset));
        const query = q.toString();
        return fetchWithAuth(`/audit-logs${query ? `?${query}` : ''}`);
    },
    getExpenseCategories: () => fetchWithAuth('/expenses/categories'),
    createExpenseCategory: (data: { name: string; description?: string; accountId?: string | null }) => fetchWithAuth('/expenses/categories', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateExpenseCategory: (id: string, data: { name?: string; description?: string; accountId?: string | null }) => fetchWithAuth(`/expenses/categories/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteExpenseCategory: (id: string) => fetchWithAuth(`/expenses/categories/${id}`, { method: 'DELETE' }),
    getExpenseHeads: (categoryId?: string) =>
        fetchWithAuth(`/expenses/heads${categoryId ? `?categoryId=${encodeURIComponent(categoryId)}` : ''}`),
    createExpenseHead: (data: { categoryId: string; name: string; description?: string; accountId?: string | null }) => fetchWithAuth('/expenses/heads', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateExpenseHead: (id: string, data: { name?: string; description?: string; accountId?: string | null }) => fetchWithAuth(`/expenses/heads/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteExpenseHead: (id: string) => fetchWithAuth(`/expenses/heads/${id}`, { method: 'DELETE' }),
    getExpenseEntries: (params?: { storeId?: string; from?: string; to?: string; categoryId?: string; headId?: string; createdFrom?: string; createdTo?: string }) => {
        const q = new URLSearchParams();
        if (params?.storeId) q.set('storeId', params.storeId);
        if (params?.from) q.set('from', params.from);
        if (params?.to) q.set('to', params.to);
        if (params?.categoryId) q.set('categoryId', params.categoryId);
        if (params?.headId) q.set('headId', params.headId);
        if (params?.createdFrom) q.set('createdFrom', params.createdFrom);
        if (params?.createdTo) q.set('createdTo', params.createdTo);
        return fetchAllPages(`/expenses/entries${q.toString() ? `?${q}` : ''}`);
    },
    createExpenseEntry: (data: any) => fetchWithAuth('/expenses/entries', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateExpenseEntry: (id: string, data: any) => fetchWithAuth(`/expenses/entries/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteExpenseEntry: (id: string) => fetchWithAuth(`/expenses/entries/${id}`, { method: 'DELETE' }),
    getExpenseSummary: (params?: { storeId?: string; from?: string; to?: string }) => {
        const q = new URLSearchParams();
        if (params?.storeId) q.set('storeId', params.storeId);
        if (params?.from) q.set('from', params.from);
        if (params?.to) q.set('to', params.to);
        return fetchWithAuth(`/expenses/summary?${q}`);
    },
    // Loans
    getLoans: (params?: { direction?: string; status?: string; storeId?: string; search?: string; createdFrom?: string; createdTo?: string; dateFrom?: string; dateTo?: string }) => {
        const q = new URLSearchParams();
        if (params?.direction) q.set('direction', params.direction);
        if (params?.status) q.set('status', params.status);
        if (params?.storeId) q.set('storeId', params.storeId);
        if (params?.search) q.set('search', params.search);
        if (params?.createdFrom) q.set('createdFrom', params.createdFrom);
        if (params?.createdTo) q.set('createdTo', params.createdTo);
        if (params?.dateFrom) q.set('dateFrom', params.dateFrom);
        if (params?.dateTo) q.set('dateTo', params.dateTo);
        return fetchAllPages(`/loans${q.toString() ? `?${q}` : ''}`);
    },
    getLoanSummary: (params?: { storeId?: string }) =>
        fetchWithAuth(`/loans/summary${params?.storeId ? `?storeId=${encodeURIComponent(params.storeId)}` : ''}`),
    getLoan: (id: string) => fetchWithAuth(`/loans/${id}`),
    createLoan: (data: any) => fetchWithAuth('/loans', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateLoan: (id: string, data: any) => fetchWithAuth(`/loans/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteLoan: (id: string) => fetchWithAuth(`/loans/${id}`, { method: 'DELETE' }),
    addLoanPayment: (id: string, data: any) => fetchWithAuth(`/loans/${id}/payments`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteLoanPayment: (id: string, paymentId: string) => fetchWithAuth(`/loans/${id}/payments/${paymentId}`, { method: 'DELETE' }),
    // Investors & profit sharing
    getInvestors: (params?: { status?: string; storeId?: string; search?: string }) => {
        const q = new URLSearchParams();
        if (params?.status) q.set('status', params.status);
        if (params?.storeId) q.set('storeId', params.storeId);
        if (params?.search) q.set('search', params.search);
        return fetchAllPages(`/investors${q.toString() ? `?${q}` : ''}`);
    },
    getInvestorSummary: (params?: { storeId?: string }) =>
        fetchWithAuth(`/investors/summary${params?.storeId ? `?storeId=${encodeURIComponent(params.storeId)}` : ''}`),
    getInvestor: (id: string) => fetchWithAuth(`/investors/${id}`),
    createInvestor: (data: any) => fetchWithAuth('/investors', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateInvestor: (id: string, data: any) => fetchWithAuth(`/investors/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteInvestor: (id: string) => fetchWithAuth(`/investors/${id}`, { method: 'DELETE' }),
    addInvestorCapital: (id: string, data: any) => fetchWithAuth(`/investors/${id}/capital`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteInvestorCapital: (id: string, txnId: string) =>
        fetchWithAuth(`/investors/${id}/capital/${txnId}`, { method: 'DELETE' }),
    getInvestorProfitRuns: (params?: { year?: number; storeId?: string }) => {
        const q = new URLSearchParams();
        if (params?.year) q.set('year', String(params.year));
        if (params?.storeId) q.set('storeId', params.storeId);
        return fetchAllPages(`/investors/profit-runs${q.toString() ? `?${q}` : ''}`);
    },
    getInvestorProfitRun: (id: string) => fetchWithAuth(`/investors/profit-runs/${id}`),
    previewInvestorProfitRun: (data: any) => fetchWithAuth('/investors/profit-runs/preview', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    createInvestorProfitRun: (data: any) => fetchWithAuth('/investors/profit-runs', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteInvestorProfitRun: (id: string) =>
        fetchWithAuth(`/investors/profit-runs/${id}`, { method: 'DELETE' }),
    payInvestorProfitShare: (shareId: string, data: any) =>
        fetchWithAuth(`/investors/shares/${shareId}/pay`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    // Salary Payments
    getSalaryPayments: (params?: { employeeId?: string; payPeriod?: string; from?: string; to?: string }) => {
        const q = new URLSearchParams();
        if (params?.employeeId) q.set('employeeId', params.employeeId);
        if (params?.payPeriod) q.set('payPeriod', params.payPeriod);
        if (params?.from) q.set('from', params.from);
        if (params?.to) q.set('to', params.to);
        return fetchAllPages(`/salary-payments${q.toString() ? `?${q.toString()}` : ''}`);
    },
    getSalaryPayment: (id: string) => fetchWithAuth(`/salary-payments/${id}`),
    createSalaryPayment: (data: {
        employeeId: string;
        amount: number;
        payPeriod: string;
        paymentDate: string;
        paymentMethod?: string;
        notes?: string;
    }) => fetchWithAuth('/salary-payments', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateSalaryPayment: (id: string, data: Record<string, unknown>) => fetchWithAuth(`/salary-payments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deleteSalaryPayment: (id: string) => fetchWithAuth(`/salary-payments/${id}`, { method: 'DELETE' }),
    getSalaryPaymentSummary: (params?: { from?: string; to?: string }) => {
        const q = new URLSearchParams();
        if (params?.from) q.set('from', params.from);
        if (params?.to) q.set('to', params.to);
        return fetchWithAuth(`/salary-payments/summary?${q}`);
    },
    acceptInvitation: (token: string) => fetchWithAuth('/invitations/accept', {
        method: 'POST',
        body: JSON.stringify({ token }),
        headers: { 'Content-Type': 'application/json' },
    }),
    // Public — creates an account for an invitee with no existing user, then joins
    // them to the inviting tenant. Caller logs in afterward with the same password.
    acceptInvitationSignup: (data: { token: string; name: string; mobile: string; password: string }) =>
        fetch(`${API_BASE}/invitations/accept-signup`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }).then(async res => {
            const body = await res.json().catch(() => null);
            if (!res.ok) {
                const raw = body?.error?.message || body?.message;
                throw new Error(Array.isArray(raw) ? raw[0] : (raw || 'Could not create your account'));
            }
            return body && 'data' in body ? body.data : body;
        }),
    getAiUsage: () => fetchWithAuth('/ai/usage'),
    aiNarrateReport: (data: { reportType: string; reportData: Record<string, unknown>; locale?: string }) =>
        fetchWithAuth('/ai/narrate-report', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    aiDraftMessage: (data: { channel: string; purpose: string; customerContext: Record<string, unknown>; locale?: string }) =>
        fetchWithAuth('/ai/draft-message', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    aiParseVoiceEntry: (data: {
        entryType: string;
        transcript?: string;
        audioBase64?: string;
        audioFormat?: string;
        locale?: string;
    }) =>
        fetchWithAuth('/ai/parse-voice-entry', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    aiParseVoiceSale: (data: { transcript?: string; audioBase64?: string; audioFormat?: string; locale?: string }) =>
        fetchWithAuth('/ai/parse-voice-sale', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    // AI data chatbot
    aiChat: (data: { message: string; conversationId?: string; locale?: string }): Promise<AiChatResponse> =>
        fetchWithAuth('/ai/chat', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    getAiChatTools: (): Promise<{ tools: string[] }> => fetchWithAuth('/ai/chat/tools'),
    getAiConversations: (): Promise<AiChatConversationSummary[]> => fetchWithAuth('/ai/chat/conversations'),
    getAiConversation: (id: string): Promise<AiChatConversationDetail> =>
        fetchWithAuth(`/ai/chat/conversations/${id}`),
    deleteAiConversation: (id: string) => fetchWithAuth(`/ai/chat/conversations/${id}`, { method: 'DELETE' }),
    // Payment Methods
    // `storeId` is a branch id, or `all` (owners / consolidated holders): the
    // methods offered there. Omitted, the server picks the caller's default.
    getPaymentMethods: (type?: string, storeId?: string) => {
        const params = new URLSearchParams();
        if (type) params.set('type', type);
        if (storeId) params.set('storeId', storeId);
        const q = params.toString();
        return fetchWithAuth(`/payment-methods${q ? `?${q}` : ''}`);
    },
    // The signed-in member's payment strip for one branch and screen: `visible`
    // in their order, `available` everything the branch offers (active only).
    // `storeId` must be a real branch — the layout is kept per branch.
    getPaymentLayout: (storeId: string, context: PaymentLayoutContext): Promise<PaymentLayoutResponse<PaymentMethodRow>> =>
        fetchWithAuth(`/payment-methods/layout?${paymentLayoutQuery(storeId, context)}`),
    savePaymentLayout: (
        storeId: string,
        context: PaymentLayoutContext,
        entry: PaymentLayoutEntry,
    ): Promise<PaymentLayoutResponse<PaymentMethodRow>> =>
        fetchWithAuth(`/payment-methods/layout?${paymentLayoutQuery(storeId, context)}`, {
            method: 'PUT',
            body: JSON.stringify(entry),
            headers: { 'Content-Type': 'application/json' },
        }),
    resetPaymentLayout: (storeId: string, context: PaymentLayoutContext): Promise<PaymentLayoutResponse<PaymentMethodRow>> =>
        fetchWithAuth(`/payment-methods/layout?${paymentLayoutQuery(storeId, context)}`, { method: 'DELETE' }),
    // Separate from getAccounts(): that one hits the accounting module, which is
    // entitlement-gated, so it 403s on plans that still get payment methods.
    getPaymentMethodAccounts: (): Promise<PaymentMethodAccount[]> =>
        fetchWithAuth('/payment-methods/accounts'),
    createPaymentMethod: (data: any) => fetchWithAuth('/payment-methods', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updatePaymentMethod: (id: string, data: any) => fetchWithAuth(`/payment-methods/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    deletePaymentMethod: (id: string) => fetchWithAuth(`/payment-methods/${id}`, { method: 'DELETE' }),
    importPaymentMethods: (rows: Record<string, unknown>[], mode: 'skip' | 'upsert') =>
        fetchWithAuth('/payment-methods/import', {
            method: 'POST',
            body: JSON.stringify({ rows, mode }),
            headers: { 'Content-Type': 'application/json' },
        }),
    // Sales Settings
    getSalesSettings: () => fetchWithAuth('/sales-settings'),
    updateSalesSettings: (data: any) => fetchWithAuth('/sales-settings', {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    // Settings → Document Numbering (see packages/shared-types/document-numbering.ts).
    getDocumentNumbering: (docType: string) => fetchWithAuth(`/document-numbering/${encodeURIComponent(docType)}`),
    updateDocumentNumbering: (docType: string, data: Record<string, unknown>) =>
        fetchWithAuth(`/document-numbering/${encodeURIComponent(docType)}`, {
            method: 'PUT',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    // The signed-in member's own invoice layout (see useInvoicePrintPrefs).
    getMyInvoicePrint: () => fetchWithAuth('/sales-settings/my-invoice-print'),
    updateMyInvoicePrint: (data: Record<string, unknown>) => fetchWithAuth('/sales-settings/my-invoice-print', {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    // Member preferences and workspace preference profiles (see lib/preferences).
    getMyPreferences: (): Promise<MyPreferencesResponse> => fetchWithAuth('/preferences/me'),
    saveMyPreferenceSection: (
        section: PersonSectionKey,
        body: unknown,
    ): Promise<{ value: unknown; source: PreferenceSource }> =>
        fetchWithAuth(`/preferences/me/${section}`, {
            method: 'PATCH',
            body: JSON.stringify(body),
            headers: { 'Content-Type': 'application/json' },
        }),
    resetMyPreferenceSection: (
        section: PersonSectionKey,
    ): Promise<{ value: unknown; source: PreferenceSource }> =>
        fetchWithAuth(`/preferences/me/${section}`, { method: 'DELETE' }),
    getPreferenceProfiles: (): Promise<PreferenceProfileSummary[]> => fetchWithAuth('/preference-profiles'),
    getPreferenceProfile: (id: string): Promise<PreferenceProfileDetail> =>
        fetchWithAuth(`/preference-profiles/${encodeURIComponent(id)}`),
    createPreferenceProfile: (body: {
        name: string;
        is_default?: boolean;
        sections?: SectionPartials;
    }): Promise<PreferenceProfileDetail> =>
        fetchWithAuth('/preference-profiles', {
            method: 'POST',
            body: JSON.stringify(body),
            headers: { 'Content-Type': 'application/json' },
        }),
    updatePreferenceProfile: (
        id: string,
        body: { name?: string; is_default?: boolean; sections?: Record<string, unknown | null> },
    ): Promise<PreferenceProfileDetail> =>
        fetchWithAuth(`/preference-profiles/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            body: JSON.stringify(body),
            headers: { 'Content-Type': 'application/json' },
        }),
    deletePreferenceProfile: (id: string): Promise<void> =>
        fetchWithAuth(`/preference-profiles/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    applyPreferenceProfile: (
        id: string,
        body: { sections: PersonSectionKey[]; user_ids?: string[] },
    ): Promise<{ updated: number }> =>
        fetchWithAuth(`/preference-profiles/${encodeURIComponent(id)}/apply`, {
            method: 'POST',
            body: JSON.stringify(body),
            headers: { 'Content-Type': 'application/json' },
        }),
    /**
     * The signed-in member's alert settings and the alert types there are. The
     * profile editor reads only `types`, to offer each one for muting; labels
     * come from the server in English.
     */
    getAlertPreferences: (): Promise<{
        types: { type: string; label: string; description: string }[];
        muted_types: string[];
        quiet: { enabled: boolean; from: string; to: string };
    }> => fetchWithAuth('/alerts/preferences'),
    // New Sales
    createNewSale: (data: any) => fetchWithAuth('/sales', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    /** Post a parked DRAFT sale for real (stock, payments, accounting). */
    finalizeSale: (id: string, data: any = {}) => fetchWithAuth(`/sales/${id}/finalize`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateProfileAvatar: (formData: FormData) =>
        fetchWithAuth('/auth/me/avatar', {
            method: 'PATCH',
            body: formData,
        }),
    searchProductsByQuantity: (query: string, limit?: number, sortBy?: string) => {
        const q = new URLSearchParams();
        q.set('q', query);
        if (limit) q.set('limit', String(limit));
        if (sortBy) q.set('sortBy', sortBy);
        return fetchWithAuth(`/products/search/by-quantity?${q}`);
    },
    /**
     * The last few rates a product traded at, split into the selected party's
     * own rows and everyone else's. Feeds the rate hint on sale/purchase entry.
     */
    getProductRateHistory: (
        productId: string,
        params: { type: 'sale' | 'purchase'; partyId?: string; limit?: number },
        init?: RequestInit,
    ) => {
        const q = new URLSearchParams({ type: params.type });
        if (params.partyId) q.set('partyId', params.partyId);
        if (params.limit) q.set('limit', String(params.limit));
        return fetchWithAuth(`/products/${productId}/rate-history?${q}`, init);
    },
    /** The signed-in user, from the shared `me` cache — the same answer as `fetchMe()`. */
    getCurrentUser: () => readMe(() => api.getMe()),

    // ── Projects ───────────────────────────────────────────────────────────

    /** One server-paginated page of projects, for `useServerList`. */
    getProjects: (params: {
        page?: number;
        limit?: number;
        search?: string;
        status?: string;
        visibility?: string;
        projectTypeId?: string;
        managerId?: string;
        customerId?: string;
        sortBy?: string;
        sortDir?: 'asc' | 'desc';
        filters?: Record<string, string>;
    }) => {
        const { filters, ...rest } = params;
        const query = new URLSearchParams();
        for (const [key, value] of Object.entries(rest)) {
            if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
        }
        setColumnFilterParam(query, filters);
        // fetchPaginated, not fetchWithAuth: TransformInterceptor reshapes the
        // service's `{ items, total, … }` into `{ data: items, meta }`, and
        // fetchWithAuth returns the unwrapped `data` — a bare array with no
        // `.items`, which every caller here reads.
        return fetchPaginated(`/projects?${query}`);
    },
    /** People × projects remaining-hours matrix. Empty `status` lets the API default. */
    getProjectStaffing: (params?: { status?: string }) => {
        const query = new URLSearchParams();
        for (const [key, value] of Object.entries(params ?? {})) {
            if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
        }
        return fetchWithAuth(`/projects/staffing?${query}`);
    },
    getProject: (id: string) => fetchWithAuth(`/projects/${id}`),
    /** A free code proposed from a project name — the create form prefills it. */
    suggestProjectCode: (name: string): Promise<{ code: string }> =>
        fetchWithAuth(`/projects/code-suggestion?name=${encodeURIComponent(name)}`),
    createProject: (data: Record<string, unknown>) =>
        fetchWithAuth('/projects', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateProject: (id: string, data: Record<string, unknown>) =>
        fetchWithAuth(`/projects/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteProject: (id: string) => fetchWithAuth(`/projects/${id}`, { method: 'DELETE' }),
    getProjectTimeSummary: (id: string) => fetchWithAuth(`/projects/${id}/time-summary`),
    getProjectBurndown: (id: string) => fetchWithAuth(`/projects/${id}/burndown`),

    addProjectMember: (projectId: string, data: { userId?: string; employeeId?: string; role?: string }) =>
        fetchWithAuth(`/projects/${projectId}/members`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    /**
     * Everyone who can be put on a project — users and login-less employees in
     * one list. Gated on MANAGE_PROJECTS, unlike `/team/members` (MANAGE_USERS)
     * and `/employees` (VIEW_HR), which a project manager need not hold.
     */
    getProjectMemberCandidates: () => fetchWithAuth('/projects/member-candidates'),
    /** Keyed on the member row — an employee member has no user id. */
    removeProjectMember: (projectId: string, memberId: string) =>
        fetchWithAuth(`/projects/${projectId}/members/${memberId}`, { method: 'DELETE' }),
    addProjectSkill: (projectId: string, data: {
        skillId: string;
        requirement?: string;
        minProficiency?: string | null;
    }) => fetchWithAuth(`/projects/${projectId}/skills`, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    updateProjectSkill: (projectId: string, assignmentId: string, data: {
        requirement?: string;
        minProficiency?: string | null;
    }) => fetchWithAuth(`/projects/${projectId}/skills/${assignmentId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    removeProjectSkill: (projectId: string, assignmentId: string) =>
        fetchWithAuth(`/projects/${projectId}/skills/${assignmentId}`, { method: 'DELETE' }),

    createProjectMilestone: (projectId: string, data: Record<string, unknown>) =>
        fetchWithAuth(`/projects/${projectId}/milestones`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateProjectMilestone: (milestoneId: string, data: Record<string, unknown>) =>
        fetchWithAuth(`/projects/milestones/${milestoneId}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteProjectMilestone: (milestoneId: string) =>
        fetchWithAuth(`/projects/milestones/${milestoneId}`, { method: 'DELETE' }),

    /**
     * User stories. `projectId` is optional on the list — omitted returns every
     * story the caller can reach, which is what the cross-project backlog at
     * `/projects/stories` asks for; the card on a project page always passes one.
     */
    getProjectStories: (
        params: {
            projectId?: string;
            status?: string;
            priority?: string;
            search?: string;
            epicId?: string;
            noEpic?: boolean;
        } = {},
    ) => {
        const query = new URLSearchParams();
        for (const [key, value] of Object.entries(params)) {
            if (value) query.set(key, String(value));
        }
        const suffix = query.toString();
        return fetchWithAuth(`/project-stories${suffix ? `?${suffix}` : ''}`);
    },
    /** One story with the tasks filed under it. */
    getProjectStory: (storyId: string) => fetchWithAuth(`/project-stories/${storyId}`),
    createProjectStory: (data: Record<string, unknown>) =>
        fetchWithAuth('/project-stories', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateProjectStory: (storyId: string, data: Record<string, unknown>) =>
        fetchWithAuth(`/project-stories/${storyId}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    /** The tasks under it are detached, never deleted with it. */
    deleteProjectStory: (storyId: string) =>
        fetchWithAuth(`/project-stories/${storyId}`, { method: 'DELETE' }),
    importProjectStories: (rows: Record<string, unknown>[], mode: 'skip' | 'upsert') =>
        fetchWithAuth('/project-stories/import', {
            method: 'POST',
            body: JSON.stringify({ rows, mode }),
            headers: { 'Content-Type': 'application/json' },
        }),

    /**
     * Epics — the parent of user stories. Same shape as the story calls: the
     * list's `projectId` is optional, and omitted reads across every project.
     */
    getProjectEpics: (
        params: { projectId?: string; status?: string; priority?: string; search?: string } = {},
    ) => {
        const query = new URLSearchParams();
        for (const [key, value] of Object.entries(params)) {
            if (value) query.set(key, String(value));
        }
        const suffix = query.toString();
        return fetchWithAuth(`/project-epics${suffix ? `?${suffix}` : ''}`);
    },
    /** A project's epics, stories and tasks as flat rows, for the Backlog tree. */
    getProjectBacklog: (projectId: string) => fetchWithAuth(`/project-backlog/${projectId}`),
    /** Every visible project's epics and stories (and the tasks under stories). */
    getAllProjectsBacklog: () => fetchWithAuth('/project-backlog'),
    /** A drop in the tree: the item, its new parent, and its group's whole new order. */
    reorderBacklogScope: (
        projectId: string,
        data: { kind: 'epic' | 'story'; id: string; parentId?: string | null; orderedIds: string[] },
    ) =>
        fetchWithAuth(`/project-backlog/${projectId}/scope/order`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    reorderBacklogTasks: (projectId: string, data: { id: string; parentId?: string | null; orderedIds: string[] }) =>
        fetchWithAuth(`/project-backlog/${projectId}/tasks/order`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    /** One action over selected epics or stories; answers `{ updated, skipped }`. */
    bulkBacklogScope: (
        projectId: string,
        data: { kind: 'epic' | 'story'; ids: string[]; action: string; value?: string | null },
    ) =>
        fetchWithAuth(`/project-backlog/${projectId}/scope/bulk`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    bulkBacklogTasks: (projectId: string, data: { ids: string[]; action: string; value?: string | null }) =>
        fetchWithAuth(`/project-backlog/${projectId}/tasks/bulk`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    /** One epic with the stories filed under it. */
    getProjectEpic: (epicId: string) => fetchWithAuth(`/project-epics/${epicId}`),
    createProjectEpic: (data: Record<string, unknown>) =>
        fetchWithAuth('/project-epics', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateProjectEpic: (epicId: string, data: Record<string, unknown>) =>
        fetchWithAuth(`/project-epics/${epicId}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    /** The stories under it are detached, never deleted with it. */
    deleteProjectEpic: (epicId: string) =>
        fetchWithAuth(`/project-epics/${epicId}`, { method: 'DELETE' }),
    importProjectEpics: (rows: Record<string, unknown>[], mode: 'skip' | 'upsert') =>
        fetchWithAuth('/project-epics/import', {
            method: 'POST',
            body: JSON.stringify({ rows, mode }),
            headers: { 'Content-Type': 'application/json' },
        }),

    getProjectTypes: (includeInactive = false) =>
        fetchWithAuth(`/projects/types${includeInactive ? '?includeInactive=true' : ''}`),
    createProjectType: (data: { name: string; sortOrder?: number }) =>
        fetchWithAuth('/projects/types', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateProjectType: (id: string, data: Record<string, unknown>) =>
        fetchWithAuth(`/projects/types/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteProjectType: (id: string) => fetchWithAuth(`/projects/types/${id}`, { method: 'DELETE' }),

    getProjectTaskStatuses: (includeInactive = false, allProjects = false) => {
        const query = new URLSearchParams();
        if (includeInactive) query.set('includeInactive', 'true');
        if (allProjects) query.set('allProjects', 'true');
        const suffix = query.toString();
        return fetchWithAuth(`/projects/task-statuses${suffix ? `?${suffix}` : ''}`);
    },
    createProjectTaskStatus: (data: { name: string; category: string; sortOrder?: number }) =>
        fetchWithAuth('/projects/task-statuses', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateProjectTaskStatus: (id: string, data: Record<string, unknown>) =>
        fetchWithAuth(`/projects/task-statuses/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteProjectTaskStatus: (id: string) =>
        fetchWithAuth(`/projects/task-statuses/${id}`, { method: 'DELETE' }),

    // Per-project board columns (3L). `getProjectTaskStatuses` above stays the
    // tenant template that new projects are seeded from.
    getProjectColumns: (projectId: string, includeInactive = false) =>
        fetchWithAuth(`/projects/${projectId}/columns?includeInactive=${includeInactive}`),
    createProjectColumn: (
        projectId: string,
        data: { name: string; category: string; wipLimit?: number },
    ) =>
        fetchWithAuth(`/projects/${projectId}/columns`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),

    getTaskAttachments: (taskId: string) => fetchWithAuth(`/project-tasks/${taskId}/attachments`),
    addTaskAttachment: (
        taskId: string,
        data: { fileBase64: string; fileName?: string; mimeType?: string; durationMs?: number },
    ) =>
        fetchWithAuth(`/project-tasks/${taskId}/attachments`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteTaskAttachment: (attachmentId: string) =>
        fetchWithAuth(`/project-tasks/attachments/${attachmentId}`, { method: 'DELETE' }),

    getProjectLabels: () => fetchWithAuth('/projects/labels'),
    createProjectLabel: (data: { name: string; color?: string }) =>
        fetchWithAuth('/projects/labels', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateProjectLabel: (id: string, data: Record<string, unknown>) =>
        fetchWithAuth(`/projects/labels/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteProjectLabel: (id: string) =>
        fetchWithAuth(`/projects/labels/${id}`, { method: 'DELETE' }),

    getProjectTasks: ({
        filters,
        ...params
    }: { filters?: Record<string, string> } & Record<string, string | number | undefined | Record<string, string>>) => {
        const query = new URLSearchParams();
        for (const [key, value] of Object.entries(params)) {
            if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
        }
        setColumnFilterParam(query, filters);
        return fetchPaginated(`/project-tasks?${query}`);
    },
    /**
     * Whoever holds a task the caller can see — the Tasks page's assignee filter.
     * Not `getProjectMemberCandidates`, which needs MANAGE_PROJECTS: reading the
     * list only takes VIEW_PROJECTS, and its filter must not need more.
     */
    getProjectTaskAssignees: () => fetchWithAuth('/project-tasks/assignees'),
    getBoards: () => fetchWithAuth('/projects/boards'),
    getBoard: (id: string) => fetchWithAuth(`/projects/boards/${id}`),
    createBoard: (data: { name: string; description?: string }) =>
        fetchWithAuth('/projects/boards', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    copyBoard: (
        id: string,
        data: {
            name: string;
            description?: string;
            cards?: 'all' | 'open';
            createProject?: boolean;
            projectName?: string;
            projectCode?: string;
            resetStatus?: boolean;
            copyBackgroundColor?: boolean;
            copyBackgroundImage?: boolean;
        },
    ) =>
        fetchWithAuth(`/projects/boards/${id}/copy`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateBoard: (
        id: string,
        data: {
            name?: string;
            description?: string;
            /** A key from BOARD_BACKGROUND_COLORS, or null for the plain board. */
            backgroundColor?: BoardBackgroundColor | null;
        },
    ) =>
        fetchWithAuth(`/projects/boards/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteBoard: (id: string) => fetchWithAuth(`/projects/boards/${id}`, { method: 'DELETE' }),
    /**
     * Uploads the picture and hangs it on the board in one call — unlike the
     * storefront's upload-then-PATCH, because a board background has no form to
     * save and an upload that landed nowhere would be a file nobody asked for.
     * Returns the updated board.
     */
    setBoardBackgroundImage: (
        id: string,
        /** The image itself, or what Cloudinary returned for a direct upload of it. */
        data: { imageBase64: string; mimeType?: string; fileName?: string } | CloudinaryUpload,
    ) =>
        fetchWithAuth(`/projects/boards/${id}/background/image`, {
            method: 'PUT',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    /** Back to the plain board, whichever kind of background it was wearing. */
    clearBoardBackground: (id: string) =>
        fetchWithAuth(`/projects/boards/${id}/background`, { method: 'DELETE' }),
    addBoardTasks: (id: string, taskIds: string[]) =>
        fetchWithAuth(`/projects/boards/${id}/tasks`, {
            method: 'POST',
            body: JSON.stringify({ taskIds }),
            headers: { 'Content-Type': 'application/json' },
        }),
    /**
     * Compose a new task straight into a board column. Returns the reloaded
     * board, with `created_task_id` naming the card that is new.
     *
     * Both assignee columns travel on every card: a task goes to a user or to
     * an employee without a login, never both, so whichever one the chosen
     * holder does not fill is sent as `''`. The DTO is spelled for that.
     */
    createBoardCard: (
        id: string,
        columnId: string,
        data: {
            projectId: string;
            title: string;
            assigneeId?: string;
            assigneeEmployeeId?: string;
            /** Set when the card is composed inside a story swimlane. */
            userStoryId?: string;
            /** The rest of the New Task form, when the card is filed through it. */
            description?: string;
            priority?: string;
            dueDate?: string;
            estimateHours?: number;
        },
    ) =>
        fetchWithAuth(`/projects/boards/${id}/columns/${columnId}/cards`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    removeBoardTask: (id: string, taskId: string) =>
        fetchWithAuth(`/projects/boards/${id}/tasks/${taskId}`, { method: 'DELETE' }),
    /**
     * `laneBy` + `laneKey` together make the drop a swimlane change too: the
     * server reassigns the task, or moves it to another story, before it
     * moves its status.
     */
    moveBoardCard: (
        id: string,
        taskId: string,
        data: {
            columnId: string;
            sortOrder: number;
            laneBy?: 'assignee' | 'story';
            laneKey?: string;
        },
    ) =>
        fetchWithAuth(`/projects/boards/${id}/tasks/${taskId}/move`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    /** Several cards into one column at once — the column menu and the selection bar. */
    moveBoardCards: (id: string, data: { taskIds: string[]; columnId: string }) =>
        fetchWithAuth(`/projects/boards/${id}/cards/move`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    /** Several cards off the board at once. The tasks themselves are untouched. */
    removeBoardCards: (id: string, taskIds: string[]) =>
        fetchWithAuth(`/projects/boards/${id}/cards/remove`, {
            method: 'POST',
            body: JSON.stringify({ taskIds }),
            headers: { 'Content-Type': 'application/json' },
        }),
    /**
     * One column's cards, top to bottom, as a sort left them. The rule stays in
     * the browser; only the result is stored, so the next drag is not fighting
     * a sort order the board would keep reapplying.
     */
    setBoardColumnCardOrder: (id: string, columnId: string, taskIds: string[]) =>
        fetchWithAuth(`/projects/boards/${id}/columns/${columnId}/cards/order`, {
            method: 'PUT',
            body: JSON.stringify({ taskIds }),
            headers: { 'Content-Type': 'application/json' },
        }),
    getBoardColumns: (id: string) => fetchWithAuth(`/projects/boards/${id}/columns`),
    createBoardColumn: (id: string, data: { name: string; category: string; wipLimit?: number }) =>
        fetchWithAuth(`/projects/boards/${id}/columns`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateBoardColumn: (id: string, columnId: string, data: Record<string, unknown>) =>
        fetchWithAuth(`/projects/boards/${id}/columns/${columnId}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    /** The whole column order, left to right — see `ReorderBoardColumnsDto`. */
    reorderBoardColumns: (id: string, columnIds: string[]) =>
        fetchWithAuth(`/projects/boards/${id}/columns/order`, {
            method: 'PUT',
            body: JSON.stringify({ columnIds }),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteBoardColumn: (id: string, columnId: string) =>
        fetchWithAuth(`/projects/boards/${id}/columns/${columnId}`, { method: 'DELETE' }),
    setBoardColumnStatuses: (id: string, columnId: string, statusIds: string[]) =>
        fetchWithAuth(`/projects/boards/${id}/columns/${columnId}/statuses`, {
            method: 'PUT',
            body: JSON.stringify({ statusIds }),
            headers: { 'Content-Type': 'application/json' },
        }),

    getProjectTask: (id: string) => fetchWithAuth(`/project-tasks/${id}`),
    /** `ERP-14` → the task's id. Also answers a key whose project code has since changed. */
    resolveTaskKey: (key: string): Promise<{ id: string; currentKey: string; moved: boolean }> =>
        fetchWithAuth(`/project-tasks/resolve/${encodeURIComponent(key)}`),
    getTaskRemainingHistory: (id: string) =>
        fetchWithAuth(`/project-tasks/${id}/remaining-history`),
    createProjectTask: (data: Record<string, unknown>) =>
        fetchWithAuth('/project-tasks', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    /** Spreadsheet import. Rows name a project, a board column and an assignee in words. */
    importProjectTasks: (rows: Record<string, unknown>[], mode: 'skip' | 'upsert') =>
        fetchWithAuth('/project-tasks/import', {
            method: 'POST',
            body: JSON.stringify({ rows, mode }),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateProjectTask: (id: string, data: Record<string, unknown>) =>
        fetchWithAuth(`/project-tasks/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    moveProjectTask: (
        id: string,
        data: { statusId: string; sortOrder: number; sprintId?: string; clearSprint?: boolean },
    ) =>
        fetchWithAuth(`/project-tasks/${id}/move`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteProjectTask: (id: string) => fetchWithAuth(`/project-tasks/${id}`, { method: 'DELETE' }),
    /**
     * Delete a whole selection in one request.
     *
     * One call, not one `deleteProjectTask` per row: the API's default throttle
     * is 20 requests a minute per address, so a fan-out over a real selection
     * came back as `429 Too Many Requests` on everything past the twentieth.
     *
     * Ids the caller cannot delete (gone already, or in a project they cannot
     * open) are skipped rather than failing the batch — `skipped` says how many.
     */
    bulkDeleteProjectTasks: (ids: string[]): Promise<{ deleted: number; skipped: number }> =>
        fetchWithAuth('/project-tasks/bulk-delete', {
            method: 'POST',
            body: JSON.stringify({ ids }),
            headers: { 'Content-Type': 'application/json' },
        }),
    /**
     * One change set over a selection, from any number of projects — the
     * board's bulk edit. One request for the same rate-limit reason as
     * `bulkDeleteProjectTasks`. Tasks that refuse are skipped and reported.
     */
    bulkUpdateProjectTasks: (data: BulkTaskChanges & { ids: string[] }): Promise<BulkTaskOutcome> =>
        fetchWithAuth('/project-tasks/bulk-update', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    addTaskChecklistItem: (taskId: string, data: { text: string }) =>
        fetchWithAuth(`/project-tasks/${taskId}/checklist`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateTaskChecklistItem: (itemId: string, data: Record<string, unknown>) =>
        fetchWithAuth(`/project-tasks/checklist/${itemId}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteTaskChecklistItem: (itemId: string) =>
        fetchWithAuth(`/project-tasks/checklist/${itemId}`, { method: 'DELETE' }),
    getTaskComments: (taskId: string) => fetchWithAuth(`/project-tasks/${taskId}/comments`),
    addTaskComment: (taskId: string, body: string) =>
        fetchWithAuth(`/project-tasks/${taskId}/comments`, {
            method: 'POST',
            body: JSON.stringify({ body }),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateTaskComment: (commentId: string, body: string) =>
        fetchWithAuth(`/project-tasks/comments/${commentId}`, {
            method: 'PATCH',
            body: JSON.stringify({ body }),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteTaskComment: (commentId: string) =>
        fetchWithAuth(`/project-tasks/comments/${commentId}`, { method: 'DELETE' }),

    getTaskActivity: (taskId: string) => fetchWithAuth(`/project-tasks/${taskId}/activity`),
    getTaskWatchers: (taskId: string) => fetchWithAuth(`/project-tasks/${taskId}/watchers`),
    watchTask: (taskId: string) =>
        fetchWithAuth(`/project-tasks/${taskId}/watch`, { method: 'POST' }),
    unwatchTask: (taskId: string) =>
        fetchWithAuth(`/project-tasks/${taskId}/watch`, { method: 'DELETE' }),

    // Sends the whole order, not the moved pair — see ReorderChecklistDto.
    reorderTaskChecklist: (taskId: string, itemIds: string[]) =>
        fetchWithAuth(`/project-tasks/${taskId}/checklist/reorder`, {
            method: 'PATCH',
            body: JSON.stringify({ itemIds }),
            headers: { 'Content-Type': 'application/json' },
        }),

    getProjectTimeEntries: (params: Record<string, string | number | undefined>) => {
        const query = new URLSearchParams();
        for (const [key, value] of Object.entries(params)) {
            if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
        }
        return fetchPaginated(`/project-time?${query}`);
    },
    logProjectTime: (data: {
        taskId: string;
        workDate: string;
        hours: number;
        /** `HH:mm` wall clock. Both or neither; with both, the server derives the hours. */
        startTime?: string;
        endTime?: string;
        /** Sent only after the user has agreed to keep a span that clashes. */
        allowOverlap?: boolean;
        tagIds?: string[];
        note?: string;
        remainingHours?: number;
    }) =>
        fetchWithAuth('/project-time', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    /** Spreadsheet import. Every row is logged under the signed-in user's own name. */
    importProjectTimeEntries: (rows: Record<string, unknown>[], mode: 'skip' | 'upsert') =>
        fetchWithAuth('/project-time/import', {
            method: 'POST',
            body: JSON.stringify({ rows, mode }),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateProjectTimeEntry: (
        id: string,
        data: {
            workDate?: string;
            hours?: number;
            /** `''` clears the span; omitted leaves it alone. */
            startTime?: string;
            endTime?: string;
            allowOverlap?: boolean;
            tagIds?: string[];
            note?: string;
        },
    ) =>
        fetchWithAuth(`/project-time/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteProjectTimeEntry: (id: string) => fetchWithAuth(`/project-time/${id}`, { method: 'DELETE' }),

    // ── The running clock ──────────────────────────────────────────────────
    //
    // Every one of these acts on the caller's own timer; none takes a user id.
    // The start time is the server's at `start`; it can be corrected afterwards
    // through `updateProjectTimer`, never stated when the clock begins.

    /** The caller's running timer, or null. */
    getProjectTimer: () => fetchWithAuth('/project-time/timer'),
    startProjectTimer: (data: { taskId: string; note?: string; tagIds?: string[] }) =>
        fetchWithAuth('/project-time/timer', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    /**
     * Note, tags and a correction to where the clock started, as a Dhaka
     * `HH:mm` — the server reads it as the last instant that read that time,
     * so no date goes with it.
     */
    updateProjectTimer: (data: { note?: string; tagIds?: string[]; startTime?: string }) =>
        fetchWithAuth('/project-time/timer', {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    /**
     * Stops the clock and writes the hour log — always, however briefly it ran.
     * `discardProjectTimer` is the way to throw a misclick away, stated rather
     * than inferred from a duration.
     */
    stopProjectTimer: (data: { remainingHours?: number; note?: string } = {}) =>
        fetchWithAuth('/project-time/timer/stop', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    discardProjectTimer: () => fetchWithAuth('/project-time/timer', { method: 'DELETE' }),

    /** The hour-log tag vocabulary, readable by anyone who can see the hours. */
    getProjectTimeTags: () => fetchWithAuth('/project-time/tags'),
    createProjectTimeTag: (data: { name: string; color?: string; sortOrder?: number }) =>
        fetchWithAuth('/projects/time-tags', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateProjectTimeTag: (
        id: string,
        data: { name?: string; color?: string; sortOrder?: number; billable?: boolean },
    ) =>
        fetchWithAuth(`/projects/time-tags/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteProjectTimeTag: (id: string) =>
        fetchWithAuth(`/projects/time-tags/${id}`, { method: 'DELETE' }),

    /**
     * Hours in a date range collapsed to one dimension. `userId: 'me'` is
     * resolved server-side, so the caller never has to know its own id.
     */
    getProjectTimeReport: (params: {
        from: string;
        to: string;
        groupBy?: 'task' | 'date' | 'week' | 'month' | 'user' | 'project' | 'tag';
        projectId?: string;
        taskId?: string;
        userId?: string;
        tagId?: string;
        search?: string;
    }) => {
        const query = new URLSearchParams();
        for (const [key, value] of Object.entries(params)) {
            if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
        }
        return fetchWithAuth(`/project-time/report?${query}`);
    },

    /** Options for the hour-log "person" filter — everyone with hours in the range. */
    getProjectTimePeople: (params: { from: string; to: string; projectId?: string }) => {
        const query = new URLSearchParams();
        for (const [key, value] of Object.entries(params)) {
            if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
        }
        return fetchWithAuth(`/project-time/people?${query}`);
    },

    /** Omit projectId for every sprint in the tenant; pass one to filter by participation. */
    getSprints: (projectId?: string) =>
        fetchWithAuth(`/sprints${projectId ? `?projectId=${projectId}` : ''}`),
    getSprint: (id: string) => fetchWithAuth(`/sprints/${id}`),
    getSprintBurndown: (id: string) => fetchWithAuth(`/sprints/${id}/burndown`),
    createSprint: (data: Record<string, unknown>) =>
        fetchWithAuth('/sprints', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateSprint: (id: string, data: Record<string, unknown>) =>
        fetchWithAuth(`/sprints/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    /** The sprint's counterpart of `setBoardBackgroundImage`. Returns the updated sprint. */
    setSprintBackgroundImage: (
        id: string,
        /** The image itself, or what Cloudinary returned for a direct upload of it. */
        data: { imageBase64: string; mimeType?: string; fileName?: string } | CloudinaryUpload,
    ) =>
        fetchWithAuth(`/sprints/${id}/background/image`, {
            method: 'PUT',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    clearSprintBackground: (id: string) =>
        fetchWithAuth(`/sprints/${id}/background`, { method: 'DELETE' }),
    startSprint: (id: string) => fetchWithAuth(`/sprints/${id}/start`, { method: 'POST' }),
    /**
     * Omit `carryTo` to return unfinished tasks to the backlog. Returns the
     * completed sprint with `carried_over` and `carried_to` (null for the backlog).
     */
    completeSprint: (
        id: string,
        carryTo?:
            | { kind: 'backlog' }
            | { kind: 'sprint'; sprintId: string }
            | { kind: 'new'; name: string; startDate: string; endDate: string; goal?: string; start?: boolean },
    ) =>
        fetchWithAuth(`/sprints/${id}/complete`, {
            method: 'POST',
            body: JSON.stringify(carryTo ? { carryTo } : {}),
            headers: { 'Content-Type': 'application/json' },
        }),
    assignTasksToSprint: (id: string, taskIds: string[]) =>
        fetchWithAuth(`/sprints/${id}/tasks`, {
            method: 'POST',
            body: JSON.stringify({ taskIds }),
            headers: { 'Content-Type': 'application/json' },
        }),
    /** Commits every open task under the stories that is not already in a sprint. */
    assignStoriesToSprint: (id: string, storyIds: string[]) =>
        fetchWithAuth(`/sprints/${id}/stories`, {
            method: 'POST',
            body: JSON.stringify({ storyIds }),
            headers: { 'Content-Type': 'application/json' },
        }),
    removeTasksFromSprint: (id: string, taskIds: string[]) =>
        fetchWithAuth(`/sprints/${id}/tasks`, {
            method: 'DELETE',
            body: JSON.stringify({ taskIds }),
            headers: { 'Content-Type': 'application/json' },
        }),
    deleteSprint: (id: string) => fetchWithAuth(`/sprints/${id}`, { method: 'DELETE' }),
    // ── HR reports ────────────────────────────────────────────────────────────
    // The three management reports plus the five statutory registers. The
    // registers were built in HRIS Phase 13 and had no caller until now.

    /** Attendance rolled up over a month range. `groupBy` collapses to one dimension. */
    getHrAttendanceSummary: (params: {
        fromYear: number;
        fromMonth: number;
        toYear: number;
        toMonth: number;
        groupBy?: 'employee' | 'department' | 'designation' | 'month';
        departmentId?: string;
        employeeId?: string;
    }) => fetchWithAuth(`/hr-reports/attendance-summary?${hrReportQuery(params)}`),

    /** Leave balances for one year; money columns come back null without VIEW_PAYROLL. */
    getHrLeaveBalanceReport: (params: {
        year: number;
        departmentId?: string;
        leaveTypeId?: string;
        employeeId?: string;
    }) => fetchWithAuth(`/hr-reports/leave-balance?${hrReportQuery(params)}`),

    /** Settled payroll cost over a month range. */
    getHrPayrollCost: (params: {
        fromYear: number;
        fromMonth: number;
        toYear: number;
        toMonth: number;
        groupBy?: 'employee' | 'department' | 'designation' | 'month';
        departmentId?: string;
        employeeId?: string;
    }) => fetchWithAuth(`/hr-reports/payroll-cost?${hrReportQuery(params)}`),

    getWagesRegister: (params: { year: number; month: number }) =>
        fetchWithAuth(`/payroll/statutory/wages-register?${hrReportQuery(params)}`),

    getEmployeeRegister: () => fetchWithAuth('/payroll/statutory/employee-register'),

    /** `startYear` is the July the Bangladeshi income year opens in — 2026 means 2026-27. */
    getTaxDeductionStatement: (params: { startYear: number; employeeId?: string }) =>
        fetchWithAuth(`/payroll/statutory/tax-deduction?${hrReportQuery(params)}`),

    getProvidentFundRegister: (params: { startYear: number }) =>
        fetchWithAuth(`/payroll/statutory/provident-fund?${hrReportQuery(params)}`),

    getServiceBook: (employeeId: string) =>
        fetchWithAuth(`/payroll/statutory/service-book/${employeeId}`),

    getServiceHubSummary: (storeId?: string) => {
        const query = new URLSearchParams();
        if (storeId) query.set('storeId', storeId);
        const suffix = query.toString();
        return fetchWithAuth(`/service${suffix ? `?${suffix}` : ''}`);
    },
    getServiceComplaints: (params?: { storeId?: string; status?: string; search?: string; page?: number; limit?: number }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.status) query.set('status', params.status);
        if (params?.search) query.set('search', params.search);
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        const suffix = query.toString();
        return fetchPaginated(`/service/complaints${suffix ? `?${suffix}` : ''}`);
    },
    createServiceComplaint: (data: unknown) => fetchWithAuth('/service/complaints', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
    }),
    getServiceWorkOrders: (params?: { storeId?: string; status?: string; search?: string; mine?: boolean; page?: number; limit?: number }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.status) query.set('status', params.status);
        if (params?.search) query.set('search', params.search);
        if (params?.mine) query.set('mine', '1');
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        const suffix = query.toString();
        return fetchPaginated(`/service/work-orders${suffix ? `?${suffix}` : ''}`);
    },
    getServiceWorkOrderSummary: (storeId?: string) => {
        const query = new URLSearchParams();
        if (storeId) query.set('storeId', storeId);
        const suffix = query.toString();
        return fetchWithAuth(`/service/work-orders/summary${suffix ? `?${suffix}` : ''}`);
    },
    getServiceWorkOrder: (id: string) => fetchWithAuth(`/service/work-orders/${id}`),
    getServiceTechnicians: (storeId?: string) => {
        const query = new URLSearchParams();
        if (storeId) query.set('storeId', storeId);
        const suffix = query.toString();
        return fetchWithAuth(`/service/technicians${suffix ? `?${suffix}` : ''}`);
    },
    assignServiceWorkOrder: (id: string, data: { technicianEmployeeId: string; appointmentAt?: string }) =>
        fetchWithAuth(`/service/work-orders/${id}/assign`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    startServiceWorkOrder: (id: string) => fetchWithAuth(`/service/work-orders/${id}/start`, { method: 'POST' }),
    cancelServiceWorkOrder: (id: string, data: { note?: string } = {}) =>
        fetchWithAuth(`/service/work-orders/${id}/cancel`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    getServiceObjects: (params?: { search?: string; customerId?: string; page?: number; limit?: number }) => {
        const query = new URLSearchParams();
        if (params?.search) query.set('search', params.search);
        if (params?.customerId) query.set('customerId', params.customerId);
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        const suffix = query.toString();
        return fetchPaginated(`/service/objects${suffix ? `?${suffix}` : ''}`);
    },
    lookupServiceObject: (serial: string) =>
        fetchWithAuth(`/service/objects/lookup?serial=${encodeURIComponent(serial)}`),
    getServiceObject: (id: string) => fetchWithAuth(`/service/objects/${id}`),
    getServiceSymptoms: () => fetchWithAuth('/service/symptoms'),
    diagnoseServiceWorkOrder: (id: string, data: { symptomId: string; physicalDamage: boolean; soldAt?: string }) =>
        fetchWithAuth(`/service/work-orders/${id}/diagnose`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    uploadServicePhoto: (id: string, data: FormData) =>
        fetchWithAuth(`/service/work-orders/${id}/photos`, { method: 'POST', body: data }),
    ackServiceWorkOrder: (id: string, data: { otp?: string } | FormData = {}) =>
        fetchWithAuth(`/service/work-orders/${id}/ack`, {
            method: 'POST',
            body: data instanceof FormData ? data : JSON.stringify(data),
            headers: data instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
        }),
    issueServiceSpares: (id: string, data: { warehouseId: string; lines: Array<{ productId: string; quantity: number }> }) =>
        fetchWithAuth(`/service/work-orders/${id}/spares`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    returnServiceSpares: (id: string, issueId: string, data: { lines: Array<{ productId: string; quantity: number }> }) =>
        fetchWithAuth(`/service/work-orders/${id}/spares/${issueId}/return`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    getServiceBills: (params?: { storeId?: string; status?: string; search?: string; page?: number; limit?: number }) => {
        const query = new URLSearchParams();
        if (params?.storeId) query.set('storeId', params.storeId);
        if (params?.status) query.set('status', params.status);
        if (params?.search) query.set('search', params.search);
        if (params?.page) query.set('page', String(params.page));
        if (params?.limit) query.set('limit', String(params.limit));
        const suffix = query.toString();
        return fetchPaginated(`/service/bills${suffix ? `?${suffix}` : ''}`);
    },
    getServiceBill: (id: string) => fetchWithAuth(`/service/bills/${id}`),
    estimateServiceBill: (workOrderId: string) =>
        fetchWithAuth(`/service/work-orders/${workOrderId}/bill/estimate`, { method: 'POST' }),
    confirmServiceBill: (workOrderId: string) =>
        fetchWithAuth(`/service/work-orders/${workOrderId}/bill/confirm`, { method: 'POST' }),
    adjustServiceBill: (workOrderId: string, data: { amount: number; description?: string }) =>
        fetchWithAuth(`/service/work-orders/${workOrderId}/bill/adjust`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    collectServiceBill: (workOrderId: string, data: { tenders: Array<{ paymentMethodId: string; amount: number }> }) =>
        fetchWithAuth(`/service/work-orders/${workOrderId}/bill/collect`, {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    voidServiceBill: (workOrderId: string) =>
        fetchWithAuth(`/service/work-orders/${workOrderId}/bill/void`, { method: 'POST' }),
    closeServiceWorkOrder: (id: string) =>
        fetchWithAuth(`/service/work-orders/${id}/close`, { method: 'POST' }),
    getServiceSetupSymptoms: () => fetchWithAuth('/service/setup/symptoms'),
    createServiceSymptom: (data: { code: string; label: string }) =>
        fetchWithAuth('/service/symptoms', {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    updateServiceSymptom: (id: string, data: { label?: string; isActive?: boolean; sortOrder?: number }) =>
        fetchWithAuth(`/service/symptoms/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
        }),
    getServiceChargeRates: () => fetchWithAuth('/service/charge-rates'),
    upsertServiceChargeRate: (kind: string, amount: number) =>
        fetchWithAuth(`/service/charge-rates/${kind}`, {
            method: 'PATCH',
            body: JSON.stringify({ amount }),
            headers: { 'Content-Type': 'application/json' },
        }),
    createServiceBag: (employeeId: string) =>
        fetchWithAuth('/service/bags', {
            method: 'POST',
            body: JSON.stringify({ employeeId }),
            headers: { 'Content-Type': 'application/json' },
        }),
    importServiceObjects: (rows: Record<string, unknown>[]) =>
        fetchWithAuth('/service/objects/import', {
            method: 'POST',
            body: JSON.stringify({ rows }),
            headers: { 'Content-Type': 'application/json' },
        }),

    getEducationHubSummary: (storeId?: string) =>
        fetchWithAuth(`/education${educationQuery({ storeId })}`),
    getEducationYears: (params?: { status?: string; search?: string; page?: number; limit?: number }) =>
        fetchPaginated(`/education/years${educationQuery(params)}`),
    createEducationYear: (data: unknown) =>
        fetchWithAuth('/education/years', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    updateEducationYear: (id: string, data: unknown) =>
        fetchWithAuth(`/education/years/${id}`, { method: 'PATCH', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    makeEducationYearCurrent: (id: string) =>
        fetchWithAuth(`/education/years/${id}/make-current`, { method: 'POST' }),
    getEducationClasses: (params?: { search?: string; page?: number; limit?: number }) =>
        fetchPaginated(`/education/classes${educationQuery(params)}`),
    createEducationClass: (data: unknown) =>
        fetchWithAuth('/education/classes', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    updateEducationClass: (id: string, data: unknown) =>
        fetchWithAuth(`/education/classes/${id}`, { method: 'PATCH', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    getEducationSubjects: (params?: { search?: string; page?: number; limit?: number }) =>
        fetchPaginated(`/education/subjects${educationQuery(params)}`),
    createEducationSubject: (data: unknown) =>
        fetchWithAuth('/education/subjects', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    updateEducationSubject: (id: string, data: unknown) =>
        fetchWithAuth(`/education/subjects/${id}`, { method: 'PATCH', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    getEducationSections: (params?: { yearId?: string; classId?: string; search?: string; page?: number; limit?: number }) =>
        fetchPaginated(`/education/sections${educationQuery(params)}`),
    createEducationSection: (data: unknown) =>
        fetchWithAuth('/education/sections', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    updateEducationSection: (id: string, data: unknown) =>
        fetchWithAuth(`/education/sections/${id}`, { method: 'PATCH', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    getEducationOfferings: (params?: { yearId?: string; sectionId?: string; search?: string; page?: number; limit?: number }) =>
        fetchPaginated(`/education/offerings${educationQuery(params)}`),
    createEducationOffering: (data: unknown) =>
        fetchWithAuth('/education/offerings', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    updateEducationOffering: (id: string, data: unknown) =>
        fetchWithAuth(`/education/offerings/${id}`, { method: 'PATCH', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    getEducationPeriods: (params?: { yearId?: string; page?: number; limit?: number }) =>
        fetchPaginated(`/education/periods${educationQuery(params)}`),
    createEducationPeriod: (data: unknown) =>
        fetchWithAuth('/education/periods', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    updateEducationPeriod: (id: string, data: unknown) =>
        fetchWithAuth(`/education/periods/${id}`, { method: 'PATCH', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    getEducationFeeHeads: (params?: { search?: string; page?: number; limit?: number }) =>
        fetchPaginated(`/education/fee-heads${educationQuery(params)}`),
    createEducationFeeHead: (data: unknown) =>
        fetchWithAuth('/education/fee-heads', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    updateEducationFeeHead: (id: string, data: unknown) =>
        fetchWithAuth(`/education/fee-heads/${id}`, { method: 'PATCH', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    getEducationFeePlans: (params?: { yearId?: string; classId?: string; page?: number; limit?: number }) =>
        fetchPaginated(`/education/fee-plans${educationQuery(params)}`),
    createEducationFeePlan: (data: unknown) =>
        fetchWithAuth('/education/fee-plans', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    updateEducationFeePlan: (id: string, data: unknown) =>
        fetchWithAuth(`/education/fee-plans/${id}`, { method: 'PATCH', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    getEducationGradeScales: (params?: { search?: string; page?: number; limit?: number }) =>
        fetchPaginated(`/education/grade-scales${educationQuery(params)}`),
    createEducationGradeScale: (data: unknown) =>
        fetchWithAuth('/education/grade-scales', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    updateEducationGradeScale: (id: string, data: unknown) =>
        fetchWithAuth(`/education/grade-scales/${id}`, { method: 'PATCH', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    getEducationSchedule: (params?: { sectionId?: string; teacherEmployeeId?: string; yearId?: string }) =>
        fetchWithAuth(`/education/schedule${educationQuery(params)}`),
    putEducationScheduleSlot: (data: { sectionId: string; weekday: string; periodId: string; offeringId: string; room?: string }) =>
        fetchWithAuth('/education/schedule/slots', { method: 'PUT', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    deleteEducationScheduleSlot: (id: string) =>
        fetchWithAuth(`/education/schedule/slots/${id}`, { method: 'DELETE' }),
    getEducationStudents: (params?: { search?: string; yearId?: string; classId?: string; sectionId?: string; status?: string; page?: number; limit?: number }) =>
        fetchPaginated(`/education/students${educationQuery(params)}`),
    createEducationStudent: (data: unknown) =>
        fetchWithAuth('/education/students', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    getEducationStudent: (id: string) =>
        fetchWithAuth(`/education/students/${id}`),
    updateEducationStudent: (id: string, data: unknown) =>
        fetchWithAuth(`/education/students/${id}`, { method: 'PATCH', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    uploadEducationStudentPhoto: (id: string, data: FormData) =>
        fetchWithAuth(`/education/students/${id}/photo`, { method: 'POST', body: data }),
    createEducationEnrollment: (data: unknown) =>
        fetchWithAuth('/education/enrollments', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    promoteEducationSection: (id: string, data: { targetYearId: string; targetSectionId: string; studentIds: string[] }) =>
        fetchWithAuth(`/education/sections/${id}/promote`, { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    repeatEducationSection: (id: string, data: { targetYearId: string; targetSectionId: string; studentIds: string[] }) =>
        fetchWithAuth(`/education/sections/${id}/repeat`, { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    leaveEducationEnrollment: (id: string, data: { status: 'LEFT' | 'TRANSFERRED'; leftOn?: string }) =>
        fetchWithAuth(`/education/enrollments/${id}/leave`, { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    getEducationFeeCharges: (params?: { status?: string; sectionId?: string; studentId?: string; month?: string; search?: string; page?: number; limit?: number }) =>
        fetchPaginated(`/education/fees/charges${educationQuery(params)}`),
    issueEducationFees: (data: { sectionId?: string; month?: string; through?: string }) =>
        fetchWithAuth('/education/fees/issue', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    createEducationFeeCharge: (data: { enrollmentId: string; headId: string; amount: number; dueOn: string }) =>
        fetchWithAuth('/education/fees/charges', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    collectEducationFees: (data: { customerId: string; storeId: string; tenders: Array<{ paymentMethodId: string; amount: number }>; chargeIds?: string[] }) =>
        fetchWithAuth('/education/fees/collect', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    getEducationFeeReceipts: (params?: { customerId?: string; search?: string; page?: number; limit?: number }) =>
        fetchPaginated(`/education/fees/receipts${educationQuery(params)}`),
    waiveEducationFeeCharge: (id: string) =>
        fetchWithAuth(`/education/fees/charges/${id}/waive`, { method: 'POST' }),
    sendEducationDueSms: (data: { chargeIds: string[] }) =>
        fetchWithAuth('/education/fees/due-sms', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    getEducationAttendance: (params: { sectionId: string; date: string }) =>
        fetchWithAuth(`/education/attendance${educationQuery(params)}`),
    saveEducationAttendance: (data: { sectionId: string; date: string; rows: Array<{ enrollmentId: string; status: string }> }) =>
        fetchWithAuth('/education/attendance', { method: 'PUT', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    getEducationAttendanceSummary: (params: { sectionId?: string; from?: string; to?: string; page?: number; limit?: number }) =>
        fetchPaginated(`/education/attendance/summary${educationQuery(params)}`),
    getEducationExamTerms: (params?: { yearId?: string; status?: string; search?: string; page?: number; limit?: number }) =>
        fetchPaginated(`/education/exam-terms${educationQuery(params)}`),
    createEducationExamTerm: (data: unknown) =>
        fetchWithAuth('/education/exam-terms', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    updateEducationExamTerm: (id: string, data: unknown) =>
        fetchWithAuth(`/education/exam-terms/${id}`, { method: 'PATCH', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    openEducationExamTerm: (id: string) =>
        fetchWithAuth(`/education/exam-terms/${id}/open`, { method: 'POST' }),
    publishEducationExamTerm: (id: string) =>
        fetchWithAuth(`/education/exam-terms/${id}/publish`, { method: 'POST' }),
    getEducationExamColumns: (params: { termId: string; offeringId?: string }) =>
        fetchWithAuth(`/education/exam-columns${educationQuery(params)}`),
    putEducationExamMarks: (data: { columnId: string; attemptNo?: number; rows: Array<{ enrollmentId: string; marks?: number | null; isAbsent: boolean }> }) =>
        fetchWithAuth('/education/exam-marks', { method: 'PUT', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    patchEducationExamColumnAttempts: (id: string, data: { attemptCount: number; countBest: number }) =>
        fetchWithAuth(`/education/exam-columns/${id}/attempts`, { method: 'PATCH', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
    getEducationReportCard: (enrollmentId: string, termId: string) =>
        fetchWithAuth(`/education/report-cards/${enrollmentId}${educationQuery({ termId })}`),
    getEducationMyClasses: () =>
        fetchWithAuth('/education/my-classes'),
};

/**
 * Query-string builder for the HR report endpoints.
 *
 * Drops empty values rather than sending `departmentId=`, which the backend
 * DTOs would reject as a malformed uuid instead of reading as "no filter".
 */
function hrReportQuery(params: Record<string, unknown>): string {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
    }
    return query.toString();
}

function educationQuery(params?: Record<string, unknown>): string {
    if (!params) return '';
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
    }
    const suffix = query.toString();
    return suffix ? `?${suffix}` : '';
}
