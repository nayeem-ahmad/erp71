import { config } from 'dotenv';
import { resolve } from 'path';
config({ path: resolve(__dirname, '../../../.env') });

import { PrismaClient, SubscriptionPlan } from '@prisma/client';
import { assertKnownEntitlements } from '@erp71/shared-types';

/**
 * Platform reference data — the catalog rows the application itself is defined by.
 *
 * These are rows, but they are not business data: `auth.service.ts`,
 * `billing.service.ts`, `billing-scheduler.service.ts` and
 * `admin-tenants.service.ts` all read `subscriptionPlan` at runtime, and
 * `addon-modules.service.ts` reads `addonModule`. An empty catalog is a broken
 * deployment, and a plan added in code has to reach production without anyone
 * hand-inserting a row.
 *
 * So this file — and ONLY this file — is safe to run automatically on every
 * production deploy. It never touches tenants, users, or anything a customer
 * created.
 *
 * Create-once, then additive
 * --------------------------
 * These rows are ALSO editable by a platform admin (Admin → Subscription Plans,
 * Admin → Platform Settings → Add-ons), which makes "idempotent upsert of the
 * version-controlled definition" the wrong shape: it reverted every price, name
 * and entitlement an admin had changed, on every single deploy. The admin UI was
 * effectively a lie — the edit saved, then vanished at the next release.
 *
 * So the definitions below are the values a row is *born* with, not the values
 * it is held at. On a row that already exists this only ever ADDS entitlement
 * keys that are missing — which is what carries a newly-coded feature flag to
 * production — and never rewrites a key that is already there, nor the name,
 * description, prices, active flag or marketing bullets.
 *
 * The cost, stated plainly: changing a plan's price or an existing entitlement
 * in this file no longer reaches an environment where that plan exists. Change
 * it in the admin UI, which is now the source of truth for live values.
 *
 * Demo and development fixtures live in `seed.ts`, which must never run against
 * production. See the header comment there.
 */

type PlanCode = 'FREE' | 'BASIC' | 'ACCOUNTING' | 'STANDARD' | 'PREMIUM';

type Json = Record<string, unknown>;

/**
 * `defaults` keys that `current` does not already have. Existing keys are left
 * exactly as they are, including when an admin has set them to something the
 * code disagrees with — that disagreement is the admin's decision, not drift.
 */
export function addMissingKeys(current: unknown, defaults: Json): { merged: Json; added: string[] } {
    const base: Json =
        current && typeof current === 'object' && !Array.isArray(current) ? { ...(current as Json) } : {};
    const added: string[] = [];
    for (const [key, value] of Object.entries(defaults)) {
        if (!(key in base)) {
            base[key] = value;
            added.push(key);
        }
    }
    return { merged: base, added };
}

export async function seedPlatformReferenceData(
    prisma: PrismaClient,
): Promise<Record<PlanCode, SubscriptionPlan>> {
    const upsertPlan = async (data: {
        code: PlanCode;
        name: string;
        description: string;
        monthly_price: number;
        yearly_price: number;
        setup_fee?: number;
        is_active?: boolean;
        features_json: Record<string, unknown>;
        marketing_features_json?: string[];
    }) => {
        assertKnownEntitlements(`Plan ${data.code}`, data.features_json);

        const isActive = data.is_active ?? true;

        const existing = await prisma.subscriptionPlan.findUnique({ where: { code: data.code } });
        if (!existing) {
            return prisma.subscriptionPlan.create({
                data: {
                    code: data.code,
                    name: data.name,
                    description: data.description,
                    monthly_price: data.monthly_price,
                    yearly_price: data.yearly_price,
                    setup_fee: data.setup_fee ?? 0,
                    is_active: isActive,
                    features_json: data.features_json as never,
                    marketing_features_json: data.marketing_features_json ?? [],
                },
            });
        }

        // Entitlements only, and only the keys that are missing. Price, name,
        // description, active flag and marketing bullets belong to whoever last
        // edited them in the admin UI.
        const { merged, added } = addMissingKeys(existing.features_json, data.features_json);
        if (added.length === 0) return existing;

        console.log(`  ${data.code}: added entitlement(s) ${added.join(', ')}`);
        return prisma.subscriptionPlan.update({
            where: { code: data.code },
            data: { features_json: merged as never },
        });
    };

    const free = await upsertPlan({
        code: 'FREE',
        name: 'Free',
        description: 'Legacy fallback plan — not offered for new signups',
        monthly_price: 0,
        yearly_price: 0,
        is_active: false,
        features_json: {
            maxStores: 1,
            maxUsers: 1,
            maxSkus: 100,
            premiumAccounting: false,
            premiumInventoryReports: false,
            premiumCrm: false,
            multiStore: false,
            apiAccess: false,
            accountingOnly: false,
            premiumAccountingAdvanced: false,
            premiumAi: false,
            premiumAiAnomaly: false,
            premiumVoice: false,
            planRank: 0,
            aiCreditsMonthly: 0,
        },
        marketing_features_json: [
            'Basic POS terminal',
            '1 user account',
            '1 store location',
            'Up to 100 products',
            'Community support',
        ],
    });

    const basic = await upsertPlan({
        code: 'BASIC',
        name: 'Starter',
        description: 'One counter, one owner, a couple of staff — ring up sales and know what is in stock',
        monthly_price: 299,
        yearly_price: 2990,
        setup_fee: 0,
        features_json: {
            maxStores: 1,
            maxUsers: 2,
            maxSkus: 500,
            premiumAccounting: false,
            premiumInventoryReports: false,
            premiumCrm: false,
            multiStore: false,
            apiAccess: false,
            accountingOnly: false,
            premiumAccountingAdvanced: false,
            premiumAi: true,
            premiumAiAnomaly: false,
            premiumVoice: false,
            planRank: 1,
            aiCreditsMonthly: 100,
        },
        marketing_features_json: [
            'Full POS terminal',
            'Inventory management',
            'Purchase orders',
            '3 user accounts',
            '1 store location',
            'Up to 2,000 products',
            'Email support',
        ],
    });

    const accounting = await upsertPlan({
        code: 'ACCOUNTING',
        name: 'Accounting',
        description: 'Focused pack for bookkeeping: full accounting module, financial reports, expenses, and fund management',
        monthly_price: 749,
        yearly_price: 7490,
        features_json: {
            maxStores: 1,
            maxUsers: 5,
            maxSkus: 5000,
            premiumAccounting: true,
            premiumInventoryReports: false,
            premiumCrm: false,
            multiStore: false,
            apiAccess: false,
            accountingOnly: true,
            accountingDashboard: true,
            premiumAccountingAdvanced: true,
            premiumAi: true,
            premiumAiAnomaly: false,
            premiumVoice: false,
            planRank: 0,
            aiCreditsMonthly: 0,
        },
        marketing_features_json: [
            'Full accounting module',
            'Financial reports (P&L, balance sheet, cashbook)',
            'Expense & fund management',
            'Loan tracking',
            '5 user accounts',
            '1 store location',
            'Email support',
        ],
    });

    const standard = await upsertPlan({
        code: 'STANDARD',
        name: 'Growth',
        description: 'A real business with books to close, a second branch, and someone chasing customers',
        monthly_price: 999,
        yearly_price: 9990,
        setup_fee: 4000,
        features_json: {
            maxStores: 2,
            maxUsers: 10,
            maxSkus: 10000,
            premiumAccounting: true,
            premiumInventoryReports: true,
            premiumCrm: true,
            multiStore: true,
            apiAccess: false,
            accountingOnly: false,
            premiumAccountingAdvanced: false,
            premiumAi: true,
            premiumAiAnomaly: false,
            premiumVoice: true,
            planRank: 2,
            aiCreditsMonthly: 500,
        },
        marketing_features_json: [
            'Everything in BASIC',
            'Accounting module',
            'Financial reports',
            'Sales orders',
            'Customer management',
            'Supplier management',
            'E-commerce storefront',
            '3 store locations',
            '10 user accounts',
            'Priority email support',
        ],
    });

    const premium = await upsertPlan({
        code: 'PREMIUM',
        name: 'Business',
        description: 'Multi-branch operators who run payroll, manufacture, or import',
        monthly_price: 2499,
        yearly_price: 24990,
        setup_fee: 15000,
        features_json: {
            maxStores: 5,
            maxUsers: 30,
            maxSkus: -1,
            premiumAccounting: true,
            premiumInventoryReports: true,
            premiumCrm: true,
            multiStore: true,
            apiAccess: true,
            urlShortener: true,
            accountingOnly: false,
            premiumAccountingAdvanced: true,
            premiumManufacturing: true,
            premiumAi: true,
            premiumAiAnomaly: true,
            premiumVoice: true,
            planRank: 3,
            aiCreditsMonthly: 2000,
        },
        marketing_features_json: [
            'Everything in STANDARD',
            'Manufacturing / BOM',
            'White-label branding',
            'Public API access',
            '10 store locations',
            '30 user accounts',
            'Unlimited products',
            'Priority phone & chat support',
        ],
    });

    // ── Add-on module catalog ───────────────────────────────────────────────
    // Storefront and Book Publishing are intentionally not seeded here yet —
    // storefront needs a grandfathering decision before it can be paywalled,
    // and Book Publishing has no backend module yet (see TODO.md).
    const upsertAddon = async (data: {
        code: string;
        name: string;
        description: string;
        category: string;
        monthly_price: number;
        yearly_price: number;
        sort_order: number;
        features_json: Record<string, unknown>;
    }) => {
        assertKnownEntitlements(`Add-on ${data.code}`, data.features_json);

        const existing = await prisma.addonModule.findUnique({ where: { code: data.code } });
        if (!existing) {
            return prisma.addonModule.create({
                data: {
                    code: data.code,
                    name: data.name,
                    description: data.description,
                    category: data.category,
                    monthly_price: data.monthly_price,
                    yearly_price: data.yearly_price,
                    sort_order: data.sort_order,
                    features_json: data.features_json as never,
                },
            });
        }

        // Same rule as plans: an admin's pricing and copy survive the deploy.
        const { merged, added } = addMissingKeys(existing.features_json, data.features_json);
        if (added.length === 0) return existing;

        console.log(`  add-on ${data.code}: added entitlement(s) ${added.join(', ')}`);
        return prisma.addonModule.update({
            where: { code: data.code },
            data: { features_json: merged as never },
        });
    };

    await upsertAddon({
        code: 'MANUFACTURING',
        name: 'Manufacturing',
        description: 'BOM, production jobs, wastage recording, and production cost/yield analytics — buy standalone on any plan instead of upgrading to Premium.',
        category: 'operations',
        monthly_price: 999,
        yearly_price: 9990,
        sort_order: 10,
        features_json: { premiumManufacturing: true },
    });

    await upsertAddon({
        code: 'EDUCATION',
        name: 'Education',
        description:
            'School SIS: students, class schedule, fees, attendance, exams and report cards — grant per tenant instead of turning it on for every Business plan.',
        category: 'operations',
        monthly_price: 999,
        yearly_price: 9990,
        sort_order: 12,
        features_json: { premiumEducation: true },
    });

    // IMPORTS_LC is intentionally NOT seeded. It was sold at BDT 999/month while
    // setting `premiumImports` — a key absent from PLAN_ENTITLEMENT_REGISTRY, so
    // `mergeAddonFeatures` dropped it on every merge — and no controller has ever
    // read it. There is also no LC or landed-cost model in the schema; `src/imports`
    // is CSV import. It comes back when the module exists and the key is registered:
    // see docs/lc-imports-and-proforma-invoice-plan.md and the Phase 6 table in
    // docs/subscription-pricing-implementation-plan.md. Existing rows must be
    // deactivated in the admin UI — this file never edits a row that already exists.

    await upsertAddon({
        code: 'TEAM_CHAT',
        name: 'Team Chat',
        description:
            'Private one-to-one and group messaging between the people in a workspace, with photo and PDF attachments. Conversations are readable only by their participants.',
        category: 'operations',
        monthly_price: 299,
        yearly_price: 2990,
        sort_order: 18,
        features_json: { teamChat: true },
    });

    await upsertAddon({
        code: 'ADVANCED_ACCOUNTING',
        name: 'Advanced Accounting',
        description: 'Comparative P&L, budget vs actual, cash flow, and financial ratios for tenants on plans below PREMIUM.',
        category: 'accounting',
        monthly_price: 599,
        yearly_price: 5990,
        sort_order: 20,
        features_json: { premiumAccountingAdvanced: true },
    });

    await seedMessagingCreditPackages(prisma);

    return { FREE: free, BASIC: basic, ACCOUNTING: accounting, STANDARD: standard, PREMIUM: premium };
}

/**
 * The top-up packages a shop chooses from on Settings › Messaging Credits, one
 * list per channel. Production had none of these until WhatsApp and email were
 * metered — the SMS list only ever lived in the dev seed — and a channel with
 * no package is a balance nobody can top up.
 *
 * Create-once per channel, like everything else here: a channel that already
 * has any package, active or not, is left alone, so a platform admin's prices
 * (Admin › Credit Top-ups › Packages) survive every deploy.
 */
export const DEFAULT_MESSAGING_CREDIT_PACKAGES: Record<
    'SMS' | 'WHATSAPP' | 'EMAIL',
    Array<{ name: string; credits: number; price: number }>
> = {
    SMS: [
        { name: 'Starter — 500 SMS', credits: 500, price: 250 },
        { name: 'Business — 2,000 SMS', credits: 2000, price: 900 },
        { name: 'Pro — 5,000 SMS', credits: 5000, price: 2000 },
        { name: 'Enterprise — 20,000 SMS', credits: 20000, price: 7000 },
    ],
    WHATSAPP: [
        { name: 'Starter — 500 WhatsApp', credits: 500, price: 500 },
        { name: 'Business — 2,000 WhatsApp', credits: 2000, price: 1800 },
        { name: 'Pro — 5,000 WhatsApp', credits: 5000, price: 4000 },
    ],
    EMAIL: [
        { name: 'Starter — 1,000 emails', credits: 1000, price: 100 },
        { name: 'Business — 5,000 emails', credits: 5000, price: 400 },
        { name: 'Pro — 20,000 emails', credits: 20000, price: 1200 },
    ],
};

export async function seedMessagingCreditPackages(prisma: PrismaClient): Promise<void> {
    for (const [channel, packages] of Object.entries(DEFAULT_MESSAGING_CREDIT_PACKAGES)) {
        const existing = await prisma.smsPackage.count({ where: { channel } });
        if (existing > 0) continue;

        for (const [index, pkg] of packages.entries()) {
            await prisma.smsPackage.create({
                data: { ...pkg, channel, currency: 'BDT', is_active: true, sort_order: index },
            });
        }
        console.log(`  ${channel}: seeded ${packages.length} credit package(s)`);
    }
}

// Standalone entry point: `npm run db:seed:platform`. This is what production
// deploys run — see apps/backend/Dockerfile and scripts/deploy-erp71.sh.
if (require.main === module) {
    const prisma = new PrismaClient();

    seedPlatformReferenceData(prisma)
        .then(() => {
            console.log('✅  Platform reference data synced (subscription plans + addon modules)');
        })
        .catch((e) => {
            console.error(e);
            process.exit(1);
        })
        .finally(async () => {
            await prisma.$disconnect();
        });
}
