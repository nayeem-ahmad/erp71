# Service Operations v1 — electronics field service on ERP71

**Date:** 2026-12-14
**Status:** Approved for implementation (review holes locked 2026-12-14)
**Asked as:** study an electronics-company ERP scope (complaint → technician →
spare → bill → close, with photo proof) and write the v1 spec for what ERP71
is missing. The gap analysis named Service Management as a new product on the
existing tenant, stock, and ledger.

---

## Approaches

Three ways were on the table:

1. **Stretch `WarrantyClaim` + CRM `Lead`.** A claim already looks up a serial
   and walks SUBMITTED → REPAIRED/REPLACED. A lead already has intake channels.
   Rejected: neither is a job, neither issues stock, neither dispatches a
   technician, neither stores evidence. Folding service into them would break
   the shop warranty desk and the sales pipeline at once.
2. **New `service` business app in this tenant** (picked). Same shape as
   Manufacturing: `APP_REGISTRY` module, plan entitlement, platform switch,
   sidebar, Nest module, Prisma models that reuse `Product`, `Warehouse`,
   `Employee`, `Customer`, and `Account`. Technicians are workspace members
   (Employees with a login) and use a Jobs tab on the existing staff Flutter
   app. One database, one posting engine, no double entry.
3. **Separate neighbour product** (Sign71 / Meet71 style). Rejected for v1:
   every job writes stock and a bill. A second origin would re-implement
   tenancy, inventory, and AR, which is the problem the client already has
   with System vs System-2.

---

## Problem

Electronics companies (LG / Samsung / Singer class) run after-sales as their
core operation: a complaint becomes a technician visit, a spare comes out of
a service-center or bag warehouse, a warranty decision decides whether the
customer pays, photos prove the unit’s condition, and the job closes only
when the spare and the bill are settled.

ERP71 is a retail SME ERP. It already has branches, warehouses, transfers,
product demands, serials, a shop warranty claim, HR employees, price lists,
AR/AP, and an Android staff app. It has no complaint, no work order, no
installed-base identity, no job-linked spare issue, no service bill, and no
technician job screen.

The client’s pain that this v1 exists to kill: **the same repair is typed
twice** (job in one system, spare in another), **inventory is invisible
across SC / regional / bag**, and **there is no photo proof** when a customer
later disputes the unit’s condition.

---

## Goals

v1 ships one complete White Goods **home-service** loop, warranty and
non-warranty, on one tenant:

1. Register a **Customer Object** (the unit in the field) and a **Complaint**.
2. Open a **Work Order**, assign a technician, run diagnosis, issue a spare
   from SC or bag stock onto that WO (one write, stock + job).
3. Capture **step-gated photos** (camera on the technician app; GPS, time,
   technician id stamped).
4. Build a **bill** from consumed spares + visit/labour; warranty jobs have a
   zero bill and skip confirm/collect; non-warranty jobs confirm then collect
   at the SC (the customer’s due moves, same as a credit sale).
5. Close the job only when photos, spare, and bill rules are satisfied.
6. Import masters from Excel on day one (products already import; add objects,
   symptoms, charge rates, technicians-as-employees).

Success is: a service-center user can take a call, send a technician, issue a
part, photograph the repair, bill or not, and close — without leaving ERP71
and without a second stock entry.

---

## Non-goals (v1)

- Brown Goods flows, Loan Process, Regional SC / DSCP **new** WO on the same
  object, exchange/replace policy engine.
- SFA / service-partner **settlement** ledger (monthly case-to-case pay).
- Full organization-policy charge engine (LG vs Samsung vs Singer matrices).
  v1 uses product price lists + a small visit/labour rate table.
- Production-date warranty math (column is stored; rules wait on the client’s
  Excel).
- Omnichannel intake (social, CTI). v1 channels: phone, walk-in SC, POS.
- Customer self-service portal (lodge / track / confirm in Shop or storefront).
- Configurable workflow engine. v1 is one hard-coded state machine.
- SAP / GSPN / Oracle / IFS adapters.
- Offline-first technician queue. v1 needs a live connection; photos retry.
- SCR / Q-score / Service Call Ratio dashboards.
- Changing `WarrantyClaim`. The shop desk stays. A service job does not
  create or close a warranty claim.
- A third Flutter app. Technicians use `apps/mobile`.
- Sign71 for job sign-off. Delivery ack is SMS OTP or a captured signature
  photo on the WO.

Those stay later work. Schema leaves a `CustomerObject` id and a WO
`parent_work_order_id` so a regional WO can hang off the same object later.

---

## Who it is for

| Role (client name) | ERP71 identity | v1 permission |
|---|---|---|
| Call Center / POS / Sales Center | Member at a sales or SC branch | `CREATE_SERVICE_JOB` |
| Service Center | Member at a store with `service_kind` SC or BOTH | `ASSIGN_SERVICE_JOB`, `ISSUE_SERVICE_SPARE`, `CLOSE_SERVICE_JOB` |
| Technician | `Employee` with `user_id`, bag warehouse | `SERVICE_TECH` (own jobs only) |
| Dispatcher (“GL” in the client doc — **not** accounting GL) | SC supervisor | `ASSIGN_SERVICE_JOB` + `MANAGE_SERVICE_BILL` |
| Finance | Existing accountant | `VIEW_LEDGER` sees posted service invoices; no new finance role |
| Admin | OWNER / `MANAGE_SERVICE_SETTINGS` | symptoms, rates, location kinds |

OWNER bypasses store-permission checks, same as everywhere else.

A technician **must** be an `Employee` linked to a `User`. Unlinked employees
cannot appear on the assign picker. Bag stock is optional; a technician
without a bag issues from the SC warehouse.

---

## Placement

New business app `service`, sold like Manufacturing.

| Surface | Detail |
|---|---|
| Entitlement | `premiumService` in `PLAN_ENTITLEMENT_REGISTRY` (`group: 'modules'`, default `false`) |
| Platform switch | `service` on `PlatformFeatures` (setting key `service_enabled`; same pair as `manufacturing`). Controllers use `PlatformFeatureGuard` + `@RequiresPlatformFeature('service')` plus `@RequiresFeature('premiumService')`. |
| Sidebar | Module **Service** after Projects (`sortOrder` 11). Manufacturing shifts to 12, HR to 13. Existing saved layouts pick the module up via `sync-nav-layout.ts --nodes=service,…`. |
| Web routes | `/service`, `/service/complaints`, `/service/jobs`, `/service/objects`, `/service/bills`, `/service/setup` |
| Staff Android | New **Jobs** tab on `apps/mobile` (Home / Approvals / Alerts / Cashiers / CRM / Jobs / Ask). Hidden unless the member holds `SERVICE_TECH` or `VIEW_SERVICE` and the entitlement is on |
| Shop app | Unchanged |

Nav ids (opaque, never rename):

```
service
  service.overview          /service
  service.complaints        /service/complaints
  service.jobs              /service/jobs
  service.objects           /service/objects
  service.bills             /service/bills
  service.setup             /service/setup
```

`sync-nav-layout.ts --nodes=service,service.overview,…` after deploy for
tenants with a saved layout. Default layout gets the module from
`NAV_REGISTRY`.

Pages use `PageShell` + `PageHeader`. Lists use `DataTable`. Modals use
`ModalShell`. Money via `formatBDT()`. Primary actions `blue-600`.

---

## Architecture

New Nest module `apps/backend/src/service/` (controllers split by aggregate:
objects, complaints, work-orders, photos, spares, bills, setup). One Prisma
transaction per state change that moves stock or money.

```
Complaint 1—1 WorkOrder (v1)
    │            │
    │            ├── CustomerObject  (installed unit)
    │            ├── Employee        (technician)
    │            ├── Store           (concern SC)
    │            ├── ServicePhoto[]  (step-gated)
    │            ├── ServiceSpareIssue[]  → InventoryMovement
    │            └── ServiceBill?    → autoPostFromRules('service_invoice')
    │
    └── Customer + Product (catalogue model)
```

Reuse, do not fork:

| Existing | Role in v1 |
|---|---|
| `Customer` | The person who complained |
| `Product` | Model and spare SKU |
| `ProductSerial` | Optional link when the unit was sold in this tenant |
| `Warehouse` + `location_kind` | SC stock vs technician bag |
| `WarehouseTransfer` | SC → bag replenishment (unchanged document) |
| `ProductDemand` | SC raising spare need on central warehouse (unchanged) |
| `Employee` + `user_id` | Technician identity |
| `PriceList` / `Product.price` | Spare selling price on the bill |
| `Account` + posting rules | Service invoice voucher |
| `issueDocumentNumber` | CMP / WO / CO / SB numbers |
| SMS module | Delivery OTP and appointment ping |
| `uploadBuffer()` in Assets | Photo bytes (store `storage_key`, not a naked URL) |

---

## Domain objects

### CustomerObject (installed base)

The unit in the field. Survives every work order. This is the **Customer
Object ID** the client asked for.

```
CustomerObject
  id
  tenant_id
  object_number          // document type CUSTOMER_OBJECT, prefix CO
  customer_id            // required
  product_id             // catalogue model, required
  serial_number          // required, unique per tenant
  product_serial_id?     // resolved as (tenant_id, product_id, serial_number)
  sale_id?
  production_date?       // stored; not used in v1 warranty math
  sold_at?               // warranty clock
  warranty_source        // SALE | REGISTRATION | UNKNOWN
  status                 // WITH_CUSTOMER | WITH_TECHNICIAN
  store_id?              // concern SC once a WO exists; else registering store
  notes?
```

Unique `(tenant_id, serial_number)`. Creating a complaint for a serial that
already has an object **reuses** it; it does not create a second object.

A CustomerObject may have at most **one in-flight WO** (`OPEN`, `ASSIGNED`,
`IN_PROGRESS`). A second `POST /service/complaints` for that serial returns
`409 OBJECT_HAS_OPEN_JOB` with the open WO id. The caller opens that job
(add a note) instead of starting a parallel visit. Closed jobs never block.

`status` writers (v1 home service, no workshop hold):

| Event | Object status |
|---|---|
| Object created / WO cancelled / WO closed | `WITH_CUSTOMER` |
| WO `start` | `WITH_TECHNICIAN` |

`AT_SC` and `CLOSED` are not v1 values. Walk-in still uses this pair.

Warranty in v1:

```
inWarranty =
  object.sold_at
  && product.warranty_enabled
  && now < sold_at + product.warranty_duration_days
  && diagnosis.physical_damage !== true
```

If `sold_at` is missing, the job is non-warranty until someone fills it.
`WarrantyClaim` is not written.

### ServiceComplaint

Intake. v1 always creates a WO in the same transaction.

```
ServiceComplaint
  id
  tenant_id
  store_id               // registering location (POS / call center / SC)
  complaint_number       // CMP-
  channel                // PHONE | WALK_IN | POS
  customer_id
  customer_object_id
  area_text?             // free text in v1; Territory id later
  symptom_id?            // ServiceSymptom
  description?
  service_type           // HOME (only value in v1)
  goods_class            // WHITE (only value in v1)
  status                 // OPEN | LINKED  (LINKED once the WO exists)
  created_by
```

`store_id` here is **where the complaint was taken**. The WO has its own
`store_id`: the **concern Service Center** that will assign, issue, bill,
and close. Create accepts both:

- `storeId` — registering branch (caller’s current branch by default).
  `CREATE_SERVICE_JOB` is checked here. `SALES`, `SERVICE_CENTER`, and
  `BOTH` may register.
- `concernStoreId` — must be `SERVICE_CENTER` or `BOTH`. If omitted and
  `storeId` already is an SC, it is copied. A sales-only till **must**
  pick a concern SC; the API 400s `CONCERN_SC_REQUIRED` otherwise.

Assign / issue / close / bill check permissions on the **WO** store, not
the registering store.

### ServiceWorkOrder

The job. v1 is 1:1 with the complaint. `parent_work_order_id` is null and
unused.

```
ServiceWorkOrder
  id
  tenant_id
  store_id               // concern SC
  work_order_number      // WO-
  complaint_id           // unique
  customer_object_id
  technician_employee_id?
  status                 // OPEN | ASSIGNED | IN_PROGRESS | CLOSED
  warranty_mode          // WARRANTY | NON_WARRANTY  (server-set at diagnosis; editable until first spare)
  physical_damage        Boolean
  appointment_at?
  started_at?
  closed_at?
  close_reason?          // REPAIRED | UNREPAIRED | CANCELLED
  parent_work_order_id?  // v2 regional WO
  delivery_otp_hash?
  delivery_otp_expires_at?
  delivery_otp_attempts  Int @default(0)
  created_by
```

`warranty_mode` is **never taken from the client as the source of truth**.
`POST .../diagnose` accepts `physicalDamage` (and optional `soldAt` fill-in
on the object). The server computes `inWarranty` from the formula above and
writes `WARRANTY` or `NON_WARRANTY`. A client-sent `warrantyMode` is ignored.

Spare issue is refused (`DIAGNOSIS_REQUIRED`) until diagnosis is saved. A
later diagnose after the first spare is refused (`SPARE_ALREADY_ISSUED`);
edit warranty by VOID of a confirmed bill, not by re-diagnosing.

### ServiceSymptom

Prior-input catalogue. Tenant-scoped. Imported from Excel.

```
ServiceSymptom
  id, tenant_id, code, label, goods_class, is_active, sort_order
```

### ServicePhoto

Evidence. One row per capture.

```
ServicePhoto
  id
  tenant_id
  work_order_id
  customer_object_id     // denormalised for the dispute viewer
  step                   // DIAGNOSIS | OLD_SPARE | NEW_SPARE | DELIVERY | DELIVERY_SIGN
  storage_key            // Cloudinary public_id via uploadBuffer()
  captured_at
  latitude?
  longitude?
  technician_employee_id?
  capture_source         // CAMERA | UPLOAD
```

Web SC may `UPLOAD` (walk-in counter). Technician app sends `CAMERA` only;
the Flutter client opens the camera, never the gallery. The API **accepts**
`UPLOAD` from web members with `ASSIGN_SERVICE_JOB` and **rejects** `UPLOAD`
from `SERVICE_TECH`-only callers. That is the enforceable half of “no gallery”.

### ServiceSpareIssue

Job-linked stock movement. Pattern: `ProjectMaterialIssue`.

```
ServiceSpareIssue
  id, tenant_id, work_order_id, warehouse_id, issued_by, created_at
  lines: product_id, quantity, unit_cost?, line_cost?, role  // CONSUMED | RETURNED
```

`CONSUMED` writes `InventoryMovement.movement_type = 'SERVICE_ISSUE'`
(quantity_delta negative, `reference_type = 'SERVICE_WO'`). Cost behaviour
is **QUANTITY_ONLY**: stock qty leaves at the current average; that average
is snapshotted on the line (`unit_cost` / `line_cost`) for the bill. The
pool is not revalued.

`RETURNED` writes `SERVICE_ISSUE_RETURN` (positive). Cost behaviour is
**REVALUE at the snapshotted `unit_cost`** (same pattern as
`PROJECT_ISSUE_REVERSAL`): goods rejoin at the cost they left at, so issue
then return nets the pool to zero. It is not a warehouse-transfer-style
qty-only receipt.

One issue document per warehouse per action. A technician consuming from the
bag and an SC issuing a PCB are two documents on the same WO.

Negative stock follows `InventorySettings.allow_negative_stock`. Default
off: issue refuses when the warehouse has not enough qty.

### ServiceChargeRate

Thin charge table. Not the full OEM engine.

```
ServiceChargeRate
  id, tenant_id
  kind                   // VISIT | LABOUR_HOME
  amount                 Decimal
  is_active
```

One active row per kind per tenant in v1. Spare prices come from the
product’s price list for the customer’s group, else `Product.price`.

### ServiceBill

```
ServiceBill
  id, tenant_id, store_id, work_order_id  // unique per WO
  bill_number            // SB-
  status                 // DRAFT | ESTIMATED | CONFIRMED | COLLECTED | VOID
  subtotal, tax, total, paid  Decimal
  customer_confirmed_at?
  collected_at?
  lines: kind  // SPARE | VISIT | LABOUR | ADJUSTMENT
         product_id?, quantity, unit_price, line_total, description
```

**Warranty vs paid in v1 is the whole job, not the line.** Diagnosis
`physicalDamage = true` or failed date check sets `warranty_mode =
NON_WARRANTY`. On `WARRANTY`, close (and estimate) auto-builds a bill
with `total` 0 (no visit, no labour, no spare prices) and auto-CONFIRMs
it. Confirm at `total` 0 **skips** `due_balance`, CCT, and
`autoPostFromRules`. Part-level free/paid (consumables, accessories)
waits on the client Excel engine.

**Estimate (`POST .../bill/estimate`)** rebuilds DRAFT or ESTIMATED from:

1. Every `CONSUMED` spare still on the WO (qty net of returns), unit
   price = customer’s price list then `Product.price`.
2. The active `VISIT` rate (including walk-in; SC adds an ADJUSTMENT
   line to waive).
3. The active `LABOUR_HOME` rate.

Operator-picked lines are not a v1 UI. After estimate, SC may add a
single ADJUSTMENT line (discount/waiver) while ESTIMATED. CONFIRMED
freezes lines. A spare issue or return after ESTIMATED, before confirm,
requires a fresh estimate (the next Confirm refuses `BILL_STALE`). After
CONFIRMED, spare changes need `VOID` then a new estimate —
`MANAGE_SERVICE_BILL`. SC staff who run the happy path (estimate /
confirm / collect / VOID) hold `MANAGE_SERVICE_BILL`.

**VOID** reuses the **same** `ServiceBill` row. It:

1. Refuses if status is not `CONFIRMED` (`BILL_NOT_CONFIRMED`). Collecting
   then voiding is v2; COLLECTED bills are not voidable in v1.
2. Calls `voidAutoPostedVoucher` for `service_invoice` / this bill id
   (no-op if confirm skipped posting because `total` was 0).
3. Reverses `Customer.due_balance` by the confirmed total and writes a
   balancing `SERVICE_INVOICE` CCT with negative amount (or a dedicated
   reversal row whose `customerLedgerDueDelta` is `−amount`).
4. Sets status `VOID`. The WO stays `IN_PROGRESS`. Estimate may run again
   and creates a **new** bill row (the unique is one *non-VOID* bill per
   WO; VOID rows stay as history). Unique constraint:
   `@@unique([work_order_id])` is **not** enough — use a partial unique
   on `(tenant_id, work_order_id) WHERE status <> 'VOID'` (Prisma
   `service_bills_one_active_per_wo` raw unique index in the migration).

Zero-total bills (all warranty jobs; waived non-warranty) auto-CONFIRM
and skip collect, CCT, due, and the voucher. Non-warranty with
`total > 0`: ESTIMATED → CONFIRMED → COLLECTED, then close.

**COLLECTED** only when `paid` covers `total` (within 0.005). A partial
tender leaves the bill `CONFIRMED` with `paid` increased; close still
refuses `BILL_NOT_COLLECTED`.

**Due and posting (credit then collect):**

`confirm` is the money event when `total > 0`:

- `Customer.due_balance` += `total` via `customerLedgerDueDelta`
- a `CustomerCreditTransaction` of type **`SERVICE_INVOICE`** (do not
  overload `CREDIT_SALE`). `customerLedgerDueDelta` treats
  `SERVICE_INVOICE` the same as `CREDIT_SALE` (raises due).
- `autoPostFromRules('service_invoice', payment_mode: 'credit')`
  Dr AR / Cr Service Revenue 410102 (+ tax as a sale does)

`collect` is a customer payment against that due:

- `due_balance` -= paid (floors at zero the same way other payments do)
- `CustomerCreditTransaction` PAYMENT
- `autoPostFromRules('customer_payment', payment_mode from tenders)`
- `ServiceBill.paid` += this tender; status becomes COLLECTED only when
  `paid >= total`

Do not post `service_invoice` again at collect. Tenders use the concern
SC’s branch payment methods. No second cash drawer.

Credit-limit check on confirm uses `assertCustomerCreditForSale` (same
as a credit invoice). Over-limit refuses `CREDIT_LIMIT`. Confirm at
`total` 0 skips the credit-limit check.

---

## State machine (hard-coded)

```
Complaint OPEN
    └─ create WO ─► WO OPEN  (complaint LINKED)

WO OPEN
    └─ assign technician ─► ASSIGNED

ASSIGNED
    └─ technician start ─► IN_PROGRESS
    └─ reassign (SC)     ─► ASSIGNED (other employee)

IN_PROGRESS
    ├─ diagnosis saved (symptom + warranty_mode + DIAGNOSIS photo)
    ├─ spare issue / return  ─► still IN_PROGRESS
    └─ request close

There is **no `WAITING_PARTS` status in v1**. Short stock refuses the issue
(`STOCK_INSUFFICIENT`). The SC replenishes with the existing warehouse
transfer or product demand, then issues. A “waiting on parts” filter is v2.

Close guards (all must pass):
  - DIAGNOSIS photo present
  - if any CONSUMED spare: OLD_SPARE and NEW_SPARE photos present
  - DELIVERY photo present
  - customer ack: DELIVERY_SIGN photo OR hashed OTP match
  - bill: WARRANTY → bill exists, `total` is 0, status CONFIRMED (auto)
          NON_WARRANTY → status COLLECTED (or CONFIRMED with `total` 0)
  - `customer_object.status` is set back to `WITH_CUSTOMER` by close itself

Then WO CLOSED, complaint stays LINKED.
Cancel from OPEN/ASSIGNED only, no spares: CLOSED with close_reason CANCELLED.
```

No skipping forward. `PATCH` of status is not a free enum; every transition
is its own command (`assign`, `start`, `diagnose`, `issue-spare`,
`estimate-bill`, `confirm-bill`, `collect-bill`, `ack-delivery`, `close`,
`cancel`).

---

## v1 happy path (White Goods, home service)

```
Call Center                    SC                         Technician app
    │                          │                              │
    ├─ find/create Customer    │                              │
    ├─ find/create Object      │                              │
    ├─ Complaint + WO OPEN     │                              │
    │                          ├─ assign technician           │
    │                          ├─ optional appointment SMS    │
    │                          │                              ├─ start
    │                          │                              ├─ diagnosis + photo
    │                          │                              ├─ issue spare from bag
    │                          │                              │    (or SC issues)
    │                          │                              ├─ OLD/NEW spare photos
    │                          ├─ estimate bill (if paid)     │
    │                          ├─ customer confirm            │
    │                          ├─ collect                     │
    │                          │                              ├─ delivery photo + OTP
    │                          ├─ close                       │
```

Walk-in at the SC is the same chain with `channel = WALK_IN` and photos
taken on web (`capture_source = UPLOAD` allowed).

---

## Mapping onto existing models

### Store

Add `service_kind String @default("NONE")` — `NONE | SALES | SERVICE_CENTER | BOTH`.

Existing shops stay `NONE`. A tenant turning Service on sets the branches
that may be a concern SC. Assign/close/issue from web require the WO
`store_id` to be a SERVICE_CENTER or BOTH. POS complaint create is allowed
from SALES or BOTH.

No new Store table. Regional SC is a Store with the same kind; v1 does not
special-case it.

### Warehouse

Add:

```
location_kind   String  @default("GENERAL")  // GENERAL | SERVICE_CENTER | TECHNICIAN_BAG
employee_id     String?                      // required iff TECHNICIAN_BAG
```

`TECHNICIAN_BAG` is unique per `(tenant_id, employee_id)`. Creating a bag is
a setup action (Service › Setup or from the employee screen). It still
belongs to the technician’s `store_id` so branch scope and stock-on-hand
keep working.

GENERAL warehouses behave exactly as today. Service issue may pull from
SERVICE_CENTER or TECHNICIAN_BAG. Pulling from GENERAL is allowed so a
tenant that has not labelled warehouses yet is not stuck; Setup copy
recommends labelling.

### Product

No new columns in v1. Spares are ordinary products. White-goods models are
ordinary products. Optional later: `product_use = FINISHED | SPARE`.

### Employee

No new columns. Assignment picker: `status = ACTIVE`, `user_id` not null,
holds `SERVICE_TECH` at the WO’s store (or OWNER). Skills are **not**
filtered in v1 (HR skills exist; wiring them to goods_class is v2).

### Account / posting

New event type `service_invoice`. **Bootstrap only the credit rule**
(`condition_key: payment_mode`, `condition_value: credit`). Do not seed
cash / bank / bkash / nagad `service_invoice` rules in v1 — confirm never
emits those modes. Collect uses existing `customer_payment` rules.

- Dr AR
- Cr **Service Revenue** (new default account `410102`, sibling of Sales
  Revenue `410101`)

VAT line follows tenant tax settings the way a sale does.

`ServiceSpareIssue` does **not** post a voucher in v1 (stock qty only),
listed on `POSTING_CONTRACT` as `expectation: 'skip'` and on
`MONEY_MODEL_CONTRACT` as exempt for the lines, skip for the header. Warranty
expense GL is v2.

Add the tuples to `POSTING_CONTRACT` and `MONEY_MODEL_CONTRACT` in the same
PR as the first `autoPostFromRules` call. `sync:accounting` bootstraps the
Service Revenue account and the **one** credit `service_invoice` rule.

Confirm posts `service_invoice` / credit when `total > 0` (see ServiceBill).
Collect posts `customer_payment`. Cash-at-confirm is v2.

### Document numbering

Add `SERVICE` to `NUMBERING_DOC_GROUPS` (label "Service"). Add to
`NUMBERING_DOC_TYPES` with group `SERVICE`:

| Type | Prefix | Scopes |
|---|---|---|
| `SERVICE_COMPLAINT` | CMP | TENANT, STORE |
| `SERVICE_WORK_ORDER` | WO | TENANT, STORE |
| `CUSTOMER_OBJECT` | CO | TENANT |
| `SERVICE_BILL` | SB | TENANT, STORE |

---

## Permissions

Add to `StorePermission`:

```
VIEW_SERVICE
CREATE_SERVICE_JOB
ASSIGN_SERVICE_JOB
SERVICE_TECH
ISSUE_SERVICE_SPARE
CLOSE_SERVICE_JOB
MANAGE_SERVICE_BILL
MANAGE_SERVICE_SETTINGS
```

Coarse sets: `SERVICE_READ` = VIEW; `SERVICE_WRITE` = create/assign/issue/
close/bill; `SERVICE_ADMIN` = settings.

Role templates:

| Template | Grants |
|---|---|
| OWNER / tenant_admin | all |
| New `service_manager` | all service perms except nothing else |
| New `service_technician` | `VIEW_SERVICE`, `SERVICE_TECH`, `ISSUE_SERVICE_SPARE` |
| sales_manager / cashier | `CREATE_SERVICE_JOB`, `VIEW_SERVICE` (POS intake) |
| accounting_manager | `VIEW_SERVICE`, `MANAGE_SERVICE_BILL` |

`PERMISSION_BACKFILL_GROUPS` gets a `service` group that applies only when
the role holds none of the new keys (same as write-off). Existing shops do
not silently gain Jobs.

`NAV_PERMISSIONS`: module tagged `SERVICE_ANY` (every service perm). Jobs
list is VIEW; New complaint is CREATE; Setup is MANAGE_SERVICE_SETTINGS.

Technician API: `SERVICE_TECH` sees **assigned to me** only. The list
endpoint for tech callers ignores `storeId=all`.

---

## API

All routes: JWT + tenant interceptor + `@RequiresFeature('premiumService')`
+ `@RequiresPlatformFeature('service')` (`PlatformFeatureGuard`) + store
permission. Prefix `/service`.

```
# Setup
GET    /service/symptoms
POST   /service/symptoms
PATCH  /service/symptoms/:id
GET    /service/charge-rates
PATCH  /service/charge-rates/:kind

# Installed base
GET    /service/objects?search=&customerId=
POST   /service/objects
GET    /service/objects/:id          // history: WOs, photos, spares, bills
GET    /service/objects/lookup?serial=

# Complaints + jobs
POST   /service/complaints           // creates complaint + WO OPEN
GET    /service/complaints
GET    /service/work-orders
GET    /service/work-orders/summary
GET    /service/work-orders/:id
POST   /service/work-orders/:id/assign     { technicianEmployeeId, appointmentAt? }
POST   /service/work-orders/:id/start
POST   /service/work-orders/:id/diagnose   { symptomId, warrantyMode, physicalDamage }
POST   /service/work-orders/:id/spares     { warehouseId, lines[] }
POST   /service/work-orders/:id/spares/:issueId/return
POST   /service/work-orders/:id/photos     multipart + step, lat, lng, capturedAt
POST   /service/work-orders/:id/ack        { otp } | multipart signature
POST   /service/work-orders/:id/close
POST   /service/work-orders/:id/cancel     { note }

# Billing
POST   /service/work-orders/:id/bill/estimate
POST   /service/bills/:id/confirm
POST   /service/bills/:id/collect    { tenders[] }   // existing payment-method shape
GET    /service/bills
```

`POST /service/complaints` body:

```
{
  storeId,                          // registering branch
  concernStoreId?,                  // concern SC; required if storeId is SALES
  channel, customerId,
  serialNumber, productId,          // finds or creates CustomerObject
  soldAt?, productionDate?,
  symptomId?, description?,
  appointmentAt?
}
```

List endpoints use `paginatedFindMany` + the sales-document filter helper
(status, store, date, search). Summary strip on jobs: open, assigned,
in progress, awaiting bill, closed today. `storeId` on the jobs list is
the **concern SC** (WO.store_id).

Errors are named codes (`WO_NOT_ASSIGNED`, `PHOTO_STEP_MISSING`,
`BILL_NOT_COLLECTED`, `NOT_BAG_OWNER`, `UPLOAD_NOT_ALLOWED`) so the app
can show the next required step.

OTP: `POST .../ack` without a signature sends (or resends) a 6-digit code
via the tenant SMS path, hashed on the WO, 10-minute TTL, 5 attempts. The
same credits meter as receipt SMS.

---

## Web UI

`/service` hub: counts (open jobs, in progress, awaiting confirm) and
shortcuts, same density as `/sales`.

Complaints / Jobs / Objects / Bills: `DataTable` with row filters, stats
strip, `RowActions` (Open, Assign, Print). New complaint is a
`DocumentEntryLayout`-style page: customer picker (existing
`CustomerSelection` + quick-create), serial lookup, product, channel,
symptom, Save.

Job detail: header (WO number, object, warranty badge, technician),
timeline of commands, photo grid by step (empty slot is a red missing
state), spare table, bill panel. Close is disabled with the unmet guards
listed inline (not a toast-only refusal).

Setup: symptoms table, two charge-rate fields, checklist for labelling
warehouses and creating bags.

Print: WO job card and service bill on the detailed invoice paper
(`PrintDocType` `SERVICE_WO` / `SERVICE_BILL`). No Warranty column. QR
opens `/service/jobs/:id`.

i18n: new keys in all nine locales; `catalog.test.ts` will fail until they
match. Voice nav: `service`, `jobs`, `complaints`.

---

## Technician app (`apps/mobile`)

New feature `lib/features/service/` (Jobs list, job detail, camera step).

- Auth is the existing workspace Google / password session (`scope: app`).
- Jobs list: `GET /service/work-orders?mine=1` (server-forced for
  `SERVICE_TECH`).
- Detail: start, diagnose (symptom picker + warranty toggle + camera),
  issue spare (bag warehouse default), four photo buttons, OTP entry,
  cannot Close (SC closes on web after bill). A technician who also holds
  `CLOSE_SERVICE_JOB` may close from the phone when bill guards pass.
- Camera: `image_picker` `source: camera` only; EXIF time; geolocator for
  lat/lng. Failed upload stays on the screen with Retry; it does not
  advance the step.
- No offline queue in v1. `navigator`/connectivity banner uses the existing
  `online_status.dart`.
- Push: reuse `alerts` — a new event `SERVICE_JOB_ASSIGNED` so the
  technician’s phone buzzes. If that needs extra FCM wiring, ship the
  in-app list first and add the event in the same Jobs PR if the existing
  registrar already supports arbitrary types; otherwise a follow-up PR.

Cashiers / CRM tabs stay. Jobs is another root tab, shown when entitled.

`MobileAccess` grows a `jobs` flag: entitled (`premiumService`) and
(`SERVICE_TECH` or `VIEW_SERVICE` or OWNER). `ShellBranch.jobs` is a new
stateful-shell branch. `any` includes `jobs`, so a technician-only login
lands on Jobs instead of `/no-crm`.

`geolocator` is a **new** Flutter dependency on `apps/mobile` (camera
already uses `image_picker`). Pin a current stable and add it in the Jobs
PR's `pubspec.yaml`.

---

## Excel import

Settings › Data Management gains three templates (same error-row report
pattern as product import):

| Template | Columns |
|---|---|
| Customer objects | serial, customer phone, product sku, sold_at, production_date, warranty_source |
| Symptoms | code, label, goods_class |
| Charge rates | kind, amount |

Technicians, SCs, products, customers, warehouses already import or are
created in HR / Inventory. Object ID is issued on successful insert.

Object-import row rules (skip with that row on the error sheet; never
create a customer from this file):

| Case | Result |
|---|---|
| serial already exists | skip (`DUPLICATE_SERIAL`) |
| customer phone matches nobody | skip (`CUSTOMER_NOT_FOUND`) |
| product sku matches nobody | skip (`PRODUCT_NOT_FOUND`) |
| serial is new, phone + sku resolve | insert |
| serial exists, sku/customer differ | skip (`DUPLICATE_SERIAL`) — do not rewrite the object |

SAP/GSPN parallel run is out of v1; this is the day-one Excel path the
client asked for while those files are still unseen. Column mapping can
move once a real workbook arrives — the template is the contract.

---

## Files (expected)

| Area | Path |
|---|---|
| Schema | `packages/database/prisma/schema.prisma` plus a dated migration for history; production still `db push` |
| Sync | `packages/database/prisma/sync-service-accounting.ts` (or a branch of `sync-accounting`) for account 410102 + rules; `sync:nav-service`; `sync:role-permissions` backfill group |
| Types | `packages/shared-types/index.ts` (permissions, statuses), `apps.ts`, `navigation.ts`, `document-numbering.ts`, `subscription-plans.ts`, `locales` |
| API | `apps/backend/src/service/` |
| Posting | `posting-contract.ts`, `money-model-contract.ts`, `bootstrap-accounting.ts`, `posting.utils.ts` event union |
| Inventory | `inventory.utils.ts` cost behaviour for `SERVICE_ISSUE*` |
| Web | `apps/frontend/src/app/(app)/service/**`, `src/lib/api.ts`, locales |
| Mobile | `apps/mobile/lib/features/service/**`, router tab |
| Route auth | `route-authorization.baseline.ts` entries for every new controller method |
| Seed | `seed-platform.ts` entitlement default false; no add-on until a price is chosen |

---

## Tests

Pure state machine in `service-transitions.ts` + spec: every legal
transition, every guard failure (`PHOTO_STEP_MISSING`, `BILL_NOT_COLLECTED`,
cancel-after-spare refused).

Service layer (mocked Prisma, same style as `warranty-claims.service.spec.ts`
and `warehouse-transfers`):

- Complaint create finds vs creates CustomerObject by serial
- Assign refuses an employee with no `user_id`
- Issue spare decrements bag/SC stock, writes `SERVICE_ISSUE`, refuses
  other technician’s bag (`NOT_BAG_OWNER`)
- Photo UPLOAD rejected for tech-only caller
- Estimate uses consumed spares + visit + labour; warranty zero-total
  auto-confirms; `BILL_STALE` after a later spare
- Confirm posts `service_invoice` credit and raises `due_balance`; collect
  posts `customer_payment` and lowers due; `POSTING_CONTRACT` tuples exist
- Second complaint on an in-flight object returns `OBJECT_HAS_OPEN_JOB`
- Close refused until photos + ack + bill
- Tenant isolation on every findFirst

Frontend: complaints page render + New complaint validation (Jest, `fireEvent`,
no `user-event`). Mobile: widget test that the camera button does not open a
gallery picker.

`apps.test.ts` / `navigation.test.ts` / `catalog.test.ts` / money-model and
posting-contract specs must be updated in the PR that adds the keys, or CI
fails.

Do not run backend and frontend Jest in parallel.

---

## Key decisions

1. **Service is a module, not a neighbour app.** Jobs write stock and AR;
   those already live here.
2. **New aggregates, not WarrantyClaim.** Shop warranty desk stays.
3. **Technician = Employee with a login**, on the staff app. A third
   Flutter package waits until a partner (SFA) who is not a TenantUser
   needs one.
4. **Bag stock is a Warehouse** with `location_kind = TECHNICIAN_BAG`.
   Transfers stay the replenishment document. Issue-to-job is new.
5. **v1 flow is White Goods home service only**, hard-coded. Schema keeps
   `goods_class`, `service_type`, and `parent_work_order_id` so v2 does
   not rewrite tables.
6. **Photos are mandatory gates, not attachments.** Close reads the step
   set. Storage uses `storage_key` via `uploadBuffer()` so they can be
   deleted (unlike voucher URLs).
7. **Thin charges in v1** (price list + two rates). The OEM Excel engine
   waits on files we do not have.
8. **Spare movements skip GL; the bill posts.** Matches warehouse-transfer
   inventory and sale-like revenue. Warranty expense is a v2 rule.
9. **Customer confirm is a bill status**, recorded by SC (or OTP). No
   customer portal in v1.
10. **`premiumService` default false.** Existing shops do not see Service
    until a plan or add-on grants it. Platform switch off hides it globally.
11. **Credit-then-collect** for non-warranty bills: confirm raises customer
    due like a credit sale; collect is `customer_payment`. Tenders are the
    concern SC’s methods.
12. **Dispatcher “GL” is a permission set**, never named General Ledger in
    the UI. Copy: “Dispatcher” / “Service supervisor”.
13. **Registering store ≠ concern SC.** Complaint.store_id is intake;
    WO.store_id is the SC that owns the job. Sales-only POS must pick an SC.
14. **One in-flight WO per object.** `409 OBJECT_HAS_OPEN_JOB`.
15. **No `WAITING_PARTS` in v1.** Short stock refuses the issue.
16. **Warranty is the whole job in v1.** `physicalDamage` or expired date →
    NON_WARRANTY and a normal bill. WARRANTY bills are always total 0.
    Part-level free/paid waits on the Excel engine.
17. **Estimate is a full rebuild** of consumed spares + visit + labour
    while DRAFT/ESTIMATED. CONFIRMED is frozen (`BILL_STALE` / VOID).
18. **Object Excel never creates customers.** Unknown phone or sku skips
    the row. Duplicate serial skips; it does not rewrite.
19. **VOID keeps the bill row**, calls `voidAutoPostedVoucher`, reverses
    due, and leaves a partial unique so a new estimate can insert a fresh
    bill. COLLECTED bills are not voidable in v1.
20. **CCT type is `SERVICE_INVOICE`**, not `CREDIT_SALE`. Confirm at
    `total` 0 posts nothing.
21. **`service_invoice` bootstraps credit only.** Collect uses
    `customer_payment`.
22. **Spare return REVALUEs** at the issued line’s snapshotted `unit_cost`.
    Issue is QUANTITY_ONLY.
23. **Jobs is a first-class mobile shell tab.** `MobileAccess.jobs` keeps
    a technician-only login off `/no-crm`.
24. **Warranty mode is server-computed.** Spare-before-diagnose is
    refused. Diagnose-after-spare is refused.

---

## Open questions (do not block v1; lock before implementation if answered)

1. **Plan vs add-on price** for `premiumService`. Until then the flag exists
   and only platform admin / seed can grant it. Recommend an add-on like
   Manufacturing (`premiumManufacturing`) rather than folding into Business.
2. **Client Excel column layout** for part prices and warranty-by-part.
   v1 ignores part-level free/paid except `physicalDamage`.
3. **Whether POS should open a complaint from a receipt serial in one tap.**
   Nice; not required. Serial lookup on the New Complaint page covers it.
4. **Push for assignment.** Ship list+banner first if FCM event types are
   closed.

---

## Implementation order (after this spec is approved)

Plans go in `docs/superpowers/plans/` via writing-plans. Suggested PR
slices, each mergeable:

1. **Foundation** — entitlement, platform switch, permissions, nav, empty
   `/service` hub, schema tables with no behaviour.
2. **Installed base + complaints + WO OPEN/ASSIGNED** — web only.
3. **Spares** — issue/return, bag warehouse, stock movements.
4. **Photos + diagnosis + close guards** (web upload).
5. **Bills + posting + collect.**
6. **Technician Jobs tab** (camera, mine=1, OTP).
7. **Excel templates + print + i18n leftover locales.**

Loan Process, Brown Goods, SFA settlement, and the charge engine each get
their own spec later.
