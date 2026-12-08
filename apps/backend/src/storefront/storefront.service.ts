import {
    Injectable,
    Logger,
    NotFoundException,
    BadRequestException,
    ConflictException,
    UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DatabaseService } from '../database/database.service';
import { AuthCacheService } from '../database/auth-cache.service';
import { PriceListsService } from '../price-lists/price-lists.service';
import { buildStorefrontCards, countListings, sortVariants, toStorefrontVariant } from './storefront-catalog';
import {
    PlaceOrderDto,
    CustomerSignupDto,
    CustomerLoginDto,
    CustomerGoogleSignInDto,
    CustomerMobileSignInDto,
    UpdateCustomerProfileDto,
} from './storefront.dto';
import { paginate } from '../common/pagination.dto';
import { AuditService } from '../audit/audit.service';
import { TotpService } from '../auth/totp.service';
import { GoogleProfile, GoogleTokenService } from '../auth/google-token.service';
import { FirebasePhoneProfile, FirebaseTokenService } from '../auth/firebase-token.service';
import { applyVerifiedMobileIdentity } from '../auth/verified-mobile.util';
import { AUTH_SCOPE_SHOPPER, AUTH_SCOPE_STOREFRONT } from '../auth/token-scope';
import { StorefrontPagesService } from '../storefront-pages/storefront-pages.service';
import { PasswordResetService } from '../password-reset/password-reset.service';
import { EmailService } from '../email/email.service';
import { SmsService } from '../sms/sms.service';
import { renderStorefrontOrderSms, type StorefrontOrderEvent } from '../email/templates/storefront-order';
import {
    countryCodeFromE164,
    DEFAULT_MOBILE_COUNTRY_CODE,
    getMobileCountryOption,
    isStorefrontOrderStatus,
    STOREFRONT_ORDER_STATUSES,
    CASH_ON_DELIVERY,
} from '@erp71/shared-types';
import { PaymentProviderCatalogService } from '../storefront-payments/payment-provider-catalog.service';
import { StorefrontOrderBillingService } from '../storefront-payments/storefront-order-billing.service';
import * as bcrypt from 'bcrypt';

/**
 * Every spelling of a phone number that a shop may already have typed into a
 * customer record, so one number matches whichever way it was written down.
 *
 * `Customer.phone` is free text and predates E.164 by a long way, so a shopper
 * whose record reads `01712345678` would otherwise sign in by SMS and be given
 * a *second* record under `+8801712345678` — a split history, and loyalty points
 * stranded on the row nobody looks at. Matching the equivalents instead lets the
 * verified number find the record the shop actually keeps.
 *
 * A value that is not E.164 (a number typed into the sign-up form, which no
 * country has been chosen for) is matched literally, exactly as the password
 * sign-up has always matched it. The stored spelling is never rewritten either
 * way: normalising a shop's own data behind its back is not this code's
 * business, and matching is enough.
 */
export function phoneSpellings(value: string): string[] {
    const country = getMobileCountryOption(countryCodeFromE164(value) ?? '');
    if (!country) return [value];

    const national = value.slice(country.dial.length);
    const dialDigits = country.dial.slice(1);
    return [...new Set([value, `${dialDigits}${national}`, `0${national}`, national])];
}

/**
 * Customer code for a record this shop never keyed in itself. Same shape the
 * password sign-up has always produced, so a shop's web-acquired customers stay
 * recognisable at a glance whichever button created them.
 */
export function generateWebCustomerCode(): string {
    return `WEB${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

import { OnlineBranchService } from '../stores/online-branch.service';

/** Public shop card for My shops / Discover. No tenant ids, emails, or phones. */
export type ShopCard = {
    slug: string;
    name: string;
    storefront_logo: string | null;
    storefront_hero_headline: string | null;
    brand_primary_color: string | null;
};

/** An order as the notifications read it: its own row plus each line's product name. */
type NotifiableOrder = {
    id: string;
    customerName: string;
    customerEmail: string;
    customerPhone: string | null;
    totalAmount: unknown;
    deliveryAddress: string | null;
    deliveryArea: string | null;
    items: { quantity: number; priceAtOrder: unknown; product: { name: string } | null }[];
};

@Injectable()
export class StorefrontService {
    private readonly logger = new Logger(StorefrontService.name);

    constructor(
        private readonly db: DatabaseService,
        private readonly jwtService: JwtService,
        private readonly priceListsService: PriceListsService,
        private readonly totp: TotpService,
        private readonly audit: AuditService,
        private readonly storefrontPages: StorefrontPagesService,
        private readonly google: GoogleTokenService,
        private readonly firebase: FirebaseTokenService,
        private readonly authCache: AuthCacheService,
        private readonly onlineBranch: OnlineBranchService,
        private readonly passwordReset: PasswordResetService,
        private readonly email: EmailService,
        private readonly sms: SmsService,
        private readonly paymentCatalog: PaymentProviderCatalogService,
        private readonly orderBilling: StorefrontOrderBillingService,
    ) {}

    async getStorefront(slug: string, userId?: string) {
        const tenant = await this.findEnabledTenant(slug);
        const priceList = await this.resolvePriceListForUser(tenant.id, userId);

        // Fetch featured categories only
        const featuredCategories = await this.db.productGroup.findMany({
            where: {
                tenant_id: tenant.id,
                is_featured: true,
            },
            select: {
                id: true,
                name: true,
                image_url: true,
                products: {
                    where: {
                        deleted_at: null,
                        stocks: {
                            some: {
                                quantity: { gt: 0 },
                            },
                        },
                    },
                    select: { id: true, family_id: true },
                },
            },
        });

        const categories = featuredCategories.map((cat) => ({
            id: cat.id,
            name: cat.name,
            image_url: cat.image_url,
            count: countListings(cat.products),
        }));

        // Every listing for the Shop page, and the featured ones for the home
        // page's Trending row, from one query. In-stock products, plus every
        // variant of a family: a family's sold-out sizes still show, greyed,
        // in its picker. `buildStorefrontCards` folds each family into one card.
        const allProducts = await this.db.product.findMany({
            where: {
                tenant_id: tenant.id,
                deleted_at: null,
                OR: [
                    { stocks: { some: { quantity: { gt: 0 } } } },
                    { family_id: { not: null } },
                ],
            },
            select: {
                id: true,
                name: true,
                sku: true,
                price: true,
                compare_at_price: true,
                image_url: true,
                is_featured: true,
                option_values: true,
                group: {
                    select: { name: true },
                },
                family: {
                    select: { id: true, name: true, image_url: true, is_featured: true, option_names: true },
                },
                stocks: {
                    select: { quantity: true },
                },
            },
            orderBy: { name: 'asc' },
        });

        const allResolved = await this.priceListsService.getResolvedPricesForProducts(
            tenant.id,
            allProducts.map((p) => p.id),
            priceList?.id,
        );

        const all_products = buildStorefrontCards(allProducts, allResolved);
        const trending_products = all_products.filter((card) => card.is_featured).slice(0, 8);

        // Folded into this response rather than fetched separately: the header
        // renders above the fold on every storefront page, and a second round
        // trip for it would show the shop's menu popping in after the hero.
        const menu_links = await this.storefrontPages.resolveMenu(
            tenant.id,
            slug,
            tenant.blogSettings?.enabled ?? false,
        );

        return {
            tenant: {
                name: tenant.name,
                storefront_banner: tenant.storefront_banner,
                storefront_hero_image: tenant.storefront_hero_image,
                storefront_hero_headline: tenant.storefront_hero_headline,
                storefront_logo: tenant.storefront_logo,
                storefront_logo_show_name: tenant.storefront_logo_show_name,
                brand_primary_color: tenant.brand_primary_color,
                loyalty_enabled: tenant.loyalty_points_enabled,
                loyalty_earn_rate: tenant.loyalty_earn_rate ? Number(tenant.loyalty_earn_rate) : null,
                loyalty_redeem_rate: tenant.loyalty_redeem_rate ? Number(tenant.loyalty_redeem_rate) : null,
                loyalty_min_redeem: tenant.loyalty_min_redeem ?? null,
            },
            categories,
            trending_products,
            all_products,
            menu_links,
            payment_methods: [
                { code: CASH_ON_DELIVERY, name: 'Cash on delivery' },
                ...(await this.paymentCatalog.listEnabledForShopper(tenant.id).catch(() => [])),
            ],
        };
    }

    /**
     * The shop's identity, and nothing else.
     *
     * `getStorefront` above answers with the whole catalogue — every in-stock
     * product, the featured categories, the menu. That is the right payload for
     * the page a shopper browses and the wrong one for `generateMetadata`,
     * which needs a name, a headline and an image to build a `<title>` and an
     * OG card. Rendering the storefront's `<head>` used to mean fetching a
     * thousand products to read one string off the front of them.
     *
     * Cheap enough to sit on the hot path of every storefront page: one indexed
     * lookup by slug, no price resolution, no menu.
     */
    async getStorefrontMeta(slug: string) {
        const tenant = await this.findEnabledTenant(slug);

        return {
            name: tenant.name,
            slug,
            storefront_banner: tenant.storefront_banner,
            storefront_hero_image: tenant.storefront_hero_image,
            storefront_hero_headline: tenant.storefront_hero_headline,
            storefront_logo: tenant.storefront_logo,
            storefront_logo_show_name: tenant.storefront_logo_show_name,
            brand_primary_color: tenant.brand_primary_color,
        };
    }

    /**
     * Public single-product read, for a shareable product page. Selected
     * field-by-field, never a spread of the Prisma row: `Product` also carries
     * `reorder_level`, `safety_stock` and `lead_time_days`, which are internal
     * planning data and none of a shopper's business.
     *
     * The price goes through the same resolver `getStorefront` uses, against the
     * same anonymous-visitor price list. Reading `product.price` directly meant a
     * tenant running any price list had a shareable URL quoting a different
     * number than their own shop page for the same item.
     *
     * `in_stock` is a boolean, never the quantity: the shop page lists only
     * in-stock products, so a shared link can outlive availability, and a shopper
     * deserves to know before they order. How many units are left is inventory
     * data, not shopfront data.
     *
     * `productId` may be a product or a storefront family: a family answers
     * with all its variants, and a product that is a variant answers with its
     * family too, preselected on itself — so a link to one size opens the
     * product with that size chosen. Variants follow the same rules: their own
     * resolved price, and `in_stock`, never a quantity.
     */
    async getPublicProduct(slug: string, productId: string) {
        const tenant = await this.findEnabledTenant(slug);

        const product = await this.db.product.findFirst({
            where: { id: productId, tenant_id: tenant.id, deleted_at: null },
            select: {
                id: true,
                name: true,
                sku: true,
                price: true,
                compare_at_price: true,
                description: true,
                image_url: true,
                images_gallery: true,
                unit_type: true,
                family_id: true,
                stocks: { select: { quantity: true } },
            },
        });

        const familyId = product?.family_id
            ?? (product
                ? null
                : (await this.db.productFamily.findFirst({
                    where: { id: productId, tenant_id: tenant.id },
                    select: { id: true },
                }))?.id ?? null);

        if (!product && !familyId) throw new NotFoundException('Product not found');

        // No userId: this endpoint is unauthenticated, so the visitor gets the
        // storefront's default price list — the same one an anonymous shopper
        // sees on the shop page.
        const priceList = await this.resolvePriceListForUser(tenant.id);

        if (familyId) {
            return this.getPublicFamily(tenant.id, familyId, product?.id ?? null, priceList?.id);
        }
        if (!product) throw new NotFoundException('Product not found');

        const resolved = await this.priceListsService.getResolvedPricesForProducts(
            tenant.id,
            [product.id],
            priceList?.id,
        );
        const resolvedPrice = resolved.get(product.id);

        const fallbackCompareAt =
            product.compare_at_price != null ? Number(product.compare_at_price) : null;

        return {
            id: product.id,
            name: product.name,
            sku: product.sku,
            price: resolvedPrice?.sellingPrice ?? Number(product.price),
            compare_at_price: resolvedPrice?.compareAtPrice ?? fallbackCompareAt,
            description: product.description,
            image_url: product.image_url,
            images_gallery: product.images_gallery,
            unit_type: product.unit_type,
            in_stock: (product.stocks ?? []).some((s) => s.quantity > 0),
            family: null,
        };
    }

    /**
     * A family's public page: its variants, and the one shown first — the
     * product the link named, else the first in stock, else the first.
     */
    private async getPublicFamily(
        tenantId: string,
        familyId: string,
        preferredVariantId: string | null,
        priceListId: string | undefined,
    ) {
        const family = await this.db.productFamily.findFirst({
            where: { id: familyId, tenant_id: tenantId },
            select: {
                id: true,
                name: true,
                description: true,
                image_url: true,
                images_gallery: true,
                option_names: true,
                products: {
                    where: { deleted_at: null },
                    select: {
                        id: true,
                        name: true,
                        sku: true,
                        price: true,
                        compare_at_price: true,
                        image_url: true,
                        description: true,
                        unit_type: true,
                        option_values: true,
                        stocks: { select: { quantity: true } },
                    },
                },
            },
        });
        if (!family || family.products.length === 0) throw new NotFoundException('Product not found');

        const resolved = await this.priceListsService.getResolvedPricesForProducts(
            tenantId,
            family.products.map((p) => p.id),
            priceListId,
        );
        const variants = sortVariants(
            family.option_names,
            family.products.map((row) => toStorefrontVariant(row, family.option_names, resolved)),
        );
        const selected =
            variants.find((v) => v.id === preferredVariantId)
            ?? variants.find((v) => v.stock_quantity > 0)
            ?? variants[0];
        const selectedRow = family.products.find((p) => p.id === selected.id);

        return {
            id: selected.id,
            name: selected.name,
            sku: selected.sku,
            price: selected.selling_price,
            compare_at_price: selected.compare_at_price,
            description: family.description ?? selectedRow?.description ?? null,
            image_url: selected.image_url ?? family.image_url,
            images_gallery: family.images_gallery,
            unit_type: selectedRow?.unit_type ?? 'none',
            in_stock: selected.stock_quantity > 0,
            family: {
                id: family.id,
                name: family.name,
                image_url: family.image_url,
                option_names: family.option_names,
                variants: variants.map((v) => ({
                    id: v.id,
                    name: v.name,
                    sku: v.sku,
                    label: v.label,
                    option_values: v.option_values,
                    price: v.selling_price,
                    compare_at_price: v.compare_at_price,
                    image_url: v.image_url,
                    in_stock: v.stock_quantity > 0,
                })),
            },
        };
    }

    async placeOrder(slug: string, dto: PlaceOrderDto, userId?: string) {
        const tenant = await this.findEnabledTenant(slug);

        const productIds = dto.items.map((i) => i.productId);

        const products = await this.db.product.findMany({
            where: {
                id: { in: productIds },
                tenant_id: tenant.id,
                deleted_at: null,
            },
            select: {
                id: true,
                price: true,
                name: true,
                stocks: {
                    select: { quantity: true },
                },
            },
        });

        if (products.length !== productIds.length) {
            throw new BadRequestException('One or more products not found for this store');
        }

        const productMap = new Map(products.map((p) => [p.id, p]));

        // Validate stock for all items — unless the shop sells without stock,
        // in which case an order beyond what is on hand is a backorder it has
        // chosen to take. The stock itself still only moves on delivery, so the
        // setting changes what may be *ordered* here, nothing else.
        //
        // Resolved lazily and at most once, so an order that fits on the shelf
        // — every order, for the tenants who have not opted in — costs this
        // public endpoint no extra query at all.
        let allowNegativeStock: boolean | null = null;

        for (const item of dto.items) {
            const product = productMap.get(item.productId);
            if (!product) {
                throw new BadRequestException(`Product not found: ${item.productId}`);
            }
            const totalStock = product.stocks.reduce((sum, s) => sum + s.quantity, 0);
            if (totalStock < item.quantity) {
                allowNegativeStock ??= await this.allowsNegativeStock(tenant.id);

                if (!allowNegativeStock) {
                    throw new BadRequestException(
                        `Insufficient stock for product "${product.name}" (available: ${totalStock})`,
                    );
                }
            }
        }

        // Resolve customer record and price list
        let customer: {
            id: string;
            loyalty_points: number;
            customer_group_id: string | null;
            address: string | null;
        } | null = null;
        let pointsToRedeem = 0;
        let pointsDiscount = 0;

        if (userId) {
            customer = await this.db.customer.findFirst({
                where: { user_id: userId, tenant_id: tenant.id, deleted_at: null },
                select: { id: true, loyalty_points: true, customer_group_id: true, address: true },
            });
        }

        const priceList = await this.priceListsService.resolvePriceListForCustomer(
            tenant.id,
            customer?.customer_group_id,
        );
        const resolvedPrices = await this.priceListsService.getResolvedPricesForProducts(
            tenant.id,
            productIds,
            priceList?.id,
        );

        let totalAmount = 0;
        for (const item of dto.items) {
            const product = productMap.get(item.productId);
            if (!product) {
                throw new BadRequestException(`Product not found: ${item.productId}`);
            }
            const unitPrice = resolvedPrices.get(item.productId)?.sellingPrice ?? Number(product.price);
            totalAmount += unitPrice * item.quantity;
        }

        if (
            customer &&
            dto.pointsToRedeem &&
            dto.pointsToRedeem > 0 &&
            tenant.loyalty_points_enabled &&
            tenant.loyalty_redeem_rate
        ) {
            const minRedeem = tenant.loyalty_min_redeem ?? 0;
            const requested = Math.min(dto.pointsToRedeem, customer.loyalty_points);
            if (requested < minRedeem) {
                throw new BadRequestException(
                    `Minimum redemption is ${minRedeem} points`,
                );
            }
            const redeemRate = Number(tenant.loyalty_redeem_rate);
            const rawDiscount = requested * redeemRate;
            // Cap discount at order total; back-calculate points if capped
            pointsDiscount = Math.min(rawDiscount, totalAmount);
            pointsToRedeem = pointsDiscount < rawDiscount
                ? Math.ceil(pointsDiscount / redeemRate)
                : requested;
            totalAmount = Math.max(0, totalAmount - pointsDiscount);
        }

        // Every web order belongs to the online branch (created on the first one).
        const onlineStoreId = await this.onlineBranch.ensure(tenant.id);

        const paymentMethod = dto.paymentMethod?.trim() || CASH_ON_DELIVERY;
        let onlinePayment = false;
        if (paymentMethod !== CASH_ON_DELIVERY) {
            const enabled = await this.paymentCatalog.listEnabledForShopper(tenant.id);
            if (!enabled.some((provider) => provider.code === paymentMethod)) {
                throw new BadRequestException('The selected payment method is not available for this shop.');
            }
            onlinePayment = true;
        }

        const order = await this.db.$transaction(async (tx) => {
            const created = await tx.storefrontOrder.create({
                data: {
                    tenantId: tenant.id,
                    store_id: onlineStoreId,
                    customerName: dto.customerName,
                    customerEmail: dto.customerEmail,
                    customerPhone: dto.customerPhone ?? null,
                    notes: dto.notes ?? null,
                    deliveryAddress: dto.deliveryAddress ?? null,
                    deliveryArea: dto.deliveryArea ?? null,
                    totalAmount,
                    status: 'PENDING',
                    payment_method: paymentMethod,
                    payment_status: 'UNPAID',
                    payment_provider: onlinePayment ? paymentMethod : null,
                    customerUserId: userId ?? null,
                    items: {
                        create: dto.items.map((item) => ({
                            productId: item.productId,
                            quantity: item.quantity,
                            priceAtOrder:
                                resolvedPrices.get(item.productId)?.sellingPrice
                                ?? Number(productMap.get(item.productId)?.price ?? 0),
                        })),
                    },
                },
                include: {
                    items: {
                        include: {
                            product: {
                                select: { id: true, name: true },
                            },
                        },
                    },
                },
            });

            if (customer) {
                // Give the shop's record an address when it has none. Never
                // overwrite one: staff may have corrected it, and the shopper's
                // next checkout is prefilled from their last order anyway.
                if (dto.deliveryAddress && !customer.address) {
                    const fullAddress = [dto.deliveryAddress, dto.deliveryArea].filter(Boolean).join(', ');
                    await tx.customer.update({
                        where: { id: customer.id },
                        data: { address: fullAddress },
                    });
                }

                // Redeem points if requested
                if (pointsToRedeem > 0) {
                    await tx.loyaltyTransaction.create({
                        data: {
                            tenantId: tenant.id,
                            customerId: customer.id,
                            type: 'REDEEM',
                            points: -pointsToRedeem,
                            description: `Redeemed for storefront order ${created.id}`,
                        },
                    });
                    await tx.customer.update({
                        where: { id: customer.id },
                        data: { loyalty_points: { decrement: pointsToRedeem } },
                    });
                }

                // Auto-earn points on the paid amount
                if (tenant.loyalty_points_enabled && tenant.loyalty_earn_rate) {
                    const earnRate = Number(tenant.loyalty_earn_rate);
                    const pointsEarned = Math.floor(totalAmount * earnRate);
                    if (pointsEarned > 0) {
                        await tx.loyaltyTransaction.create({
                            data: {
                                tenantId: tenant.id,
                                customerId: customer.id,
                                type: 'EARN',
                                points: pointsEarned,
                                description: `Earned from storefront order ${created.id}`,
                            },
                        });
                        await tx.customer.update({
                            where: { id: customer.id },
                            data: { loyalty_points: { increment: pointsEarned } },
                        });
                    }
                }
            }

            return created;
        });

        this.notifyOrder(
            { id: tenant.id, name: tenant.name, slug, smsEnabled: false },
            order,
            'PLACED',
        );

        return order;
    }

    /**
     * Web orders for the Storefront Orders panel. `storeId` is the branch the
     * page shows, already checked by the controller; undefined is every branch.
     * Every web order sits on the online branch, so a shop's branch lists none.
     */
    async getOrders(tenantId: string, page: number, limit: number, storeId?: string) {
        const skip = (page - 1) * limit;
        const where = { tenantId, ...(storeId ? { store_id: storeId } : {}) };
        const [items, total] = await Promise.all([
            this.db.storefrontOrder.findMany({
                where,
                include: {
                    items: {
                        include: {
                            product: { select: { id: true, name: true } },
                        },
                    },
                },
                orderBy: { created_at: 'desc' },
                skip,
                take: limit,
            }),
            this.db.storefrontOrder.count({ where }),
        ]);

        return paginate(items, total, page, limit);
    }

    /** The branch an order belongs to — the controller checks the caller may use it. */
    async orderStoreId(tenantId: string, orderId: string): Promise<string> {
        const order = await this.db.storefrontOrder.findFirst({
            where: { id: orderId, tenantId },
            select: { store_id: true },
        });
        if (!order) throw new NotFoundException('Order not found');
        return order.store_id;
    }

    async updateOrderStatus(tenantId: string, orderId: string, status: string) {
        if (!isStorefrontOrderStatus(status)) {
            throw new BadRequestException(`Invalid status. Must be one of: ${STOREFRONT_ORDER_STATUSES.join(', ')}`);
        }

        const order = await this.db.storefrontOrder.findFirst({
            where: { id: orderId, tenantId },
        });

        if (!order) {
            throw new NotFoundException('Order not found');
        }

        const updated = await this.db.storefrontOrder.update({
            where: { id: orderId },
            data: { status },
            include: { items: { include: { product: { select: { id: true, name: true } } } } },
        });

        // A delivered cash-on-delivery order is a sale: the goods left and the
        // money came in. An online-paid one was already billed at payment, so
        // this is a no-op for it.
        if (status === 'DELIVERED') {
            await this.orderBilling.billOrder(tenantId, orderId, 'delivered');
        }

        // Only a real move is news to the shopper — re-saving the same status
        // must not send a second "confirmed". Moving an order back to PENDING
        // is staff undoing a slip, which the customer has nothing to act on.
        if (order.status !== status && status !== 'PENDING') {
            const tenant = await this.db.tenant.findUnique({
                where: { id: tenantId },
                select: { name: true, storefront_slug: true, storefront_order_sms: true },
            });
            if (tenant) {
                this.notifyOrder(
                    {
                        id: tenantId,
                        name: tenant.name,
                        slug: tenant.storefront_slug,
                        smsEnabled: tenant.storefront_order_sms,
                    },
                    updated,
                    status,
                );
            }
        }

        return updated;
    }

    /**
     * Tell the shopper where their order stands: an email every time, billed to
     * the shop's email credits like a sale receipt, and a text when the shop has
     * opted in. Fire-and-forget — a mail outage must never fail the order or the
     * status change that triggered it.
     */
    private notifyOrder(
        tenant: { id: string; name: string; slug: string | null; smsEnabled: boolean },
        order: NotifiableOrder,
        event: StorefrontOrderEvent,
    ) {
        const totalAmount = Number(order.totalAmount);
        const vars = {
            event,
            orderId: order.id,
            customerName: order.customerName,
            storeName: tenant.name,
            totalAmount,
        };

        this.email
            .sendStorefrontOrderUpdate(
                order.customerEmail,
                {
                    ...vars,
                    storeSlug: tenant.slug,
                    items: order.items.map((item) => ({
                        name: item.product?.name ?? 'Item',
                        quantity: item.quantity,
                        unitPrice: Number(item.priceAtOrder),
                    })),
                    deliveryAddress: order.deliveryAddress,
                    deliveryArea: order.deliveryArea,
                },
                { tenantId: tenant.id },
            )
            .catch((err) => this.logger.warn(`Order email for ${order.id} failed: ${err}`));

        // Texts go out for status changes only: the shopper who just pressed
        // "place order" is looking at the confirmation already.
        if (tenant.smsEnabled && event !== 'PLACED' && order.customerPhone?.trim()) {
            this.sms
                .sendStorefrontOrderUpdate(order.customerPhone.trim(), renderStorefrontOrderSms(vars), tenant.id)
                .catch((err) => this.logger.warn(`Order SMS for ${order.id} failed: ${err}`));
        }
    }

    // ── Customer Auth ────────────────────────────────────────────────────────

    async customerSignup(slug: string, dto: CustomerSignupDto) {
        const tenant = await this.findEnabledTenant(slug);

        let user = await this.db.user.findUnique({ where: { email: dto.email } });

        if (user) {
            // If user already exists but gave a password, verify it matches.
            // A Google-only account has no hash to compare against, so it can
            // never be claimed here — they sign in instead.
            const valid = user.passwordHash ? await bcrypt.compare(dto.password, user.passwordHash) : false;
            if (!valid) {
                throw new ConflictException('An account with this email already exists. Please sign in instead.');
            }

            // Check if already a customer of this tenant
            const existingLinked = await this.db.customer.findFirst({
                where: { user_id: user.id, tenant_id: tenant.id, deleted_at: null },
            });
            if (existingLinked) {
                throw new ConflictException('Already registered as a customer for this store. Please sign in.');
            }
        } else {
            const passwordHash = await bcrypt.hash(dto.password, 10);
            user = await this.db.user.create({
                data: { email: dto.email, name: dto.name, passwordHash },
            });
        }

        // Try to find an existing unlinked customer record with this email (created by shop owner)
        const existingByEmail = await this.db.customer.findFirst({
            where: { tenant_id: tenant.id, email: dto.email, deleted_at: null, user_id: null },
        });

        let customer;
        if (existingByEmail) {
            customer = await this.db.customer.update({
                where: { id: existingByEmail.id },
                data: { user_id: user.id },
            });
        } else {
            const phoneExists = await this.db.customer.findFirst({
                where: { tenant_id: tenant.id, phone: dto.phone, deleted_at: null },
            });
            if (phoneExists) {
                throw new ConflictException('Phone number already registered for this store');
            }

            customer = await this.db.customer.create({
                data: {
                    tenant_id: tenant.id,
                    // Storefront customers belong to the online branch.
                    store_id: await this.onlineBranch.ensure(tenant.id),
                    customer_code: generateWebCustomerCode(),
                    name: dto.name,
                    phone: dto.phone,
                    email: dto.email,
                    user_id: user.id,
                },
            });
        }

        this.audit
            .log('STOREFRONT_CUSTOMER_SIGNUP', 'Customer', { userId: user.id, tenantId: tenant.id }, customer.id, {
                email: dto.email,
                slug,
            })
            .catch(() => {});

        // Signing up against an existing account only proves the password. If that
        // account carries a second factor, it applies here too — the customer row
        // is already linked, so verifying the code completes the sign-in.
        if (this.totp.isEnabled(user.totp_secret)) {
            return { requires_2fa: true, user_id: user.id };
        }

        return this.issueCustomerAuthResponse(user, customer, tenant.id);
    }

    async customerLogin(slug: string, dto: CustomerLoginDto) {
        const tenant = await this.findEnabledTenant(slug);

        const user = await this.db.user.findUnique({ where: { email: dto.email } });
        if (!user || !user.passwordHash) {
            throw new UnauthorizedException('Invalid credentials');
        }

        const valid = await bcrypt.compare(dto.password, user.passwordHash);
        if (!valid) {
            this.audit
                .log('STOREFRONT_LOGIN_FAILED', 'User', { tenantId: tenant.id }, user.id, { email: dto.email, slug })
                .catch(() => {});
            throw new UnauthorizedException('Invalid credentials');
        }

        const customer = await this.db.customer.findFirst({
            where: { user_id: user.id, tenant_id: tenant.id, deleted_at: null },
        });
        if (!customer) {
            throw new UnauthorizedException('No customer account found for this store. Please sign up first.');
        }

        // Owner/staff accounts can also be customers. If they protect their login
        // with TOTP, the storefront must ask for it too — otherwise the shop's own
        // login page becomes a password-only path around their second factor.
        if (this.totp.isEnabled(user.totp_secret)) {
            return { requires_2fa: true, user_id: user.id };
        }

        this.audit
            .log('STOREFRONT_CUSTOMER_LOGIN', 'Customer', { userId: user.id, tenantId: tenant.id }, customer.id, { slug })
            .catch(() => {});

        return this.issueCustomerAuthResponse(user, customer, tenant.id);
    }

    /** Second leg of a 2FA storefront login: exchange a TOTP code for the session. */
    async completeCustomerTwoFactorLogin(slug: string, userId: string, code: string) {
        const tenant = await this.findEnabledTenant(slug);

        const user = await this.db.user.findUnique({ where: { id: userId } });
        if (!user) {
            throw new UnauthorizedException('Invalid credentials');
        }

        const customer = await this.db.customer.findFirst({
            where: { user_id: user.id, tenant_id: tenant.id, deleted_at: null },
        });
        if (!customer) {
            throw new UnauthorizedException('No customer account found for this store. Please sign up first.');
        }

        await this.totp.verifyTotpForLogin(userId, code);

        this.audit
            .log('STOREFRONT_CUSTOMER_LOGIN', 'Customer', { userId: user.id, tenantId: tenant.id }, customer.id, {
                slug,
                two_factor: true,
            })
            .catch(() => {});

        return this.issueCustomerAuthResponse(user, customer, tenant.id);
    }

    /**
     * Sign in — or sign up — a shopper with a Google ID token.
     *
     * One button for both, as on the ERP login page: a Google account this shop
     * has never seen is given a customer record rather than turned away, which
     * is the whole reason a shopper would press it on the sign-in page.
     *
     * The identity cases, in the order they are tried:
     *  1. We already know this Google account (`google_id`) → sign in.
     *  2. An ERP71 account exists under the same address → link Google to it, so
     *     someone who signed up with a password can switch to the button without
     *     ending up with a second account. Safe only because `verifyIdToken`
     *     rejects tokens whose email Google has not verified.
     *  3. Nobody matches → create the account. It has no password: they either
     *     keep using Google or claim one through "forgot password".
     *
     * The shop's `Customer` row is then resolved separately — the same person
     * may shop at several storefronts, and each keeps its own record.
     */
    async customerGoogleSignIn(slug: string, dto: CustomerGoogleSignInDto) {
        const tenant = await this.findEnabledTenant(slug);
        const profile = await this.google.verifyIdToken(dto.credential);

        const { user, isNewUser } = await this.resolveUserForGoogle(profile);

        const { customer, created } = await this.resolveCustomerForIdentity(tenant.id, user, {
            name: profile.name ?? user.name ?? profile.email.split('@')[0],
            email: profile.email,
            // Google verified the address itself, so an unlinked customer record
            // carrying it can be claimed.
            emailVerified: true,
            phone: dto.phone?.trim() || null,
            // Typed into the signup form, never proved. It may be stored, but it
            // must not be allowed to claim a record the shop already holds.
            phoneVerified: false,
        });

        this.logCustomerAuth(created ? 'STOREFRONT_CUSTOMER_SIGNUP' : 'STOREFRONT_CUSTOMER_LOGIN', {
            userId: user.id,
            tenantId: tenant.id,
            customerId: customer.id,
            slug,
            provider: 'google',
            email: profile.email,
        });

        // Google proves who they are, not that they hold the second factor. The
        // customer record is already linked, so the code step completes the
        // sign-in through the same `/auth/2fa/verify` the password path uses.
        if (this.totp.isEnabled(user.totp_secret)) {
            return { requires_2fa: true, user_id: user.id };
        }

        return {
            ...this.issueCustomerAuthResponse(user, customer, tenant.id),
            is_new_user: isNewUser,
            is_new_customer: created,
        };
    }

    /**
     * Sign in — or sign up — a shopper with a Firebase phone identity, after the
     * browser has already put an SMS one-time code in front of them.
     *
     * The identity cases, in the order they are tried:
     *  1. We already know this Firebase uid → sign in.
     *  2. An account carries this number → adopt the Firebase identity onto it.
     *     `mobile` is unique, so there is at most one such account.
     *  3. Nobody matches → create the account, once the caller supplies an email
     *     address. Until then the answer is `requires_signup` and nothing is
     *     written: `User.email` is non-null and unique, so there is no account to
     *     create without one.
     */
    async customerMobileSignIn(slug: string, dto: CustomerMobileSignInDto) {
        const tenant = await this.findEnabledTenant(slug);
        const profile = await this.firebase.verifyPhoneIdToken(dto.idToken);

        const resolved = await this.resolveUserForVerifiedMobile(profile, dto);
        if ('requires_signup' in resolved) return resolved;

        const { user, isNewUser } = resolved;

        const { customer, created } = await this.resolveCustomerForIdentity(tenant.id, user, {
            name: dto.name?.trim() || user.name || profile.phoneNumber,
            email: user.email,
            // Only an address the account itself has proved may claim a customer
            // record. A brand-new mobile account has merely typed one, and
            // claiming on that would hand whoever holds a phone any record whose
            // email address they can guess.
            emailVerified: !!user.email_verified_at,
            phone: profile.phoneNumber,
            phoneVerified: true,
        });

        this.logCustomerAuth(created ? 'STOREFRONT_CUSTOMER_SIGNUP' : 'STOREFRONT_CUSTOMER_LOGIN', {
            userId: user.id,
            tenantId: tenant.id,
            customerId: customer.id,
            slug,
            provider: 'mobile',
            mobile: profile.phoneNumber,
        });

        // The SMS code proves the number, not that they hold the second factor.
        if (this.totp.isEnabled(user.totp_secret)) {
            return { requires_2fa: true, user_id: user.id };
        }

        return {
            ...this.issueCustomerAuthResponse(user, customer, tenant.id),
            is_new_user: isNewUser,
            is_new_customer: created,
        };
    }

    /**
     * Revoke every storefront session for this shopper. Bumps only
     * `storefront_token_version`, so the same person's ERP workspace session
     * (if they have one) survives.
     */
    async customerLogout(userId: string) {
        await this.db.user.update({
            where: { id: userId },
            data: { storefront_token_version: { increment: 1 } },
        });
        // `JwtStrategy` checks `stv` against a cached row.
        this.authCache.invalidateUser(userId);
        // Scope the row to the shop(s) this person buys from, so it lands in the
        // same audit view as the matching STOREFRONT_CUSTOMER_LOGIN.
        const customers = await this.db.customer.findMany({
            where: { user_id: userId, deleted_at: null },
            select: { id: true, tenant_id: true },
        });
        if (!customers.length) {
            this.audit.log('STOREFRONT_CUSTOMER_LOGOUT', 'Customer', { userId }, userId).catch(() => {});
        } else {
            for (const customer of customers) {
                this.audit
                    .log(
                        'STOREFRONT_CUSTOMER_LOGOUT',
                        'Customer',
                        { userId, tenantId: customer.tenant_id },
                        customer.id,
                    )
                    .catch(() => {});
            }
        }
        return { success: true };
    }

    /**
     * Shop-app Google sign-in. Resolves the User only — no shop, no Customer.
     * Entering a slug later is what claims that tenant's record.
     */
    async shopperGoogleSignIn(dto: CustomerGoogleSignInDto) {
        const profile = await this.google.verifyIdToken(dto.credential);
        const { user } = await this.resolveUserForGoogle(profile);

        if (this.totp.isEnabled(user.totp_secret)) {
            return { requires_2fa: true, user_id: user.id };
        }

        return this.issueShopperAuthResponse(user);
    }

    /**
     * Shop-app mobile sign-in. Same three-case User resolution as the website
     * button, including `{ requires_signup, mobile }` when the number is new
     * and no email has been supplied yet.
     */
    async shopperMobileSignIn(dto: CustomerMobileSignInDto) {
        const profile = await this.firebase.verifyPhoneIdToken(dto.idToken);
        const resolved = await this.resolveUserForVerifiedMobile(profile, dto);
        if ('requires_signup' in resolved) return resolved;

        const { user } = resolved;
        if (this.totp.isEnabled(user.totp_secret)) {
            return { requires_2fa: true, user_id: user.id };
        }

        return this.issueShopperAuthResponse(user);
    }

    /** Second leg of a 2FA shopper login: exchange a TOTP code for the session. */
    async completeShopperTwoFactorLogin(userId: string, code: string) {
        const user = await this.db.user.findUnique({ where: { id: userId } });
        if (!user) {
            throw new UnauthorizedException('Invalid credentials');
        }

        await this.totp.verifyTotpForLogin(userId, code);
        return this.issueShopperAuthResponse(user);
    }

    async getShopperMe(userId: string) {
        const user = await this.db.user.findUnique({
            where: { id: userId },
            select: { id: true, email: true, name: true },
        });
        if (!user) throw new NotFoundException('User not found');

        return { user: { id: user.id, email: user.email, name: user.name } };
    }

    issueShopperAuthResponse(user: any) {
        const payload = {
            sub: user.id,
            email: user.email,
            stv: user.storefront_token_version ?? 0,
            scope: AUTH_SCOPE_SHOPPER,
        };
        return {
            access_token: this.jwtService.sign(payload, { expiresIn: '30d' }),
            user: {
                id: user.id,
                email: user.email,
                name: user.name,
            },
        };
    }

    /** Public shop card. No tenant ids, emails, or phones. */
    private toShopCard(tenant: {
        storefront_slug: string | null;
        name: string;
        storefront_logo: string | null;
        storefront_hero_headline: string | null;
        brand_primary_color: string | null;
    }): ShopCard | null {
        if (!tenant.storefront_slug) return null;
        return {
            slug: tenant.storefront_slug,
            name: tenant.name,
            storefront_logo: tenant.storefront_logo,
            storefront_hero_headline: tenant.storefront_hero_headline,
            brand_primary_color: tenant.brand_primary_color,
        };
    }

    /**
     * My shops: every enabled storefront this user already has a Customer row
     * at, listed or not. Discover is the opt-in list.
     */
    async listMyShops(userId: string): Promise<ShopCard[]> {
        const rows = await this.db.customer.findMany({
            where: {
                user_id: userId,
                deleted_at: null,
                tenant: {
                    storefront_enabled: true,
                    deleted_at: null,
                    storefront_slug: { not: null },
                },
            },
            orderBy: { tenant: { name: 'asc' } },
            select: {
                tenant: {
                    select: {
                        storefront_slug: true,
                        name: true,
                        storefront_logo: true,
                        storefront_hero_headline: true,
                        brand_primary_color: true,
                    },
                },
            },
        });
        return rows.map((row) => this.toShopCard(row.tenant)).filter((card): card is ShopCard => card !== null);
    }

    /**
     * Discover: tenants who opted into the customer-app directory.
     * Optional `q` matches name or shop code, case-insensitive, capped at 100.
     */
    async listDirectory(q?: string): Promise<ShopCard[]> {
        const query = q?.trim();
        const tenants = await this.db.tenant.findMany({
            where: {
                storefront_enabled: true,
                storefront_listed: true,
                deleted_at: null,
                storefront_slug: { not: null },
                ...(query
                    ? {
                          OR: [
                              { name: { contains: query, mode: 'insensitive' as const } },
                              { storefront_slug: { contains: query, mode: 'insensitive' as const } },
                          ],
                      }
                    : {}),
            },
            take: 100,
            orderBy: { name: 'asc' },
            select: {
                storefront_slug: true,
                name: true,
                storefront_logo: true,
                storefront_hero_headline: true,
                brand_primary_color: true,
            },
        });
        return tenants.map((tenant) => this.toShopCard(tenant)).filter((card): card is ShopCard => card !== null);
    }

    /**
     * Enter a shop by code. Listed is not required — anyone with an enabled
     * slug gets a storefront session. Reuses the same Customer claim rules as
     * website Google/mobile sign-in.
     */
    async enterShop(slug: string, userId: string) {
        const tenant = await this.findEnabledTenant(slug);
        const user = await this.db.user.findUnique({ where: { id: userId } });
        if (!user) throw new NotFoundException('User not found');

        const { customer } = await this.resolveCustomerForIdentity(tenant.id, user, {
            name: user.name ?? user.email,
            email: user.email,
            emailVerified: Boolean(user.google_id) || Boolean(user.email_verified_at),
            phone: user.mobile,
            phoneVerified: Boolean(user.mobile),
        });

        return this.issueCustomerAuthResponse(user, customer, tenant.id);
    }

    async getCustomerProfile(slug: string, userId: string, tokenTenantId?: string | null) {
        const tenant = await this.findEnabledTenant(slug);
        this.assertTokenMatchesTenant(tenant.id, tokenTenantId);
        const customer = await this.db.customer.findFirst({
            where: { user_id: userId, tenant_id: tenant.id, deleted_at: null },
        });
        if (!customer) throw new NotFoundException('Customer profile not found');

        return this.toCustomerProfile(customer, userId, tenant.id);
    }

    /**
     * The shopper edits their own record at this shop. Only the shop's
     * `Customer` row changes; the `User` behind it is shared with every other
     * shop they buy from.
     */
    async updateCustomerProfile(
        slug: string,
        userId: string,
        dto: UpdateCustomerProfileDto,
        tokenTenantId?: string | null,
    ) {
        const tenant = await this.findEnabledTenant(slug);
        this.assertTokenMatchesTenant(tenant.id, tokenTenantId);
        const customer = await this.db.customer.findFirst({
            where: { user_id: userId, tenant_id: tenant.id, deleted_at: null },
        });
        if (!customer) throw new NotFoundException('Customer profile not found');

        const patch: { name?: string; phone?: string | null; address?: string | null } = {};
        if (dto.name !== undefined) patch.name = dto.name;
        if (dto.address !== undefined) patch.address = dto.address || null;
        if (dto.phone !== undefined && dto.phone !== (customer.phone ?? '')) {
            if (dto.phone) {
                // `[tenant_id, phone]` is unique, and the number may be written
                // another way on someone else's record — the same check sign-up
                // makes, so this cannot be a way around it.
                const taken = await this.db.customer.findFirst({
                    where: {
                        tenant_id: tenant.id,
                        phone: { in: phoneSpellings(dto.phone) },
                        deleted_at: null,
                        id: { not: customer.id },
                    },
                    select: { id: true },
                });
                if (taken) throw new ConflictException('Phone number already registered for this store');
            }
            patch.phone = dto.phone || null;
        }

        const updated = Object.keys(patch).length
            ? await this.db.customer.update({ where: { id: customer.id }, data: patch })
            : customer;

        if (Object.keys(patch).length) {
            this.audit
                .log(
                    'STOREFRONT_CUSTOMER_PROFILE_UPDATED',
                    'Customer',
                    { userId, tenantId: tenant.id },
                    customer.id,
                    { fields: Object.keys(patch), slug },
                )
                .catch(() => {});
        }

        return this.toCustomerProfile(updated, userId, tenant.id);
    }

    /**
     * Ask for a reset link from a shop's sign-in page. Only an account that
     * shops here gets one — the email names this shop and links back to it, so
     * sending it to an ERP user who has never bought here would be a
     * shop-branded email about an account the shop has nothing to do with.
     * The answer is the same either way, so it reveals nothing about who does.
     */
    async customerForgotPassword(slug: string, email: string) {
        const tenant = await this.findEnabledTenant(slug);
        const user = await this.db.user.findUnique({ where: { email }, select: { id: true } });
        if (user) {
            const customer = await this.db.customer.findFirst({
                where: { user_id: user.id, tenant_id: tenant.id, deleted_at: null },
                select: { id: true },
            });
            if (customer) {
                await this.passwordReset.requestReset(email, { name: tenant.name, slug });
            }
        }
        return { message: 'If that email has an account at this store, a reset link has been sent.' };
    }

    async getCustomerOrders(
        slug: string,
        userId: string,
        page: number,
        limit: number,
        tokenTenantId?: string | null,
    ) {
        const tenant = await this.findEnabledTenant(slug);
        this.assertTokenMatchesTenant(tenant.id, tokenTenantId);

        const customer = await this.db.customer.findFirst({
            where: { user_id: userId, tenant_id: tenant.id, deleted_at: null },
        });
        if (!customer) throw new NotFoundException('Customer profile not found');

        const skip = (page - 1) * limit;
        const [items, total] = await Promise.all([
            this.db.storefrontOrder.findMany({
                where: { tenantId: tenant.id, customerUserId: userId },
                include: {
                    items: {
                        include: {
                            product: { select: { id: true, name: true, image_url: true } },
                        },
                    },
                },
                orderBy: { created_at: 'desc' },
                skip,
                take: limit,
            }),
            this.db.storefrontOrder.count({ where: { tenantId: tenant.id, customerUserId: userId } }),
        ]);

        return paginate(items, total, page, limit);
    }

    // ── Private helpers ───────────────────────────────────────────────────────

    /**
     * Match a Google identity to an ERP71 account, creating one when nothing
     * matches. Deliberately the same three-case shape as `AuthService`'s own
     * Google path — it is the same `User` table, and a shopper who later opens a
     * shop of their own must land on the account they already have.
     *
     * No workspace is provisioned and no terms acceptance is recorded: this
     * button creates a shopper, not a tenant. `AuthService.googleSignIn` still
     * owns both for anyone signing up to run a shop.
     */
    private async resolveUserForGoogle(profile: GoogleProfile) {
        const existing =
            (await this.db.user.findUnique({ where: { google_id: profile.googleId } })) ??
            (await this.db.user.findUnique({ where: { email: profile.email } }));

        if (!existing) {
            const created = await this.db.user.create({
                data: {
                    email: profile.email,
                    // No password: this identity lives in Google until they set one.
                    passwordHash: null,
                    google_id: profile.googleId,
                    name: profile.name ?? profile.email.split('@')[0],
                    avatar_url: profile.picture,
                    email_verified_at: new Date(),
                },
            });
            return { user: created, isNewUser: true };
        }

        if (existing.google_id && existing.google_id !== profile.googleId) {
            // The address moved between Google accounts. Trusting the new one
            // would hand this shopper's order history and loyalty points to
            // whoever now owns the address at Google.
            throw new UnauthorizedException('This email is already linked to a different Google account.');
        }

        const patch: Record<string, unknown> = {};
        if (!existing.google_id) patch.google_id = profile.googleId;
        // Google verified the address for us, so a pending verification is settled.
        if (!existing.email_verified_at) patch.email_verified_at = new Date();
        if (!existing.name && profile.name) patch.name = profile.name;
        if (!existing.avatar_url && profile.picture) patch.avatar_url = profile.picture;

        const user = Object.keys(patch).length
            ? await this.db.user.update({ where: { id: existing.id }, data: patch })
            : existing;

        return { user, isNewUser: false };
    }

    /**
     * Match a Firebase-verified number to an ERP71 account, creating one once an
     * email address is supplied. Returns `{ requires_signup: true }` instead of
     * writing anything while that address is still missing.
     */
    private async resolveUserForVerifiedMobile(profile: FirebasePhoneProfile, dto: CustomerMobileSignInDto) {
        const existing =
            (await this.db.user.findUnique({ where: { firebase_uid: profile.firebaseUid } })) ??
            (await this.db.user.findUnique({ where: { mobile: profile.phoneNumber } }));

        if (existing) {
            await applyVerifiedMobileIdentity(this.db, existing, profile);
            // Re-read rather than patching the in-memory row: `stv` and
            // `email_verified_at` are both read further down, and the helper may
            // have moved the number here from another account.
            const user = await this.db.user.findUnique({ where: { id: existing.id } });
            return { user: user ?? existing, isNewUser: false };
        }

        const email = dto.email?.trim().toLowerCase();
        if (!email) {
            // Nothing is written yet: the shopper now supplies an email address
            // and the same Firebase token is posted back with it.
            return { requires_signup: true as const, mobile: profile.phoneNumber };
        }

        // Deliberately not a link: the SMS code proved the number, and nothing at
        // all about this address. Attaching it to an existing account would let
        // anyone with a phone claim any account whose email they can guess.
        if (await this.db.user.findUnique({ where: { email } })) {
            throw new ConflictException(
                'An account with this email already exists. Sign in with it, then add your mobile number.',
            );
        }

        const user = await this.db.user.create({
            data: {
                email,
                // No password: this identity lives in Firebase until they claim
                // one through "forgot password".
                passwordHash: null,
                firebase_uid: profile.firebaseUid,
                name: dto.name?.trim() || email.split('@')[0],
                mobile: profile.phoneNumber,
                mobile_country_code: countryCodeFromE164(profile.phoneNumber) ?? DEFAULT_MOBILE_COUNTRY_CODE,
                mobile_verified_at: new Date(),
            },
        });

        return { user, isNewUser: true };
    }

    /**
     * Find — or create — this shop's `Customer` record for a signed-in identity.
     *
     * Shared by the Google and mobile buttons, and the reason both can be a
     * single "continue" rather than a separate sign-up form: a shopper who has
     * never bought here gets a record, and one the shop keyed in by hand gets
     * claimed instead of duplicated.
     *
     * Claiming an existing record hands over its loyalty points, spend total and
     * contact details, so it happens only on an identifier the *provider* proved
     * — never on one typed into the form. An unverified value may still be
     * stored on a record being created, which is why `phone` and `phoneVerified`
     * are separate arguments.
     */
    private async resolveCustomerForIdentity(
        tenantId: string,
        user: { id: string },
        identity: {
            name: string;
            email: string;
            emailVerified: boolean;
            phone: string | null;
            phoneVerified: boolean;
        },
    ): Promise<{ customer: any; created: boolean }> {
        const linked = await this.db.customer.findFirst({
            where: { user_id: user.id, tenant_id: tenantId, deleted_at: null },
        });
        if (linked) {
            return { customer: await this.backfillCustomerContact(tenantId, linked, identity), created: false };
        }

        // A number Firebase has verified is the strongest identifier a shopper
        // brings, so it is matched first — and matched across the spellings a
        // shop may have typed, since these records long predate E.164.
        if (identity.phone && identity.phoneVerified) {
            const byPhone = await this.db.customer.findFirst({
                where: {
                    tenant_id: tenantId,
                    phone: { in: phoneSpellings(identity.phone) },
                    deleted_at: null,
                },
            });
            if (byPhone) {
                if (byPhone.user_id && byPhone.user_id !== user.id) {
                    throw new ConflictException(
                        'This mobile number belongs to another account at this store.',
                    );
                }
                const claimed = await this.db.customer.update({
                    where: { id: byPhone.id },
                    data: { user_id: user.id },
                });
                return { customer: await this.backfillCustomerContact(tenantId, claimed, identity), created: false };
            }
        }

        if (identity.email && identity.emailVerified) {
            const byEmail = await this.db.customer.findFirst({
                where: { tenant_id: tenantId, email: identity.email, deleted_at: null, user_id: null },
            });
            if (byEmail) {
                const claimed = await this.db.customer.update({
                    where: { id: byEmail.id },
                    data: { user_id: user.id },
                });
                return { customer: await this.backfillCustomerContact(tenantId, claimed, identity), created: false };
            }
        }

        // An unverified number cannot claim a record, but it also cannot be
        // stored on a new one while the shop already has it — `[tenant_id, phone]`
        // is unique, and the same refusal `customerSignup` gives is the honest
        // answer rather than silently dropping what they typed.
        if (identity.phone && !identity.phoneVerified) {
            const taken = await this.db.customer.findFirst({
                where: { tenant_id: tenantId, phone: { in: phoneSpellings(identity.phone) }, deleted_at: null },
            });
            if (taken) {
                throw new ConflictException('Phone number already registered for this store');
            }
        }

        const customer = await this.db.customer.create({
            data: {
                tenant_id: tenantId,
                // Storefront customers belong to the online branch.
                store_id: await this.onlineBranch.ensure(tenantId),
                customer_code: generateWebCustomerCode(),
                name: identity.name,
                phone: identity.phone,
                email: identity.email,
                user_id: user.id,
            },
        });
        return { customer, created: true };
    }

    /**
     * Fill in contact details the shop's record is missing, and only those: a
     * shop owner's own correction to a name or number outranks whatever the
     * identity provider has on file, so nothing already there is overwritten.
     */
    private async backfillCustomerContact(
        tenantId: string,
        customer: any,
        identity: { email: string; phone: string | null; phoneVerified: boolean },
    ) {
        const patch: Record<string, unknown> = {};
        if (!customer.email && identity.email) patch.email = identity.email;
        // Only a verified number, and only when nothing in this shop holds it —
        // `[tenant_id, phone]` is unique, and a backfill must never be the thing
        // that fails a sign-in.
        if (!customer.phone && identity.phone && identity.phoneVerified) {
            const taken = await this.db.customer.findFirst({
                where: {
                    tenant_id: tenantId,
                    phone: { in: phoneSpellings(identity.phone) },
                    deleted_at: null,
                    id: { not: customer.id },
                },
                select: { id: true },
            });
            if (!taken) patch.phone = identity.phone;
        }
        if (!Object.keys(patch).length) return customer;

        return this.db.customer.update({ where: { id: customer.id }, data: patch });
    }

    /** One audit row per storefront sign-in, whichever button produced it. */
    private logCustomerAuth(
        action: string,
        ctx: { userId: string; tenantId: string; customerId: string; slug: string } & Record<string, unknown>,
    ) {
        const { userId, tenantId, customerId, ...payload } = ctx;
        this.audit.log(action, 'Customer', { userId, tenantId }, customerId, payload).catch(() => {});
    }

    private async resolvePriceListForUser(tenantId: string, userId?: string) {
        if (!userId) {
            return this.priceListsService.resolvePriceListForCustomer(tenantId, null);
        }

        const customer = await this.db.customer.findFirst({
            where: { user_id: userId, tenant_id: tenantId, deleted_at: null },
            select: { customer_group_id: true },
        });

        return this.priceListsService.resolvePriceListForCustomer(tenantId, customer?.customer_group_id);
    }

    /**
     * Whether this shop has opted into selling stock it does not have on hand.
     * The same InventorySettings flag `applyInventoryMovement` reads, so the
     * storefront and the counter agree on what the tenant chose.
     */
    private async allowsNegativeStock(tenantId: string) {
        const settings = await this.db.inventorySettings.findUnique({
            where: { tenant_id: tenantId },
            select: { allow_negative_stock: true },
        });

        return settings?.allow_negative_stock === true;
    }

    private async findEnabledTenant(slug: string) {
        const tenant = await this.db.tenant.findFirst({
            where: { storefront_slug: slug, storefront_enabled: true, deleted_at: null },
            select: {
                id: true,
                name: true,
                storefront_banner: true,
                storefront_hero_image: true,
                storefront_hero_headline: true,
                storefront_logo: true,
                storefront_logo_show_name: true,
                brand_primary_color: true,
                loyalty_points_enabled: true,
                loyalty_earn_rate: true,
                loyalty_redeem_rate: true,
                loyalty_min_redeem: true,
                blogSettings: { select: { enabled: true } },
            },
        });
        if (!tenant) throw new NotFoundException('Storefront not found or not available');
        return tenant;
    }

    /**
     * Storefront tokens are bound to the shop they were minted for. Legacy tokens
     * predating the `tid` claim carry no tenant, so they are let through and fall
     * back to the per-tenant customer lookup that already guarded these reads.
     */
    private assertTokenMatchesTenant(tenantId: string, tokenTenantId?: string | null) {
        if (tokenTenantId && tokenTenantId !== tenantId) {
            throw new UnauthorizedException('Sign in to this store to continue');
        }
    }

    /**
     * The profile the account page and checkout read. `last_delivery` is where
     * the previous order went — what checkout prefills, since the shop's own
     * `address` may be one staff typed and the shopper never saw.
     */
    private async toCustomerProfile(customer: any, userId: string, tenantId: string) {
        const lastOrder = await this.db.storefrontOrder.findFirst({
            where: { tenantId, customerUserId: userId, deliveryAddress: { not: null } },
            orderBy: { created_at: 'desc' },
            select: { deliveryAddress: true, deliveryArea: true },
        });

        return {
            id: customer.id,
            name: customer.name,
            email: customer.email,
            phone: customer.phone,
            address: customer.address ?? null,
            loyalty_points: customer.loyalty_points,
            total_spent: customer.total_spent,
            last_delivery: lastOrder
                ? { address: lastOrder.deliveryAddress, area: lastOrder.deliveryArea }
                : null,
        };
    }

    private issueCustomerAuthResponse(user: any, customer: any, tenantId: string) {
        const payload = {
            sub: user.id,
            email: user.email,
            // `stv`, not `tv` — storefront sessions revoke independently of the app's.
            stv: user.storefront_token_version ?? 0,
            scope: AUTH_SCOPE_STOREFRONT,
            tid: tenantId,
        };
        return {
            access_token: this.jwtService.sign(payload),
            customer: {
                id: customer.id,
                name: customer.name,
                email: customer.email,
                phone: customer.phone,
            },
        };
    }
}
