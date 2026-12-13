# Service Operations v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship White Goods home-service on ERP71: complaint → work order → spare issue → gated photos → credit-then-collect bill → close, with a technician Jobs tab on the staff Flutter app.

**Architecture:** New tenant `service` business app (Manufacturing pattern): `premiumService` entitlement, `service` platform switch, Nest module `apps/backend/src/service/`, Prisma aggregates that reuse Customer / Product / Warehouse / Employee / Account. One Prisma transaction per stock or money change. Staff Flutter Jobs is a first-class shell tab.

**Tech Stack:** NestJS, Next.js 15, Prisma/PostgreSQL, Flutter (staff `apps/mobile`), Jest, flutter_test.

**Spec:** `docs/superpowers/specs/2026-12-14-service-operations-v1-design.md`

## Global Constraints

- Author commits as Nayeem Ahmad `<nayeem.ahmad@gmail.com>`. No Co-Authored-By. Feature branch off `origin/dev`. PRs target `dev`.
- Entitlement `premiumService` default **false**. Platform switch `service` / setting key `service_enabled` default **false**.
- Controllers: `@RequiresFeature('premiumService')` + `@RequiresPlatformFeature('service')` + store permission. Prefix `/service`.
- Nav ids opaque: `service`, `service.overview`, `service.complaints`, `service.jobs`, `service.objects`, `service.bills`, `service.setup`. Layout `sortOrder` 11 after Projects; Manufacturing 12, HR 13.
- `NUMBERING_DOC_GROUPS` gains `SERVICE`. Types: `SERVICE_COMPLAINT` CMP, `SERVICE_WORK_ORDER` WO, `CUSTOMER_OBJECT` CO, `SERVICE_BILL` SB.
- Confirm posts only `service_invoice` / `payment_mode=credit`. Collect posts existing `customer_payment`. CCT type is `SERVICE_INVOICE` (not `CREDIT_SALE`). Confirm at `total` 0 posts nothing.
- VOID reuses the bill row, `voidAutoPostedVoucher`, reverses due. COLLECTED bills are not voidable in v1. COLLECTED only when `paid` covers `total`.
- `SERVICE_ISSUE` QUANTITY_ONLY. `SERVICE_ISSUE_RETURN` REVALUE at snapshotted `unit_cost`.
- `warranty_mode` is server-computed. Spare-before-diagnose → `DIAGNOSIS_REQUIRED`. Diagnose-after-spare → `SPARE_ALREADY_ISSUED`.
- `product_serial_id` resolves `(tenant_id, product_id, serial_number)`.
- Pages: `PageShell` + `PageHeader`. Lists: `DataTable`. Modals: `ModalShell`. Money: `formatBDT()`. Accent `blue-600`.
- i18n keys in all nine locales (`en bn ar de es fr hi ms ur`); `catalog.test.ts` must stay green.
- Do not run backend and frontend Jest in parallel. From `apps/backend`: `npx jest --config ./jest.config.js <path> --no-coverage`. From `apps/frontend`: `npx jest --passWithNoTests --forceExit --testPathPatterns='…'`.
- Production schema is `prisma db push`; still add a dated migration SQL for history.
- After schema / shared-types edits: `npx prisma generate --schema packages/database/prisma/schema.prisma` and `npm run build --workspace packages/shared-types` (from the worktree; do not pollute primary `dist/` if `node_modules` is a symlink — generate in-place is required for tests).
- Flutter **Jobs** uses existing `image_picker` camera-only; add `geolocator` as a new dep. `MobileAccess.jobs` keeps technician-only logins off `/no-crm`.

## Review Focus

These get an explicit test in the task that owns the code:

1. Second complaint on an in-flight object returns `409 OBJECT_HAS_OPEN_JOB`. Task 2.
2. Confirm at `total` 0 skips due, CCT, and `autoPostFromRules`. Task 5.
3. VOID of a CONFIRMED bill voids the voucher and reverses due; VOID of COLLECTED is refused. Task 5.
4. Spare return REVALUEs the pool at the issued line's `unit_cost`. Task 4.
5. Technician-only member with `jobs` true is not redirected to `/no-crm`. Task 8.

---

## File map

| File | Responsibility |
|---|---|
| `packages/database/prisma/schema.prisma` | `Store.service_kind`, `Warehouse.location_kind` + `employee_id`, CustomerObject / Service* models |
| `packages/database/prisma/migrations/<ts>_service_operations_v1/migration.sql` | History only (incl. partial unique on active bill) |
| `packages/database/prisma/bootstrap-accounting.ts` | Account `410102` Service Revenue + credit `service_invoice` rule |
| `packages/database/prisma/sync-role-permissions.ts` | `PERMISSION_BACKFILL_GROUPS` `service` |
| `packages/database/prisma/sync-nav-layout.ts` usage in `db-prepare.sh` | `sync:nav-service` nodes |
| `packages/shared-types/index.ts` | Permissions, labels, groups, role templates, `PlatformFeatures.service` |
| `packages/shared-types/apps.ts` | `APP_REGISTRY.service` |
| `packages/shared-types/navigation.ts` | Registry, layout 11, `NAV_PERMISSIONS` |
| `packages/shared-types/document-numbering.ts` | `SERVICE` group + four types |
| `packages/shared-types/subscription-plans.ts` | `premiumService` |
| `apps/backend/src/auth/permission-sets.ts` | `SERVICE_READ` / `SERVICE_WRITE` / `SERVICE_ADMIN` / `SERVICE_ANY` |
| `apps/backend/src/accounting/posting.utils.ts` | `PostingEventType` `service_invoice` |
| `apps/backend/src/accounting/posting-contract.ts` | credit rule + spare skip |
| `apps/backend/src/accounting/money-model-contract.ts` | ServiceBill posts; lines/rates/spares exempt |
| `apps/backend/src/customers/customer-credit.utils.ts` | `SERVICE_INVOICE` in `customerLedgerDueDelta` |
| `apps/backend/src/database/product-cost.utils.ts` | `SERVICE_ISSUE_RETURN: 'REVALUE'` |
| `apps/backend/src/service/` | Nest module (controllers split by aggregate) |
| `apps/backend/src/app.module.ts` | Import `ServiceModule` |
| `apps/frontend/src/app/(app)/service/**` | Hub, complaints, jobs, objects, bills, setup |
| `apps/frontend/src/lib/localization/messages/*/core.ts` (+ hub copy) | Sidebar + service keys |
| `apps/mobile/lib/core/access.dart` | `MobileAccess.jobs` |
| `apps/mobile/lib/features/home/home_shell.dart` | `ShellBranch.jobs` |
| `apps/mobile/lib/features/service/` | Jobs list, detail, camera |
| `apps/mobile/pubspec.yaml` | `geolocator` |
| `TODO.md` | Check ROADMAP item; COMPLETED on ship |

---

### Task 1: Foundation — schema, entitlement, nav, empty hub

**Files:**
- Modify: `packages/database/prisma/schema.prisma` (Store, Warehouse, Tenant/Employee/Customer/Product relations, new models at end of file before last `@@map` block is fine — after `ProjectMaterialIssueLine`)
- Create: `packages/database/prisma/migrations/20261214000000_service_operations_v1/migration.sql` (history; include partial unique `service_bills_one_active_per_wo`)
- Modify: `packages/shared-types/index.ts`, `apps.ts`, `navigation.ts`, `document-numbering.ts`, `subscription-plans.ts`
- Modify: `packages/shared-types/apps.test.ts`, `document-numbering.test.ts`, `subscription-plans.test.ts`, `tenant-roles.test.ts` as they fail
- Modify: `apps/backend/src/auth/permission-sets.ts`
- Modify: `packages/database/prisma/sync-role-permissions.ts`, `bootstrap-accounting.ts`
- Modify: `apps/backend/src/accounting/posting.utils.ts`, `posting-contract.ts`, `money-model-contract.ts`
- Modify: `apps/backend/src/customers/customer-credit.utils.ts`
- Modify: `apps/backend/src/database/product-cost.utils.ts`
- Modify: `apps/backend/scripts/db-prepare.sh` (`sync:nav-service`)
- Create: `apps/backend/src/service/service.module.ts`, `service-hub.controller.ts`, `service-hub.service.ts`
- Modify: `apps/backend/src/app.module.ts` (import `ServiceModule` next to `ManufacturingModule`)
- Create: `apps/frontend/src/app/(app)/service/page.tsx` + `page.test.tsx`
- Modify: locales `*/core.ts` sidebar keys; `*/components.ts` `appDescriptions.service` + `pulse.service`; `*/admin.ts` platform switch copy
- Modify: `apps/backend/src/auth/route-authorization.baseline.ts` for `GET /service`
- Modify: `TODO.md` (leave ROADMAP item; do not mark COMPLETED until the feature ships)

**Interfaces:**
- Produces: Prisma models named exactly `CustomerObject`, `ServiceComplaint`, `ServiceWorkOrder`, `ServiceSymptom`, `ServicePhoto`, `ServiceSpareIssue`, `ServiceSpareIssueLine`, `ServiceChargeRate`, `ServiceBill`, `ServiceBillLine`.
- Produces: `Store.service_kind String @default("NONE")`, `Warehouse.location_kind String @default("GENERAL")`, `Warehouse.employee_id String?`, `@@unique([tenant_id, employee_id])` only meaningful for bags — enforce uniqueness in service code when `location_kind = TECHNICIAN_BAG` (Prisma cannot express partial unique; put `Warehouse_technician_bag_employee` partial unique in the migration SQL).
- Produces: permissions `VIEW_SERVICE`, `CREATE_SERVICE_JOB`, `ASSIGN_SERVICE_JOB`, `SERVICE_TECH`, `ISSUE_SERVICE_SPARE`, `CLOSE_SERVICE_JOB`, `MANAGE_SERVICE_BILL`, `MANAGE_SERVICE_SETTINGS`.
- Produces: `APP_REGISTRY.service = { id: 'service', kind: 'business', entitlement: 'premiumService', platformFeature: 'service' }`.
- Produces: `GET /service` hub summary `{ open, assigned, inProgress, awaitingBill, closedToday }` (zeros until Task 2).
- Coarse sets in `permission-sets.ts`: `SERVICE_ANY` = all eight; `SERVICE_READ` = `[VIEW_SERVICE]`; `SERVICE_WRITE` = create/assign/issue/close/bill; `SERVICE_ADMIN` = `[MANAGE_SERVICE_SETTINGS]`.
- Role templates: new `service_manager` (all eight, module `"Service"`, MANAGER), `service_technician` (`VIEW_SERVICE`, `SERVICE_TECH`, `ISSUE_SERVICE_SPARE`, USER). `sales_manager` and `sales_user` gain `CREATE_SERVICE_JOB` + `VIEW_SERVICE`. `accounting_manager` gains `VIEW_SERVICE` + `MANAGE_SERVICE_BILL`. `ROLE_DEFAULT_PERMISSIONS.MANAGER` gains all eight; `CASHIER` gains `VIEW_SERVICE` + `CREATE_SERVICE_JOB`; `ACCOUNTANT` gains `VIEW_SERVICE` + `MANAGE_SERVICE_BILL`.
- `PERMISSION_BACKFILL_GROUPS` key `'service'` listing all eight (applies only when the role holds none).
- Nav icon `Headset` (already in `nav-icons.ts`).
- Money model: `ServiceBill` `postsVia: 'service_invoice'`; `ServiceBillLine` exempt (parent posts); `ServiceChargeRate` exempt (rate table); `ServiceSpareIssueLine` exempt (stock qty only, header skip). POSTING_CONTRACT: `{ eventType: 'service_invoice', conditionKey: 'payment_mode', conditionValue: 'credit', emittedBy: 'service-bills.service.ts confirm', expectation: 'rule' }` and `{ eventType: 'service_spare_issue', conditionKey: 'none', conditionValue: null, emittedBy: 'service-spares.service.ts', expectation: 'skip', skipReason: 'v1 stock qty only; warranty expense is v2' }`.
- Account under Sales subgroup 4101: `{ name: 'Service Revenue', code: '410102', type: REVENUE, category: GENERAL }`.
- Default rule: `{ event_type: 'service_invoice', condition_key: 'payment_mode', condition_value: 'credit', debit_account: 'Accounts Receivable', credit_account: 'Service Revenue', priority: 50 }`.
- `customerLedgerDueDelta`: `case 'SERVICE_INVOICE': return amount;` (same as CREDIT_SALE).
- `COST_BEHAVIOUR.SERVICE_ISSUE_RETURN = 'REVALUE'`. `SERVICE_ISSUE` stays default QUANTITY_ONLY.

- [ ] **Step 1: Write the failing tests**

`packages/shared-types/apps.test.ts`: BUSINESS_APP_IDS includes `'service'`; `resolveAppStates` with `premiumService: false` → `states.service === 'locked'`; platform `service: false` → `'unavailable'`.

`packages/shared-types/document-numbering.test.ts` already iterates `NUMBERING_DOC_TYPES` — adding the four types is enough if INFO is complete.

New `apps/backend/src/customers/customer-credit.utils.spec.ts` case (or extend existing): `customerLedgerDueDelta('SERVICE_INVOICE', 100) === 100`.

New `apps/backend/src/database/product-cost.utils.spec.ts` (or extend): `costBehaviourFor('SERVICE_ISSUE') === 'QUANTITY_ONLY'`; `costBehaviourFor('SERVICE_ISSUE_RETURN') === 'REVALUE'`.

Frontend `apps/frontend/src/app/(app)/service/page.test.tsx`: renders heading Service and shortcuts to Complaints / Jobs / Objects / Bills / Setup.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/shared-types && npx jest apps.test.ts --no-coverage`
Expected: FAIL — `'service'` not in BUSINESS_APP_IDS.

- [ ] **Step 3: Implement schema + types + hub**

Prisma models (snake_table maps). WO OTP columns: `delivery_otp_hash String?`, `delivery_otp_expires_at DateTime?`, `delivery_otp_attempts Int @default(0)`. Bill unique: Prisma `@@index([tenant_id, work_order_id])`; partial unique in migration:

```sql
CREATE UNIQUE INDEX service_bills_one_active_per_wo
ON service_bills (tenant_id, work_order_id)
WHERE status <> 'VOID';
```

Bag unique in migration:

```sql
CREATE UNIQUE INDEX warehouses_technician_bag_employee
ON warehouses (tenant_id, employee_id)
WHERE location_kind = 'TECHNICIAN_BAG' AND employee_id IS NOT NULL;
```

Hub controller mirrors manufacturing guards:

```ts
@Controller('service')
@UseGuards(JwtAuthGuard, StorePermissionGuard, SubscriptionAccessGuard, PlatformFeatureGuard)
@RequiresFeature('premiumService')
@RequiresPlatformFeature('service')
@UseInterceptors(TenantInterceptor)
```

`GET /service` `@RequireAnyStorePermission(...SERVICE_ANY)` returns zeros.

Empty web hub: `PageShell` + `PageHeader` title from `t.sidebar.modules.service`, five `Link` cards.

i18n: `sidebar.modules.service = 'Service'`; items `serviceOverview`, `serviceComplaints`, `serviceJobs`, `serviceObjects`, `serviceBills`, `serviceSetup`. Copy in all nine locales (bn: সার্ভিস, etc. — English is fine for non-bn if matching structure; bn should be Bengali).

Voice nav: add `'service' | 'service-jobs' | 'service-complaints'` to `VoiceNavTargetId` and `VOICE_NAV_ROUTES` (`/service`, `/service/jobs`, `/service/complaints`).

- [ ] **Step 4: Run tests to verify they pass**

Run sequentially:
- `cd packages/shared-types && npx jest apps.test.ts document-numbering.test.ts subscription-plans.test.ts tenant-roles.test.ts --no-coverage`
- `cd apps/backend && npx jest --config ./jest.config.js src/accounting/posting-contract.spec.ts src/accounting/money-model-contract.spec.ts src/customers/customer-credit.utils.spec.ts --no-coverage`
- `cd apps/frontend && npx jest --passWithNoTests --forceExit --testPathPatterns='service/page.test|catalog.test|voice-nav' --no-coverage`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/database/prisma packages/shared-types apps/backend apps/frontend docs TODO.md
git commit -m "feat(service): foundation schema, entitlement, nav, and hub"
```

---

### Task 2: Installed base, complaints, WO OPEN / ASSIGN / START

**Files:**
- Create: `apps/backend/src/service/service-errors.ts` (named `BadRequestException` / `ConflictException` codes)
- Create: `apps/backend/src/service/service-transitions.ts` + `service-transitions.spec.ts`
- Create: `apps/backend/src/service/objects.service.ts` + spec, `objects.controller.ts`, `objects.dto.ts`
- Create: `apps/backend/src/service/complaints.service.ts` + spec, `complaints.controller.ts`, `complaints.dto.ts`
- Create: `apps/backend/src/service/work-orders.service.ts` + spec, `work-orders.controller.ts`, `work-orders.dto.ts`
- Create: `apps/frontend/src/app/(app)/service/complaints/page.tsx` + `new/page.tsx` + tests
- Create: `apps/frontend/src/app/(app)/service/jobs/page.tsx` + `[id]/page.tsx` (header + assign only) + tests
- Create: `apps/frontend/src/app/(app)/service/objects/page.tsx` + `[id]/page.tsx` + tests
- Modify: `apps/frontend/src/lib/api.ts` service client methods
- Modify: route-authorization baseline

**Interfaces:**
- `assertTransition(from, command): void` in `service-transitions.ts`. Commands: `create`, `assign`, `start`, `diagnose`, `issueSpare`, `estimateBill`, `confirmBill`, `collectBill`, `ackDelivery`, `close`, `cancel`. Illegal → throw with the named code.
- `POST /service/complaints` creates CustomerObject (reuse by serial) + Complaint LINKED + WO OPEN in one tx. Issues `CMP-` / `WO-` / `CO-` via `issueDocumentNumber`.
- Body: `{ storeId, concernStoreId?, channel, customerId, serialNumber, productId, soldAt?, productionDate?, symptomId?, description?, appointmentAt? }`.
- `CONCERN_SC_REQUIRED` if registering store `service_kind` is `SALES` or `NONE` and `concernStoreId` omitted. Concern store must be `SERVICE_CENTER` or `BOTH`.
- In-flight WO (`OPEN|ASSIGNED|IN_PROGRESS`) on that object → `409 OBJECT_HAS_OPEN_JOB` with `{ workOrderId }`.
- `product_serial_id` from `productSerial.findFirst({ tenant_id, product_id, serial_number })`.
- Assign: technician `status=ACTIVE`, `user_id` not null, holds `SERVICE_TECH` at WO store (OWNER bypass). Missing login → `TECH_HAS_NO_LOGIN`. Sets `ASSIGNED`. Optional `appointmentAt`; if set, send existing SMS path (best-effort; do not fail assign).
- Start: only assigned technician or SC with `ASSIGN_SERVICE_JOB`. Sets `IN_PROGRESS`, `started_at`, object status `WITH_TECHNICIAN`.
- Cancel: OPEN/ASSIGNED only, no spares → CLOSED `close_reason=CANCELLED`, object `WITH_CUSTOMER`.
- Lists: `paginatedFindMany` + store/status/date/search. Jobs `storeId` is WO concern SC. `mine=1` or `SERVICE_TECH`-only caller forces `technician_employee_id = ctx.employeeId` and ignores `storeId=all`.
- Summary: open, assigned, inProgress, awaitingBill (IN_PROGRESS + no CONFIRMED/COLLECTED non-void bill), closedToday.

- [ ] **Step 1: Write failing tests** in `service-transitions.spec.ts` and `complaints.service.spec.ts`:
  - create reuses existing object by serial
  - second in-flight complaint → `OBJECT_HAS_OPEN_JOB`
  - sales-only till without `concernStoreId` → `CONCERN_SC_REQUIRED`
  - assign refuses employee with `user_id` null
  - tenant isolation on `findFirst` (every query includes `tenant_id`)

- [ ] **Step 2: Run to verify fail** — `cd apps/backend && npx jest --config ./jest.config.js src/service/complaints.service.spec.ts --no-coverage`

- [ ] **Step 3: Implement** the services. Web: complaints DataTable + New complaint `DocumentEntryLayout` (CustomerSelection, serial lookup, product, channel, symptom, concern SC picker). Jobs list with summary strip. Object lookup by serial.

- [ ] **Step 4: Run tests pass** (backend service specs, then frontend complaints/jobs/objects page tests).

- [ ] **Step 5: Commit** `feat(service): complaints, objects, and work-order assign`

---

### Task 3: Diagnosis, photos, delivery ack

**Files:**
- Create: `apps/backend/src/service/photos.service.ts` + spec, `photos.controller.ts`
- Modify: `work-orders.service.ts` `diagnose`, `ack`
- Modify: job detail page photo grid + diagnose form
- Reuse: `uploadBuffer()` from Assets; store `storage_key`

**Interfaces:**
- `POST .../diagnose { symptomId, physicalDamage, soldAt? }`. Server sets `warranty_mode`. Ignores client `warrantyMode`. Requires `IN_PROGRESS`. After first spare → `SPARE_ALREADY_ISSUED`.
- `POST .../photos` multipart: `step`, `lat?`, `lng?`, `capturedAt`. `SERVICE_TECH`-only → `capture_source=CAMERA` required (`UPLOAD_NOT_ALLOWED`). `ASSIGN_SERVICE_JOB` may `UPLOAD`.
- `POST .../ack` without file: generate 6-digit OTP, hash (sha256 + tenant pepper/salt same as other OTPs if one exists, else `crypto.createHash('sha256')` of `${tenantId}:${woId}:${code}`), 10 min TTL, 5 attempts, send via tenant SMS, same credits meter. With `{ otp }` verifies hash, increments attempts, `OTP_INVALID` / `OTP_EXPIRED`. Multipart signature → `DELIVERY_SIGN` photo.
- Photo grid: empty step is a red missing state.

- [ ] **Step 1: Tests** — UPLOAD rejected for tech-only; diagnose computes WARRANTY when `sold_at` in range, `warranty_enabled`, `physicalDamage=false`; OTP mismatch increments attempts.

- [ ] **Step 2–5:** fail, implement, pass, commit `feat(service): diagnosis, photos, and delivery OTP`

---

### Task 4: Spare issue and return

**Files:**
- Create: `apps/backend/src/service/spares.service.ts` + spec
- Modify: `product-cost.utils.ts` (already REVALUE from Task 1 — verify)
- Modify: job detail spare table

**Interfaces:**
- `POST .../spares { warehouseId, lines: [{ productId, quantity }] }`. Requires diagnosis. Warehouse `SERVICE_CENTER | TECHNICIAN_BAG | GENERAL`. Bag: `employee_id` must be the assigned technician unless caller has `ASSIGN_SERVICE_JOB` on the WO store (`NOT_BAG_OWNER`).
- One document per warehouse per call. Writes `InventoryMovement` `SERVICE_ISSUE`, `quantity_delta` negative, `reference_type='SERVICE_WO'`, `reference_id=wo.id`. Snapshot `unit_cost` from pool average.
- Negative stock follows `InventorySettings.allow_negative_stock`; default refuse `STOCK_INSUFFICIENT`.
- `POST .../spares/:issueId/return` lines subset. Movement `SERVICE_ISSUE_RETURN` positive, `unit_cost` from the issued line, behaviour REVALUE.
- After ESTIMATED bill, next confirm without re-estimate → `BILL_STALE` (enforced in Task 5; spare just marks bill stale if ESTIMATED).

- [ ] **Step 1: Tests** — issue decrements bag qty; other tech's bag `NOT_BAG_OWNER`; return REVALUE called with snapshotted cost; `DIAGNOSIS_REQUIRED` before first spare.

- [ ] **Step 2–5:** fail, implement, pass, commit `feat(service): spare issue and return`

---

### Task 5: Bills, posting, collect, VOID

**Files:**
- Create: `apps/backend/src/service/bills.service.ts` + spec
- Modify: `customer-credit.utils.ts` (already SERVICE_INVOICE)
- Modify: job bill panel; `apps/frontend/src/app/(app)/service/bills/page.tsx`

**Interfaces:**
- `estimate`: rebuilds DRAFT/ESTIMATED (or creates after VOID). WARRANTY → total 0, auto-CONFIRM, skip AR/CCT/posting. NON_WARRANTY: consumed net qty × (price list then `Product.price`) + active VISIT + active LABOUR_HOME. SC may add one ADJUSTMENT while ESTIMATED.
- `confirm`: frozen lines. `total > 0` → `assertCustomerCreditForSale`, `due_balance += total`, CCT `SERVICE_INVOICE`, `autoPostFromRules('service_invoice', payment_mode: 'credit', partyType CUSTOMER, partyId)`. `total` 0 → CONFIRMED, no posting. `BILL_STALE` if a spare landed after `estimated_at` (store `estimated_at` / `spares_version` on the bill; increment WO `spares_seq` on issue/return).
- `collect { tenders[] }`: existing payment-method shape. `customer_payment` posting. `paid +=`; COLLECTED iff `paid + 0.005 >= total`. Partial stays CONFIRMED.
- `VOID`: CONFIRMED only. `voidAutoPostedVoucher(tx, tenantId, 'service_invoice', bill.id)`. Reverse due (`SERVICE_INVOICE` CCT negative amount so `customerLedgerDueDelta` returns negative). Status VOID. WO stays IN_PROGRESS. `MANAGE_SERVICE_BILL`.
- Close still in Task 6; warranty close may call estimate if no bill.

- [ ] **Step 1: Tests** — warranty estimate auto-confirms total 0 and does **not** call `autoPostFromRules` or bump due; non-warranty confirm raises due and posts credit; collect lowers due; partial collect leaves CONFIRMED; VOID voids voucher and reverses due; VOID COLLECTED refused; confirm after spare without re-estimate `BILL_STALE`.

- [ ] **Step 2–5:** fail, implement, pass, commit `feat(service): bills, credit posting, collect, and void`

---

### Task 6: Close guards

**Files:**
- Modify: `work-orders.service.ts` `close`
- Modify: job detail Close button lists unmet guards inline

**Interfaces:**
- Close requires IN_PROGRESS and:
  - DIAGNOSIS photo
  - if any CONSUMED net spare: OLD_SPARE and NEW_SPARE photos
  - DELIVERY photo
  - DELIVERY_SIGN photo **or** hashed OTP match (`ack` already recorded — store `acked_at` on WO)
  - bill: WARRANTY → bill exists, total 0, CONFIRMED (auto-estimate if missing); NON_WARRANTY → COLLECTED or (CONFIRMED and total 0)
- Then WO CLOSED, `closed_at`, object `WITH_CUSTOMER`. Complaint stays LINKED.
- Technician with `CLOSE_SERVICE_JOB` may close when guards pass; `SERVICE_TECH` alone cannot.

- [ ] **Step 1: Tests** — each missing guard named (`PHOTO_STEP_MISSING`, `BILL_NOT_COLLECTED`, `ACK_REQUIRED`); happy path WARRANTY auto-creates ৳0 bill and closes.

- [ ] **Step 2–5:** fail, implement, pass, commit `feat(service): close guards`

---

### Task 7: Setup, Excel import, print, leftover i18n

**Files:**
- Create: `apps/backend/src/service/setup.service.ts` (symptoms, charge rates, bag warehouse create)
- Create: import templates in Data Management (same error-row pattern as product import)
- Modify: print templates `PrintDocType` `SERVICE_WO` / `SERVICE_BILL`
- Create: `/service/setup` page
- Locales leftover keys

**Interfaces:**
- Symptoms CRUD; one active VISIT and LABOUR_HOME rate (`PATCH /service/charge-rates/:kind`).
- Create bag: warehouse `location_kind=TECHNICIAN_BAG`, `employee_id`, `store_id` = technician home branch.
- Object import columns: serial, customer phone, product sku, sold_at, production_date, warranty_source. Skip `DUPLICATE_SERIAL`, `CUSTOMER_NOT_FOUND`, `PRODUCT_NOT_FOUND`. Never create a customer.
- Print: detailed invoice paper; QR `/service/jobs/:id`; no Warranty column.

- [ ] **Step 1: Tests** — duplicate serial skip; unknown phone skip; unknown sku skip; charge rate unique per kind.

- [ ] **Step 2–5:** fail, implement, pass, commit `feat(service): setup, excel import, and print`

---

### Task 8: Technician Jobs tab (`apps/mobile`)

**Files:**
- Modify: `apps/mobile/lib/core/access.dart` (`jobs` flag)
- Modify: `apps/mobile/lib/features/home/home_shell.dart` (`ShellBranch.jobs`)
- Modify: `apps/mobile/lib/app/router.dart` (branch + `/no-crm` redirect)
- Create: `apps/mobile/lib/features/service/` list, detail, camera step
- Modify: `apps/mobile/pubspec.yaml` (`geolocator`)
- Test: `apps/mobile/test/core/models_and_format_test.dart` technician-only not `/no-crm`; widget test camera source is camera

**Interfaces:**
- `MobileAccess.jobs = subscriptionActive && hasPlanFeature('premiumService') && (isOwner || SERVICE_TECH || VIEW_SERVICE)`.
- `any` includes `jobs`.
- Jobs list `GET /service/work-orders?mine=1`.
- Detail: start, diagnose (symptom + physical-damage toggle + camera), issue spare (bag default), four photo buttons, OTP field. Close only if `CLOSE_SERVICE_JOB`.
- `image_picker` `ImageSource.camera` only. Failed upload stays with Retry.
- Push `SERVICE_JOB_ASSIGNED` if the existing alerts registrar accepts arbitrary types; otherwise ship list first (ledger that follow-up).

- [ ] **Step 1: Tests** — technician-only `redirectFor` is `/home` or Jobs, not `/no-crm`; camera button does not open gallery.

- [ ] **Step 2–5:** fail, implement, pass, commit `feat(service): technician Jobs tab`

---

## Execution notes

- Worktree: `.claude/worktrees/feat-service-v1` on `feat/service-operations-v1` from `origin/dev`.
- Native execution: the user already said implement. Commit after each task. Do not merge to `main`. Open a PR to `dev` when Task 8 is green (or earlier if a slice is independently mergeable — Task 1 is mergeable alone).
- If `node_modules` symlink makes `shared-types` `dist/` resolve to the primary checkout, run `npm run build --workspace packages/shared-types` from the worktree only after confirming it writes the worktree copy; otherwise rely on Jest `moduleNameMapper` to source.
