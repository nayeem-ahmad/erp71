# Storefront Shopper App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship ERP71 Shop (`apps/shop`, `com.erp71.shop`): a signed-in customer picks a tenant storefront by code or opt-in directory and places a COD online order.

**Architecture:** New Nest `ShopperModule` (`/shopper/*`) mints `scope: shopper` JWTs with no `tid`. Entering a slug reuses `StorefrontService.resolveCustomerForIdentity` and returns the existing storefront token. The Flutter app is a thin client over those APIs plus `GET/POST /storefront/:slug`. Staff app is unchanged.

**Tech Stack:** NestJS, Prisma, Flutter 3.47.5, Riverpod, go_router, Google Sign-In, Firebase phone auth, Jest, flutter_test.

**Spec:** `docs/superpowers/specs/2026-12-09-storefront-shopper-app-design.md`

## Global Constraints

- Flutter **3.47.5**; package / bundle **`com.erp71.shop`**; display name **ERP71 Shop**; code in **`apps/shop`**.
- Staff app `apps/mobile` / `com.erp71.app` is unchanged.
- Shopper JWT: `{ sub, email, stv, scope: 'shopper' }`, **`expiresIn: '30d'`**, no refresh token.
- Storefront token from enter stays the existing `issueCustomerAuthResponse` (module default 1d, `scope: storefront`, `tid`).
- Shop code is `storefront_slug` (`^[a-z0-9-]{1,50}$`). No second code column.
- Discover: `storefront_enabled AND storefront_listed AND deleted_at is null AND storefront_slug is not null`. `storefront_listed` defaults **false**.
- v1 checkout: `paymentMethod: 'CASH_ON_DELIVERY'` (or omit). No `pointsToRedeem`. No WebView catalog.
- Money: `formatBDT` / `৳`. Accent `Color(0xFF2563EB)`. Brand color tints that shop’s header chip only.
- Widget tests at **360 × 780** against an in-memory fake backend.
- Website `/store/<slug>` guest checkout stays.
- Orders are `StorefrontOrder`, never `SalesOrder`.
- Google unknown account **creates** a `User` (no `TenantUser`, no `Customer` until enter).
- CI `.github/workflows/shop.yml` does not gate VPS deploy.
- Author commits as Nayeem Ahmad `<nayeem.ahmad@gmail.com>`. Work on a feature branch off `dev`.

## Review Focus

These get an explicit test in the task that owns the code:

1. A `scope: shopper` token on `GET /auth/me` is 401 (if `resolveAuthScope` forgot `shopper` it would map to `app` and open the ERP). Task 2.
2. Entering an **unlisted but enabled** slug succeeds; Discover omits it. Task 4.
3. Directory never includes another user’s shops or disabled storefronts. Task 4.
4. Pasted `https://app.erp71.com/store/kh` and `/store/kh` both enter slug `kh`. Task 8.
5. After a storefront 401, a live shopper session silently calls enter and retries once. Task 9.

---

## File map

| File | Responsibility |
|---|---|
| `packages/database/prisma/schema.prisma` | `Tenant.storefront_listed` |
| `apps/backend/src/auth/token-scope.ts` | `AUTH_SCOPE_SHOPPER`, `isShopperScope` |
| `apps/backend/src/auth/shopper.guard.ts` | Bearer must be `scope: shopper` |
| `apps/backend/src/auth/jwt.strategy.ts` | `stv` check for shopper; `storefrontTenantId: null` |
| `apps/backend/src/auth/jwt-auth.guard.ts` | Already allowlists `app`; shopper must not fall through |
| `apps/backend/src/auth/route-authorization.scan.ts` | `ShopperGuard` in `PURPOSE_GUARDS` |
| `apps/backend/src/auth/auth.module.ts` | Provide/export `ShopperGuard` |
| `apps/backend/src/storefront/storefront.service.ts` | Shopper auth + directory + enter methods |
| `apps/backend/src/shopper/shopper.controller.ts` | `/shopper/*` HTTP |
| `apps/backend/src/shopper/shopper.module.ts` | Imports `StorefrontModule` + `AuthModule` |
| `apps/backend/src/app.module.ts` | Import `ShopperModule` |
| `apps/backend/src/tenants/tenants.service.ts` + dto | `storefront_listed` read/write |
| `apps/frontend/src/app/(app)/storefront/settings/page.tsx` | Shop code label + listed switch |
| `apps/frontend/src/lib/localization/messages/*/storefront.ts` | Copy for all locales |
| `apps/shop/**` | Flutter customer app |
| `.github/workflows/shop.yml` | Analyze, test, debug APK |
| `docs/ops/google-sign-in-setup.md` | `com.erp71.shop` Android/iOS clients |
| `docs/ops/mobile-sign-in-setup.md` | Firebase Android/iOS app for the shopper package |

---

### Task 1: `storefront_listed` schema and settings API

**Files:**
- Modify: `packages/database/prisma/schema.prisma` (`Tenant`, after `storefront_enabled`)
- Create: `packages/database/prisma/migrations/<timestamp>_tenant_storefront_listed/migration.sql` (history only; production uses `db push`)
- Modify: `apps/backend/src/storefront/storefront.dto.ts` (`StorefrontSettingsDto`)
- Modify: `apps/backend/src/tenants/tenants.service.ts` (`getStorefrontSettings`, `updateStorefrontSettings` select + data)
- Test: `apps/backend/src/tenants/tenants.service.spec.ts`

**Interfaces:**
- Produces: `Tenant.storefront_listed: boolean` default `false`. DTO field `storefront_listed?: boolean`. GET/PATCH `/tenants/storefront-settings` include it. Listing while disabled is allowed to save.

- [ ] **Step 1: Write the failing tests**

In `tenants.service.spec.ts`, add:

```
it('round-trips storefront_listed on PATCH')
  updateStorefrontSettings('tenant-1', { storefront_listed: true })
  expect(db.tenant.update).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ storefront_listed: true }),
  }))

it('does not require premiumStorefront to set storefront_listed')
  updateStorefrontSettings('tenant-1', { storefront_listed: true })
  expect(planEntitlements.assertEntitlement).not.toHaveBeenCalled()
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/backend && npx jest src/tenants/tenants.service.spec.ts -t storefront_listed`
Expected: FAIL (property not on DTO / not written)

- [ ] **Step 3: Schema + DTO + service**

On `Tenant`, after `storefront_enabled`:

```
storefront_listed Boolean @default(false)
```

Migration SQL: `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "storefront_listed" BOOLEAN NOT NULL DEFAULT false;`

Add `@IsOptional() storefront_listed?: boolean` on `StorefrontSettingsDto`. Pass through in `updateStorefrontSettings` `data` and both `select` objects.

- [ ] **Step 4: Generate client and re-run tests**

Run: `npx prisma generate --schema packages/database/prisma/schema.prisma && cd apps/backend && npx jest src/tenants/tenants.service.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/database/prisma/schema.prisma packages/database/prisma/migrations apps/backend/src/storefront/storefront.dto.ts apps/backend/src/tenants/tenants.service.ts apps/backend/src/tenants/tenants.service.spec.ts
git commit -m "feat(storefront): opt-in customer-app directory flag"
```

---

### Task 2: `shopper` scope and `ShopperGuard`

**Files:**
- Modify: `apps/backend/src/auth/token-scope.ts`
- Create: `apps/backend/src/auth/shopper.guard.ts`
- Create: `apps/backend/src/auth/shopper.guard.spec.ts`
- Modify: `apps/backend/src/auth/jwt.strategy.ts`
- Modify: `apps/backend/src/auth/jwt.strategy.spec.ts`
- Modify: `apps/backend/src/auth/jwt-auth.guard.spec.ts`
- Modify: `apps/backend/src/auth/route-authorization.scan.ts` (`PURPOSE_GUARDS`)
- Modify: `apps/backend/src/auth/auth.module.ts` (provide + export `ShopperGuard`)

**Interfaces:**
- Produces: `AUTH_SCOPE_SHOPPER = 'shopper'`, `isShopperScope(scope)`, `ShopperGuard.handleRequest` (401 `'Sign in to continue'` unless `isShopperScope`). `JwtStrategy.validate` for `scope === AUTH_SCOPE_SHOPPER` checks `stv` vs `storefront_token_version` and returns `storefrontTenantId: null`.

- [ ] **Step 1: Write the failing tests**

`token-scope.ts` — `resolveAuthScope('shopper') === 'shopper'`; unknown still `'app'`.

`shopper.guard.spec.ts` — accept `{ scope: 'shopper' }`; reject `app`, `storefront`, missing scope, null user. Message `'Sign in to continue'`.

`jwt.strategy.spec.ts` describe `'shopper tokens'`:
- matching `stv` → `{ scope: 'shopper', storefrontTenantId: null }`
- stale `stv` → `'Session invalidated'`
- `token_version` bump does not invalidate shopper (same as storefront)

`jwt-auth.guard.spec.ts`:
```
it('rejects a shopper token')
  handleRequest(null, { userId: 'user-1', scope: 'shopper' }, ...)
  throws 'This session is not valid for the application API'
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/backend && npx jest src/auth/token-scope.ts src/auth/shopper.guard.spec.ts src/auth/jwt.strategy.spec.ts src/auth/jwt-auth.guard.spec.ts`
Expected: FAIL (shopper unknown / guard missing)

- [ ] **Step 3: Implement scope, strategy, guard**

Add `AUTH_SCOPE_SHOPPER` to the union and `resolveAuthScope`. Add `isShopperScope`.

`JwtStrategy.validate`: `else if (scope === AUTH_SCOPE_SHOPPER)` uses the same `stv` branch as storefront (or combine `storefront || shopper`). `storefrontTenantId` only when `scope === AUTH_SCOPE_STOREFRONT`.

`ShopperGuard` copies `StorefrontCustomerGuard` with `isShopperScope` and message `'Sign in to continue'`.

Add `'ShopperGuard'` to `PURPOSE_GUARDS` so `/shopper/*` is not `OPEN_ROUTES`.

- [ ] **Step 4: Re-run tests**

Run: `cd apps/backend && npx jest src/auth/jwt.strategy.spec.ts src/auth/jwt-auth.guard.spec.ts src/auth/shopper.guard.spec.ts src/auth/route-authorization.spec.ts`
Expected: PASS (`route-authorization` still empty unlisted)

- [ ] **Step 5: Commit**

```bash
git add apps/backend/src/auth
git commit -m "feat(auth): shopper JWT scope and ShopperGuard"
```

---

### Task 3: Shopper auth (`/shopper/auth/*` and `/shopper/me`)

**Files:**
- Modify: `apps/backend/src/storefront/storefront.service.ts` (new public methods; keep claim helpers in this file)
- Create: `apps/backend/src/shopper/shopper.controller.ts`
- Create: `apps/backend/src/shopper/shopper.module.ts`
- Modify: `apps/backend/src/app.module.ts` (import `ShopperModule`)
- Test: `apps/backend/src/storefront/storefront.service.spec.ts` (new describe `'shopper auth'`)
- Reuse DTOs: `CustomerGoogleSignInDto` (credential only), `CustomerMobileSignInDto`, `CustomerTwoFactorLoginDto`

**Interfaces:**
- Consumes: Task 2 `AUTH_SCOPE_SHOPPER`, `ShopperGuard`; existing `resolveUserForGoogle`, `resolveUserForVerifiedMobile`, `customerLogout`
- Produces on `StorefrontService`:

```
issueShopperAuthResponse(user): { access_token: string, user: { id, email, name } }
shopperGoogleSignIn(dto: CustomerGoogleSignInDto)
shopperMobileSignIn(dto: CustomerMobileSignInDto)
completeShopperTwoFactorLogin(userId: string, code: string)
getShopperMe(userId: string): { user: { id, email, name } }
```

`issueShopperAuthResponse` signs `{ sub: user.id, email: user.email, stv: user.storefront_token_version ?? 0, scope: AUTH_SCOPE_SHOPPER }` with `{ expiresIn: '30d' }`. No `tid`. No `Customer` row.

Google/mobile: resolve `User` only. If TOTP enabled, `{ requires_2fa: true, user_id }`. Else `issueShopperAuthResponse`. Mobile may return `{ requires_signup: true, mobile }` unchanged.

Logout: call existing `customerLogout(userId)` (bumps `stv`, `invalidateUser`).

Controller (`@Controller('shopper')`), throttle same as storefront counterparts (google/mobile 10/min, 2fa 20/min):

| Verb | Path | Guard |
|---|---|---|
| POST | `/auth/google` | none |
| POST | `/auth/mobile` | none |
| POST | `/auth/2fa/verify` | none |
| POST | `/auth/logout` | `ShopperGuard` |
| GET | `/me` | `ShopperGuard` |

- [ ] **Step 1: Write the failing tests**

In `storefront.service.spec.ts` describe `'shopper auth'`:

```
it('google unknown account creates User, no Customer, no TenantUser, shopper token without tid')
  decode jwt: scope === 'shopper', no tid
  expect(db.customer.create).not.toHaveBeenCalled()
  expect(db.tenantUser.create).not.toHaveBeenCalled()

it('google existing storefront user signs in and does not create another Customer')

it('google TOTP user returns { requires_2fa, user_id }')

it('mobile unknown number without email returns requires_signup')

it('logout increments storefront_token_version and invalidateUser')
```

- [ ] **Step 2: Run to verify fail**

Run: `cd apps/backend && npx jest src/storefront/storefront.service.spec.ts -t "shopper auth"`
Expected: FAIL (`shopperGoogleSignIn` undefined)

- [ ] **Step 3: Implement methods + controller + module**

Keep `resolveUserForGoogle` / `resolveUserForVerifiedMobile` in `StorefrontService`. New methods above do not call `resolveCustomerForIdentity`.

`ShopperModule` imports `StorefrontModule` (already exports `StorefrontService`) and `AuthModule`. Register in `app.module.ts` next to `StorefrontModule`.

- [ ] **Step 4: Re-run tests**

Run: `cd apps/backend && npx jest src/storefront/storefront.service.spec.ts src/auth/route-authorization.spec.ts`
Expected: PASS. Auth routes are `public` (no identity guard). Logout/me are `purpose-guard`.

- [ ] **Step 5: Commit**

```bash
git add apps/backend/src/storefront apps/backend/src/shopper apps/backend/src/app.module.ts
git commit -m "feat(shopper): Google and phone login without a shop"
```

---

### Task 4: My shops, Discover, enter shop

**Files:**
- Modify: `apps/backend/src/storefront/storefront.service.ts`
- Modify: `apps/backend/src/shopper/shopper.controller.ts`
- Test: `apps/backend/src/storefront/storefront.service.spec.ts` describe `'shopper shops'`

**Interfaces:**
- Shop card:

```
{ slug: string, name: string, storefront_logo: string | null, storefront_hero_headline: string | null, brand_primary_color: string | null }
```

- Produces:

```
listMyShops(userId: string): Promise<ShopCard[]>
listDirectory(q?: string): Promise<ShopCard[]>
enterShop(slug: string, userId: string): Promise<ReturnType<issueCustomerAuthResponse>>
```

`listMyShops`: `Customer` where `user_id`, `deleted_at` null, tenant `storefront_enabled`, `deleted_at` null, `storefront_slug` not null; order by tenant `name`. Include unlisted.

`listDirectory`: tenant where enabled, listed, not deleted, slug not null; optional `q` → `OR` on `name`/`storefront_slug` `{ contains: q, mode: 'insensitive' }`; `take: 100`; order by `name`.

`enterShop`: `findEnabledTenant(slug)` (404 if off). Load `User`. `resolveCustomerForIdentity(tenant.id, user, { name: user.name, email: user.email, emailVerified: Boolean(user.google_id) || Boolean(user.email_verified_at), phone: user.mobile, phoneVerified: Boolean(user.mobile) })`. Then `issueCustomerAuthResponse` (storefront token + `customer`). 409 messages unchanged from that helper.

Controller:

| Verb | Path | Guard |
|---|---|---|
| GET | `/me/shops` | `ShopperGuard` |
| GET | `/directory?q=` | `ShopperGuard` |
| POST | `/shops/:slug/enter` | `ShopperGuard` |

- [ ] **Step 1: Write the failing tests**

```
it('enter first visit creates Customer on online branch with WEB code; second visit same row')

it('enter disabled slug throws NotFoundException Shop not found or not available')

it('enter listed=false still succeeds when enabled')

it('directory omits unlisted and disabled')

it('my shops includes unlisted enabled shops for this user only')
```

Add a guard integration-style unit on the controller or service caller:

```
it('directory with a storefront token is rejected by ShopperGuard')
  // shopper.guard.spec already rejects storefront; add:
it('rejects a storefront-scoped token') in shopper.guard.spec.ts
```

(App token already rejected in Task 2.)

- [ ] **Step 2: Run to verify fail**

Run: `cd apps/backend && npx jest src/storefront/storefront.service.spec.ts -t "shopper shops"`
Expected: FAIL

- [ ] **Step 3: Implement list/enter + routes**

Do not return tenant ids, emails, or phones on shop cards.

- [ ] **Step 4: Re-run**

Run: `cd apps/backend && npx jest src/storefront/storefront.service.spec.ts src/auth/shopper.guard.spec.ts src/auth/route-authorization.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/backend/src/storefront apps/backend/src/shopper apps/backend/src/auth/shopper.guard.spec.ts
git commit -m "feat(shopper): my shops, directory, and enter-shop"
```

---

### Task 5: Storefront settings UI — shop code and listed toggle

**Files:**
- Modify: `apps/frontend/src/app/(app)/storefront/settings/page.tsx`
- Modify: `apps/frontend/src/app/(app)/storefront/settings/page.test.tsx`
- Modify: all `apps/frontend/src/lib/localization/messages/{en,bn,ar,de,es,fr,hi,ms,ur}/storefront.ts` (`dashboard.settings`)

**Interfaces:**
- Consumes: Task 1 `storefront_listed` on GET/PATCH
- Copy (en):
  - `settings.slug.label` = `'Shop code'`
  - `settings.listed.title` = `'Show in the customer app'`
  - `settings.listed.hint` = `'Signed-in customers can find this shop in ERP71 Shop. Anyone with the code can still enter it.'`
  - `settings.listed.toggleAria` = `'Show in the customer app'`
- Other locales: same keys, translated (bn required to be real Bengali; remaining locales may match en if a translator is not in this task, but the keys **must exist** so the messages type still assigns).

- [ ] **Step 1: Write the failing tests** in `page.test.tsx`

```
it('labels the slug field Shop code')

it('renders Show in the customer app switch from storefront_listed')

it('PATCHes storefront_listed with the slug')
  toggle listed, submit, expect fetchWithAuth PATCH body to contain storefront_listed: true

it('disables the listed switch when the slug is empty')
```

Include `storefront_listed: false` on `mockSettings`.

- [ ] **Step 2: Run to verify fail**

Run: `cd apps/frontend && npx jest src/app/\(app\)/storefront/settings/page.test.tsx`
Expected: FAIL

- [ ] **Step 3: Wire state, Switch, i18n, PATCH body**

Disable listed `Switch` when `slug.trim()` is empty. Public URL block stays. No new permission.

- [ ] **Step 4: Lint the page**

Run: `cd apps/frontend && npx jest src/app/\(app\)/storefront/settings/page.test.tsx && npx next lint --quiet --file src/app/\(app\)/storefront/settings/page.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/frontend/src/app/\(app\)/storefront/settings apps/frontend/src/lib/localization/messages
git commit -m "feat(storefront): shop code label and customer-app listing toggle"
```

---

### Task 6: Flutter app scaffold and CI

**Files:**
- Create: `apps/shop/` Flutter project (`erp71_shop`), Android `applicationId` / iOS bundle `com.erp71.shop`, label **ERP71 Shop**
- Create: `apps/shop/lib/ui/theme.dart` — copy `AppColors` / `AppRadius` / `kTouchTarget` from `apps/mobile/lib/ui/theme.dart` (`primary = Color(0xFF2563EB)`)
- Create: `apps/shop/lib/core/format/format.dart` — copy `formatBDT` from `apps/mobile/lib/core/format/format.dart`
- Create: `.github/workflows/shop.yml` — copy `mobile.yml` with `working-directory: apps/shop`, paths `apps/shop/**` and the workflow file, concurrency `shop-${{ github.ref }}`
- Create: `apps/shop/README.md` — how to run (`flutter run`), points at staff README for Flutter version; testers via Firebase App Distribution later
- Modify: `docs/ops/google-sign-in-setup.md` — Android client package `com.erp71.shop`, iOS bundle `com.erp71.shop`, same web client as `serverClientId`
- Modify: `docs/ops/mobile-sign-in-setup.md` — Firebase Android/iOS app for `com.erp71.shop`

**Interfaces:**
- Produces: `flutter test` and `flutter analyze` green on a smoke widget test that pumps a `MaterialApp` titled `ERP71 Shop`.

- [ ] **Step 1: Write the failing smoke test**

`apps/shop/test/app/smoke_test.tsx` is wrong — use `apps/shop/test/app/smoke_test.dart`:

```
testWidgets('app title is ERP71 Shop', (tester) async {
  await tester.pumpWidget(const ShopApp());
  expect(find.text('ERP71 Shop'), findsWidgets);
});
```

- [ ] **Step 2: Run to verify fail**

Run: `cd apps/shop && flutter test test/app/smoke_test.dart`
Expected: FAIL (package missing) until scaffold exists; create the project then this test should fail on missing `ShopApp` if you write the test first.

Create the project with:

```
flutter create --org com.erp71 --project-name erp71_shop --platforms=android,ios apps/shop
```

then set `applicationId` / bundle to `com.erp71.shop` (create uses `com.erp71.erp71_shop` — fix gradle + iOS).

- [ ] **Step 3: Theme, formatBDT, CI workflow, ops docs, `ShopApp`**

Dependencies (same majors as staff): `flutter_riverpod`, `go_router`, `flutter_secure_storage`, `http`, `google_sign_in`, `firebase_core`, `firebase_auth`, `intl`.

Do not copy CRM/approvals/Ask code.

- [ ] **Step 4: Analyze and test**

Run: `cd apps/shop && dart format --output=none --set-exit-if-changed lib test && flutter analyze && flutter test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/shop .github/workflows/shop.yml docs/ops/google-sign-in-setup.md docs/ops/mobile-sign-in-setup.md
git commit -m "feat(shop): scaffold ERP71 Shop Flutter app and CI"
```

---

### Task 7: Flutter shopper auth and login wall

**Files:**
- Create: `apps/shop/lib/core/api/api_client.dart` — JSON `{data}` unwrap like staff; **no** `/auth/refresh`; Authorization header from shopper token by default
- Create: `apps/shop/lib/core/auth/token_store.dart` — secure storage keys `shopper_access`, `storefront_access`, `storefront_slug`
- Create: `apps/shop/lib/core/auth/auth_repository.dart` — `signInWithGoogle`, `signInWithMobile`, `verify2fa`, `me`, `logout`
- Create: `apps/shop/lib/core/auth/auth_controller.dart` — states: restoring / signedOut / needs2fa / signedIn
- Create: `apps/shop/lib/features/auth/sign_in_screen.dart` — Google, phone, copy `By continuing you agree to` linking `https://erp71.com/terms` and `https://erp71.com/privacy`
- Create: `apps/shop/lib/features/auth/two_factor_screen.dart`
- Create: `apps/shop/lib/app/router.dart` — signed-out may only be `/sign-in` (and `/two-factor`); everything else → `/sign-in`
- Test: `apps/shop/test/app/auth_flow_test.dart` + `apps/shop/test/support/fake_backend.dart`

**Interfaces:**
- Consumes: Task 3 endpoints. `GET /auth/google/config` and `GET /auth/firebase/config` stay public (same as website).
- `POST /shopper/auth/google` body `{ credential }`.
- Produces: `AuthSignedIn` holds shopper token; no workspace list.

- [ ] **Step 1: Write the failing tests**

```
testWidgets('signed out cannot open /home or /shop/kh', ...)
  pump at /home and /shop/kh → find Sign in (Google)

testWidgets('fake Google sign-in lands on Home', ...)
  fake POST /shopper/auth/google → access_token
  fake GET /shopper/me → user
  expect My shops (Home exists from Task 8; until then expect a placeholder Home with that label — add a stub Home titled My shops so this test can pass before Task 8 fills it in)
```

Stub Home in this task: `Scaffold` with AppBar `My shops` so Task 7 is independently testable.

- [ ] **Step 2: Run to verify fail**

Run: `cd apps/shop && flutter test test/app/auth_flow_test.dart`
Expected: FAIL

- [ ] **Step 3: Implement client, store, controller, screens, router**

Splash calls `GET /shopper/me` with stored shopper token; 401 → signed out.

- [ ] **Step 4: Re-run**

Run: `cd apps/shop && flutter test test/app/auth_flow_test.dart`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/shop
git commit -m "feat(shop): shopper Google and phone sign-in with login wall"
```

---

### Task 8: Flutter Home — My shops, enter code, Discover

**Files:**
- Create: `apps/shop/lib/core/shop_code.dart` — `String parseShopCode(String input)`
- Test: `apps/shop/test/core/shop_code_test.dart`
- Create: `apps/shop/lib/features/home/home_screen.dart`
- Create: `apps/shop/lib/features/home/shopper_repository.dart` — `myShops()`, `directory({q})`, `enter(slug)`
- Modify: router — `/home` after sign-in; overflow **Sign out** → `POST /shopper/auth/logout`
- Test: `apps/shop/test/app/home_flow_test.dart`

**Interfaces:**
- `parseShopCode`: trim, lowercase; if contains `/store/`, take the segment after it (strip query/hash/trailing slash); else the whole string.
- `enter` stores storefront `access_token` + slug, then `go('/shop/$slug')`.
- Discover empty: directory `[]` shows an empty state (icon + “No shops to discover yet”).

- [ ] **Step 1: Write the failing tests**

`shop_code_test.dart`:

```
expect(parseShopCode('KH'), 'kh');
expect(parseShopCode('  kh  '), 'kh');
expect(parseShopCode('https://app.erp71.com/store/kh'), 'kh');
expect(parseShopCode('https://app.erp71.com/store/kh/'), 'kh');
expect(parseShopCode('/store/kh'), 'kh');
```

`home_flow_test.dart`:

```
testWidgets('Home shows My shops, Enter code, Discover after sign-in')

testWidgets('Discover empty state when directory is []')

testWidgets('entering kh and a pasted store URL opens /shop/kh')
  fake POST /shopper/shops/kh/enter → storefront access_token
```

- [ ] **Step 2: Run to verify fail**

Run: `cd apps/shop && flutter test test/core/shop_code_test.dart test/app/home_flow_test.dart`
Expected: FAIL

- [ ] **Step 3: Implement parseShopCode, Home, repository, sign out on overflow**

Enter field submits on the parsed code. 404 shows the API message.

- [ ] **Step 4: Re-run**

Run: `cd apps/shop && flutter test test/core/shop_code_test.dart test/app/home_flow_test.dart test/app/auth_flow_test.dart`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/shop
git commit -m "feat(shop): home with my shops, shop code, and directory"
```

---

### Task 9: Native catalog, cart, COD checkout, account

**Files:**
- Create: `apps/shop/lib/features/shop/shop_repository.dart` — `GET /storefront/:slug` (Bearer = storefront token), `GET /storefront/:slug/products/:id`, `POST /storefront/:slug/orders`, `GET/PATCH /storefront/:slug/customer/me`, `GET /storefront/:slug/customer/orders`
- Create: `apps/shop/lib/features/shop/cart_store.dart` — `shared_preferences`, keyed by slug, `{ productId, quantity }[]`
- Create: screens: catalog `/shop/:slug`, product `/shop/:slug/p/:id`, cart `/cart`, checkout `/checkout`, account `/account`
- Create: `apps/shop/lib/core/api/storefront_session.dart` — on storefront 401, if shopper token exists, `POST /shopper/shops/:slug/enter` once and retry; if shopper also 401, sign out
- Test: `apps/shop/test/app/checkout_flow_test.dart`

**Interfaces:**
- Catalog: `all_products` from `GET /storefront/:slug`; client-side name filter; family cards use the payload’s variant list (same fold the website already returns).
- Product GET sends the storefront Bearer.
- Checkout posts:

```
{
  customerName, customerEmail, customerPhone, deliveryAddress, deliveryArea,
  items: [{ productId, quantity }],
  paymentMethod: 'CASH_ON_DELIVERY'
}
```

No `pointsToRedeem`. Prefill name/email/phone/last_delivery from `GET .../customer/me`.

- Confirmation text includes `storefrontOrderRef(order.id)` — last 8 chars, upper-case. Implement `storefrontOrderRef` in Dart (`apps/shop/lib/core/format/order_ref.dart`) to match `packages/shared-types/storefront-orders.ts`.
- Account: profile fields, order history, Sign out (`POST /shopper/auth/logout`).
- Brand `brand_primary_color` on the shop AppBar chip only.

- [ ] **Step 1: Write the failing tests**

`order_ref` unit: `storefrontOrderRef('clx1abc2def3ghi4jk5lmno6p') == 'K5LMNO6P'`.

`checkout_flow_test.dart`:

```
testWidgets('COD checkout posts storefront orders with the storefront token and shows the ref')
  sign in, enter kh, add a product, checkout
  expect last POST /storefront/kh/orders Authorization is the storefront token (not shopper)
  expect body paymentMethod == 'CASH_ON_DELIVERY'
  expect find.text('K5LMNO6P')  // from fake order id

testWidgets('storefront 401 with live shopper session retries enter then the GET')
  first GET /storefront/kh → 401
  expect POST /shopper/shops/kh/enter
  second GET /storefront/kh succeeds
```

- [ ] **Step 2: Run to verify fail**

Run: `cd apps/shop && flutter test test/app/checkout_flow_test.dart`
Expected: FAIL

- [ ] **Step 3: Implement catalog, cart, checkout, account, silent re-enter**

No WebView. No gateway buttons.

- [ ] **Step 4: Full shop test + analyze**

Run: `cd apps/shop && flutter test && flutter analyze`
Expected: PASS

- [ ] **Step 5: TODO.md + commit**

Add under an appropriate open section in `TODO.md`:

```
- [ ] **ERP71 Shop (customer app)** — spec `docs/superpowers/specs/2026-12-09-storefront-shopper-app-design.md`. Remaining after v1: wallets via Custom Tab, push, Bangla, password, store listing.
```

And a COMPLETED line for the v1 ship when this task lands, dated the commit day.

```bash
git add apps/shop TODO.md
git commit -m "feat(shop): catalog, cart, and COD checkout"
```

---

## Self-review

**Spec coverage**
- Separate app, login wall, My shops / code / Discover → Tasks 6–8
- `shopper` scope, 30d JWT, no refresh → Tasks 2–3
- Enter creates/claims `Customer`, storefront token → Task 4
- COD only, no loyalty UI, no WebView → Task 9
- `storefront_listed` default off, settings toggle, shop code label → Tasks 1, 5
- Website guest flow untouched → no task changes `/storefront/:slug/auth` or public GETs
- Ops OAuth/Firebase clients → Task 6 docs
- Staff app unchanged → no `apps/mobile` edits
- CI shop.yml → Task 6
- Anti-goals (shopper on ERP, listed without opt-in, SalesOrder) → Tasks 2, 4, 9

**Review Focus pinned**
1. Shopper on `/auth/me` → Task 2 `jwt-auth.guard.spec.ts`
2. Unlisted enter vs Discover → Task 4
3. Directory isolation → Task 4
4. Pasted URL → Task 8 `parseShopCode`
5. Silent re-enter → Task 9 checkout test
