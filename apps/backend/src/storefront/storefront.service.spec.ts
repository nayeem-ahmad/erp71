import { Test, TestingModule } from '@nestjs/testing';
import { StorefrontService } from './storefront.service';
import { DatabaseService } from '../database/database.service';
import { AuthCacheService } from '../database/auth-cache.service';
import { PriceListsService } from '../price-lists/price-lists.service';
import { AuditService } from '../audit/audit.service';
import { TotpService } from '../auth/totp.service';
import { StorefrontPagesService } from '../storefront-pages/storefront-pages.service';
import { GoogleTokenService } from '../auth/google-token.service';
import { FirebaseTokenService } from '../auth/firebase-token.service';
import { OnlineBranchService } from '../stores/online-branch.service';
import { PasswordResetService } from '../password-reset/password-reset.service';
import { EmailService } from '../email/email.service';
import { SmsService } from '../sms/sms.service';
import { PaymentProviderCatalogService } from '../storefront-payments/payment-provider-catalog.service';
import { StorefrontOrderBillingService } from '../storefront-payments/storefront-order-billing.service';
import { JwtService } from '@nestjs/jwt';
import {
    BadRequestException,
    ConflictException,
    NotFoundException,
    UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';

jest.mock('bcrypt');

const mockTenant = {
    id: 'tenant-1',
    name: 'Test Store',
    storefront_banner: 'banner.jpg',
    storefront_hero_image: 'hero.jpg',
    storefront_hero_headline: 'Welcome',
    storefront_logo: 'logo.png',
    storefront_logo_show_name: false,
    loyalty_points_enabled: false,
    loyalty_earn_rate: null,
    loyalty_redeem_rate: null,
    loyalty_min_redeem: null,
};

describe('StorefrontService', () => {
    let onlineBranch: { ensure: jest.Mock };
    let service: StorefrontService;
    let authCache: AuthCacheService;
    let db: any;
    let jwtService: any;
    let priceListsService: any;
    let totpService: any;
    let auditService: any;
    let storefrontPagesService: any;
    let googleTokenService: any;
    let firebaseTokenService: any;
    let passwordResetService: { requestReset: jest.Mock };
    let emailService: { sendStorefrontOrderUpdate: jest.Mock };
    let smsService: { sendStorefrontOrderUpdate: jest.Mock };
    let paymentCatalog: { listEnabledForShopper: jest.Mock };
    let orderBilling: { billOrder: jest.Mock };

    beforeEach(async () => {
        jest.clearAllMocks();

        db = {
            tenant: {
                findUnique: jest.fn(),
                findFirst: jest.fn(),
                findMany: jest.fn(),
                create: jest.fn(),
                update: jest.fn(),
                delete: jest.fn(),
                upsert: jest.fn(),
                count: jest.fn(),
            },
            productGroup: {
                findUnique: jest.fn(),
                findFirst: jest.fn(),
                findMany: jest.fn(),
                create: jest.fn(),
                update: jest.fn(),
                delete: jest.fn(),
                upsert: jest.fn(),
                count: jest.fn(),
            },
            product: {
                findUnique: jest.fn(),
                findFirst: jest.fn(),
                findMany: jest.fn(),
                create: jest.fn(),
                update: jest.fn(),
                delete: jest.fn(),
                upsert: jest.fn(),
                count: jest.fn(),
            },
            productFamily: {
                findFirst: jest.fn(),
            },
            storefrontOrder: {
                findUnique: jest.fn(),
                findFirst: jest.fn(),
                findMany: jest.fn(),
                create: jest.fn(),
                update: jest.fn(),
                delete: jest.fn(),
                upsert: jest.fn(),
                count: jest.fn(),
            },
            customer: {
                findUnique: jest.fn(),
                findFirst: jest.fn(),
                findMany: jest.fn(),
                create: jest.fn(),
                update: jest.fn(),
                delete: jest.fn(),
                upsert: jest.fn(),
                count: jest.fn(),
            },
            user: {
                findUnique: jest.fn(),
                findFirst: jest.fn(),
                findMany: jest.fn(),
                create: jest.fn(),
                update: jest.fn(),
                delete: jest.fn(),
                upsert: jest.fn(),
                count: jest.fn(),
            },
            tenantUser: {
                create: jest.fn(),
            },
            inventorySettings: {
                findUnique: jest.fn(),
            },
            loyaltyTransaction: {
                findUnique: jest.fn(),
                findFirst: jest.fn(),
                findMany: jest.fn(),
                create: jest.fn(),
                update: jest.fn(),
                delete: jest.fn(),
                upsert: jest.fn(),
                count: jest.fn(),
            },
            $transaction: jest.fn().mockImplementation(async (cb: any) => cb(db)),
            $queryRaw: jest.fn(),
        };

        jwtService = {
            sign: jest.fn().mockReturnValue('test-token'),
        };

        priceListsService = {
            resolvePriceListForCustomer: jest.fn().mockResolvedValue(null),
            getResolvedPricesForProducts: jest.fn().mockResolvedValue(new Map()),
        };

        totpService = {
            isEnabled: jest.fn().mockReturnValue(false),
            verifyTotpForLogin: jest.fn().mockResolvedValue({ verified: true }),
        };

        auditService = {
            log: jest.fn().mockResolvedValue(undefined),
            logForUserTenants: jest.fn().mockResolvedValue(undefined),
        };

        storefrontPagesService = {
            resolveMenu: jest.fn().mockResolvedValue([]),
        };

        googleTokenService = {
            verifyIdToken: jest.fn(),
        };

        firebaseTokenService = {
            verifyPhoneIdToken: jest.fn(),
        };

        onlineBranch = { ensure: jest.fn().mockResolvedValue('online-store') };
        passwordResetService = { requestReset: jest.fn().mockResolvedValue(undefined) };
        emailService = { sendStorefrontOrderUpdate: jest.fn().mockResolvedValue(undefined) };
        smsService = { sendStorefrontOrderUpdate: jest.fn().mockResolvedValue({ sent: true }) };
        paymentCatalog = { listEnabledForShopper: jest.fn().mockResolvedValue([]) };
        orderBilling = { billOrder: jest.fn().mockResolvedValue({ saleId: null }) };
        const module: TestingModule = await Test.createTestingModule({
            providers: [
                StorefrontService,
                { provide: DatabaseService, useValue: db },
                { provide: AuthCacheService, useValue: new AuthCacheService({ ttlMs: 0 }) },
                { provide: JwtService, useValue: jwtService },
                { provide: PriceListsService, useValue: priceListsService },
                { provide: TotpService, useValue: totpService },
                { provide: AuditService, useValue: auditService },
                { provide: StorefrontPagesService, useValue: storefrontPagesService },
                { provide: GoogleTokenService, useValue: googleTokenService },
                { provide: FirebaseTokenService, useValue: firebaseTokenService },
                { provide: OnlineBranchService, useValue: onlineBranch },
                { provide: PasswordResetService, useValue: passwordResetService },
                { provide: EmailService, useValue: emailService },
                { provide: SmsService, useValue: smsService },
                { provide: PaymentProviderCatalogService, useValue: paymentCatalog },
                { provide: StorefrontOrderBillingService, useValue: orderBilling },
            ],
        }).compile();

        service = module.get<StorefrontService>(StorefrontService);
        authCache = module.get(AuthCacheService);
    });

    // ── getStorefront ─────────────────────────────────────────────────────────

    describe('getStorefront', () => {
        const slug = 'my-store';

        it('throws NotFoundException when tenant not found', async () => {
            db.tenant.findFirst.mockResolvedValue(null);

            const promise = service.getStorefront(slug);
            await expect(promise).rejects.toThrow(NotFoundException);
            await expect(promise).rejects.toThrow('Storefront not found or not available');
        });

        it('returns storefront data with categories and products', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.productGroup.findMany.mockResolvedValue([
                {
                    id: 'cat-1',
                    name: 'Electronics',
                    image_url: 'elec.jpg',
                    products: [{ id: 'p1', family_id: null }, { id: 'p2', family_id: null }],
                },
            ]);
            db.product.findMany.mockResolvedValueOnce([
                {
                    id: 'p1',
                    name: 'Phone',
                    price: 100,
                    compare_at_price: 120,
                    image_url: 'phone.jpg',
                    is_featured: true,
                    group: { name: 'Electronics' },
                    stocks: [{ quantity: 5 }, { quantity: 3 }],
                },
                {
                    id: 'p2',
                    name: 'Tablet',
                    price: 200,
                    compare_at_price: null,
                    image_url: null,
                    is_featured: false,
                    group: null,
                    stocks: [{ quantity: 2 }],
                },
            ]);

            const result = await service.getStorefront(slug);

            expect(result.tenant.name).toBe('Test Store');
            expect(result.categories).toHaveLength(1);
            expect(result.categories[0].count).toBe(2);
            expect(result.trending_products).toHaveLength(1);
            expect(result.trending_products[0].stock_quantity).toBe(8);
            expect(result.all_products).toHaveLength(2);
            expect(result.all_products[1].group_name).toBe('Uncategorized');
        });

        it('shows a family of variants as one card and counts it once in its category', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            const family = { id: 'fam-1', name: 'Belt OAC', image_url: null, is_featured: false, option_names: ['Size'] };
            db.productGroup.findMany.mockResolvedValue([
                {
                    id: 'cat-1',
                    name: 'Belts',
                    image_url: null,
                    products: [{ id: 'p-s', family_id: 'fam-1' }, { id: 'p-m', family_id: 'fam-1' }],
                },
            ]);
            db.product.findMany.mockResolvedValueOnce([
                { id: 'p-l', name: 'Belt OAC L', price: 600, compare_at_price: null, image_url: null, group: { name: 'Belts' }, stocks: [], option_values: { Size: 'L' }, family },
                { id: 'p-m', name: 'Belt OAC M', price: 500, compare_at_price: null, image_url: 'm.jpg', group: { name: 'Belts' }, stocks: [{ quantity: 2 }], option_values: { Size: 'M' }, family },
                { id: 'p-s', name: 'Belt OAC S', price: 500, compare_at_price: null, image_url: null, group: { name: 'Belts' }, stocks: [{ quantity: 1 }], option_values: { Size: 'S' }, family },
            ]);

            const result = await service.getStorefront(slug);

            expect(result.categories[0].count).toBe(1);
            expect(result.all_products).toHaveLength(1);
            const card = result.all_products[0];
            expect(card.id).toBe('fam-1');
            expect(card.name).toBe('Belt OAC');
            expect(card.selling_price).toBe(500);
            expect(card.price_varies).toBe(true);
            expect(card.stock_quantity).toBe(3);
            expect(card.image_url).toBe('m.jpg');
            expect(card.variants?.map((v) => v.label)).toEqual(['S', 'M', 'L']);
            expect(card.variants?.[2].stock_quantity).toBe(0);
        });

        it('carries the storefront logo and its name preference to the shopper', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.productGroup.findMany.mockResolvedValue([]);
            db.product.findMany.mockResolvedValue([]);

            const result = await service.getStorefront(slug);

            expect(result.tenant.storefront_logo).toBe('logo.png');
            expect(result.tenant.storefront_logo_show_name).toBe(false);
        });

        it('maps loyalty fields when loyalty is enabled', async () => {
            db.tenant.findFirst.mockResolvedValue({
                ...mockTenant,
                loyalty_points_enabled: true,
                loyalty_earn_rate: '0.1',
                loyalty_redeem_rate: '0.5',
                loyalty_min_redeem: 100,
            });
            db.productGroup.findMany.mockResolvedValue([]);
            db.product.findMany.mockResolvedValue([]).mockResolvedValue([]);

            const result = await service.getStorefront(slug);

            expect(result.tenant.loyalty_enabled).toBe(true);
            expect(result.tenant.loyalty_earn_rate).toBe(0.1);
            expect(result.tenant.loyalty_redeem_rate).toBe(0.5);
            expect(result.tenant.loyalty_min_redeem).toBe(100);
        });

        it('leaves out a family none of whose variants is in stock', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.productGroup.findMany.mockResolvedValue([]);
            const family = { id: 'fam-1', name: 'Cap', image_url: null, is_featured: true, option_names: ['Color'] };
            db.product.findMany.mockResolvedValueOnce([
                { id: 'p1', name: 'Cap Red', price: 50, compare_at_price: null, image_url: null, group: null, stocks: [], option_values: { Color: 'Red' }, family },
            ]);

            const result = await service.getStorefront(slug);
            expect(result.all_products).toHaveLength(0);
            expect(result.trending_products).toHaveLength(0);
        });
    });

    // ── getPublicProduct ──────────────────────────────────────────────────────

    describe('getPublicProduct', () => {
        const slug = 'my-store';
        const productId = 'prod-1';

        // The fields the endpoint is permitted to expose. Two lists, not one,
        // because they legitimately differ: `stocks` is read from Prisma but
        // never returned (only the derived `in_stock` boolean is — a shopper
        // gets availability, not the tenant's inventory levels).
        const permittedSelectFields = [
            'id',
            'name',
            'sku',
            'price',
            'compare_at_price',
            'description',
            'image_url',
            'images_gallery',
            'unit_type',
            'family_id',
            'stocks',
        ];

        const permittedOutputFields = [
            'id',
            'name',
            'sku',
            'price',
            'compare_at_price',
            'description',
            'image_url',
            'images_gallery',
            'unit_type',
            'in_stock',
            'family',
        ];

        const mockProductRow = {
            id: productId,
            name: 'Premium Rice 5kg',
            sku: 'RICE-5KG',
            price: 650,
            compare_at_price: 700,
            description: 'Locally sourced, premium grade.',
            image_url: 'rice.jpg',
            images_gallery: ['rice-1.jpg', 'rice-2.jpg'],
            unit_type: 'kg',
            stocks: [{ quantity: 4 }],
        };

        it('throws NotFoundException when tenant not found', async () => {
            db.tenant.findFirst.mockResolvedValue(null);

            const promise = service.getPublicProduct(slug, productId);
            await expect(promise).rejects.toThrow(NotFoundException);
        });

        it('throws NotFoundException when product not found', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findFirst.mockResolvedValue(null);

            const promise = service.getPublicProduct(slug, productId);
            await expect(promise).rejects.toThrow(NotFoundException);
            await expect(promise).rejects.toThrow('Product not found');
        });

        it('resolves the tenant scoped to an enabled, non-deleted storefront by slug', async () => {
            // This is the regression guard for the findEnabledTenant() guard being
            // load-bearing: with a mocked Prisma client, a disabled or soft-deleted
            // storefront and an unknown slug both surface as findFirst resolving to
            // null (there is no real WHERE filtering to exercise here), so the only
            // way to catch a future change that drops these clauses — and quietly
            // starts serving products from a disabled/deleted storefront — is to
            // assert the query itself still carries both guards.
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findFirst.mockResolvedValue(mockProductRow);

            await service.getPublicProduct(slug, productId);

            expect(db.tenant.findFirst).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        storefront_slug: slug,
                        storefront_enabled: true,
                        deleted_at: null,
                    }),
                }),
            );
        });

        it('scopes the product query to the resolved tenant and excludes soft-deleted products', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findFirst.mockResolvedValue(mockProductRow);

            await service.getPublicProduct(slug, productId);

            expect(db.product.findFirst).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: productId, tenant_id: mockTenant.id, deleted_at: null },
                }),
            );
        });

        it('does not return a product belonging to a different tenant', async () => {
            // The mocked Prisma client can't itself enforce tenant scoping, so this
            // asserts the behaviour that scoping is meant to produce: a `findFirst`
            // that (per the assertion above) is filtered by `tenant_id` returns
            // nothing for a cross-tenant id, and the service surfaces that as 404
            // rather than ever falling back to an unscoped lookup.
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findFirst.mockResolvedValue(null); // simulates: exists, but for another tenant

            const promise = service.getPublicProduct(slug, 'other-tenants-product');
            await expect(promise).rejects.toThrow(NotFoundException);
        });

        it('selects only the permitted fields from Prisma', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findFirst.mockResolvedValue(mockProductRow);

            await service.getPublicProduct(slug, productId);

            const call = db.product.findFirst.mock.calls[0][0];
            expect(Object.keys(call.select).sort()).toEqual([...permittedSelectFields].sort());
        });

        it('returns exactly the permitted fields — nothing more, nothing less', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findFirst.mockResolvedValue(mockProductRow);

            const result = await service.getPublicProduct(slug, productId);

            expect(Object.keys(result).sort()).toEqual([...permittedOutputFields].sort());
        });

        it('exposes availability as a boolean, never the stock quantity', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findFirst.mockResolvedValue({ ...mockProductRow, stocks: [{ quantity: 4 }, { quantity: 9 }] });

            const result = await service.getPublicProduct(slug, productId);

            expect(result.in_stock).toBe(true);
            expect(result).not.toHaveProperty('stocks');
            expect(result).not.toHaveProperty('stock_quantity');
            expect(JSON.stringify(result)).not.toContain('quantity');
        });

        it('reports out of stock rather than hiding the product', async () => {
            // The shop listing filters to in-stock products, so a shared product
            // link can outlive availability. 404ing it would make a live product
            // look deleted; saying nothing would let a shopper order something
            // that is not there.
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findFirst.mockResolvedValue({ ...mockProductRow, stocks: [{ quantity: 0 }] });

            const result = await service.getPublicProduct(slug, productId);

            expect(result.in_stock).toBe(false);
            expect(result.id).toBe(productId);
        });

        it('treats a product with no stock rows as out of stock', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findFirst.mockResolvedValue({ ...mockProductRow, stocks: [] });

            const result = await service.getPublicProduct(slug, productId);

            expect(result.in_stock).toBe(false);
        });

        describe('variant families', () => {
            const familyRow = {
                id: 'fam-1',
                name: 'Belt OAC',
                description: 'Contoured belt',
                image_url: 'belt.jpg',
                images_gallery: [],
                option_names: ['Size'],
                products: [
                    { id: 'p-m', name: 'Belt OAC M', sku: 'B-M', price: 500, compare_at_price: null, image_url: null, description: null, unit_type: 'pcs', option_values: { Size: 'M' }, stocks: [{ quantity: 0 }] },
                    { id: 'p-s', name: 'Belt OAC S', sku: 'B-S', price: 450, compare_at_price: null, image_url: 's.jpg', description: null, unit_type: 'pcs', option_values: { Size: 'S' }, stocks: [{ quantity: 2 }] },
                ],
            };

            it('opens a family by its id on the first in-stock variant', async () => {
                db.tenant.findFirst.mockResolvedValue(mockTenant);
                db.product.findFirst.mockResolvedValue(null);
                db.productFamily.findFirst
                    .mockResolvedValueOnce({ id: 'fam-1' })
                    .mockResolvedValueOnce(familyRow);
                priceListsService.getResolvedPricesForProducts.mockResolvedValue(new Map());

                const result = await service.getPublicProduct(slug, 'fam-1');

                expect(result.id).toBe('p-s');
                expect(result.price).toBe(450);
                expect(result.family?.name).toBe('Belt OAC');
                expect(result.family?.variants.map((v) => v.label)).toEqual(['S', 'M']);
                expect(result.family?.variants[1].in_stock).toBe(false);
                expect(db.productFamily.findFirst).toHaveBeenCalledWith(
                    expect.objectContaining({ where: { id: 'fam-1', tenant_id: mockTenant.id } }),
                );
            });

            it('opens a variant link with that variant chosen, sold out or not', async () => {
                db.tenant.findFirst.mockResolvedValue(mockTenant);
                db.product.findFirst.mockResolvedValue({ ...mockProductRow, id: 'p-m', family_id: 'fam-1' });
                db.productFamily.findFirst.mockResolvedValueOnce(familyRow);
                priceListsService.getResolvedPricesForProducts.mockResolvedValue(new Map());

                const result = await service.getPublicProduct(slug, 'p-m');

                expect(result.id).toBe('p-m');
                expect(result.in_stock).toBe(false);
                expect(result.description).toBe('Contoured belt');
            });

            it('never exposes a variant stock quantity', async () => {
                db.tenant.findFirst.mockResolvedValue(mockTenant);
                db.product.findFirst.mockResolvedValue(null);
                db.productFamily.findFirst
                    .mockResolvedValueOnce({ id: 'fam-1' })
                    .mockResolvedValueOnce(familyRow);
                priceListsService.getResolvedPricesForProducts.mockResolvedValue(new Map());

                const result = await service.getPublicProduct(slug, 'fam-1');

                expect(JSON.stringify(result)).not.toContain('quantity');
            });

            it('404s an id that is neither a product nor a family', async () => {
                db.tenant.findFirst.mockResolvedValue(mockTenant);
                db.product.findFirst.mockResolvedValue(null);
                db.productFamily.findFirst.mockResolvedValue(null);

                await expect(service.getPublicProduct(slug, 'nope')).rejects.toThrow(NotFoundException);
            });
        });

        describe('price resolution', () => {
            // The shareable product page quoted `product.price` raw while the shop
            // page resolved every listed price through the storefront's active
            // price list. A tenant running any price list therefore had a
            // shareable URL advertising a different number than their own shop.
            it('returns the price-list price, not the raw product price', async () => {
                db.tenant.findFirst.mockResolvedValue(mockTenant);
                db.product.findFirst.mockResolvedValue(mockProductRow);
                priceListsService.resolvePriceListForCustomer.mockResolvedValue({ id: 'pl-1' });
                priceListsService.getResolvedPricesForProducts.mockResolvedValue(
                    new Map([[productId, { sellingPrice: 599, compareAtPrice: 720 }]]),
                );

                const result = await service.getPublicProduct(slug, productId);

                expect(result.price).toBe(599);
                expect(result.compare_at_price).toBe(720);
            });

            it('resolves against the same anonymous-visitor price list the shop page uses', async () => {
                db.tenant.findFirst.mockResolvedValue(mockTenant);
                db.product.findFirst.mockResolvedValue(mockProductRow);
                priceListsService.resolvePriceListForCustomer.mockResolvedValue({ id: 'pl-1' });
                priceListsService.getResolvedPricesForProducts.mockResolvedValue(new Map());

                await service.getPublicProduct(slug, productId);

                expect(priceListsService.resolvePriceListForCustomer).toHaveBeenCalledWith(mockTenant.id, null);
                expect(priceListsService.getResolvedPricesForProducts).toHaveBeenCalledWith(
                    mockTenant.id,
                    [productId],
                    'pl-1',
                );
            });

            it('falls back to the product price when the resolver has no entry', async () => {
                db.tenant.findFirst.mockResolvedValue(mockTenant);
                db.product.findFirst.mockResolvedValue(mockProductRow);
                priceListsService.getResolvedPricesForProducts.mockResolvedValue(new Map());

                const result = await service.getPublicProduct(slug, productId);

                expect(result.price).toBe(650);
                expect(result.compare_at_price).toBe(700);
            });
        });

        it('never leaks internal planning fields, even if a widened select put them on the row', async () => {
            // Simulates the exact regression this method's doc-comment warns
            // about: a future `select` widened to include planning data. The
            // service builds its return value field-by-field rather than
            // spreading the Prisma row, so these must not survive even when
            // present on what Prisma resolves.
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findFirst.mockResolvedValue({
                ...mockProductRow,
                tenant_id: mockTenant.id,
                reorder_level: 10,
                safety_stock: 5,
                lead_time_days: 3,
            });

            const result = await service.getPublicProduct(slug, productId);

            expect(result).not.toHaveProperty('reorder_level');
            expect(result).not.toHaveProperty('safety_stock');
            expect(result).not.toHaveProperty('lead_time_days');
            expect(result).not.toHaveProperty('tenant_id');
        });

        it('converts Decimal price fields to plain numbers', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findFirst.mockResolvedValue(mockProductRow);

            const result = await service.getPublicProduct(slug, productId);

            expect(result.price).toBe(650);
            expect(result.compare_at_price).toBe(700);
        });

        it('returns null compare_at_price as null rather than 0', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findFirst.mockResolvedValue({ ...mockProductRow, compare_at_price: null });

            const result = await service.getPublicProduct(slug, productId);

            expect(result.compare_at_price).toBeNull();
        });
    });

    // ── placeOrder ────────────────────────────────────────────────────────────

    describe('placeOrder', () => {
        const slug = 'my-store';
        const dto = {
            customerName: 'John Doe',
            customerEmail: 'john@example.com',
            customerPhone: '01700000000',
            notes: 'Please hurry',
            items: [{ productId: 'prod-1', quantity: 2 }],
        };

        const mockProducts = [
            {
                id: 'prod-1',
                name: 'Phone',
                price: 500,
                stocks: [{ quantity: 10 }],
            },
        ];

        const mockCreatedOrder = {
            id: 'order-1',
            tenantId: 'tenant-1',
            totalAmount: 1000,
            status: 'PENDING',
            items: [],
        };

        it('throws NotFoundException when tenant not found', async () => {
            db.tenant.findFirst.mockResolvedValue(null);

            const promise = service.placeOrder(slug, dto as any);
            await expect(promise).rejects.toThrow(NotFoundException);
        });

        it('throws BadRequestException when product count mismatch', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findMany.mockResolvedValue([]); // returns empty, mismatch

            const promise = service.placeOrder(slug, dto as any);
            await expect(promise).rejects.toThrow(BadRequestException);
            await expect(promise).rejects.toThrow('One or more products not found for this store');
        });

        it('throws BadRequestException when insufficient stock', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findMany.mockResolvedValue([
                {
                    id: 'prod-1',
                    name: 'Phone',
                    price: 500,
                    stocks: [{ quantity: 1 }], // only 1, need 2
                },
            ]);

            const promise = service.placeOrder(slug, dto as any);
            await expect(promise).rejects.toThrow(BadRequestException);
            await expect(promise).rejects.toThrow('Insufficient stock');
        });

        it('takes the order anyway when the shop allows selling without stock', async () => {
            // The shop's own setting: an order beyond what is on hand is a
            // backorder it has chosen to accept. Stock still only moves on
            // delivery, so nothing here goes negative yet.
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findMany.mockResolvedValue([
                {
                    id: 'prod-1',
                    name: 'Phone',
                    price: 500,
                    stocks: [{ quantity: 1 }], // only 1, need 2
                },
            ]);
            db.inventorySettings.findUnique.mockResolvedValue({ allow_negative_stock: true });
            db.storefrontOrder.create.mockResolvedValue(mockCreatedOrder);

            expect(await service.placeOrder(slug, dto as any)).toEqual(mockCreatedOrder);
        });

        it('creates order successfully without user', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findMany.mockResolvedValue(mockProducts);
            db.storefrontOrder.create.mockResolvedValue(mockCreatedOrder);

            const result = await service.placeOrder(slug, dto as any);

            expect(result).toEqual(mockCreatedOrder);
            // A guest order still belongs to the online branch.
            expect(onlineBranch.ensure).toHaveBeenCalledWith(mockTenant.id);
            expect(db.storefrontOrder.create.mock.calls[0][0].data.store_id).toBe('online-store');
            expect(db.storefrontOrder.create).toHaveBeenCalled();
        });

        it('creates order with logged-in customer but no loyalty', async () => {
            const userId = 'user-1';
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findMany.mockResolvedValue(mockProducts);
            db.customer.findFirst.mockResolvedValue({ id: 'cust-1', loyalty_points: 0 });
            db.storefrontOrder.create.mockResolvedValue(mockCreatedOrder);

            const result = await service.placeOrder(slug, dto as any, userId);

            expect(result).toEqual(mockCreatedOrder);
        });

        it('redeems loyalty points when conditions are met', async () => {
            const tenantWithLoyalty = {
                ...mockTenant,
                loyalty_points_enabled: true,
                loyalty_earn_rate: '0.1',
                loyalty_redeem_rate: '1',
                loyalty_min_redeem: 0,
            };
            const dtoWithPoints = { ...dto, pointsToRedeem: 200 };
            const customer = { id: 'cust-1', loyalty_points: 500 };

            db.tenant.findFirst.mockResolvedValue(tenantWithLoyalty);
            db.product.findMany.mockResolvedValue(mockProducts);
            db.customer.findFirst.mockResolvedValue(customer);
            db.storefrontOrder.create.mockResolvedValue(mockCreatedOrder);
            db.loyaltyTransaction.create.mockResolvedValue({});
            db.customer.update.mockResolvedValue({});

            await service.placeOrder(slug, dtoWithPoints as any, 'user-1');

            expect(db.loyaltyTransaction.create).toHaveBeenCalledWith(
                expect.objectContaining({ data: expect.objectContaining({ type: 'REDEEM' }) }),
            );
        });

        it('throws BadRequestException when below minimum loyalty redemption', async () => {
            const tenantWithLoyalty = {
                ...mockTenant,
                loyalty_points_enabled: true,
                loyalty_earn_rate: null,
                loyalty_redeem_rate: '1',
                loyalty_min_redeem: 500,
            };
            const dtoWithPoints = { ...dto, pointsToRedeem: 100 }; // below min 500
            const customer = { id: 'cust-1', loyalty_points: 600 };

            db.tenant.findFirst.mockResolvedValue(tenantWithLoyalty);
            db.product.findMany.mockResolvedValue(mockProducts);
            db.customer.findFirst.mockResolvedValue(customer);

            const promise = service.placeOrder(slug, dtoWithPoints as any, 'user-1');
            await expect(promise).rejects.toThrow(BadRequestException);
            await expect(promise).rejects.toThrow('Minimum redemption is 500 points');
        });

        it('earns loyalty points on paid amount', async () => {
            const tenantWithLoyalty = {
                ...mockTenant,
                loyalty_points_enabled: true,
                loyalty_earn_rate: '0.1',
                loyalty_redeem_rate: null,
                loyalty_min_redeem: null,
            };
            const customer = { id: 'cust-1', loyalty_points: 0 };

            db.tenant.findFirst.mockResolvedValue(tenantWithLoyalty);
            db.product.findMany.mockResolvedValue(mockProducts);
            db.customer.findFirst.mockResolvedValue(customer);
            db.storefrontOrder.create.mockResolvedValue(mockCreatedOrder);
            db.loyaltyTransaction.create.mockResolvedValue({});
            db.customer.update.mockResolvedValue({});

            await service.placeOrder(slug, dto as any, 'user-1');

            // 1000 * 0.1 = 100 points earned
            expect(db.loyaltyTransaction.create).toHaveBeenCalledWith(
                expect.objectContaining({ data: expect.objectContaining({ type: 'EARN', points: 100 }) }),
            );
        });

        it('caps discount when points value exceeds total amount', async () => {
            const tenantWithLoyalty = {
                ...mockTenant,
                loyalty_points_enabled: true,
                loyalty_earn_rate: null,
                loyalty_redeem_rate: '10', // 10 taka per point
                loyalty_min_redeem: 0,
            };
            const dtoWithPoints = { ...dto, pointsToRedeem: 500 }; // 500 * 10 = 5000 > 1000 total
            const customer = { id: 'cust-1', loyalty_points: 500 };

            db.tenant.findFirst.mockResolvedValue(tenantWithLoyalty);
            db.product.findMany.mockResolvedValue(mockProducts);
            db.customer.findFirst.mockResolvedValue(customer);
            db.storefrontOrder.create.mockResolvedValue(mockCreatedOrder);
            db.loyaltyTransaction.create.mockResolvedValue({});
            db.customer.update.mockResolvedValue({});

            await service.placeOrder(slug, dtoWithPoints as any, 'user-1');

            // discount capped at 1000, so total becomes 0
            expect(db.storefrontOrder.create).toHaveBeenCalledWith(
                expect.objectContaining({ data: expect.objectContaining({ totalAmount: 0 }) }),
            );
        });

        it('handles multiple items correctly', async () => {
            const multiDto = {
                ...dto,
                items: [
                    { productId: 'prod-1', quantity: 2 },
                    { productId: 'prod-2', quantity: 1 },
                ],
            };
            const multiProducts = [
                { id: 'prod-1', name: 'Phone', price: 500, stocks: [{ quantity: 10 }] },
                { id: 'prod-2', name: 'Case', price: 50, stocks: [{ quantity: 5 }] },
            ];

            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findMany.mockResolvedValue(multiProducts);
            db.storefrontOrder.create.mockResolvedValue({ ...mockCreatedOrder, totalAmount: 1050 });

            const result = await service.placeOrder(slug, multiDto as any);
            expect(db.storefrontOrder.create).toHaveBeenCalledWith(
                expect.objectContaining({ data: expect.objectContaining({ totalAmount: 1050 }) }),
            );
            expect(result.totalAmount).toBe(1050);
        });
    });

    // ── getOrders ─────────────────────────────────────────────────────────────

    describe('getOrders', () => {
        it('returns paginated orders', async () => {
            const orders = [{ id: 'order-1', items: [] }];
            db.storefrontOrder.findMany.mockResolvedValue(orders);
            db.storefrontOrder.count.mockResolvedValue(1);

            const result = await service.getOrders('tenant-1', 1, 10);

            expect(result.items).toEqual(orders);
            expect(result.total).toBe(1);
            expect(result.page).toBe(1);
            expect(result.limit).toBe(10);
            expect(result.pages).toBe(1);
        });

        it('calculates correct skip for page 2', async () => {
            db.storefrontOrder.findMany.mockResolvedValue([]);
            db.storefrontOrder.count.mockResolvedValue(0);

            await service.getOrders('tenant-1', 2, 5);

            expect(db.storefrontOrder.findMany).toHaveBeenCalledWith(
                expect.objectContaining({ skip: 5, take: 5 }),
            );
        });

        it('returns empty items when no orders', async () => {
            db.storefrontOrder.findMany.mockResolvedValue([]);
            db.storefrontOrder.count.mockResolvedValue(0);

            const result = await service.getOrders('tenant-1', 1, 20);
            expect(result.items).toHaveLength(0);
            expect(result.total).toBe(0);
        });

        // Web orders belong to the online branch; the panel follows the page's
        // branch filter, so a shop's branch lists none of them.
        it('lists only the requested branch\'s orders', async () => {
            db.storefrontOrder.findMany.mockResolvedValue([]);
            db.storefrontOrder.count.mockResolvedValue(0);

            await service.getOrders('tenant-1', 1, 20, 'online-store');

            expect(db.storefrontOrder.findMany.mock.calls[0][0].where).toEqual({ tenantId: 'tenant-1', store_id: 'online-store' });
            expect(db.storefrontOrder.count).toHaveBeenCalledWith({ where: { tenantId: 'tenant-1', store_id: 'online-store' } });
        });

        it('names the branch an order belongs to, for the controller\'s access check', async () => {
            db.storefrontOrder.findFirst.mockResolvedValue({ store_id: 'online-store' });

            await expect(service.orderStoreId('tenant-1', 'order-1')).resolves.toBe('online-store');
        });
    });

    // ── updateOrderStatus ─────────────────────────────────────────────────────

    describe('updateOrderStatus', () => {
        it('throws BadRequestException for invalid status', async () => {
            const promise = service.updateOrderStatus('tenant-1', 'order-1', 'REFUNDED');
            await expect(promise).rejects.toThrow(BadRequestException);
            await expect(promise).rejects.toThrow('Invalid status');
        });

        it('throws NotFoundException when order not found', async () => {
            db.storefrontOrder.findFirst.mockResolvedValue(null);

            const promise = service.updateOrderStatus('tenant-1', 'order-1', 'CONFIRMED');
            await expect(promise).rejects.toThrow(NotFoundException);
            await expect(promise).rejects.toThrow('Order not found');
        });

        it('updates order status to CONFIRMED', async () => {
            db.storefrontOrder.findFirst.mockResolvedValue({ id: 'order-1', status: 'PENDING' });
            db.storefrontOrder.update.mockResolvedValue({ id: 'order-1', status: 'CONFIRMED' });

            const result = await service.updateOrderStatus('tenant-1', 'order-1', 'CONFIRMED');
            expect(result.status).toBe('CONFIRMED');
        });

        it('updates order status to CANCELLED', async () => {
            db.storefrontOrder.findFirst.mockResolvedValue({ id: 'order-1', status: 'PENDING' });
            db.storefrontOrder.update.mockResolvedValue({ id: 'order-1', status: 'CANCELLED' });

            const result = await service.updateOrderStatus('tenant-1', 'order-1', 'CANCELLED');
            expect(result.status).toBe('CANCELLED');
        });

        it('updates order status to PENDING', async () => {
            db.storefrontOrder.findFirst.mockResolvedValue({ id: 'order-1', status: 'CONFIRMED' });
            db.storefrontOrder.update.mockResolvedValue({ id: 'order-1', status: 'PENDING' });

            const result = await service.updateOrderStatus('tenant-1', 'order-1', 'PENDING');
            expect(result.status).toBe('PENDING');
        });
    });

    // ── customerSignup ────────────────────────────────────────────────────────

    describe('customerSignup', () => {
        const slug = 'my-store';
        const signupDto = {
            name: 'Alice',
            email: 'alice@example.com',
            password: 'password123',
            phone: '01700000001',
        };

        it('throws NotFoundException when tenant not found', async () => {
            db.tenant.findFirst.mockResolvedValue(null);

            const promise = service.customerSignup(slug, signupDto as any);
            await expect(promise).rejects.toThrow(NotFoundException);
        });

        it('creates new user and customer when neither exists', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue(null);
            (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-password');
            db.user.create.mockResolvedValue({ id: 'user-1', email: signupDto.email, name: signupDto.name, token_version: 1 });
            db.customer.findFirst
                .mockResolvedValueOnce(null)  // existingByEmail
                .mockResolvedValueOnce(null); // phoneExists
            db.customer.create.mockResolvedValue({
                id: 'cust-1',
                name: signupDto.name,
                email: signupDto.email,
                phone: signupDto.phone,
            });

            const result = await service.customerSignup(slug, signupDto as any);

            expect((result as any).access_token).toBe('test-token');
            expect((result as any).customer.email).toBe(signupDto.email);
            expect(db.user.create).toHaveBeenCalled();
            expect(db.customer.create).toHaveBeenCalled();
            // Storefront customers belong to the online branch.
            expect(db.customer.create.mock.calls[0][0].data.store_id).toBe('online-store');
        });

        it('links existing user to new customer record when password matches', async () => {
            const existingUser = { id: 'user-1', email: signupDto.email, passwordHash: 'hashed', token_version: 1 };
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue(existingUser);
            (bcrypt.compare as jest.Mock).mockResolvedValue(true);
            db.customer.findFirst
                .mockResolvedValueOnce(null)   // existing linked check
                .mockResolvedValueOnce(null)   // existingByEmail
                .mockResolvedValueOnce(null);  // phoneExists
            db.customer.create.mockResolvedValue({
                id: 'cust-1',
                name: signupDto.name,
                email: signupDto.email,
                phone: signupDto.phone,
            });

            const result = await service.customerSignup(slug, signupDto as any);
            expect((result as any).access_token).toBe('test-token');
        });

        it('throws ConflictException when user exists with wrong password', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue({ id: 'user-1', passwordHash: 'hashed', token_version: 1 });
            (bcrypt.compare as jest.Mock).mockResolvedValue(false);

            const promise = service.customerSignup(slug, signupDto as any);
            await expect(promise).rejects.toThrow(ConflictException);
            await expect(promise).rejects.toThrow('already exists');
        });

        it('throws ConflictException when already a customer of this tenant', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue({ id: 'user-1', passwordHash: 'hashed', token_version: 1 });
            (bcrypt.compare as jest.Mock).mockResolvedValue(true);
            db.customer.findFirst.mockResolvedValueOnce({ id: 'cust-1' }); // existing linked

            const promise = service.customerSignup(slug, signupDto as any);
            await expect(promise).rejects.toThrow(ConflictException);
            await expect(promise).rejects.toThrow('Already registered');
        });

        it('throws ConflictException when phone already registered', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue(null);
            (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-password');
            db.user.create.mockResolvedValue({ id: 'user-1', email: signupDto.email, name: signupDto.name, token_version: 1 });
            db.customer.findFirst
                .mockResolvedValueOnce(null)  // existingByEmail
                .mockResolvedValueOnce({ id: 'other-cust' }); // phoneExists

            const promise = service.customerSignup(slug, signupDto as any);
            await expect(promise).rejects.toThrow(ConflictException);
            await expect(promise).rejects.toThrow('Phone number already registered');
        });

        it('links existing unlinked customer record by email', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue(null);
            (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-password');
            db.user.create.mockResolvedValue({ id: 'user-1', email: signupDto.email, name: signupDto.name, token_version: 1 });
            db.customer.findFirst.mockResolvedValueOnce({ id: 'existing-cust-by-email' }); // existingByEmail found
            db.customer.update.mockResolvedValue({
                id: 'existing-cust-by-email',
                name: signupDto.name,
                email: signupDto.email,
                phone: signupDto.phone,
            });

            const result = await service.customerSignup(slug, signupDto as any);
            expect(db.customer.update).toHaveBeenCalledWith(
                expect.objectContaining({ where: { id: 'existing-cust-by-email' }, data: { user_id: 'user-1' } }),
            );
            expect((result as any).access_token).toBe('test-token');
        });
    });

    // ── customerLogin ─────────────────────────────────────────────────────────

    describe('customerLogin', () => {
        const slug = 'my-store';
        const loginDto = {
            email: 'alice@example.com',
            password: 'password123',
        };

        it('throws NotFoundException when tenant not found', async () => {
            db.tenant.findFirst.mockResolvedValue(null);

            const promise = service.customerLogin(slug, loginDto as any);
            await expect(promise).rejects.toThrow(NotFoundException);
        });

        it('throws UnauthorizedException when user not found', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue(null);

            const promise = service.customerLogin(slug, loginDto as any);
            await expect(promise).rejects.toThrow(UnauthorizedException);
            await expect(promise).rejects.toThrow('Invalid credentials');
        });

        it('throws UnauthorizedException when user has no password hash', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue({ id: 'user-1', passwordHash: null });

            const promise = service.customerLogin(slug, loginDto as any);
            await expect(promise).rejects.toThrow(UnauthorizedException);
        });

        it('throws UnauthorizedException when password is wrong', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue({ id: 'user-1', passwordHash: 'hashed' });
            (bcrypt.compare as jest.Mock).mockResolvedValue(false);

            const promise = service.customerLogin(slug, loginDto as any);
            await expect(promise).rejects.toThrow(UnauthorizedException);
            await expect(promise).rejects.toThrow('Invalid credentials');
        });

        it('throws UnauthorizedException when customer record not found for this store', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue({ id: 'user-1', passwordHash: 'hashed' });
            (bcrypt.compare as jest.Mock).mockResolvedValue(true);
            db.customer.findFirst.mockResolvedValue(null);

            const promise = service.customerLogin(slug, loginDto as any);
            await expect(promise).rejects.toThrow(UnauthorizedException);
            await expect(promise).rejects.toThrow('No customer account found');
        });

        it('returns access_token and customer on valid login', async () => {
            const user = {
                id: 'user-1',
                email: loginDto.email,
                passwordHash: 'hashed',
                token_version: 1,
                storefront_token_version: 3,
            };
            const customer = { id: 'cust-1', name: 'Alice', email: loginDto.email, phone: '01700000001' };

            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue(user);
            (bcrypt.compare as jest.Mock).mockResolvedValue(true);
            db.customer.findFirst.mockResolvedValue(customer);

            const result = await service.customerLogin(slug, loginDto as any);

            expect((result as any).access_token).toBe('test-token');
            expect((result as any).customer.id).toBe('cust-1');
            expect(jwtService.sign).toHaveBeenCalledWith(
                expect.objectContaining({ sub: 'user-1', email: loginDto.email }),
            );
        });

        it('signs a storefront-scoped token bound to the tenant, versioned by stv', async () => {
            const user = {
                id: 'user-1',
                email: loginDto.email,
                passwordHash: 'hashed',
                token_version: 9,
                storefront_token_version: 3,
            };

            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue(user);
            (bcrypt.compare as jest.Mock).mockResolvedValue(true);
            db.customer.findFirst.mockResolvedValue({ id: 'cust-1', name: 'Alice' });

            await service.customerLogin(slug, loginDto as any);

            expect(jwtService.sign).toHaveBeenCalledWith({
                sub: 'user-1',
                email: loginDto.email,
                stv: 3,
                scope: 'storefront',
                tid: 'tenant-1',
            });
            // The app's own token_version must not leak into a storefront token.
            expect(jwtService.sign).not.toHaveBeenCalledWith(expect.objectContaining({ tv: expect.anything() }));
        });

        it('demands the second factor instead of a session when the account has TOTP enabled', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue({
                id: 'user-1',
                email: loginDto.email,
                passwordHash: 'hashed',
                totp_secret: 'SECRET',
            });
            (bcrypt.compare as jest.Mock).mockResolvedValue(true);
            db.customer.findFirst.mockResolvedValue({ id: 'cust-1', name: 'Alice' });
            totpService.isEnabled.mockReturnValue(true);

            const result = await service.customerLogin(slug, loginDto as any);

            expect(result).toEqual({ requires_2fa: true, user_id: 'user-1' });
            expect(jwtService.sign).not.toHaveBeenCalled();
        });
    });

    // ── completeCustomerTwoFactorLogin ────────────────────────────────────────

    describe('completeCustomerTwoFactorLogin', () => {
        const slug = 'my-store';

        it('issues the session once the TOTP code verifies', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue({
                id: 'user-1',
                email: 'alice@example.com',
                storefront_token_version: 0,
            });
            db.customer.findFirst.mockResolvedValue({ id: 'cust-1', name: 'Alice' });

            const result = await service.completeCustomerTwoFactorLogin(slug, 'user-1', '123456');

            expect(totpService.verifyTotpForLogin).toHaveBeenCalledWith('user-1', '123456');
            expect(result.access_token).toBe('test-token');
        });

        it('does not issue a session when the code is rejected', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue({ id: 'user-1', email: 'alice@example.com' });
            db.customer.findFirst.mockResolvedValue({ id: 'cust-1', name: 'Alice' });
            totpService.verifyTotpForLogin.mockRejectedValue(new UnauthorizedException('Invalid code'));

            await expect(service.completeCustomerTwoFactorLogin(slug, 'user-1', '000000')).rejects.toThrow(
                UnauthorizedException,
            );
            expect(jwtService.sign).not.toHaveBeenCalled();
        });

        it('rejects a user who is not a customer of this store', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue({ id: 'user-1', email: 'alice@example.com' });
            db.customer.findFirst.mockResolvedValue(null);

            await expect(service.completeCustomerTwoFactorLogin(slug, 'user-1', '123456')).rejects.toThrow(
                UnauthorizedException,
            );
            expect(totpService.verifyTotpForLogin).not.toHaveBeenCalled();
        });
    });

    // ── customerLogout ────────────────────────────────────────────────────────

    describe('customerLogout', () => {
        it('bumps storefront_token_version only, leaving the app session alive', async () => {
            db.user.update.mockResolvedValue({ id: 'user-1' });
            db.customer.findMany.mockResolvedValue([{ id: 'cust-1', tenant_id: 'tenant-1' }]);

            const result = await service.customerLogout('user-1');

            expect(db.user.update).toHaveBeenCalledWith({
                where: { id: 'user-1' },
                data: { storefront_token_version: { increment: 1 } },
            });
            expect(result).toEqual({ success: true });
        });

        // `JwtStrategy` checks `stv` against a cached row; the bump only ends
        // the shopper's sessions once that row is dropped.
        it('drops the cached user row after the bump', async () => {
            const invalidate = jest.spyOn(authCache, 'invalidateUser');
            db.user.update.mockResolvedValue({ id: 'user-1' });
            db.customer.findMany.mockResolvedValue([]);

            await service.customerLogout('user-1');

            expect(invalidate).toHaveBeenCalledWith('user-1');
            expect(invalidate.mock.invocationCallOrder[0]).toBeGreaterThan(db.user.update.mock.invocationCallOrder[0]);
        });

        it('scopes the audit row to each shop the customer belongs to', async () => {
            db.user.update.mockResolvedValue({ id: 'user-1' });
            db.customer.findMany.mockResolvedValue([
                { id: 'cust-1', tenant_id: 'tenant-1' },
                { id: 'cust-2', tenant_id: 'tenant-2' },
            ]);

            await service.customerLogout('user-1');

            expect(auditService.log).toHaveBeenCalledWith(
                'STOREFRONT_CUSTOMER_LOGOUT',
                'Customer',
                { userId: 'user-1', tenantId: 'tenant-1' },
                'cust-1',
            );
            expect(auditService.log).toHaveBeenCalledWith(
                'STOREFRONT_CUSTOMER_LOGOUT',
                'Customer',
                { userId: 'user-1', tenantId: 'tenant-2' },
                'cust-2',
            );
        });

        it('still records a logout for a shopper with no customer record', async () => {
            db.user.update.mockResolvedValue({ id: 'user-1' });
            db.customer.findMany.mockResolvedValue([]);

            await service.customerLogout('user-1');

            expect(auditService.log).toHaveBeenCalledWith(
                'STOREFRONT_CUSTOMER_LOGOUT',
                'Customer',
                { userId: 'user-1' },
                'user-1',
            );
        });
    });

    // ── getCustomerProfile ────────────────────────────────────────────────────

    describe('getCustomerProfile', () => {
        const slug = 'my-store';
        const userId = 'user-1';

        it('throws NotFoundException when tenant not found', async () => {
            db.tenant.findFirst.mockResolvedValue(null);

            const promise = service.getCustomerProfile(slug, userId);
            await expect(promise).rejects.toThrow(NotFoundException);
        });

        it('throws NotFoundException when customer not found', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.customer.findFirst.mockResolvedValue(null);

            const promise = service.getCustomerProfile(slug, userId);
            await expect(promise).rejects.toThrow(NotFoundException);
            await expect(promise).rejects.toThrow('Customer profile not found');
        });

        it('returns customer profile fields', async () => {
            const customer = {
                id: 'cust-1',
                name: 'Alice',
                email: 'alice@example.com',
                phone: '01700000001',
                loyalty_points: 100,
                total_spent: 2000,
            };

            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.customer.findFirst.mockResolvedValue(customer);

            const result = await service.getCustomerProfile(slug, userId);

            expect(result).toEqual({
                id: 'cust-1',
                name: 'Alice',
                email: 'alice@example.com',
                phone: '01700000001',
                address: null,
                loyalty_points: 100,
                total_spent: 2000,
                last_delivery: null,
            });
        });

        it('offers the last order\'s delivery address for checkout to prefill', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.customer.findFirst.mockResolvedValue({
                id: 'cust-1',
                name: 'Alice',
                address: 'Old shop-typed address',
                loyalty_points: 0,
                total_spent: 0,
            });
            db.storefrontOrder.findFirst.mockResolvedValue({ deliveryAddress: 'House 5, Road 2', deliveryArea: 'Dhanmondi' });

            const result = await service.getCustomerProfile(slug, userId);

            expect(result.address).toBe('Old shop-typed address');
            expect(result.last_delivery).toEqual({ address: 'House 5, Road 2', area: 'Dhanmondi' });
            expect(db.storefrontOrder.findFirst).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { tenantId: 'tenant-1', customerUserId: userId, deliveryAddress: { not: null } },
                }),
            );
        });

        it('rejects a session minted for a different store', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);

            const promise = service.getCustomerProfile(slug, userId, 'tenant-other');
            await expect(promise).rejects.toThrow(UnauthorizedException);
            expect(db.customer.findFirst).not.toHaveBeenCalled();
        });

        it('accepts a legacy session with no tenant claim', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.customer.findFirst.mockResolvedValue({ id: 'cust-1', name: 'Alice', loyalty_points: 0, total_spent: 0 });

            await expect(service.getCustomerProfile(slug, userId, null)).resolves.toMatchObject({ id: 'cust-1' });
        });
    });

    // ── getCustomerOrders ─────────────────────────────────────────────────────

    describe('getCustomerOrders', () => {
        const slug = 'my-store';
        const userId = 'user-1';

        it('throws NotFoundException when tenant not found', async () => {
            db.tenant.findFirst.mockResolvedValue(null);

            const promise = service.getCustomerOrders(slug, userId, 1, 10);
            await expect(promise).rejects.toThrow(NotFoundException);
        });

        it('throws NotFoundException when customer not found', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.customer.findFirst.mockResolvedValue(null);

            const promise = service.getCustomerOrders(slug, userId, 1, 10);
            await expect(promise).rejects.toThrow(NotFoundException);
            await expect(promise).rejects.toThrow('Customer profile not found');
        });

        it('returns paginated customer orders', async () => {
            const orders = [{ id: 'order-1', items: [] }];
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.customer.findFirst.mockResolvedValue({ id: 'cust-1', loyalty_points: 0 });
            db.storefrontOrder.findMany.mockResolvedValue(orders);
            db.storefrontOrder.count.mockResolvedValue(1);

            const result = await service.getCustomerOrders(slug, userId, 1, 10);

            expect(result.items).toEqual(orders);
            expect(result.total).toBe(1);
            expect(result.pages).toBe(1);
        });

        it('rejects a session minted for a different store', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);

            const promise = service.getCustomerOrders(slug, userId, 1, 10, 'tenant-other');
            await expect(promise).rejects.toThrow(UnauthorizedException);
            expect(db.storefrontOrder.findMany).not.toHaveBeenCalled();
        });

        it('passes correct filters for customer orders', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
            db.storefrontOrder.findMany.mockResolvedValue([]);
            db.storefrontOrder.count.mockResolvedValue(0);

            await service.getCustomerOrders(slug, userId, 2, 5);

            expect(db.storefrontOrder.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { tenantId: mockTenant.id, customerUserId: userId },
                    skip: 5,
                    take: 5,
                }),
            );
        });
    });

    // ── customerGoogleSignIn ──────────────────────────────────────────────────

    describe('customerGoogleSignIn', () => {
        const slug = 'my-store';
        const profile = {
            googleId: 'google-sub-1',
            email: 'alice@example.com',
            name: 'Alice',
            picture: 'https://pic',
        };

        beforeEach(() => {
            googleTokenService.verifyIdToken.mockResolvedValue(profile);
        });

        it('throws NotFoundException when tenant not found', async () => {
            db.tenant.findFirst.mockResolvedValue(null);

            await expect(service.customerGoogleSignIn(slug, { credential: 'tok' } as any)).rejects.toThrow(
                NotFoundException,
            );
            // The slug is checked before the token, so a bad slug never reaches Google.
            expect(googleTokenService.verifyIdToken).not.toHaveBeenCalled();
        });

        it('creates the user and the shop customer when neither exists', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue(null);
            db.user.create.mockResolvedValue({ id: 'user-1', email: profile.email, name: 'Alice' });
            db.customer.findFirst.mockResolvedValue(null);
            db.customer.create.mockResolvedValue({
                id: 'cust-1',
                name: 'Alice',
                email: profile.email,
                phone: null,
            });

            const result: any = await service.customerGoogleSignIn(slug, { credential: 'tok' } as any);

            expect(result.access_token).toBe('test-token');
            expect(result.is_new_user).toBe(true);
            expect(result.is_new_customer).toBe(true);
            expect(db.user.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ google_id: profile.googleId, passwordHash: null }),
                }),
            );
            expect(db.customer.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ tenant_id: mockTenant.id, user_id: 'user-1' }),
                }),
            );
        });

        it('links Google to an existing password account with the same address', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique
                .mockResolvedValueOnce(null)  // by google_id
                .mockResolvedValueOnce({ id: 'user-1', email: profile.email, google_id: null, name: 'Alice' });
            db.user.update.mockResolvedValue({ id: 'user-1', email: profile.email, google_id: profile.googleId });
            db.customer.findFirst.mockResolvedValueOnce({ id: 'cust-1', user_id: 'user-1', email: profile.email, phone: '01700000001' });

            const result: any = await service.customerGoogleSignIn(slug, { credential: 'tok' } as any);

            expect(db.user.update).toHaveBeenCalledWith(
                expect.objectContaining({ data: expect.objectContaining({ google_id: profile.googleId }) }),
            );
            expect(result.is_new_user).toBe(false);
            expect(result.is_new_customer).toBe(false);
            expect(db.customer.create).not.toHaveBeenCalled();
        });

        it('refuses when the address is already linked to a different Google account', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique
                .mockResolvedValueOnce(null)
                .mockResolvedValueOnce({ id: 'user-1', email: profile.email, google_id: 'another-sub' });

            await expect(service.customerGoogleSignIn(slug, { credential: 'tok' } as any)).rejects.toThrow(
                UnauthorizedException,
            );
        });

        it('claims an unlinked customer record the shop keyed in under the same address', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue(null);
            db.user.create.mockResolvedValue({ id: 'user-1', email: profile.email, name: 'Alice' });
            db.customer.findFirst
                .mockResolvedValueOnce(null)  // linked
                .mockResolvedValueOnce({ id: 'cust-9', user_id: null, email: profile.email, phone: '01700000001' });
            db.customer.update.mockResolvedValue({
                id: 'cust-9',
                user_id: 'user-1',
                email: profile.email,
                phone: '01700000001',
            });

            const result: any = await service.customerGoogleSignIn(slug, { credential: 'tok' } as any);

            expect(db.customer.update).toHaveBeenCalledWith({
                where: { id: 'cust-9' },
                data: { user_id: 'user-1' },
            });
            expect(result.is_new_customer).toBe(false);
            expect(db.customer.create).not.toHaveBeenCalled();
        });

        it('never claims a record on a phone number that was only typed', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue(null);
            db.user.create.mockResolvedValue({ id: 'user-1', email: profile.email, name: 'Alice' });
            db.customer.findFirst
                .mockResolvedValueOnce(null)  // linked
                .mockResolvedValueOnce(null)  // by verified email
                .mockResolvedValueOnce({ id: 'someone-else' }); // that number is taken here

            const promise = service.customerGoogleSignIn(slug, {
                credential: 'tok',
                phone: '01700000001',
            } as any);

            await expect(promise).rejects.toThrow(ConflictException);
            await expect(promise).rejects.toThrow('Phone number already registered');
            expect(db.customer.update).not.toHaveBeenCalled();
        });

        it('asks for the second factor instead of minting a session', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique
                .mockResolvedValueOnce({
                    id: 'user-1',
                    email: profile.email,
                    name: profile.name,
                    google_id: profile.googleId,
                    avatar_url: profile.picture,
                    email_verified_at: new Date(),
                    totp_secret: 'SECRET',
                });
            db.customer.findFirst.mockResolvedValueOnce({ id: 'cust-1', user_id: 'user-1', email: profile.email, phone: '01700000001' });
            totpService.isEnabled.mockReturnValue(true);

            await expect(service.customerGoogleSignIn(slug, { credential: 'tok' } as any)).resolves.toEqual({
                requires_2fa: true,
                user_id: 'user-1',
            });
        });
    });

    // ── customerMobileSignIn ──────────────────────────────────────────────────

    describe('customerMobileSignIn', () => {
        const slug = 'my-store';
        const profile = { firebaseUid: 'fb-1', phoneNumber: '+8801712345678' };

        beforeEach(() => {
            firebaseTokenService.verifyPhoneIdToken.mockResolvedValue(profile);
        });

        it('throws NotFoundException when tenant not found', async () => {
            db.tenant.findFirst.mockResolvedValue(null);

            await expect(service.customerMobileSignIn(slug, { idToken: 'tok' } as any)).rejects.toThrow(
                NotFoundException,
            );
            expect(firebaseTokenService.verifyPhoneIdToken).not.toHaveBeenCalled();
        });

        it('asks for an email and writes nothing when the number belongs to nobody', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique.mockResolvedValue(null);

            await expect(service.customerMobileSignIn(slug, { idToken: 'tok' } as any)).resolves.toEqual({
                requires_signup: true,
                mobile: profile.phoneNumber,
            });
            expect(db.user.create).not.toHaveBeenCalled();
            expect(db.customer.create).not.toHaveBeenCalled();
        });

        it('creates the account once an email address is supplied', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique
                .mockResolvedValueOnce(null)  // by firebase_uid
                .mockResolvedValueOnce(null)  // by mobile
                .mockResolvedValueOnce(null); // by email
            db.user.create.mockResolvedValue({
                id: 'user-1',
                email: 'alice@example.com',
                name: 'Alice',
                email_verified_at: null,
            });
            db.customer.findFirst.mockResolvedValue(null);
            db.customer.create.mockResolvedValue({
                id: 'cust-1',
                name: 'Alice',
                email: 'alice@example.com',
                phone: profile.phoneNumber,
            });

            const result: any = await service.customerMobileSignIn(slug, {
                idToken: 'tok',
                email: '  Alice@Example.com ',
                name: 'Alice',
            } as any);

            expect(db.user.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        email: 'alice@example.com',
                        firebase_uid: profile.firebaseUid,
                        mobile: profile.phoneNumber,
                        mobile_country_code: 'BD',
                    }),
                }),
            );
            expect(db.customer.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ phone: profile.phoneNumber, user_id: 'user-1' }),
                }),
            );
            expect(result.access_token).toBe('test-token');
            expect(result.is_new_user).toBe(true);
        });

        it('refuses to attach a verified number to an account someone else already owns by email', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique
                .mockResolvedValueOnce(null)                    // by firebase_uid
                .mockResolvedValueOnce(null)                    // by mobile
                .mockResolvedValueOnce({ id: 'other-user' });   // by email

            await expect(
                service.customerMobileSignIn(slug, { idToken: 'tok', email: 'alice@example.com' } as any),
            ).rejects.toThrow(ConflictException);
            expect(db.user.create).not.toHaveBeenCalled();
        });

        it('claims the shop record holding the same number in local spelling', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.user.findUnique
                .mockResolvedValueOnce({
                    id: 'user-1',
                    email: 'alice@example.com',
                    name: 'Alice',
                    firebase_uid: profile.firebaseUid,
                    mobile: profile.phoneNumber,
                    mobile_verified_at: new Date(),
                    email_verified_at: null,
                })
                .mockResolvedValueOnce({
                    id: 'user-1',
                    email: 'alice@example.com',
                    name: 'Alice',
                    firebase_uid: profile.firebaseUid,
                    mobile: profile.phoneNumber,
                    mobile_verified_at: new Date(),
                    email_verified_at: null,
                });
            db.customer.findFirst
                .mockResolvedValueOnce(null) // linked
                .mockResolvedValueOnce({ id: 'cust-9', user_id: null, phone: '01712345678', email: null });
            db.customer.update.mockResolvedValue({
                id: 'cust-9',
                user_id: 'user-1',
                phone: '01712345678',
                email: null,
            });

            const result: any = await service.customerMobileSignIn(slug, { idToken: 'tok' } as any);

            // The record is matched across spellings — the shop typed `01712345678`,
            // Firebase verified `+8801712345678`.
            expect(db.customer.findFirst).toHaveBeenNthCalledWith(
                2,
                expect.objectContaining({
                    where: expect.objectContaining({
                        phone: { in: expect.arrayContaining(['+8801712345678', '01712345678']) },
                    }),
                }),
            );
            expect(db.customer.update).toHaveBeenCalledWith({
                where: { id: 'cust-9' },
                data: { user_id: 'user-1' },
            });
            expect(result.is_new_customer).toBe(false);
        });

        it('refuses when this shop already ties that number to another account', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            const user = {
                id: 'user-1',
                email: 'alice@example.com',
                name: 'Alice',
                firebase_uid: profile.firebaseUid,
                mobile: profile.phoneNumber,
                mobile_verified_at: new Date(),
                email_verified_at: null,
            };
            db.user.findUnique.mockResolvedValue(user);
            db.customer.findFirst
                .mockResolvedValueOnce(null) // linked
                .mockResolvedValueOnce({ id: 'cust-9', user_id: 'someone-else', phone: profile.phoneNumber });

            await expect(service.customerMobileSignIn(slug, { idToken: 'tok' } as any)).rejects.toThrow(
                ConflictException,
            );
        });

        it('never claims a record on an email address the account has not verified', async () => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            const user = {
                id: 'user-1',
                email: 'alice@example.com',
                name: 'Alice',
                firebase_uid: profile.firebaseUid,
                mobile: profile.phoneNumber,
                mobile_verified_at: new Date(),
                email_verified_at: null,
            };
            db.user.findUnique.mockResolvedValue(user);
            db.customer.findFirst
                .mockResolvedValueOnce(null)  // linked
                .mockResolvedValueOnce(null); // by verified phone
            db.customer.create.mockResolvedValue({ id: 'cust-1', name: 'Alice', email: user.email, phone: profile.phoneNumber });

            await service.customerMobileSignIn(slug, { idToken: 'tok' } as any);

            // Only two lookups: the email branch is skipped entirely, so an
            // unverified address can never take over a record the shop holds.
            expect(db.customer.findFirst).toHaveBeenCalledTimes(2);
            expect(db.customer.create).toHaveBeenCalled();
        });
    });

    // ── order notifications and delivery address ──────────────────────────────

    describe('order delivery address and notifications', () => {
        const slug = 'my-store';
        const products = [{ id: 'prod-1', name: 'Phone', price: 500, stocks: [{ quantity: 10 }] }];
        const createdOrder = {
            id: 'clorder0000000000abcd1234',
            customerName: 'John Doe',
            customerEmail: 'john@example.com',
            customerPhone: '01700000000',
            totalAmount: 1000,
            deliveryAddress: 'House 5, Road 2',
            deliveryArea: 'Dhanmondi',
            status: 'PENDING',
            items: [{ quantity: 2, priceAtOrder: 500, product: { id: 'prod-1', name: 'Phone' } }],
        };
        const dto = {
            customerName: 'John Doe',
            customerEmail: 'john@example.com',
            customerPhone: '01700000000',
            deliveryAddress: 'House 5, Road 2',
            deliveryArea: 'Dhanmondi',
            items: [{ productId: 'prod-1', quantity: 2 }],
        };

        beforeEach(() => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.product.findMany.mockResolvedValue(products);
            db.storefrontOrder.create.mockResolvedValue(createdOrder);
        });

        it('stores the delivery address on the order', async () => {
            await service.placeOrder(slug, dto as any);

            expect(db.storefrontOrder.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ deliveryAddress: 'House 5, Road 2', deliveryArea: 'Dhanmondi' }),
                }),
            );
        });

        it('emails the shopper a confirmation billed to the shop, and sends no text', async () => {
            await service.placeOrder(slug, dto as any);

            expect(emailService.sendStorefrontOrderUpdate).toHaveBeenCalledWith(
                'john@example.com',
                expect.objectContaining({
                    event: 'PLACED',
                    orderId: createdOrder.id,
                    storeName: 'Test Store',
                    storeSlug: slug,
                    totalAmount: 1000,
                    items: [{ name: 'Phone', quantity: 2, unitPrice: 500 }],
                    deliveryAddress: 'House 5, Road 2',
                    deliveryArea: 'Dhanmondi',
                }),
                { tenantId: 'tenant-1' },
            );
            expect(smsService.sendStorefrontOrderUpdate).not.toHaveBeenCalled();
        });

        it('still places the order when the confirmation email fails', async () => {
            emailService.sendStorefrontOrderUpdate.mockRejectedValue(new Error('SMTP down'));

            await expect(service.placeOrder(slug, dto as any)).resolves.toEqual(createdOrder);
        });

        it('gives a signed-in shopper\'s record the address when it has none', async () => {
            db.customer.findFirst.mockResolvedValue({ id: 'cust-1', loyalty_points: 0, customer_group_id: null, address: null });

            await service.placeOrder(slug, dto as any, 'user-1');

            expect(db.customer.update).toHaveBeenCalledWith({
                where: { id: 'cust-1' },
                data: { address: 'House 5, Road 2, Dhanmondi' },
            });
        });

        it('never overwrites an address the shop already keeps', async () => {
            db.customer.findFirst.mockResolvedValue({
                id: 'cust-1',
                loyalty_points: 0,
                customer_group_id: null,
                address: 'Corrected by staff',
            });

            await service.placeOrder(slug, dto as any, 'user-1');

            expect(db.customer.update).not.toHaveBeenCalled();
        });

        describe('status changes', () => {
            beforeEach(() => {
                db.storefrontOrder.findFirst.mockResolvedValue({ id: createdOrder.id, status: 'CONFIRMED' });
                db.storefrontOrder.update.mockImplementation(async ({ data }: any) => ({ ...createdOrder, ...data }));
                db.tenant.findUnique.mockResolvedValue({
                    name: 'Test Store',
                    storefront_slug: slug,
                    storefront_order_sms: false,
                });
            });

            it.each(['SHIPPED', 'DELIVERED'])('accepts %s', async (status) => {
                const result = await service.updateOrderStatus('tenant-1', createdOrder.id, status);
                expect(result.status).toBe(status);
            });

            it('emails the shopper when the status moves', async () => {
                await service.updateOrderStatus('tenant-1', createdOrder.id, 'SHIPPED');

                expect(emailService.sendStorefrontOrderUpdate).toHaveBeenCalledWith(
                    'john@example.com',
                    expect.objectContaining({ event: 'SHIPPED', storeSlug: slug }),
                    { tenantId: 'tenant-1' },
                );
                expect(smsService.sendStorefrontOrderUpdate).not.toHaveBeenCalled();
            });

            it('texts the shopper too when the shop has opted in', async () => {
                db.tenant.findUnique.mockResolvedValue({
                    name: 'Test Store',
                    storefront_slug: slug,
                    storefront_order_sms: true,
                });

                await service.updateOrderStatus('tenant-1', createdOrder.id, 'DELIVERED');

                expect(smsService.sendStorefrontOrderUpdate).toHaveBeenCalledWith(
                    '01700000000',
                    'Dear John Doe, your order #ABCD1234 (BDT 1000.00) has been delivered. - Test Store',
                    'tenant-1',
                );
            });

            it('sends nothing when the status did not actually change', async () => {
                await service.updateOrderStatus('tenant-1', createdOrder.id, 'CONFIRMED');

                expect(emailService.sendStorefrontOrderUpdate).not.toHaveBeenCalled();
            });

            it('sends nothing when an order is moved back to PENDING', async () => {
                await service.updateOrderStatus('tenant-1', createdOrder.id, 'PENDING');

                expect(emailService.sendStorefrontOrderUpdate).not.toHaveBeenCalled();
                expect(db.tenant.findUnique).not.toHaveBeenCalled();
            });
        });
    });

    // ── updateCustomerProfile ──────────────────────────────────────────────────

    describe('updateCustomerProfile', () => {
        const slug = 'my-store';
        const userId = 'user-1';
        const customer = {
            id: 'cust-1',
            name: 'Alice',
            email: 'alice@example.com',
            phone: '01700000001',
            address: null,
            loyalty_points: 10,
            total_spent: 500,
        };

        beforeEach(() => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
            db.customer.findFirst.mockResolvedValueOnce(customer);
            db.customer.update.mockImplementation(async ({ data }: any) => ({ ...customer, ...data }));
        });

        it('writes name, phone and address to this shop\'s record', async () => {
            db.customer.findFirst.mockResolvedValueOnce(null); // nobody else holds the number

            const result = await service.updateCustomerProfile(slug, userId, {
                name: 'Alice Rahman',
                phone: '01800000002',
                address: 'House 1, Gulshan',
            });

            expect(db.customer.update).toHaveBeenCalledWith({
                where: { id: 'cust-1' },
                data: { name: 'Alice Rahman', phone: '01800000002', address: 'House 1, Gulshan' },
            });
            expect(result).toEqual(expect.objectContaining({ name: 'Alice Rahman', phone: '01800000002' }));
            expect(db.user.update).not.toHaveBeenCalled();
        });

        it('clears the phone and address when sent empty', async () => {
            await service.updateCustomerProfile(slug, userId, { phone: '', address: '' });

            expect(db.customer.update).toHaveBeenCalledWith({
                where: { id: 'cust-1' },
                data: { phone: null, address: null },
            });
        });

        it('refuses a number another customer of this shop already has, in any spelling', async () => {
            db.customer.findFirst.mockResolvedValueOnce({ id: 'cust-other' });

            const promise = service.updateCustomerProfile(slug, userId, { phone: '+8801800000002' });

            await expect(promise).rejects.toThrow(ConflictException);
            expect(db.customer.findFirst).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        phone: { in: expect.arrayContaining(['+8801800000002', '01800000002']) },
                        id: { not: 'cust-1' },
                    }),
                }),
            );
            expect(db.customer.update).not.toHaveBeenCalled();
        });

        it('does not re-check an unchanged phone', async () => {
            await service.updateCustomerProfile(slug, userId, { phone: '01700000001', name: 'Alice' });

            expect(db.customer.findFirst).toHaveBeenCalledTimes(1);
            expect(db.customer.update).toHaveBeenCalledWith({ where: { id: 'cust-1' }, data: { name: 'Alice' } });
        });

        it('rejects a session minted for a different store', async () => {
            const promise = service.updateCustomerProfile(slug, userId, { name: 'X' }, 'tenant-other');

            await expect(promise).rejects.toThrow(UnauthorizedException);
            expect(db.customer.update).not.toHaveBeenCalled();
        });
    });

    // ── customerForgotPassword ─────────────────────────────────────────────────

    describe('customerForgotPassword', () => {
        const slug = 'my-store';
        const generic = { message: 'If that email has an account at this store, a reset link has been sent.' };

        beforeEach(() => {
            db.tenant.findFirst.mockResolvedValue(mockTenant);
        });

        it('sends a shop-branded reset to an account that shops here', async () => {
            db.user.findUnique.mockResolvedValue({ id: 'user-1' });
            db.customer.findFirst.mockResolvedValue({ id: 'cust-1' });

            await expect(service.customerForgotPassword(slug, 'alice@example.com')).resolves.toEqual(generic);
            expect(passwordResetService.requestReset).toHaveBeenCalledWith('alice@example.com', {
                name: 'Test Store',
                slug,
            });
        });

        it('sends nothing to an account with no customer record at this shop', async () => {
            db.user.findUnique.mockResolvedValue({ id: 'user-1' });
            db.customer.findFirst.mockResolvedValue(null);

            await expect(service.customerForgotPassword(slug, 'owner@example.com')).resolves.toEqual(generic);
            expect(passwordResetService.requestReset).not.toHaveBeenCalled();
        });

        it('answers the same for an unknown address', async () => {
            db.user.findUnique.mockResolvedValue(null);

            await expect(service.customerForgotPassword(slug, 'nobody@example.com')).resolves.toEqual(generic);
            expect(passwordResetService.requestReset).not.toHaveBeenCalled();
        });
    });

    // ── shopper auth (identity without a shop) ────────────────────────────────

    describe('shopper auth', () => {
        const googleProfile = {
            googleId: 'google-sub-1',
            email: 'alice@example.com',
            name: 'Alice',
            picture: 'https://pic',
        };

        it('google unknown account creates User, no Customer, no TenantUser, shopper token without tid', async () => {
            googleTokenService.verifyIdToken.mockResolvedValue(googleProfile);
            db.user.findUnique.mockResolvedValue(null);
            db.user.create.mockResolvedValue({
                id: 'user-1',
                email: googleProfile.email,
                name: 'Alice',
                storefront_token_version: 0,
            });

            const result: any = await service.shopperGoogleSignIn({ credential: 'tok' } as any);

            expect(result.access_token).toBe('test-token');
            expect(result.user).toEqual({ id: 'user-1', email: googleProfile.email, name: 'Alice' });
            expect(db.user.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ google_id: googleProfile.googleId, passwordHash: null }),
                }),
            );
            expect(db.customer.create).not.toHaveBeenCalled();
            expect(db.tenantUser.create).not.toHaveBeenCalled();

            const [payload, signOptions] = jwtService.sign.mock.calls[0];
            expect(payload.scope).toBe('shopper');
            expect(payload).not.toHaveProperty('tid');
            expect(payload).toEqual({
                sub: 'user-1',
                email: googleProfile.email,
                stv: 0,
                scope: 'shopper',
            });
            expect(signOptions).toEqual({ expiresIn: '30d' });
        });

        it('google existing storefront user signs in and does not create another Customer', async () => {
            googleTokenService.verifyIdToken.mockResolvedValue(googleProfile);
            db.user.findUnique.mockResolvedValue({
                id: 'user-1',
                email: googleProfile.email,
                name: 'Alice',
                google_id: googleProfile.googleId,
                avatar_url: googleProfile.picture,
                email_verified_at: new Date(),
                storefront_token_version: 4,
            });

            const result: any = await service.shopperGoogleSignIn({ credential: 'tok' } as any);

            expect(result.access_token).toBe('test-token');
            expect(result.user).toEqual({ id: 'user-1', email: googleProfile.email, name: 'Alice' });
            expect(db.user.create).not.toHaveBeenCalled();
            expect(db.customer.create).not.toHaveBeenCalled();
            expect(jwtService.sign).toHaveBeenCalledWith(
                {
                    sub: 'user-1',
                    email: googleProfile.email,
                    stv: 4,
                    scope: 'shopper',
                },
                { expiresIn: '30d' },
            );
        });

        it('google TOTP user returns { requires_2fa, user_id }', async () => {
            googleTokenService.verifyIdToken.mockResolvedValue(googleProfile);
            db.user.findUnique.mockResolvedValue({
                id: 'user-1',
                email: googleProfile.email,
                name: googleProfile.name,
                google_id: googleProfile.googleId,
                avatar_url: googleProfile.picture,
                email_verified_at: new Date(),
                totp_secret: 'SECRET',
            });
            totpService.isEnabled.mockReturnValue(true);

            await expect(service.shopperGoogleSignIn({ credential: 'tok' } as any)).resolves.toEqual({
                requires_2fa: true,
                user_id: 'user-1',
            });
            expect(jwtService.sign).not.toHaveBeenCalled();
            expect(db.customer.create).not.toHaveBeenCalled();
        });

        it('mobile unknown number without email returns requires_signup', async () => {
            firebaseTokenService.verifyPhoneIdToken.mockResolvedValue({
                firebaseUid: 'fb-1',
                phoneNumber: '+8801712345678',
            });
            db.user.findUnique.mockResolvedValue(null);

            await expect(service.shopperMobileSignIn({ idToken: 'tok' } as any)).resolves.toEqual({
                requires_signup: true,
                mobile: '+8801712345678',
            });
            expect(db.user.create).not.toHaveBeenCalled();
            expect(db.customer.create).not.toHaveBeenCalled();
        });

        it('logout increments storefront_token_version and invalidateUser', async () => {
            const invalidate = jest.spyOn(authCache, 'invalidateUser');
            db.user.update.mockResolvedValue({ id: 'user-1' });
            db.customer.findMany.mockResolvedValue([]);

            await expect(service.customerLogout('user-1')).resolves.toEqual({ success: true });

            expect(db.user.update).toHaveBeenCalledWith({
                where: { id: 'user-1' },
                data: { storefront_token_version: { increment: 1 } },
            });
            expect(invalidate).toHaveBeenCalledWith('user-1');
            expect(invalidate.mock.invocationCallOrder[0]).toBeGreaterThan(db.user.update.mock.invocationCallOrder[0]);
        });
    });

    // ── shopper shops (my shops, discover, enter) ─────────────────────────────

    describe('shopper shops', () => {
        const slug = 'kh';
        const shopper = {
            id: 'user-1',
            email: 'alice@example.com',
            name: 'Alice',
            google_id: 'google-sub-1',
            email_verified_at: new Date(),
            mobile: null,
            storefront_token_version: 2,
        };
        const enabledTenant = {
            ...mockTenant,
            storefront_slug: slug,
            storefront_listed: false,
            brand_primary_color: '#2563EB',
        };
        const createdCustomer = {
            id: 'cust-1',
            name: 'Alice',
            email: shopper.email,
            phone: null,
            customer_code: 'WEBABC123',
            store_id: 'online-store',
            user_id: shopper.id,
        };

        it('enter first visit creates Customer on online branch with WEB code; second visit same row', async () => {
            db.tenant.findFirst.mockResolvedValue(enabledTenant);
            db.user.findUnique.mockResolvedValue(shopper);
            db.customer.findFirst.mockResolvedValue(null);
            db.customer.create.mockResolvedValue(createdCustomer);

            const first: any = await service.enterShop(slug, shopper.id);

            expect(onlineBranch.ensure).toHaveBeenCalledWith(enabledTenant.id);
            expect(db.customer.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        tenant_id: enabledTenant.id,
                        store_id: 'online-store',
                        user_id: shopper.id,
                        customer_code: expect.stringMatching(/^WEB/),
                    }),
                }),
            );
            expect(first.access_token).toBe('test-token');
            expect(first.customer).toEqual({
                id: createdCustomer.id,
                name: createdCustomer.name,
                email: createdCustomer.email,
                phone: createdCustomer.phone,
            });
            expect(jwtService.sign).toHaveBeenCalledWith(
                expect.objectContaining({
                    sub: shopper.id,
                    email: shopper.email,
                    stv: 2,
                    scope: 'storefront',
                    tid: enabledTenant.id,
                }),
            );

            db.customer.create.mockClear();
            jwtService.sign.mockClear();
            db.customer.findFirst.mockResolvedValue(createdCustomer);

            const second: any = await service.enterShop(slug, shopper.id);

            expect(db.customer.create).not.toHaveBeenCalled();
            expect(second.customer.id).toBe(createdCustomer.id);
            expect(jwtService.sign).toHaveBeenCalledWith(
                expect.objectContaining({ scope: 'storefront', tid: enabledTenant.id, sub: shopper.id }),
            );
        });

        it('enter disabled slug throws NotFoundException Shop not found or not available', async () => {
            db.tenant.findFirst.mockResolvedValue(null);

            const promise = service.enterShop('gone', shopper.id);
            await expect(promise).rejects.toThrow(NotFoundException);
            await expect(promise).rejects.toThrow('Storefront not found or not available');
            expect(db.user.findUnique).not.toHaveBeenCalled();
            expect(db.customer.create).not.toHaveBeenCalled();
        });

        it('enter listed=false still succeeds when enabled', async () => {
            db.tenant.findFirst.mockResolvedValue({ ...enabledTenant, storefront_listed: false });
            db.user.findUnique.mockResolvedValue(shopper);
            db.customer.findFirst.mockResolvedValue(createdCustomer);

            await expect(service.enterShop(slug, shopper.id)).resolves.toMatchObject({
                access_token: 'test-token',
                customer: { id: createdCustomer.id },
            });
            expect(db.tenant.findFirst).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        storefront_slug: slug,
                        storefront_enabled: true,
                        deleted_at: null,
                    }),
                }),
            );
            const where = db.tenant.findFirst.mock.calls[0][0].where;
            expect(where).not.toHaveProperty('storefront_listed');
        });

        it('directory omits unlisted and disabled', async () => {
            db.tenant.findMany.mockResolvedValue([
                {
                    storefront_slug: 'kh',
                    name: 'KH Trading',
                    storefront_logo: 'logo.png',
                    storefront_hero_headline: 'Welcome',
                    brand_primary_color: '#2563EB',
                },
            ]);

            const cards = await service.listDirectory();

            expect(db.tenant.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        storefront_enabled: true,
                        storefront_listed: true,
                        deleted_at: null,
                        storefront_slug: { not: null },
                    }),
                    take: 100,
                    orderBy: { name: 'asc' },
                }),
            );
            expect(cards).toEqual([
                {
                    slug: 'kh',
                    name: 'KH Trading',
                    storefront_logo: 'logo.png',
                    storefront_hero_headline: 'Welcome',
                    brand_primary_color: '#2563EB',
                },
            ]);
            expect(Object.keys(cards[0]).sort()).toEqual(
                ['brand_primary_color', 'name', 'slug', 'storefront_hero_headline', 'storefront_logo'].sort(),
            );
        });

        it('my shops includes unlisted enabled shops for this user only', async () => {
            db.customer.findMany.mockResolvedValue([
                {
                    tenant: {
                        storefront_slug: 'secret',
                        name: 'Unlisted Shop',
                        storefront_logo: null,
                        storefront_hero_headline: null,
                        brand_primary_color: null,
                    },
                },
            ]);

            const cards = await service.listMyShops(shopper.id);

            expect(db.customer.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        user_id: shopper.id,
                        deleted_at: null,
                        tenant: expect.objectContaining({
                            storefront_enabled: true,
                            deleted_at: null,
                            storefront_slug: { not: null },
                        }),
                    }),
                    orderBy: { tenant: { name: 'asc' } },
                }),
            );
            const tenantWhere = db.customer.findMany.mock.calls[0][0].where.tenant;
            expect(tenantWhere).not.toHaveProperty('storefront_listed');
            expect(cards).toEqual([
                {
                    slug: 'secret',
                    name: 'Unlisted Shop',
                    storefront_logo: null,
                    storefront_hero_headline: null,
                    brand_primary_color: null,
                },
            ]);
            expect(JSON.stringify(cards)).not.toMatch(/tenant-|@|phone/);
        });
    });
});
