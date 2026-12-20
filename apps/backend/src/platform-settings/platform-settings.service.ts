import { Injectable, Logger } from '@nestjs/common';
import {
    parsePlatformFeatures,
    resolveTenantFeatures,
    RECORD_HISTORY_DEFAULT_RETENTION_DAYS,
    type PlatformFeatures,
} from '@erp71/shared-types';
import { DatabaseService } from '../database/database.service';
import { encryptValue, decryptValue } from './crypto.util';

type SettingMeta = { isSecret: boolean; default?: string };

const SETTINGS_SCHEMA: Record<string, Record<string, SettingMeta>> = {
    sms: {
        provider:   { isSecret: false, default: 'bulksmsbd' },
        api_key:    { isSecret: true },
        sender_id:  { isSecret: false, default: '8809617621294' },
        base_url:   { isSecret: false, default: 'http://bulksmsbd.net/api/smsapi' },
    },
    email: {
        smtp_host:    { isSecret: false, default: 'smtp-relay.brevo.com' },
        smtp_port:    { isSecret: false, default: '587' },
        smtp_user:    { isSecret: false },
        smtp_pass:    { isSecret: true },
        email_from:   { isSecret: false, default: 'notify@erp71.com' },
        frontend_url: { isSecret: false, default: 'http://localhost:3000' },
    },
    payment_ssl: {
        store_id:       { isSecret: false },
        store_password: { isSecret: true },
        is_sandbox:     { isSecret: false, default: 'true' },
    },
    payment_bkash: {
        app_key:    { isSecret: false },
        app_secret: { isSecret: true },
        username:   { isSecret: false },
        password:   { isSecret: true },
        is_sandbox: { isSecret: false, default: 'true' },
    },
    payment_nagad: {
        merchant_id:          { isSecret: false },
        merchant_private_key: { isSecret: true },
        merchant_public_key:  { isSecret: false },
        is_sandbox:           { isSecret: false, default: 'true' },
    },
    // How a workspace pays for its first billing period while no card or wallet
    // gateway is live: the team's own bKash/Nagad numbers, shown on the
    // activation screen, plus who to call. Platform settings rather than env
    // vars because these are the numbers a customer is asked to send money to —
    // correcting a typo in one must not require a redeploy.
    activation: {
        bkash_number:     { isSecret: false },
        nagad_number:     { isSecret: false },
        bank_details:     { isSecret: false },
        support_phone:    { isSecret: false },
        support_whatsapp: { isSecret: false },
        /// How long the activation screen and the signup email promise to take.
        /// One number, so the two can never quote different turnarounds.
        sla_hours:        { isSecret: false, default: '24' },
        /// Optional extra line shown under the payment methods, e.g. a reference
        /// format to put in the bKash reference field.
        instructions:     { isSecret: false },
    },
    // Where a shop sends money for SMS, WhatsApp and email credits. Shown on the
    // shop's Messaging Credits screen; an admin checks the TrxID the shop submits
    // against this wallet before approving. Editable from Admin › Credit
    // Top-ups so a wrong number can be corrected without a redeploy.
    credit_topups: {
        bkash_number: { isSecret: false, default: '0714111977' },
        /// Optional extra line under the payment steps, e.g. what to put in the
        /// bKash reference field.
        instructions: { isSecret: false },
    },
    whatsapp: {
        access_token:    { isSecret: true },
        phone_number_id: { isSecret: false },
        api_version:     { isSecret: false, default: 'v18.0' },
    },
    ai: {
        api_key: { isSecret: true },
        default_model: { isSecret: false, default: 'anthropic/claude-haiku-4.5' },
        // The data chatbot routes across an 8-tool menu, which is harder than the
        // single-shot AI features; it can be pointed at a stronger model without
        // moving everything else. Blank falls back to `default_model`.
        chat_model: { isSecret: false },
        // Model for image-reading calls — today the business-card scanner. Needed
        // as its own key because most OpenRouter models cannot read images at
        // all, so a `default_model` chosen on price alone breaks every scan.
        // Blank falls back to `default_model`, and a scan that lands on a
        // text-only model recovers onto a vision-capable one rather than failing.
        vision_model: { isSecret: false },
        // Per-tenant per-day ceiling on chatbot model round-trips, independent of
        // the monthly credit allowance a single bad day could otherwise exhaust.
        chat_daily_turn_cap: { isSecret: false, default: '200' },
        // Lets the chatbot look things up outside the tenant's database. Off by
        // default: unlike every other tool, each call bills a per-search fee to
        // the platform on top of tokens, so it is opt-in per deployment.
        web_search_enabled: { isSecret: false, default: 'false' },
        // OpenRouter `web` plugin engine. 'exa' is the explicit, model-independent
        // choice at a flat per-request price; 'native' delegates to whatever search
        // the underlying provider ships and prices it their own way.
        web_search_engine: { isSecret: false, default: 'exa' },
        // Exa bills one flat request fee for the first 10 results, so anything up
        // to 10 costs the same — 5 is the point where more results stop earning
        // their input tokens rather than the point where they start costing money.
        web_search_max_results: { isSecret: false, default: '5' },
        // Blank falls back to chat_model. The search sub-call only restates results.
        web_search_model: { isSecret: false },
        // Per-tenant per-day ceiling on paid searches. Deliberately far tighter
        // than chat_daily_turn_cap: a chat turn costs tokens, a search costs cash.
        web_search_daily_cap: { isSecret: false, default: '50' },
    },
    general: {
        platform_name:    { isSecret: false, default: 'ERP71' },
        support_email:    { isSecret: false, default: 'support@erp71.com' },
        maintenance_mode: { isSecret: false, default: 'false' },
        feedback_enabled: { isSecret: false, default: 'false' },
        support_enabled:  { isSecret: false, default: 'false' },
        help_enabled:     { isSecret: false, default: 'false' },
        voice_enabled:    { isSecret: false, default: 'false' },
        manufacturing_enabled: { isSecret: false, default: 'true' },
        service_enabled: { isSecret: false, default: 'false' },
        education_enabled: { isSecret: false, default: 'false' },
        ai_chat_enabled:  { isSecret: false, default: 'false' },
        // getPlatformFeatures() only reads keys listed here, so a feature flag
        // missing from this schema is pinned off platform-wide no matter what
        // the DB holds — every PlatformFeatures key needs an entry.
        external_import_enabled: { isSecret: false, default: 'false' },
        projects_enabled: { isSecret: false, default: 'false' },
        // The platform team's own project workspace in the admin console. On by
        // default: it is internal tooling for the operator, not something a
        // customer is billed for, so this is a kill switch rather than a rollout
        // gate. Independent of `projects_enabled`, which governs shop users.
        platform_projects_enabled: { isSecret: false, default: 'true' },
        // The platform's own books. On by default for the same reason as
        // platform_projects_enabled: it is the operator's own bookkeeping, not
        // something sold to a tenant, so this is a kill switch. Independent of
        // whether any tenant's plan includes the accounting module.
        platform_accounting_enabled: { isSecret: false, default: 'true' },
        // The rail-of-apps shell. Off by default: it replaces the sidebar every
        // member works in, so it is piloted per tenant through an override
        // before the platform default is switched on.
        app_shell_enabled: { isSecret: false, default: 'false' },
        default_signup_plan:   { isSecret: false, default: 'STANDARD' },
        // The "Try Demo" entry points: the sign-in page button, the marketing
        // hero CTA, and `/demo`. On by default — the shared demo workspace is
        // how a visitor meets the product — so this is a kill switch for an
        // operator who does not want anonymous sessions on their deployment.
        // Deliberately not a PlatformFeatures key: it governs the signed-out
        // pages, so no tenant has an opinion about it and no session payload
        // carries it. `/auth/demo/config` serves it unauthenticated instead.
        demo_enabled:          { isSecret: false, default: 'true' },
    },
    navigation: {
        tenant_layout: { isSecret: false },
        platform_admin_layout: { isSecret: false },
    },
    /**
     * Buffer, used to publish the platform's own social posts (Admin → Social
     * Media). One API key covers every connected page, so there is nothing here
     * per network — the Facebook page is just a channel id like any other.
     */
    social_buffer: {
        access_token:       { isSecret: true },
        // Buffer scopes `channels` by organisation and has no "mine" default, so
        // this is required, not a convenience.
        organization_id:    { isSecret: false },
        api_url:            { isSecret: false, default: 'https://api.buffer.com' },
        // Pre-selected in the composer and used by a push that names no channel.
        // Normally the Facebook page — the one target this feature was asked for.
        default_channel_id: { isSecret: false },
    },
    feedback_automation: {
        enabled:                    { isSecret: false, default: 'false' },
        // 'manual' | 'daily' | 'weekly' — cadence for the batch plan-proposal cron;
        // 'manual' means only the admin's direct "Propose Plan" trigger runs it.
        schedule:                   { isSecret: false, default: 'manual' },
        model:                      { isSecret: false, default: 'anthropic/claude-sonnet-4.6' },
        // Max model round-trips (tool-call turns) the agent may take per run before
        // it must return a best-effort answer. Clamped to 5–100 in the runner.
        max_turns:                  { isSecret: false, default: '40' },
        require_migration_signoff:  { isSecret: false, default: 'true' },
        github_token:               { isSecret: true },
        github_repo:                { isSecret: false, default: 'nayeem-ahmad/erp71' },
        github_base_branch:         { isSecret: false, default: 'dev' },
    },
    /**
     * Posting referral commission payouts into the platform's own books.
     *
     * The accounting module is tenant-scoped and the platform is not a tenant, so
     * there is no way to infer where these entries belong — the operator has to
     * name the workspace and the two accounts. All four keys are required before
     * anything posts; with any of them unset the payout is recorded in the referral
     * ledger exactly as before and nothing is written to any chart of accounts.
     * That is the safe default: guessing an account is worse than not posting.
     */
    /**
     * Rules the referral programme runs by, as opposed to how its payouts are
     * booked (see `referral_accounting` below).
     */
    referral_program: {
        // Smallest balance a partner may raise a payout request for. Guards against
        // a ৳40 request costing more in admin time and bKash fees than it moves.
        min_payout_amount:          { isSecret: false, default: '1000' },
    },

    /**
     * Which business records keep a before/after history for platform admins
     * (Admin → Record History), and for how long. One switch per type, keyed
     * as `RECORD_HISTORY_SETTING_KEYS` names them. On by default: a history
     * that was never written cannot be recovered when a dispute comes up, so
     * the switch is for turning a noisy type off, not for opting in.
     */
    record_history: {
        customer:         { isSecret: false, default: 'true' },
        supplier:         { isSecret: false, default: 'true' },
        product:          { isSecret: false, default: 'true' },
        sale:             { isSecret: false, default: 'true' },
        sales_return:     { isSecret: false, default: 'true' },
        purchase:         { isSecret: false, default: 'true' },
        purchase_return:  { isSecret: false, default: 'true' },
        customer_payment: { isSecret: false, default: 'true' },
        supplier_payment: { isSecret: false, default: 'true' },
        meeting:          { isSecret: false, default: 'true' },
        // `0` keeps every row for as long as the tenant exists.
        retention_days:   { isSecret: false, default: String(RECORD_HISTORY_DEFAULT_RETENTION_DAYS) },
    },

    referral_accounting: {
        enabled:                    { isSecret: false, default: 'false' },
        // Tenant whose books receive the entries — the operator's own workspace.
        house_tenant_id:            { isSecret: false },
        // Debited: the commission expense account.
        expense_account_id:         { isSecret: false },
        // Credited: the cash or bank account the payout leaves from.
        payment_account_id:         { isSecret: false },
    },
};

export const VALID_GROUPS = Object.keys(SETTINGS_SCHEMA);

@Injectable()
export class PlatformSettingsService {
    private readonly logger = new Logger(PlatformSettingsService.name);
    private readonly cache = new Map<string, { settings: Record<string, string | null>; expiresAt: number }>();
    private readonly TTL_MS = 60_000;

    constructor(private readonly db: DatabaseService) {}

    /** Returns masked settings for API responses (secrets shown as ••••••••) */
    async getGroup(group: string): Promise<Record<string, string | null>> {
        const schema = SETTINGS_SCHEMA[group] ?? {};
        const raw = await this.getRawGroup(group);
        const result: Record<string, string | null> = {};

        for (const key of Object.keys(schema)) {
            const value = raw[key] ?? schema[key].default ?? null;
            result[key] = schema[key].isSecret && value ? '••••••••' : value;
        }
        return result;
    }

    /** Returns decrypted settings for internal service use */
    async getRawGroup(group: string): Promise<Record<string, string | null>> {
        const cached = this.cache.get(group);
        if (cached && cached.expiresAt > Date.now()) {
            return cached.settings;
        }

        const rows = await this.db.platformSetting.findMany({ where: { group } });
        const settings: Record<string, string | null> = {};
        for (const row of rows) {
            settings[row.key] = row.is_secret && row.value ? decryptValue(row.value) : row.value;
        }

        this.cache.set(group, { settings, expiresAt: Date.now() + this.TTL_MS });
        return settings;
    }

    /** Returns a single raw (decrypted) value; falls back to env var, then schema default */
    async getRawValue(group: string, key: string): Promise<string | null> {
        const groupSettings = await this.getRawGroup(group);
        return groupSettings[key] ?? SETTINGS_SCHEMA[group]?.[key]?.default ?? null;
    }

    /** Upserts a batch of settings for a group; skip null values to leave existing unchanged */
    async upsertSettings(
        group: string,
        settings: Record<string, string | null>,
        updatedBy?: string,
    ): Promise<void> {
        this.cache.delete(group);
        const schema = SETTINGS_SCHEMA[group] ?? {};

        for (const [key, value] of Object.entries(settings)) {
            if (value === null) continue;
            const isSecret = schema[key]?.isSecret ?? false;
            const storedValue = isSecret ? encryptValue(value) : value;

            await this.db.platformSetting.upsert({
                where: { group_key: { group, key } },
                create: { group, key, value: storedValue, is_secret: isSecret, updated_by: updatedBy },
                update: { value: storedValue, updated_by: updatedBy },
            });
        }
    }

    /** Invalidates the in-memory cache for a group (e.g. after an external update) */
    invalidate(group: string): void {
        this.cache.delete(group);
    }

    /** Tenant-facing feature toggles from the general settings group. */
    async getPlatformFeatures(): Promise<PlatformFeatures> {
        const schema = SETTINGS_SCHEMA.general;
        const raw = await this.getRawGroup('general');
        const withDefaults: Record<string, string | null> = {};
        for (const key of Object.keys(schema)) {
            withDefaults[key] = raw[key] ?? schema[key].default ?? null;
        }
        return parsePlatformFeatures(withDefaults);
    }

    async isFeatureEnabled(feature: keyof PlatformFeatures): Promise<boolean> {
        const features = await this.getPlatformFeatures();
        return features[feature];
    }

    /** Platform switches with the tenant's own ON/OFF overrides applied on top. */
    async getFeaturesForTenant(tenantId?: string | null): Promise<PlatformFeatures> {
        const platform = await this.getPlatformFeatures();
        if (!tenantId) return platform;

        const tenant = await this.db.tenant.findUnique({
            where: { id: tenantId },
            select: { feature_overrides: true },
        });
        return resolveTenantFeatures(platform, tenant?.feature_overrides);
    }

    async isFeatureEnabledForTenant(
        feature: keyof PlatformFeatures,
        tenantId?: string | null,
    ): Promise<boolean> {
        const features = await this.getFeaturesForTenant(tenantId);
        return features[feature];
    }
}
