import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { TenantsService } from './tenants.service';
import { DatabaseService } from '../database/database.service';
import { AuthCacheService } from '../database/auth-cache.service';
import { TenantTimezoneService } from '../database/tenant-timezone.service';
import { PlanEntitlementsService } from '../subscription-plans/plan-entitlements.service';

describe('TenantsService', () => {
    let service: TenantsService;
    let invalidateTenant: jest.SpyInstance;

    const db = {
        tenant: {
            findUnique: jest.fn(),
            update: jest.fn(),
        },
        tenantUser: {
            findMany: jest.fn(),
        },
    };

    const planEntitlements = {
        assertEntitlement: jest.fn(),
    };

    const timezones = {
        for: jest.fn(async () => 'Asia/Dhaka'),
        forMany: jest.fn(async () => new Map()),
        prime: jest.fn(),
        invalidate: jest.fn(),
    };

    beforeEach(async () => {
        jest.resetAllMocks();

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                TenantsService,
                { provide: DatabaseService, useValue: db },
                { provide: AuthCacheService, useValue: new AuthCacheService({ ttlMs: 0 }) },
                { provide: TenantTimezoneService, useValue: timezones },
                { provide: PlanEntitlementsService, useValue: planEntitlements },
            ],
        }).compile();

        service = module.get(TenantsService);
        invalidateTenant = jest.spyOn(module.get(AuthCacheService), 'invalidateTenant');
    });

    describe('password policy', () => {
        const columns = (overrides: Record<string, unknown> = {}) => ({
            password_min_length: 8,
            password_require_uppercase: false,
            password_require_lowercase: false,
            password_require_number: false,
            password_require_symbol: false,
            password_block_common: true,
            ...overrides,
        });

        it('reads the workspace policy for any member', async () => {
            db.tenant.findUnique.mockResolvedValue(columns({ password_min_length: 10 }));

            await expect(service.getPasswordPolicy('tenant-1')).resolves.toEqual({
                min_length: 10,
                require_uppercase: false,
                require_lowercase: false,
                require_number: false,
                require_symbol: false,
                block_common: true,
            });
        });

        it('404s rather than inventing a default for a tenant that is gone', async () => {
            db.tenant.findUnique.mockResolvedValue(null);

            await expect(service.getPasswordPolicy('missing')).rejects.toThrow(NotFoundException);
        });

        it('lets an owner tighten the rules', async () => {
            db.tenant.findUnique.mockResolvedValue(columns());
            db.tenant.update.mockResolvedValue(
                columns({ password_min_length: 12, password_require_symbol: true }),
            );

            await expect(
                service.updatePasswordPolicy('tenant-1', { min_length: 12, require_symbol: true }, 'OWNER'),
            ).resolves.toMatchObject({ min_length: 12, require_symbol: true });

            expect(db.tenant.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        password_min_length: 12,
                        password_require_symbol: true,
                    }),
                }),
            );
        });

        it('keeps the switches a PATCH left out', async () => {
            db.tenant.findUnique.mockResolvedValue(columns({ password_require_number: true }));
            db.tenant.update.mockResolvedValue(columns({ password_require_number: true, password_min_length: 10 }));

            await service.updatePasswordPolicy('tenant-1', { min_length: 10 }, 'MANAGER');

            expect(db.tenant.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        password_min_length: 10,
                        password_require_number: true,
                    }),
                }),
            );
        });

        it('clamps a minimum below the platform floor rather than writing it', async () => {
            db.tenant.findUnique.mockResolvedValue(columns());
            db.tenant.update.mockResolvedValue(columns());

            await service.updatePasswordPolicy('tenant-1', { min_length: 4 }, 'OWNER');

            expect(db.tenant.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ password_min_length: 8 }),
                }),
            );
        });

        it('refuses a cashier — the policy is workspace-wide', async () => {
            await expect(
                service.updatePasswordPolicy('tenant-1', { min_length: 12 }, 'CASHIER'),
            ).rejects.toThrow(ForbiddenException);

            expect(db.tenant.update).not.toHaveBeenCalled();
        });
    });

    describe('storefront enable gate', () => {
        it('requires premiumStorefront to switch the storefront on', async () => {
            db.tenant.findUnique.mockResolvedValue({ storefront_enabled: false });
            db.tenant.update.mockResolvedValue({});

            await service.updateStorefrontSettings('tenant-1', { storefront_enabled: true } as never);

            expect(planEntitlements.assertEntitlement).toHaveBeenCalledWith('tenant-1', 'premiumStorefront');
        });

        it('leaves a tenant whose storefront is already live alone', async () => {
            // Grandfathering: the storefront shipped ungated, so enforcing it now
            // must not take a live public shop offline.
            db.tenant.findUnique.mockResolvedValue({ storefront_enabled: true });
            db.tenant.update.mockResolvedValue({});

            await service.updateStorefrontSettings('tenant-1', { storefront_enabled: true } as never);

            expect(planEntitlements.assertEntitlement).not.toHaveBeenCalled();
        });

        it('always allows switching the storefront off', async () => {
            db.tenant.update.mockResolvedValue({});

            await service.updateStorefrontSettings('tenant-1', { storefront_enabled: false } as never);

            expect(planEntitlements.assertEntitlement).not.toHaveBeenCalled();
        });

        it('does not gate edits that leave the enabled flag alone', async () => {
            db.tenant.update.mockResolvedValue({});

            await service.updateStorefrontSettings('tenant-1', { storefront_banner: 'x.png' } as never);

            expect(planEntitlements.assertEntitlement).not.toHaveBeenCalled();
        });
    });

    describe('storefront_listed', () => {
        it('round-trips storefront_listed on PATCH', async () => {
            db.tenant.update.mockResolvedValue({});

            await service.updateStorefrontSettings('tenant-1', { storefront_listed: true } as never);

            expect(db.tenant.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ storefront_listed: true }),
                }),
            );
        });

        it('does not require premiumStorefront to set storefront_listed', async () => {
            db.tenant.update.mockResolvedValue({});

            await service.updateStorefrontSettings('tenant-1', { storefront_listed: true } as never);

            expect(planEntitlements.assertEntitlement).not.toHaveBeenCalled();
        });
    });

    it('returns tenant localization settings', async () => {
        db.tenant.findUnique.mockResolvedValue({
            default_locale: 'bn',
            localization_enabled: true,
            secondary_locale: 'bn',
        });

        const result = await service.getLocalizationSettings('tenant-1');

        expect(db.tenant.findUnique).toHaveBeenCalledWith({
            where: { id: 'tenant-1' },
            select: {
                default_locale: true,
                localization_enabled: true,
                secondary_locale: true,
                timezone: true,
            },
        });
        expect(result).toEqual({
            default_locale: 'bn',
            localization_enabled: true,
            secondary_locale: 'bn',
        });
    });

    it('updates tenant localization settings when enabled', async () => {
        db.tenant.findUnique.mockResolvedValue({
            localization_enabled: true,
            secondary_locale: 'bn',
        });
        db.tenant.update.mockResolvedValue({
            default_locale: 'bn',
            localization_enabled: true,
            secondary_locale: 'bn',
        });

        const result = await service.updateLocalizationSettings('tenant-1', { default_locale: 'bn' });

        expect(db.tenant.update).toHaveBeenCalledWith({
            where: { id: 'tenant-1' },
            data: { default_locale: 'bn' },
            select: {
                default_locale: true,
                localization_enabled: true,
                secondary_locale: true,
                timezone: true,
            },
        });
        expect(result).toEqual({
            default_locale: 'bn',
            localization_enabled: true,
            secondary_locale: 'bn',
        });
    });

    it('rejects tenant localization updates when switching is disabled', async () => {
        db.tenant.findUnique.mockResolvedValue({
            localization_enabled: false,
            secondary_locale: null,
        });

        await expect(
            service.updateLocalizationSettings('tenant-1', { default_locale: 'bn' }),
        ).rejects.toThrow(BadRequestException);
        expect(db.tenant.update).not.toHaveBeenCalled();
    });

    it('stores an IANA timezone and drops the cached one so the change takes effect at once', async () => {
        db.tenant.findUnique.mockResolvedValue({ localization_enabled: false, secondary_locale: null });
        db.tenant.update.mockResolvedValue({ timezone: 'America/New_York' });

        await service.updateLocalizationSettings('tenant-1', { timezone: 'America/New_York' } as any);

        expect(db.tenant.update).toHaveBeenCalledWith(
            expect.objectContaining({ data: { timezone: 'America/New_York' } }),
        );
        expect(timezones.invalidate).toHaveBeenCalledWith('tenant-1');
        // The zone also rides on every member's cached membership, which
        // `TenantInterceptor` primes the timezone cache from; left alone it would
        // put the old zone straight back.
        expect(invalidateTenant).toHaveBeenCalledWith('tenant-1');
    });

    it('leaves the auth cache alone when the timezone is not part of the change', async () => {
        db.tenant.findUnique.mockResolvedValue({ localization_enabled: true, secondary_locale: 'bn' });
        db.tenant.update.mockResolvedValue({ default_locale: 'bn' });

        await service.updateLocalizationSettings('tenant-1', { default_locale: 'bn' } as any);

        expect(invalidateTenant).not.toHaveBeenCalled();
    });

    it('sets the timezone even when the language switcher is disabled', async () => {
        // Every workspace has a working day; only the second language is gated.
        db.tenant.findUnique.mockResolvedValue({ localization_enabled: false, secondary_locale: null });
        db.tenant.update.mockResolvedValue({ timezone: 'Asia/Kolkata' });

        await expect(
            service.updateLocalizationSettings('tenant-1', { timezone: 'Asia/Kolkata' } as any),
        ).resolves.toBeDefined();
    });

    it('rejects a bare offset, which cannot express DST', async () => {
        db.tenant.findUnique.mockResolvedValue({ localization_enabled: true, secondary_locale: 'bn' });

        await expect(
            service.updateLocalizationSettings('tenant-1', { timezone: '+06:00' } as any),
        ).rejects.toThrow(/IANA/);
        expect(db.tenant.update).not.toHaveBeenCalled();
    });

    it('rejects a zone the runtime does not know', async () => {
        db.tenant.findUnique.mockResolvedValue({ localization_enabled: true, secondary_locale: 'bn' });

        await expect(
            service.updateLocalizationSettings('tenant-1', { timezone: 'Mars/Olympus' } as any),
        ).rejects.toThrow(/IANA/);
        expect(db.tenant.update).not.toHaveBeenCalled();
    });

    /**
     * The POS 6.3 format is a sub-option of issuing Mushak documents at all.
     * The settings form hides it when Mushak is off, but the form is only a
     * convenience — the rule has to hold at the API.
     */
    describe('how prices are entered', () => {
        const savedData = () => db.tenant.update.mock.calls[0][0].data;

        it('stores "VAT added on top" and reads it back with the other tax settings', async () => {
            db.tenant.update.mockResolvedValue({ prices_include_vat: false });

            const result = await service.updateTaxSettings('tenant-1', { prices_include_vat: false } as any);

            expect(savedData().prices_include_vat).toBe(false);
            expect(db.tenant.update.mock.calls[0][0].select).toEqual(
                expect.objectContaining({ prices_include_vat: true }),
            );
            expect(result).toEqual(expect.objectContaining({ prices_include_vat: false }));
        });

        it('leaves the setting alone when the request does not mention it', async () => {
            db.tenant.update.mockResolvedValue({});

            await service.updateTaxSettings('tenant-1', { default_vat_rate: 15 } as any);

            expect(savedData()).not.toHaveProperty('prices_include_vat');
        });
    });

    describe('mushak POS receipt format', () => {
        const savedData = () => db.tenant.update.mock.calls[0][0].data;

        it('stores the POS format when Mushak is on', async () => {
            db.tenant.update.mockResolvedValue({});

            await service.updateTaxSettings('tenant-1', {
                mushak_enabled: true,
                mushak_pos_receipt: true,
            } as any);

            expect(savedData().mushak_pos_receipt).toBe(true);
        });

        it('clears the POS format when Mushak itself is switched off', async () => {
            db.tenant.update.mockResolvedValue({});

            // A workspace that surrenders its BIN must not keep a setting that
            // would silently resume printing tax invoices if Mushak came back.
            await service.updateTaxSettings('tenant-1', {
                mushak_enabled: false,
                mushak_pos_receipt: true,
            } as any);

            expect(savedData().mushak_pos_receipt).toBe(false);
        });

        it('leaves the POS format alone when the request does not mention it', async () => {
            db.tenant.update.mockResolvedValue({});

            await service.updateTaxSettings('tenant-1', { business_tin: '123' } as any);

            expect(savedData()).not.toHaveProperty('mushak_pos_receipt');
        });
    });

    describe('daily summary recipients', () => {
        const savedIds = () => db.tenant.update.mock.calls[0][0].data.daily_summary_recipient_ids;

        function settingsRow(ids: string[]) {
            return {
                report_weekly_enabled: false,
                report_monthly_enabled: false,
                report_email: null,
                daily_summary_email_enabled: true,
                daily_summary_recipient_ids: ids,
                owner: { id: 'owner', name: 'Karim', email: 'owner@shop.test' },
            };
        }

        it('keeps members and drops the owner, who already receives the email', async () => {
            db.tenant.findUnique
                .mockResolvedValueOnce({ owner_id: 'owner' })
                .mockResolvedValueOnce(settingsRow(['member']));
            db.tenantUser.findMany
                .mockResolvedValueOnce([{ user_id: 'member' }])
                .mockResolvedValueOnce([
                    { user_id: 'member', user: { name: 'Asha', email: 'asha@shop.test' } },
                    { user_id: 'owner', user: { name: 'Karim', email: 'owner@shop.test' } },
                ]);
            db.tenant.update.mockResolvedValue({});

            const result = await service.updateReportSettings('tenant-1', {
                daily_summary_recipient_ids: ['owner', 'member', 'member'],
            });

            expect(savedIds()).toEqual(['member']);
            expect(result?.daily_summary_candidates.map((person) => person.id)).toEqual(['member']);
            expect(result?.daily_summary_owner?.email).toBe('owner@shop.test');
        });

        it('refuses someone who is not a member of the workspace', async () => {
            db.tenant.findUnique.mockResolvedValue({ owner_id: 'owner' });
            db.tenantUser.findMany.mockResolvedValue([]);

            await expect(
                service.updateReportSettings('tenant-1', { daily_summary_recipient_ids: ['stranger'] }),
            ).rejects.toBeInstanceOf(BadRequestException);
            expect(db.tenant.update).not.toHaveBeenCalled();
        });
    });
});