# Storefront shopper app — separate Flutter app for tenant customers

**Date:** 2026-12-09
**Status:** Draft pending review
**Asked as:** add a mobile feature so a storefront customer can order items;
then “offer storefront options for now”; then a **customer who wants to buy
(an online storefront order)**; then a **separate Flutter app**; then
**sign-in is required** before the shops list or shopping.

---

## Approaches

Three ways were on the table:

1. **Shop path inside the existing staff app** (`com.erp71.app`). Sign-in
   screen grows “Shop a store”, then opens `/store/<slug>` in a Custom Tab.
   Rejected: the staff app is for people who run a shop. Mixing shopper
   identity into workspace sessions collides with `scope: app` vs
   `scope: storefront`, and a customer with no workspace already lands on
   “Create your workspace at app.erp71.com”.
2. **Separate Flutter app, login then shop code / opt-in directory, native
   shop** (picked). Package `com.erp71.shop`. One customer app for every
   tenant that has a storefront. Login is required before the directory,
   entering a code, or browsing a shop. Orders are existing storefront
   orders. Catalog, cart, and COD checkout are native against the public
   storefront APIs. Wallet pay is a follow-on.
3. **Separate app that only wraps the website.** Login and shop picker in
   Flutter, then a Custom Tab to `/store/<slug>`. Rejected as the product:
   a store listing that opens Safari is a bookmark. Custom Tabs remain the
   way **wallet** redirects run, not the whole shop.

---

## Problem

Customers already order on the public web shop at `/store/<slug>`
(catalog, cart, checkout, COD or the shop’s gateways, account, order
history). That is a website. There is no customer app.

The Flutter app at `apps/mobile` is a staff tool (pulse, approvals,
alerts, cashiers, CRM, Ask ERP71). It signs in through `POST /auth/google`
and requires a `TenantUser`. A storefront shopper is a `User` plus that
shop’s `Customer`, with a storefront-scoped JWT that `JwtAuthGuard`
rejects. Signing in as a shopper on the staff app is a dead end.

Storefront login today is **shop-first**:
`POST /storefront/:slug/auth/google` (and password / phone) creates or
claims the `Customer` for **that** tenant and mints
`scope: storefront` plus `tid`. There is no “logged in as a shopper, no
shop yet” session, and no public directory of shops. A customer who
installs an app needs somewhere to pick a shop after they prove who they
are.

---

## Goals

1. A **separate** Flutter app, **ERP71 Shop**, package / bundle
   `com.erp71.shop`, in `apps/shop`. Staff app `apps/mobile` /
   `com.erp71.app` is unchanged.
2. **Sign-in required** before the shops list, entering a shop code, or
   browsing a catalog. No guest browse and no guest checkout **in this
   app**. The **website** at `/store/<slug>` stays guest-capable.
3. After login, the customer can:
   - open **My shops** (every enabled storefront they already have a
     `Customer` row at, listed or not);
   - **Enter a shop code** (the existing `storefront_slug`, also accepting
     a pasted `/store/<slug>` URL);
   - open **Discover** (tenants who opted into the public list).
4. Entering a shop finds or creates that tenant’s `Customer` (same claim
   rules as storefront Google today) and binds a storefront session to
   that shop. Catalog → cart → checkout places a **storefront order**
   (`StorefrontOrder`, statuses PENDING / CONFIRMED / SHIPPED / DELIVERED
   / CANCELLED). Staff see it under Storefront › Online Orders.
5. v1 checkout is **cash on delivery**. bKash / Nagad / SSL Wireless stay
   on the website; the app adds them later via a Custom Tab.

---

## Non-goals (v1)

- Guest browse or guest checkout in the app.
- Wallet / gateway payment inside the app (Custom Tab or otherwise).
- Native rebuild of storefront CMS pages, blog, or the public menu.
- White-label / per-tenant store listing (a CareForce-only app).
- Treating two showrooms of one tenant as two shops. CareForce and Life
  Tech share KH Trading’s one storefront. If the code should be `cf`, the
  slug is set to `cf` in Storefront settings.
- A second shop-code column. The code **is** `storefront_slug`.
- In-store `SalesOrder`. Delivered web orders still do not become a Sale
  or move stock until someone records the sale at the counter (existing
  rule).
- Push notifications, app lock, Ask ERP71, CRM, or anything from the
  staff app.
- Password login in the app (Google and phone only). Website password
  login stays.
- A public unauthenticated directory. Discover is behind shopper login.
- Listing every `storefront_enabled` tenant. Discover is **opt-in**,
  default off.
- Changing the website shopper flow.

Those stay later work.

---

## Who it is for

A person who wants to **buy** from a tenant storefront on their phone.

Typical: a KH Trading customer who already has a Google or mobile
identity, or will create one in this app, then types `kh` (or finds KH
in Discover if KH opts in).

Not for: shop owners, cashiers, CRM staff. They keep `com.erp71.app`.
The same `User` row may be both staff and shopper; the two apps mint
different scopes and do not share a session.

---

## Placement

| Surface | Detail |
|---|---|
| Product | New Flutter app `apps/shop`, stores listing “ERP71 Shop” |
| Sign-in | Google and phone (Firebase), same providers as the website storefront |
| Home | My shops, Enter code, Discover — only after a shopper session |
| Shop | Native catalog, product, cart, COD checkout, account, order history |
| Staff web | Storefront › Settings: slug shown as the **shop code**; new toggle **Show in the customer app** |
| Staff mobile | Unchanged |

No new nav node in the ERP web app except the settings toggle.

---

## Architecture

Two sessions on the phone, one `User`.

```
ERP71 Shop (com.erp71.shop)
        │
        ├─ POST /shopper/auth/google | /mobile | /2fa/verify
        │     → shopper JWT  { scope: shopper, stv, no tid }
        │
        ├─ GET  /shopper/me/shops          (My shops)
        ├─ GET  /shopper/directory         (Discover)
        └─ POST /shopper/shops/:slug/enter
              → storefront JWT { scope: storefront, stv, tid }
                    │
                    ├─ GET  /storefront/:slug
                    ├─ GET  /storefront/:slug/products/:productId
                    ├─ POST /storefront/:slug/orders          (COD)
                    ├─ GET  /storefront/:slug/customer/me
                    ├─ PATCH /storefront/:slug/customer/me
                    └─ GET  /storefront/:slug/customer/orders
```

The website’s `POST /storefront/:slug/auth/*` is unchanged. The app does
not call it for the first login; it would force a shop before identity.

```
Browser /store/kh          Staff app
   storefront JWT            app JWT
   (unchanged)               (unchanged)

ERP71 Shop
   shopper JWT  ──enter──►  storefront JWT for that slug
```

`JwtAuthGuard` already allowlists `scope: app` only, so a shopper token
cannot hit the ERP API. Add `ShopperGuard` (mirror of
`StorefrontCustomerGuard`) for `/shopper/*`. `StorefrontCustomerGuard`
stays storefront-only; a shopper token cannot read another shop’s
profile by putting a slug in the URL.

---

## Key decisions

1. **Separate app, not a mode in the staff app.** Package `com.erp71.shop`
   cannot change after the first store upload. Display name **ERP71 Shop**.

2. **Login wall in the app.** v1 requires a shopper session before Home.
   The website remains guest-capable; this is a client rule plus
   `/shopper/*` requiring `ShopperGuard`.

3. **New scope `shopper`.** Do not mint a storefront token with a missing
   `tid` (legacy storefront tokens already treat missing `tid` as “any
   shop”). Do not reuse `scope: app`. Payload:
   `{ sub, email, stv, scope: 'shopper' }`. Revocation uses the existing
   `User.storefront_token_version` (`stv`), so signing out of the shopper
   app invalidates website storefront sessions for that person too. That
   is the same “sign out of shopping” as `POST /storefront/:slug/auth/logout`.

    Shopper access JWTs are signed for **30 days** (`expiresIn: '30d'`).
    No refresh-token family and no `POST /shopper/auth/refresh`:
    `RefreshToken` is app-scoped, and `POST /auth/refresh` always mints
    `scope: app`. Reusing it would let a shopper refresh become a staff
    session. Website storefront login stays the module default (1 day).
    When the **storefront** token from enter expires or 401s and the
    shopper session is still good, the app calls enter again silently.

4. **Enter shop reuses `resolveCustomerForIdentity`.** Google/phone on
   `/shopper/auth/*` resolve or create the `User` only (same three-case
   identity as storefront Google / mobile: known provider id → same
   email/mobile → create). They do **not** create a `Customer`. Entering
   a slug claims or creates that tenant’s `Customer` with:
   - `emailVerified: true` when Google verified the address;
   - `phoneVerified: true` when Firebase verified `User.mobile`;
   - name from the `User` (or Google profile / typed name on phone
     signup).
   First visit to a new shop is allowed. Password-style “please sign up
   first” is a website-only rule.

5. **Shop code is `storefront_slug`.** Regex already enforced:
   `^[a-z0-9-]{1,50}$`. The app lowercases, trims, and if the input looks
   like a URL (`https://app.erp71.com/store/kh` or `/store/kh`) takes the
   last path segment. Disabled or missing storefront → 404 “Shop not
   found or not available” (same as `findEnabledTenant`).

6. **Discover is opt-in.** New boolean `Tenant.storefront_listed`,
   default `false`. Directory query:
   `storefront_enabled = true AND storefront_listed = true AND deleted_at
   is null AND storefront_slug is not null`. A shop can stay unlisted and
   still be entered by code, and still appear under My shops after the
   customer has a `Customer` row. Turning the storefront off removes it
   from Discover, My shops, and enter-by-code.

7. **Native catalog and COD checkout.** Cart is device-local, keyed by
   slug (same idea as the website’s client cart). `POST /storefront/:slug/orders`
   with `paymentMethod: CASH_ON_DELIVERY` (or omitted, which is COD
   today). Send the **storefront** token so `userId` attaches, loyalty
   can redeem, and the customer’s last delivery prefills. Do not wrap
   the shop in a WebView.

8. **One storefront per tenant.** `online_store_id` / `is_online` branch
   is unchanged. App UI never offers a showroom picker.

9. **Google and phone only in v1.** Reuse `GoogleTokenService` and
   `FirebaseTokenService`. New Android OAuth client and Firebase Android
   app for `com.erp71.shop` (and iOS equivalents). Server still verifies
   with the **web** client id first in `GOOGLE_CLIENT_ID`, same as the
   staff app. Phone’s `requires_signup` + email round-trip stays: a new
   Firebase number cannot create a `User` without an email.

10. **2FA.** If `User.totp_secret` is enabled, shopper Google/phone
    returns `{ requires_2fa, user_id }` and finishes at
    `POST /shopper/auth/2fa/verify`, same shape as storefront.

---

## Auth

Add `AUTH_SCOPE_SHOPPER = 'shopper'` next to the existing scopes in
`apps/backend/src/auth/token-scope.ts`. `resolveAuthScope` maps it.
`JwtStrategy.validate` treats `shopper` like `storefront` for `stv`
checks and sets `storefrontTenantId: null`.

| Endpoint | Guard | Notes |
|---|---|---|
| `POST /shopper/auth/google` | none + throttle | body `{ credential }` |
| `POST /shopper/auth/mobile` | none + throttle | body `{ idToken, email?, name? }` |
| `POST /shopper/auth/2fa/verify` | none + throttle | body `{ userId, code }` |
| `POST /shopper/auth/logout` | `ShopperGuard` | bump `storefront_token_version` |
| `GET  /shopper/me` | `ShopperGuard` | `{ user: { id, email, name } }` |
| `GET  /shopper/me/shops` | `ShopperGuard` | My shops |
| `GET  /shopper/directory` | `ShopperGuard` | Discover |
| `POST /shopper/shops/:slug/enter` | `ShopperGuard` | returns storefront auth response |

Google on an unknown account **creates** the `User` (storefront
behaviour, not staff-app “go to app.erp71.com”). No `TenantUser`. No
terms-of-workspace. The sign-in screen links `https://erp71.com/terms`
and `https://erp71.com/privacy` in copy (“By continuing you agree to…”).

Logout of the shopper session leaves a staff `app` session on the other
app alone (`token_version` untouched).

Entering a shop returns the existing `issueCustomerAuthResponse` shape
(`access_token` + `customer`). The Flutter app stores:

- shopper access token (required for Home);
- per-slug storefront access token + current slug (required inside a
  shop).

Switching shops calls enter again and replaces the current storefront
token. A 401 on a storefront call with “Sign in to this store” sends
the user back to Home (shopper session may still be valid).

---

## API shapes

Shop card used by My shops and Discover:

```
{
  slug: string,
  name: string,
  storefront_logo: string | null,
  storefront_hero_headline: string | null,
  brand_primary_color: string | null
}
```

No tenant UUID, no emails, no phones, no owner ids.

`GET /shopper/me/shops` — `Customer` rows for this `user_id` whose
tenant is enabled with a slug, ordered by `name`. Include shops that
are not listed.

`GET /shopper/directory?q=` — optional `q` filters `name` or `slug`
(contains, case-insensitive). Hard cap 100, ordered by `name`. Empty
list is a valid response (few tenants will opt in at first).

`POST /shopper/shops/:slug/enter` — `findEnabledTenant(slug)` then
`resolveCustomerForIdentity`. 404 if the storefront is off. 409 if a
verified phone/email would steal another account’s customer row (same
messages as storefront Google).

Existing public storefront GETs stay public (website guests). The app
sends the storefront Bearer after enter so price lists and loyalty
apply.

---

## Schema

`Tenant.storefront_listed Boolean @default(false)`. Additive. No
backfill: every shop starts unlisted. Production applies via
`prisma db push` in `db-prepare.sh` (DDL only, nullable/defaulted
column). A Prisma migration file is history.

`StorefrontSettingsDto` gains optional `storefront_listed?: boolean`.
`GET`/`PATCH /tenants/storefront-settings` read and write it. Listing
while the storefront is off is allowed to save; Discover still requires
both flags. No new `StorePermission`.

---

## Flutter app (`apps/shop`)

Follow `apps/mobile` where it is a thin API client: Flutter **3.47.5**,
Riverpod, go_router, `flutter_secure_storage`, `http`, Google sign-in,
Firebase (core + auth for phone + messaging later). Widget tests at
**360 × 780** against an in-memory fake backend, same idea as
`apps/mobile/test/support/fake_backend.dart`.

Screens (v1):

```
/sign-in          Google, phone, terms/privacy line
/two-factor       6-digit TOTP
/home             My shops, Enter code field, Discover list
/shop/:slug       catalog (families as one card with option picker)
/shop/:slug/p/:id product
/cart             current slug’s cart
/checkout         name/phone/address/area, COD, place order
/account          profile for current shop, order history, sign out
```

Sign-in is the only unauthenticated route. Splash restores the shopper
token via `GET /shopper/me`.

Money is `formatBDT` (৳), copied from `apps/mobile/lib/core/format`.
Accent is `blue-600` equivalent in Flutter (`Color(0xFF2563EB)`), same
as the staff app. A shop’s `brand_primary_color` tints that shop’s
header/logo chip only, not the app chrome.

CI: `.github/workflows/shop.yml` mirroring `mobile.yml` (format,
analyze, test, debug APK) on `apps/shop/**`. It does not gate VPS
deploy.

---

## Staff web settings

On Storefront › Settings, next to the slug:

- Label the slug field **Shop code** as well as the public URL
  (`/store/{slug}`).
- Switch **Show in the customer app**, helper: “Signed-in customers can
  find this shop in ERP71 Shop. Anyone with the code can still enter it.”
- Switch disabled (or saving listed ignored) when there is no slug.

i18n keys under `t.storefront.dashboard.settings` (en + bn at minimum,
same as that page today).

---

## Security

- `/shopper/auth/*` throttled like `/storefront/:slug/auth/*`.
- Directory and My shops never return other customers or staff.
- Shopper token cannot call `JwtAuthGuard` routes or
  `StorefrontCustomerGuard` routes.
- Enter-shop is the only way to obtain a `tid`-bound token from this
  app.
- `assertUserQuota` still counts `TenantUser` only; creating a shopper
  `User` does not consume a seat.
- New routes join `route-authorization.baseline.ts` as shopper-scoped
  (not the “open to every member” list).
- Android / iOS OAuth clients for `com.erp71.shop` are an ops step
  (same Google Cloud project as `erp71-709cf`). Document next to
  `docs/ops/google-sign-in-setup.md` and `docs/ops/mobile-sign-in-setup.md`.

---

## Tests (what the plan must pin)

Backend:

- Shopper Google: unknown account creates `User`, no `Customer`, no
  `TenantUser`; returns `scope: shopper` and no `tid`.
- Shopper Google: existing storefront user signs in; still no extra
  `Customer` until enter.
- Enter: first visit creates `Customer` on the online branch with a
  `WEB…` code; second visit returns the same row.
- Enter: disabled slug → 404; listed=false still enters.
- Directory omits unlisted and disabled; My shops includes unlisted
  enabled shops for this user and omits everyone else’s.
- Shopper token on `GET /auth/me` or any staff route → 401.
- Storefront token on `GET /shopper/directory` → 401.
- App token on `GET /shopper/directory` → 401.
- Logout bumps `stv`; both shopper and storefront tokens then 401.
- Settings PATCH `storefront_listed` round-trips; default false.

Flutter:

- Signed-out user cannot open `/home` or `/shop/kh`.
- After fake Google sign-in, Home shows My shops / Enter code / Discover.
- Enter `kh` (and a pasted store URL) opens that shop’s catalog from the
  fake API.
- Checkout COD posts `POST /storefront/kh/orders` with the storefront
  token and shows a confirmation with `storefrontOrderRef`.
- Discover empty state when the directory is `[]`.

---

## Phasing

v1 (this spec) is one shippable product: shopper auth, directory flag,
Flutter app with login wall, My shops / code / Discover, native catalog
and COD checkout, order history.

Follow-ons (out of v1, not blockers):

- Wallet pay via Custom Tabs (`POST /storefront/:slug/orders/:id/pay`).
- Push for order status.
- Bangla UI.
- Password login.
- Universal links from `/store/<slug>` into the app.
- White-label per tenant.
- Play Store / App Store listing. v1 is **tester distribution**, same
  path as the staff app (Firebase App Distribution / signed APK for a
  tester group). CI stays analyze + test + debug APK. The package id
  `com.erp71.shop` is still locked so a later store listing does not
  rename it. A public store listing is a separate ops task, not a v1
  gate.

---

## Left to the builder

- Exact Riverpod/go_router file split inside `apps/shop`, as long as
  screens and tests above exist.
- Whether `/shopper` is its own Nest module (`shopper/`) or methods on
  `StorefrontService` behind a new controller. Prefer a **ShopperModule**
  that calls into `StorefrontService` for identity and enter, so claim
  rules stay in one place.
- Discover search UX beyond `q` (debounce is fine).
- Cart persistence library (shared_preferences vs secure storage).
  Product ids and quantities are not secrets; preferences are enough.
- Empty-state illustration vs icon on Discover.

Settled here so a planner does not guess:

- **Catalog search** is client-side over `all_products`, same as the
  website shop. No new search endpoint.
- **Loyalty UI is out of v1.** Place order with no `pointsToRedeem`.
  Points still accrue on the `Customer` if the shop has loyalty on.
- **Sign out** lives on Account and in a Home overflow (same “Sign out”
  as the staff app). It calls `POST /shopper/auth/logout`.
- **Product GET** sends the storefront Bearer when the app has one, so
  the shareable product price matches the catalog’s price list.

---

## Anti-goals

A failure even if the app “works”:

- Shoppers appearing in the staff app, or staff Home opening from a
  shopper token.
- Every enabled storefront showing up in Discover without the owner
  opting in.
- Two codes for one shop (`cf` vs `kh`) stored as separate columns.
- Checkout creating a `SalesOrder` or moving stock.
- A raw WebView for the catalog that breaks the next time we add pay.
