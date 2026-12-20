# Education (school) v1 — staff SIS on ERP71

**Date:** 2026-12-20
**Status:** Approved 2026-12-20; v1 implemented on `feat/education-school-v1`
**Asked as:** add a set of features to cover academic institutions; then
**school (or similar)** with teacher, student, subject/course, exam, result,
fees, attendance; then **school staff members for now**; then **fees are
handled by office**; then **class schedule is needed** and **fee heads
must be manageable** (Tuition, Library, Lab, …); then **some schools use
grades (their own definition), some use marks only, and some define a
weighted split** (class test, attendance, mid year, final, …); then **a
teacher may take 5 class tests and count the best 3**; then **a deadline
for teachers to enter marks for a particular exam**. Approach **1** (new
Education app on the same tenant) was picked.

---

## Approaches

Three ways were on the table:

1. **New `education` business app on this tenant** (picked). Same shape as
   Service: `APP_REGISTRY` module, plan entitlement, platform switch, sidebar,
   Nest module, Prisma models that reuse `Customer` (guardian / payer),
   `Employee` (teacher), payment methods, print templates, SMS, and the
   posting engine. Students, years, classes, sections, offerings, attendance,
   exams, fee charges, and a weekly class schedule are new aggregates. One
   database, one AR ledger.
2. **Hang school data off Customers and Sales.** The student is a customer,
   the class is a group, a fee is a sale. Rejected: a student is not the
   billed party, an enrollment is per year, a teacher must see only 7-B, and
   a report card is not an invoice line.
3. **Business-type template only** (`EDUCATION` onboarding that renames
   Customers and Products). Rejected: a school cannot run a year, a register,
   or an exam on a product catalog.

---

## Problem

Private schools (and similar: kindergarten through higher secondary, English
medium, coaching that still runs as class+section) keep students, registers,
marks, and fees in Excel plus a bKash number. ERP71 is a retail SME ERP. It
already has branches, employees, payroll, customer AR, bKash/Nagad, print
letterheads, WhatsApp/SMS, and approvals. It has no academic year, no
student, no section register, no markbook, no class routine, and no
tuition charge.

The pain this v1 exists to kill: **the office types the same child into a
register, a fee notebook, and a marks sheet**, and **the class teacher has
no screen that is only their section**.

---

## Goals

v1 ships one complete **staff** loop on one tenant, class-and-section school:

1. Set up an **academic year**, **classes**, **sections**, **subjects**, and
   **offerings** (this subject, this section, this year, this teacher).
2. Publish a **weekly class schedule** (bell periods × weekday → offering
   + room). Teachers see their own week; office sees every section and
   clash.
3. **Admit a student** with a **guardian** who is the billed `Customer`.
   Enroll them in one section for the year. Assign a class teacher and
   subject teachers.
4. **Manage fee heads** (Tuition Fee, Library Fee, Lab Fee, …) and attach
   amounts to a class fee plan. **Office collects** against those heads.
   Due list, receipt print, SMS reminder.
5. **Class teacher marks the daily register** (Present / Absent / Late /
   Leave). Absent can SMS the guardian.
6. **Results.** Office defines whether this term shows **marks**, **grades**
   (their own scale), or both, and how the total is built (e.g. class
   test 10% + attendance 10% + mid 30% + final 50%). Subject teacher
   enters the mark components. Office publishes. **Report card** prints
   on the school letterhead.

Success is: an office user can admit a child, put 7-B on a weekly routine,
collect this month’s tuition + library + lab as separate heads, set a
term’s grade scale and mark split, and print a report card; a class
teacher can open today’s periods and save the register; a subject
teacher can enter each mark component — without leaving ERP71 and
without a parent login.

---

## Non-goals (v1)

- Parent portal, student login, Shop app, storefront enrollment, online pay.
- Period attendance, substitute teacher, homework, LMS. The **weekly
  schedule** is in v1; marking present/absent stays one row per student
  per day.
- Transport, hostel, library *inventory*, board (SSC/HSC) registration, NCTB subject packs.
- Teacher collecting fees, teacher seeing dues, teacher fee-share.
- Automatic late-fine cron. An extra charge is an office POST (see Fees).
- TERM-recurring fee heads (v1 is ONCE and MONTHLY).
- Using `Sale` / `Product` / POS for tuition.
- Using HR `AttendanceRecord` / punches for students.
- A new Flutter surface. Teachers use the web app (phone browser is fine).
- Configurable workflow engine. v1 is one hard-coded school.
- `BUSINESS_TYPE` `EDUCATION` starter catalog. The module is entitlement-gated.
- Stretching CRM `Lead` into admissions (a later enquiry pipeline can convert
  to a student; v1 office admits directly).
- The unbuilt parameter-driven `ApprovalRequest` engine. Waivers are an
  office permission on the charge.

Those stay later work. Schema keeps `shift` on the section and a second
guardian name/phone on the student so v2 does not rewrite tables.

---

## Who it is for

| Role (school name) | ERP71 identity | v1 permission |
|---|---|---|
| Principal / school admin | OWNER or `education_officer` + settings | `MANAGE_EDUCATION_SETTINGS`, all education perms |
| Office / accounts | Member at the campus store | `MANAGE_STUDENTS`, `COLLECT_EDUCATION_FEES`, `WAIVE_EDUCATION_FEE`, `PUBLISH_EDUCATION_RESULTS` |
| Class teacher | `Employee` with `user_id` | `EDUCATION_TEACHER` (own section register, roster, week grid) |
| Subject teacher | `Employee` with `user_id` | `EDUCATION_TEACHER` (own offering markbook + own periods) |
| Accountant | Existing `accounting_manager` | `VIEW_EDUCATION`, `VIEW_EDUCATION_FEES` (sees issued charges and receipts; does not collect) |
| Admin | OWNER / tenant_admin | all |

OWNER bypasses store-permission checks, same as everywhere else.

A teacher **must** be an `Employee` linked to a `User` to open the teacher
desk. Unlinked employees may still be named as class teacher or subject
teacher on the offering (for the printed report card) and cannot sign in.

A caller who holds `EDUCATION_TEACHER` and does **not** hold
`MANAGE_STUDENTS` is **assignment-scoped**: lists and writes are only for
sections where they are class teacher, and offerings where they are subject
teacher. They never see fee screens (nav hidden; API 403).

Office never needs an assignment. Their lists follow existing branch
visibility (`store_id` on the section / student).

---

## Placement

New business app `education`, sold like Service / Manufacturing.

| Surface | Detail |
|---|---|
| Entitlement | `premiumEducation` in `PLAN_ENTITLEMENT_REGISTRY` (`group: 'modules'`, default `false`) |
| Platform switch | `education` on `PlatformFeatures` (setting key `education_enabled`; same pair as `service`). Controllers use `PlatformFeatureGuard` + `@RequiresPlatformFeature('education')` plus `@RequiresFeature('premiumEducation')`. |
| Sidebar | Module **Education** after Service (`sortOrder` 12). Manufacturing shifts to 13, HR to 14. Existing saved layouts pick the module up via `sync-nav-layout.ts --nodes=education,…`. |
| Web routes | `/education`, `/education/students`, `/education/fees`, `/education/schedule`, `/education/attendance`, `/education/exams`, `/education/my-classes`, `/education/setup` |
| Staff Android | Unchanged. No Jobs-style tab in v1. |
| Shop app | Unchanged |

Nav ids (opaque, never rename):

```
education
  education.overview          /education
  education.my-classes        /education/my-classes
  education.students          /education/students
  education.fees              /education/fees          // office
  education.schedule          /education/schedule      // office timetable
  education.attendance        /education/attendance    // office all-sections
  education.exams             /education/exams
  education.setup             /education/setup
```

`education.my-classes` is the teacher home (this week, register, markbook).
`education.schedule` is the office editor for every section (`MANAGE_EDUCATION_SETTINGS`
or `MANAGE_STUDENTS`). A teacher-only login still sees Overview + My
classes; fees, schedule editor, and setup are hidden (they **read** their
own week on My classes).

`sync-nav-layout.ts --nodes=education,education.overview,…` after deploy for
tenants with a saved layout. Default layout gets the module from
`NAV_REGISTRY`.

Pages use `PageShell` + `PageHeader`. Lists use `DataTable`. Modals use
`ModalShell`. Money via `formatBDT()`. Primary actions `blue-600`.

Owner may hide `sales` / `inventory` via `hidden_apps` for a school that
does not retail. Education does not force `accountingOnly`.

---

## Architecture

New Nest module `apps/backend/src/education/` (controllers split by
aggregate: setup, students, enrollments, fees, schedule, attendance,
exams). One Prisma transaction per state change that moves money.

```
AcademicYear
  └── EducationClass  (catalog: "Class 7", sort_order, next_class_id?)
        └── EducationSection  (year + class + "B" + store + class_teacher)
              ├── EducationEnrollment[]  → EducationStudent + roll_no
              └── EducationOffering[]    → EducationSubject + teacher Employee
                    ├── EducationTimetableSlot[]  (weekday + period + room)
                    └── EducationExamMark[]  (per offering × result component)

EducationStudent  → guardian Customer (payer)
EducationFeeHead  (catalog: Tuition Fee, Library Fee, Lab Fee, …)
EducationFeePlan  (year + class) → EducationFeePlanLine (head, amount, recurrence)
  └── EducationFeeCharge[]  (per enrollment, per head, per period)
        └── EducationFeeReceiptLine  ← EducationFeeReceipt (tenders)
```

Reuse, do not fork:

| Existing | Role in v1 |
|---|---|
| `Customer` | Guardian / payer. Due, ledger, bKash, WhatsApp live here. |
| `Employee` + `user_id` | Teacher identity. Payroll and leave stay in HR. |
| `Store` | Campus. Section and student carry `store_id`. |
| `Account` + posting rules | Fee invoice voucher + existing `customer_payment` |
| Payment methods | Office collect tenders at the campus store |
| `issueDocumentNumber` | STU / ENR / FCH / FRC / TC numbers |
| SMS module | Absent ping and due / receipt ping |
| `uploadBuffer()` in Assets | Student photo (`storage_key`, not a naked URL) |
| Print templates | Receipt, report card, admission form, TC, class routine |
| Customer payments UI patterns | Collect screen (new education route, same tender shape) |

---

## Domain objects

### AcademicYear

```
AcademicYear
  id
  tenant_id
  name                  // "2026" or "2026-27"
  starts_on             // date
  ends_on               // date, exclusive-end allowed as inclusive last day
  is_current            // at most one true per tenant
  status                // PLANNED | CURRENT | CLOSED
  weekdays              // default SUN..THU; office ticks SAT / FRI
```

Unique `(tenant_id, name)`. Setting `is_current` clears the previous current
in the same transaction. CLOSED years stay readable (marks, fees, report
cards). Office may still collect unpaid charges on a CLOSED year; they may
not enroll new students into it (`YEAR_CLOSED`).

### EducationClass (catalog)

Tenant-wide, survives years.

```
EducationClass
  id
  tenant_id
  name                  // "Play", "Class 7", "HSC 1st year"
  sort_order
  next_class_id?        // default promotion target
  is_active
```

Unique `(tenant_id, name)`. Soft-delete (`deleted_at`). A class in use by a
section cannot be hard-deleted.

v1 does not ship a hardcoded Play–12 list. Setup starts empty; office types
the ladder. A later seed pack may offer a Bangladesh default.

### EducationSubject (catalog)

```
EducationSubject
  id
  tenant_id
  name                  // "Mathematics"
  code?                 // "MATH"
  is_active
  sort_order
```

Unique `(tenant_id, name)`. Soft-delete.

### EducationSection

The homeroom for a year.

```
EducationSection
  id
  tenant_id
  academic_year_id
  class_id
  name                  // "A", "B", "Pink"
  store_id              // campus
  class_teacher_employee_id?
  shift                 // MORNING | DAY | EVENING  (default DAY)
  capacity?             // seat cap; enroll refuses at capacity (SECTION_FULL)
  status                // ACTIVE | CLOSED
```

Unique `(academic_year_id, class_id, name)`. Class teacher is optional until
someone is assigned; the register can still be marked by office.

### EducationOffering

This subject, taught to this section, this year, by this teacher.

```
EducationOffering
  id
  tenant_id
  academic_year_id
  section_id
  subject_id
  teacher_employee_id?
  max_marks             // default 100; exam column may override
  is_active
```

Unique `(section_id, subject_id)`. Different sections of the same class may
have different teachers.

### Class schedule (weekly routine)

A repeating week, not a calendar of one-off lessons. Attendance stays
**daily** (one mark per student per date). The grid answers “who is where
which period.”

```
EducationPeriod          // bell times for the tenant (or per year — see below)
  id
  tenant_id
  academic_year_id       // periods may change next year
  name                   // "1", "2", "Tiffin"
  starts_at              // time-of-day, tenant timezone
  ends_at
  sort_order
  is_break               // true = tiffin; cannot place an offering

AcademicYear also stores:
  weekdays               // int[] or enum[]  default [SUN, MON, TUE, WED, THU]
                         // English-medium office ticks SAT on as well

EducationTimetableSlot
  id
  tenant_id
  academic_year_id
  section_id
  weekday                // SUN..SAT, must be in year.weekdays
  period_id
  offering_id            // subject + teacher for that section
  room                   // free text, "Lab 2" / "101". Not a Room entity.
```

Unique `(section_id, weekday, period_id)` — one class in a cell.
Break periods refuse a slot (`PERIOD_IS_BREAK`).

**Teacher clash:** saving a slot whose offering’s `teacher_employee_id` is
already in another slot at the same `weekday` + `period_id` (any section,
this year) is `409 TEACHER_CLASH` with the other section id. Office must
pick a different period or teacher. Unassigned-teacher offerings do not
clash.

**Room clash:** when `room` is non-empty, a second slot with the same
trimmed room, weekday, and period is `409 ROOM_CLASH`. Empty room skips
the check.

Office edits the grid (Setup periods + `/education/schedule`). Teachers
**read** their week on My classes; they cannot move periods.

Print: section routine and teacher routine on letterhead
(`PrintDocType` `EDUCATION_TIMETABLE`). Office and the assigned teacher
may print.

No substitute, no one-off date override, no period-level attendance in v1.
A missing slot is a free period.

### EducationStudent

The child. Survives every year. Not a `Customer` and not an `Employee`.

```
EducationStudent
  id
  tenant_id
  student_number        // document type EDUCATION_STUDENT, prefix STU
  name
  date_of_birth?
  gender?               // MALE | FEMALE | OTHER  (plain string)
  photo_storage_key?
  photo_url?            // derived display URL
  blood_group?
  address?
  store_id              // home campus
  guardian_customer_id  // required, the payer
  second_guardian_name?
  second_guardian_phone?
  admission_date
  status                // ACTIVE | INACTIVE | LEFT | ALUMNI
  notes?
```

Unique `(tenant_id, student_number)`. Guardian is a real `Customer`
(`INDIVIDUAL`). Creating a student from the admit form **finds or creates**
that customer by phone (existing customer picker + quick-create). One
customer may be guardian for many students. Changing the guardian is an
office edit; unpaid charges stay on the customer they were issued to
(they do not silently move).

No `User` on the student in v1.

### EducationEnrollment

One row per student per academic year: which section, which roll.

```
EducationEnrollment
  id
  tenant_id
  enrollment_number     // EDUCATION_ENROLLMENT, prefix ENR
  student_id
  academic_year_id
  section_id
  roll_no               // integer, unique per section
  status                // ENROLLED | PROMOTED | REPEATED | TRANSFERRED | LEFT
  enrolled_on
  left_on?
```

Unique `(student_id, academic_year_id)` — one section per year.
Unique `(section_id, roll_no)` among ENROLLED rows.

Admit = create student (if new) + enrollment in the current year.

Office enrollment commands in v1 (all on the student / section, not the
teacher desk):

| Command | Old row | Student | New row |
|---|---|---|---|
| Promote | PROMOTED | ACTIVE | ENROLLED in next class/section of the target year |
| Repeat | REPEATED | ACTIVE | ENROLLED in the same class (chosen section) of the target year |
| Transfer out / Leave | TRANSFERRED or LEFT | LEFT | none |
| Mark alumni (graduated, no next class) | PROMOTED | ALUMNI | none |

Leave and transfer set `left_on`. Remaining **SCHEDULED** charges for that
enrollment are cancelled (status VOID, never posted). **ISSUED** unpaid
charges stay due on the guardian; office waives if the school writes them
off. Already-paid receipts never reverse on leave.

Promote default target is `class.next_class_id` plus a section the office
picks. Repeat is a separate action, not “promote to the same class”.

### Attendance (students)

```
EducationAttendance
  id
  tenant_id
  enrollment_id
  date                  // date, tenant timezone
  status                // PRESENT | ABSENT | LATE | LEAVE
  marked_by_user_id
  absent_sms_sent_at?
```

Unique `(enrollment_id, date)`. This is a **new ledger**. HR punches stay
for staff.

Grain in v1: **one mark per student per calendar day** for the section
(morning register). Period attendance waits.

Saving a register is a bulk upsert for the section+date. Default on first
open: all PRESENT. Office and the class teacher may save. Subject teachers
do not mark the register.

Absent SMS: when a row **becomes** ABSENT and `absent_sms_sent_at` is null
and the guardian customer has a phone and the tenant has SMS credits, send
once and stamp `absent_sms_sent_at`. Re-saving Present later does not unsend.
A later v2 can add a “notify again”.

Month-end % for a student in a date range:

```
present_weight = PRESENT + LATE + 0.5*LEAVE
percent = present_weight / (days in range excluding none — every enrolled
          day with a row, plus unmarked days count as absent once the
          register for that date was saved for the section)
```

Unmarked days (no row, and the section has no saved register that date)
are **outside the base**, so a class that has not started does not show
0%. Once any student in the section has a row that date, missing rows for
the others count as ABSENT for the percentage. Builder implements that
exactly; tests pin it.

### Fees

Fee **heads** are a tenant catalog the office manages. They are not
hard-coded. Tuition Fee, Library Fee, Lab Fee, Admission, Exam, Transport
(even if transport ops are v2) are rows the office adds.

```
EducationFeeHead
  id
  tenant_id
  name                  // "Tuition Fee", "Library Fee", "Lab Fee"
  code?                 // "TUI", "LIB" — optional, for receipts
  is_active
  sort_order
  deleted_at?           // soft-delete; revive on recreate of the same name
```

Unique `(tenant_id, name)` among non-deleted. Setup › Fee heads: add,
rename (only when no ISSUED charge uses it — otherwise rename is allowed
as a label change and historical receipts show the **current** name),
reorder, deactivate. Deactivate hides it from new plan lines; existing
SCHEDULED/ISSUED charges keep the head.

**Cannot hard-delete** a head that has a plan line or any charge
(`HEAD_IN_USE`). Deactivate instead. Recreate of a deactivated name
revives it.

No default rows. Empty state: “Add Tuition Fee, Library Fee, Lab Fee, …”.
A plan cannot be saved with zero lines.

```

EducationFeePlan
  id, tenant_id, academic_year_id, class_id, store_id?
  // store_id null = all campuses

EducationFeePlanLine
  id, plan_id, head_id
  amount                  Decimal
  recurrence              // ONCE | MONTHLY
  due_day                 // 1–28, for MONTHLY (day of month)
  // ONCE: due_on = enrollment.enrolled_on (or plan-level once_due_on)

EducationFeeCharge
  id
  tenant_id
  charge_number           // EDUCATION_FEE_CHARGE, prefix FCH
  enrollment_id
  student_id              // denorm for lists
  customer_id             // guardian at issue time
  store_id
  head_id
  period_key              // "ONCE" | "2026-04" (YYYY-MM)
  due_on
  amount
  status                  // SCHEDULED | ISSUED | PART_PAID | PAID | WAIVED | VOID
  issued_at?
  voucher_id?
```

Unique `(enrollment_id, head_id, period_key)`. Ad-hoc extra charges use
`period_key = "ADHOC:" + charge id` so they never collide with ONCE/MONTHLY.

**Campus on money documents** is the **section’s** `store_id`. Admit copies
that onto the student when the student is new. Body `storeId` must match
the section campus or is omitted (`STORE_MISMATCH`). An existing guardian
`Customer.store_id` is left alone (customer visibility stays whatever it
was). New guardian customers get `store_id` = section campus. Charges and
receipts always use the enrollment’s section campus — that is the tender
strip and the FCH/FRC series.

**Which fee plan:** unique `(academic_year_id, class_id, store_id)` with
`store_id` null meaning tenant-wide. At enroll / Issue, pick the
campus-specific plan if it exists, else the tenant-wide plan. No plan:
enroll still succeeds; Issue is a no-op for that class (`PLAN_MISSING` on
the strip, not a 409). Saving a second plan for the same year+class+store
is `409 PLAN_EXISTS`.

**Issue, not generate, is what moves money.** On enroll (slice 2+):

- ONCE lines → SCHEDULED charges, then **auto-issued**.
- MONTHLY lines → one SCHEDULED charge per month from the month of
  `enrolled_on` through the month of `year.ends_on`, inclusive. Months
  **before** `enrolled_on` are not created (mid-year admit is not billed
  backwards). They stay SCHEDULED until issued.

**Issue upserts** from the current resolved plan before flipping status:
missing SCHEDULED rows are created (new head, plan added after enroll,
Excel admits from slice 1); SCHEDULED amounts refresh from the plan;
already ISSUED / PART_PAID / PAID / WAIVED amounts are never rewritten.

Office action **Issue fees** for a class + month (or “all due through
today”) upserts then flips SCHEDULED → ISSUED, posts `education_invoice`
/ credit, and raises `Customer.due_balance` on `customer_id`. A daily
cron in the existing notifications job may call the same issuer for
`due_on <= today` so the office is not the bottleneck; the button still
exists.

Office may **add an extra charge by hand** (`POST /education/fees/charges`):
enrollment, head, amount, due_on. That row is ISSUED immediately (ONCE
ad-hoc). This is how a late fine or a book charge lands in v1.

Issuing a fee charge **does not** run `assertCustomerCreditForSale`.
School fees always raise due. `Customer.credit_enabled` / `credit_limit`
are unused for this event.

```
EducationFeeReceipt
  id
  tenant_id
  receipt_number          // EDUCATION_FEE_RECEIPT, prefix FRC
  customer_id
  store_id
  received_on
  total
  created_by
  // tenders: reuse the document-tender shape (payment_method_id, amount,
  //          bank_name, reference_no, instrument_date)

EducationFeeReceiptLine
  receipt_id, charge_id, amount
```

Collect is office-only and is **on the guardian** (`customerId`). Default
allocation is FIFO across **all** that customer’s ISSUED / PART_PAID
education charges (every child), oldest `due_on` first, then
`charge_number`. The office may tick specific charges instead (one child,
or one head). One receipt may cover two siblings. Each receipt line
stores `charge_id` (and therefore the student). Partial pay is allowed.
Collect posts existing `customer_payment` and lowers `due_balance`.
Receipt print uses `EDUCATION_FEE_RECEIPT` and lists student + head per
line.

Sales › Customer payments (and any other generic `recordCreditPayment`
path) **must not** silently leave education charges ISSUED while AR is
cleared. v1 rule: if the customer has unpaid ISSUED / PART_PAID
`EducationFeeCharge` rows, a generic customer payment is refused
(`PAY_VIA_EDUCATION`). The office collects on `/education/fees`. Service
bills are unchanged. A mixed retail+school customer pays shop dues on
the sales screen only when they have **no** open education charges.

Waiver: office with `WAIVE_EDUCATION_FEE` sets remaining amount to WAIVED,
calls `voidAutoPostedVoucher` if ISSUED and never paid, reverses due for
the unpaid remainder. PART_PAID may waive the rest (no voucher void; a
small JOURNAL / adjustment via the same education_invoice void-remainder
path — builder picks the existing void helper; tests pin due math). VOID
is for a charge issued in error with zero collected.

Due SMS: office button on the due list, existing SMS credits, to the
guardian phone. No parent app.

### Exams and results

Three knobs, all office-owned, all per **exam term** (a report-card moment
such as 1st Term or Annual):

1. **What to print:** marks, grades, or both.
2. **What a grade means:** a named scale the school defines (A+/GPA, or
   Distinction/Credit/Pass, or anything else).
3. **How the total is built:** weighted components (class test, attendance,
   mid year, final exam, …).

```
EducationGradeScale
  id, tenant_id, name, is_active
  // "Primary A+", "SSC GPA 5.00", "Pass / Merit / Distinction"

EducationGradeBand
  scale_id
  min_percent, max_percent   // inclusive, no overlap
  letter                     // "A+", "F", "Distinction"
  gpa?                       // 5.00 … 0.00; omit if the school does not use GPA
  sort_order

EducationExamTerm
  id, tenant_id, academic_year_id
  name                       // "1st Term", "Annual"
  starts_on, ends_on
  result_mode                // MARKS | GRADES | BOTH
  grade_scale_id?            // required when GRADES or BOTH (`SCALE_REQUIRED`)
  class_ids[]                // empty = every class this year
  marks_due_at?              // optional; teachers cannot write after this
  status                     // DRAFT | OPEN | PUBLISHED
  published_at?, published_by?

EducationResultComponent     // the distribution, locked at OPEN
  id, term_id
  name                       // "Class test", "Attendance", "Mid year", "Final"
  source                     // MARKS | ATTENDANCE
  weight_percent             // Decimal; all components on the term sum to 100
  max_marks                  // MARKS only, default 100
  attempt_count              // MARKS only, default 1, max 12
  count_best                 // MARKS only, default 1, 1 ≤ count_best ≤ attempt_count
  marks_due_at?              // optional override; else term.marks_due_at
  sort_order

EducationOfferingAttemptRule // optional per-subject override while OPEN
  term_id, offering_id, component_id
  attempt_count
  count_best

EducationExamColumn          // one per offering × MARKS component, created at OPEN
  id, term_id, offering_id, component_id
  max_marks                  // copy of component.max_marks (offering may not override in v1)

EducationExamMark
  id, tenant_id, column_id, enrollment_id
  attempt_no                 // 1..attempt_count for that offering+component
  marks?                     // null = not entered
  is_absent
  entered_by, entered_at
```

Unique `(column_id, enrollment_id, attempt_no)`. Unique
`(term_id, offering_id, component_id)` on columns. Unique
`(offering_id, component_id)` on the attempt rule.

**Grade scales** are a Setup catalog, like fee heads. Several scales per
tenant; a term picks one. Bands must cover 0–100 without overlap
(`BANDS_INVALID`). No hard-coded letters in application code.

A **starter scale** is created on first Setup open if none exists
(Bangladesh A+ = 80–100 GPA 5.00 down to F). The office may edit it,
duplicate it, or ignore it. A MARKS term never needs a scale.

**result_mode**

| Mode | Teacher enters | Report card |
|---|---|---|
| MARKS | numbers | numbers only, no letter/GPA, no legend |
| GRADES | numbers (still) | letter (+ GPA if the scale has it). Raw component numbers optional on the card as a second line |
| BOTH | numbers | numbers and letter/GPA, plus the scale legend |

Nobody types a letter in v1. Grade is always derived from the weighted
percent. `result_mode = GRADES` with no scale is `SCALE_REQUIRED`.

**Components (distribution).** DRAFT is when the office sets them. Default
on a new term: one row, name `Exam`, source MARKS, weight 100, max 100.
That is the whole product for a school that only wants “out of 100”.

A fuller term:

```
Class test     MARKS        10%   out of 25
Attendance     ATTENDANCE   10%
Mid year       MARKS        30%   out of 100
Final exam     MARKS        50%   out of 100
```

OPEN refuses unless weights sum to 100 (`WEIGHTS_NOT_100`) and every MARKS
row has `max_marks > 0`. Components cannot be added, removed, or have
weights changed after OPEN (`COMPONENT_LOCKED`). Rename of a label is
allowed in OPEN. `attempt_count` / `count_best` on the component are set
in DRAFT; after OPEN the **offering override** is how a teacher changes
them (below).

**ATTENDANCE component** is computed, never typed. It uses the same daily
register percent already specified, over `term.starts_on`–`ends_on`. It
is the same figure for every subject in that section for that term. No
column, no markbook cell. Preview on the markbook and freeze the number
onto the published report card (so later register edits do not rewrite a
published card). Store the frozen percent on publish
(`EducationPublishedAttendance` per enrollment+term, or a JSON snapshot
on the term — builder picks; tests pin “publish then change register →
card unchanged”).

**Best N of M (class tests).** A MARKS component is one score by default
(`attempt_count = 1`, `count_best = 1`). A math teacher who runs five
class tests and wants the best three **opts in on that offering** while
the term is OPEN:

```
PATCH /education/exam-columns/:id/attempts
  { attemptCount: 5, countBest: 3 }
```

The subject teacher of that offering or office (`MANAGE_STUDENTS`) may
set it. `1 ≤ countBest ≤ attemptCount ≤ 12`. ATTENDANCE components
ignore this. Default for every other subject stays one cell.

Office may also set `attempt_count` / `count_best` on the **component**
in DRAFT so every subject starts with “5 tests, best 3”. Teachers who
only give one test then PATCH their offering back to `{1, 1}`.

Increase is always allowed while OPEN. Decrease is refused if any mark
exists on an attempt_no that would disappear (`ATTEMPTS_IN_USE`). Locked
at PUBLISH.

Scoring is **automatic highest K**, not the teacher ticking which three
count. Each attempt percent is `0` if absent or null, else
`100 * marks / max_marks`. Sort descending, take `count_best`, average
them. That is the component percent.

Example: tests 18, 12, 20, 9, 16 out of 25 → percents 72, 48, 80, 36, 64
→ best 3 = 80, 72, 64 → component = 72.0%. The 10% class-test weight
then applies as usual.

Null slots count as 0, so three filled tests and two blanks with
count_best 3 keep those three (the zeros are the ones dropped). One
filled test with count_best 3 averages that score with two zeros —
teachers who will not sit five tests must set count_best down, or leave
the default 1/1.

**Subject percent** (one offering, one student, one term):

```
attempt_pct               = 0 if is_absent or marks is null
                          = 100 * marks / column.max_marks  otherwise
component_pct(MARKS)      = average of the best `count_best` attempt_pcts
                            (single attempt ⇒ that one percent)
component_pct(ATTENDANCE) = register percent for that enrollment
subject_pct               = Σ component_pct * (weight_percent / 100)
letter / gpa              = band where min_percent ≤ subject_pct ≤ max_percent
```

Publish is allowed with blanks; they stay 0. Office can require
completeness later; v1 does not.

The report card prints the **collapsed** component score (and
“best 3 of 5” as a hint when `attempt_count > 1`). The five raw tests
stay on the markbook, not on the card.

**Term lifecycle:** DRAFT (mode, scale, components, class filter) → OPEN
(creates a column per active offering in `class_ids` × each MARKS
component; teachers enter) → PUBLISH (locks marks, freezes attendance
snapshots, office only, `PUBLISH_EDUCATION_RESULTS`). Re-open is v2.
DRAFT terms do not appear on the teacher desk.

**Who types marks:** the offering’s subject teacher (`EDUCATION_TEACHER`,
assignment-scoped) **or** office (`MANAGE_STUDENTS`). A missing teacher
must not block report cards. Publish stays `PUBLISH_EDUCATION_RESULTS`
only. Class teachers do not enter other subjects’ marks unless they are
also that offering’s teacher or they hold `MANAGE_STUDENTS`.

**Marks deadline.** Office may set `marks_due_at` on the term (one clock
for the whole exam) and optionally a later or earlier clock on a
component (class tests Friday, final on the 20th).

```
effective_due(component) = component.marks_due_at ?? term.marks_due_at
```

No due date means teachers may enter until PUBLISH (same as today).
`marks_due_at` is a datetime in the tenant’s timezone.

After `now > effective_due`:

| Caller | PUT marks / PATCH attempts |
|---|---|
| Teacher (`EDUCATION_TEACHER` only) | `403 MARKS_DEADLINE` |
| Office (`MANAGE_STUDENTS`) | still allowed, until PUBLISH |
| Publish | still office-only, any time after OPEN |

Office may change or clear the deadline while the term is OPEN. Setting
it to a past instant is the “close the markbook now” valve without
publishing. PUBLISH still locks everyone, deadline or not.

ATTENDANCE components have no teacher entry, so their `marks_due_at` is
ignored.

My classes lists each open offering with its next due instant
(`due 20 Dec 16:00` / `overdue`). No new push channel in v1.

Report card print (`EDUCATION_REPORT_CARD`): student, section, term,
`result_mode` decides columns. Each subject shows component scores that
the mode allows, the weighted total, and grade if mode says so. MARKS
terms omit the legend. GRADES/BOTH print the scale legend. Office prints;
teacher may print for their section after PUBLISHED.

Per-subject **weight** overrides (PE 100% practical vs Math with a final)
are v2. v1 distribution names and weights are the same for every offering
on that term; only `attempt_count` / `count_best` may differ per offering.

Transfer certificate (`EDUCATION_TC`) and admission form
(`EDUCATION_ADMISSION`) are letterhead letters from the student detail,
office only.

---

## Posting

New event type `education_invoice`. **Bootstrap only the credit rule**
(`condition_key: payment_mode`, `condition_value: credit`). Collect uses
existing `customer_payment` rules.

- Dr AR
- Cr **Tuition Income** (new default account `410103`, sibling of Sales
  Revenue `410101` and Service Revenue `410102`)

No VAT on tuition in v1 (schools are typically out of VAT). Do not follow
sale tax settings. If a tenant needs VAT later, that is a new rule.

Add the tuples to `POSTING_CONTRACT` and `MONEY_MODEL_CONTRACT` in the same
PR as the first `autoPostFromRules` call. `sync:accounting` bootstraps the
Tuition Income account and the **one** credit `education_invoice` rule.

CCT type is `EDUCATION_INVOICE`, not `CREDIT_SALE`. Issue at `amount` 0
posts nothing.

---

## Document numbering

Add `EDUCATION` to `NUMBERING_DOC_GROUPS` (label "Education"). Add to
`NUMBERING_DOC_TYPES` with group `EDUCATION`:

| Type | Prefix | Scopes |
|---|---|---|
| `EDUCATION_STUDENT` | STU | TENANT |
| `EDUCATION_ENROLLMENT` | ENR | TENANT, STORE |
| `EDUCATION_FEE_CHARGE` | FCH | TENANT, STORE |
| `EDUCATION_FEE_RECEIPT` | FRC | TENANT, STORE |

PrintDocType (in `print-templates.dto.ts`): `EDUCATION_FEE_RECEIPT`,
`EDUCATION_REPORT_CARD`, `EDUCATION_TC`, `EDUCATION_ADMISSION`,
`EDUCATION_TIMETABLE`.

---

## Permissions

Add to `StorePermission`:

```
VIEW_EDUCATION
MANAGE_STUDENTS
EDUCATION_TEACHER
VIEW_EDUCATION_FEES
COLLECT_EDUCATION_FEES
WAIVE_EDUCATION_FEE
PUBLISH_EDUCATION_RESULTS
MANAGE_EDUCATION_SETTINGS
```

Coarse sets: `EDUCATION_READ` = VIEW; `EDUCATION_OFFICE` = students + fees
+ publish; `EDUCATION_TEACH` = teacher; `EDUCATION_ADMIN` = settings.

Role templates:

| Template | Grants |
|---|---|
| OWNER / tenant_admin | all |
| New `education_officer` | all education perms except none of HR/sales |
| New `education_teacher` | `VIEW_EDUCATION`, `EDUCATION_TEACHER` |
| accounting_manager | `VIEW_EDUCATION`, `VIEW_EDUCATION_FEES` |

`PERMISSION_BACKFILL_GROUPS` gets an `education` group that applies only
when the role holds none of the new keys. Existing shops do not silently
gain Education.

`NAV_PERMISSIONS`: module tagged `EDUCATION_ANY` (every education perm).
My classes is `EDUCATION_TEACHER` or `MANAGE_STUDENTS`. Fees is
`VIEW_EDUCATION_FEES` or `COLLECT_EDUCATION_FEES`. Setup is
`MANAGE_EDUCATION_SETTINGS`.

Teacher API: `EDUCATION_TEACHER` without `MANAGE_STUDENTS` sees **assigned
to me** only. The list endpoints ignore `storeId=all` for that caller.

**Issue vs collect:** both are `COLLECT_EDUCATION_FEES`. Raising AR is a
money action, not a registrar action. `VIEW_EDUCATION_FEES` is read-only
(accountant). `MANAGE_STUDENTS` without collect cannot Issue. Ad-hoc
`POST /fees/charges` is also `COLLECT_EDUCATION_FEES`. Waive stays
`WAIVE_EDUCATION_FEE`.

---

## API

All routes: JWT + tenant interceptor + `@RequiresFeature('premiumEducation')`
+ `@RequiresPlatformFeature('education')` + store permission. Prefix
`/education`.

```
# Setup
GET/POST/PATCH  /education/years
POST            /education/years/:id/make-current
GET/POST/PATCH  /education/classes
GET/POST/PATCH  /education/subjects
GET/POST/PATCH  /education/sections
GET/POST/PATCH  /education/offerings
GET/POST/PATCH  /education/periods          // bell times for a year
PATCH           /education/years/:id        // includes weekdays
GET/POST/PATCH  /education/fee-heads        // catalog: Tuition, Library, Lab, …
GET/POST/PATCH  /education/fee-plans
GET/POST/PATCH  /education/grade-scales     // named scales + bands

# Schedule (office writes, teacher reads own)
GET             /education/schedule?sectionId=&teacherEmployeeId=
PUT             /education/schedule/slots   { sectionId, weekday, periodId, offeringId, room? }
DELETE          /education/schedule/slots/:id

# Students
GET             /education/students?search=&yearId=&sectionId=&status=
POST            /education/students          // admit: student + enrollment
GET             /education/students/:id
PATCH           /education/students/:id
POST            /education/students/:id/photo
POST            /education/enrollments       // existing student, new year
POST            /education/sections/:id/promote   { targetYearId, targetSectionId, studentIds[] }
POST            /education/sections/:id/repeat    { targetYearId, targetSectionId, studentIds[] }
POST            /education/enrollments/:id/leave  { status: "LEFT" | "TRANSFERRED", leftOn? }

# Fees (office)
GET             /education/fees/charges?status=&sectionId=&month=
POST            /education/fees/issue        { sectionId?, month?, through?: date }
POST            /education/fees/charges      { enrollmentId, headId, amount, dueOn }  // ad-hoc, ISSUED
POST            /education/fees/collect      { customerId, storeId, tenders[], chargeIds?[] }
GET             /education/fees/receipts
POST            /education/fees/charges/:id/waive
POST            /education/fees/due-sms      { chargeIds[] }

# Attendance
GET             /education/attendance?sectionId=&date=
PUT             /education/attendance        { sectionId, date, rows: [{ enrollmentId, status }] }
GET             /education/attendance/summary?sectionId=&from=&to=

# Exams
GET/POST/PATCH  /education/exam-terms       // DRAFT/OPEN: resultMode, gradeScaleId, classIds, marksDueAt, components[]
POST            /education/exam-terms/:id/open
POST            /education/exam-terms/:id/publish
GET             /education/exam-columns?termId=&offeringId=
PUT             /education/exam-marks        { columnId, attemptNo?, rows: [{ enrollmentId, marks?, isAbsent }] }
PATCH           /education/exam-columns/:id/attempts  { attemptCount, countBest }
GET             /education/report-cards/:enrollmentId?termId=

# Teacher desk
GET             /education/my-classes
```

`POST /education/students` body:

```
{
  storeId,
  name, dateOfBirth?, gender?,
  guardianCustomerId?,          // existing customer
  guardian?,                    // { name, phone, address? } quick-create
  sectionId,                    // current year section
  rollNo?,                      // next free if omitted
  admissionDate?,
  notes?
}
```

Exactly one of `guardianCustomerId` or `guardian.phone` is required.
Unknown phone creates the customer; known phone reuses it (`409` only if
the caller sent `guardianCustomerId` that belongs to another tenant).

List endpoints use `paginatedFindMany` + the sales-document filter helper
(status, store, search). Student hub strip: enrolled this year, dues
outstanding, absences today, terms open.

Errors are named codes (`YEAR_CLOSED`, `SECTION_FULL`, `ROLL_TAKEN`,
`NOT_CLASS_TEACHER`, `NOT_SUBJECT_TEACHER`, `TERM_NOT_OPEN`,
`TERM_PUBLISHED`, `CHARGE_NOT_ISSUED`, `ALREADY_ENROLLED`,
`TEACHER_CLASH`, `ROOM_CLASH`, `PERIOD_IS_BREAK`, `HEAD_IN_USE`,
`WEIGHTS_NOT_100`, `SCALE_REQUIRED`, `COMPONENT_LOCKED`, `BANDS_INVALID`,
`ATTEMPTS_IN_USE`, `MARKS_DEADLINE`) so the UI can show the next required
step.

---

## Web UI

`/education` hub: counts (students this year, fees due, absences today,
open exam term) and shortcuts, same density as `/sales`.

**Setup:** years (including weekdays), class ladder, subjects, sections
(class teacher picker = employee search), offerings grid (section ×
subject → teacher), **bell periods**, **fee heads** (add / rename /
deactivate / reorder — this is the Tuition / Library / Lab catalog),
fee plan per class (pick heads, amount, ONCE vs MONTHLY), **grade scales**
(add a scale, edit bands). Empty states tell the office the next setup
step (year → classes → section → subjects → periods → heads → plan).

**Fee heads** is a first-class Setup table, not a type-in-line on the
plan. The plan screen only **picks** existing heads. Due list, collect,
and the receipt all show the head name on every line.

**Schedule (office):** `/education/schedule` — pick section, week grid
(weekdays × periods). Cell picker = that section’s offerings + room.
Clash errors inline on the cell (`TEACHER_CLASH` / `ROOM_CLASH`). Print
routine. A second view lists a teacher’s week (read-only audit).

**Admit student:** `DocumentEntryLayout`-style page: guardian picker
(existing `CustomerSelection` + quick-create), child fields, section,
roll. Save issues ONCE fees.

**Students list:** DataTable, filters year/class/section/status, row
actions Open / Collect / Register / Print TC.

**Fees:** due list (issued unpaid), Issue month action, Collect page with
tender strip (existing payment-method shape, campus store), receipt print.
Waiver is a confirm dialog + toaster, not `window.confirm`.

**Attendance (office):** section + date, the same register grid. Summary
report is a DataTable of students with %.

**My classes (teacher):**

```
Today  ·  Sun 20 Dec
  08:00  1   7-B  Homeroom register     [ Open register ]
  08:45  2   8-A  Mathematics  Lab 2
  09:30  3   7-B  Mathematics
  10:15  Tiffin
  10:45  4   9-C  Mathematics

This week
  Sun  Mon  Tue  Wed  Thu
  1    7-B  8-A  7-B  8-A  9-C
  2    8-A  7-B  … 

My classes
  7-B  Class teacher · 42 students · register not saved today
  8-A  Mathematics   · 1st Term · due 20 Dec 16:00 · 12 / 40
  9-C  Mathematics   · Final overdue · 0 / 40
```

Register:

```
Class 7-B  ·  20 Dec 2026  ·  42 students
[ All present ]

01  Arafat Rahman      Present  Late  Absent  Leave
02  Nabila Hossain     Present  Late  Absent  Leave
Save
```

**Exams (office):** term list. DRAFT form: name, dates, **marks deadline**,
result mode (marks / grades / both), grade-scale picker, class filter,
**component table** (name, source Marks or Attendance, weight %, max
marks, optional per-component deadline). Open / Publish actions. Weights
live-sum to 100. Deadline is editable while OPEN.

Markbook (teacher or office), one offering, one OPEN term:

```
1st Term 2026  ·  Class 7-B  ·  Mathematics
Due 20 Dec 16:00                         // hidden after deadline for teachers; office still sees Save
Class test: 5 attempts, count best 3  [ Change ]

                CT1  CT2  CT3  CT4  CT5   Mid /100  Final /100  Att %  Total  Grade
01  Arafat      18   12   20   9    16    [  72  ]  [  80  ]    92     78.2   A
02  Nabila      16   10   —    14   11    [  64  ]   Absent     88     61.0   B
Save
```

“Change” is a `ModalShell`: attempt count and count-best. Default
markbook is one column per MARKS component until someone splits it.

Attendance column is read-only. Grade column is hidden when
`result_mode = MARKS`. Total is always shown (it is what publish stores).
Publish is not on this page. After the effective deadline a teacher sees
the grid read-only (`MARKS_DEADLINE` if they POST anyway). Office Save
stays. Per-component deadline greys only that column for the teacher.

i18n: new keys in all nine locales; `catalog.test.ts` will fail until they
match. Voice nav: `education`, `students`, `my-classes`, `fees`,
`schedule`.

---

## Excel import

Settings › Data Management gains two templates (same error-row report
pattern as product import):

| Template | Columns |
|---|---|
| Students | name, dob, gender, guardian phone, guardian name, section (class name + section name), roll, admission date |
| Offerings | class name, section name, subject name, teacher employee code |

Year, classes, subjects, sections, fee heads/plans, and teachers-as-employees
are created in Setup / HR first. Student import never creates a section.

Row rules (skip with that row on the error sheet):

| Case | Result |
|---|---|
| guardian phone matches a customer | reuse |
| guardian phone matches nobody | create customer from guardian name + phone |
| section name does not resolve | skip (`SECTION_NOT_FOUND`) |
| roll taken | skip (`ROLL_TAKEN`) |
| student number / same name+dob+guardian already enrolled this year | skip (`ALREADY_ENROLLED`) |

---

## Implementation order

One spec, three PRs, each shippable on `dev` with tests. Later slices
assume the earlier schema exists.

1. **Spine.** Entitlement, platform switch, nav, permissions, role
   templates, years/classes/subjects/sections/offerings, student +
   guardian + enrollment, admit UI, student list, setup UI, Excel
   students. No money, no register, no marks, no timetable yet.
2. **Office fees.** **Fee-head catalog** (add / rename / deactivate),
   plans that pick those heads, charges, issue, collect, due list,
   receipt print (head on every line), posting contract, waive, due SMS.
3. **Schedule + teacher desk.** Bell periods, weekdays, timetable slots
   with clash checks, office schedule page, teacher My classes week +
   today strip, daily register + absent SMS, exam terms, marks, publish,
   report card print.

Do not open slice 2 or 3 UI routes until their API exists (no dead nav).
Nav nodes for fees / schedule / attendance / exams / my-classes land in
the PR that implements them.

---

## Files (expected)

| Area | Path |
|---|---|
| Schema | `packages/database/prisma/schema.prisma` plus a dated migration for history; production still `db push` |
| Sync | branch of `sync-accounting` for account 410103 + rules; `sync:nav-education`; `sync:role-permissions` backfill group |
| Types | `packages/shared-types/index.ts` (permissions), `apps.ts`, `navigation.ts`, `document-numbering.ts`, `subscription-plans.ts`, locales |
| API | `apps/backend/src/education/` |
| Posting | `posting-contract.ts`, `money-model-contract.ts`, `bootstrap-accounting.ts`, `posting.utils.ts` event union |
| Web | `apps/frontend/src/app/(app)/education/**`, `src/lib/api.ts`, locales |
| Route auth | `route-authorization.baseline.ts` entries for every new controller method |
| Seed | `seed-platform.ts` entitlement default false; no add-on until a price is chosen |

---

## Tests

Pure helpers + spec:

- Roll allocation, `SECTION_FULL`, one enrollment per student per year
- Attendance percent rule (unmarked days vs saved-register missing rows)
- FIFO allocation of a receipt across charges
- Issue/waive due_balance math
- Grade band lookup; overlapping / gapped bands refused
- Component weights must sum to 100 on OPEN; locked after OPEN
- Weighted subject_pct; ATTENDANCE component equals register percent
- Best 3 of 5: highest three attempt percents averaged; null/absent = 0
- Offering override of attempts; decrease refused when higher attempts have marks
- Teacher PUT after `marks_due_at` → `MARKS_DEADLINE`; office PUT still works
- Component deadline wins over term deadline; missing due date does not lock teachers
- Publish freezes attendance; later register edits do not change the card
- MARKS mode omits letter on the report payload; GRADES still stores numbers

Service layer (mocked Prisma, same style as `warranty-claims.service.spec.ts`):

- Teacher clash and room clash on slot save; break period refuses an offering
- Fee head in use cannot be hard-deleted; deactivate hides it from new plans
- Admit finds vs creates guardian customer by phone; copies section campus
- Enroll refuses `YEAR_CLOSED`, `SECTION_FULL`, `ROLL_TAKEN`, `ALREADY_ENROLLED`
- Teacher list is assignment-scoped; office list is branch-scoped
- Teacher collect / waive / publish / setup / issue → 403
- Issue posts `education_invoice` credit and raises due; collect posts
  `customer_payment` and lowers due; `POSTING_CONTRACT` tuples exist
- Collect FIFO across siblings; tick subset; generic customer payment
  with open education charges → `PAY_VIA_EDUCATION`
- Issue does not call credit-limit assertion
- Leave VOIDs SCHEDULED, leaves ISSUED unpaid
- MONTHLY months before `enrolled_on` are absent; Issue upserts plan
- Absent SMS sends once per enrollment+date
- Office `MANAGE_STUDENTS` may PUT marks; publish locks; further PUT →
  `TERM_PUBLISHED`
- Tenant isolation on every findFirst

Frontend: admit page validation; register save; My classes empty state
(Jest, `fireEvent`, no `user-event`).

`apps.test.ts` / `navigation.test.ts` / `catalog.test.ts` / money-model and
posting-contract specs must be updated in the PR that adds the keys, or CI
fails.

Do not run backend and frontend Jest in parallel.

---

## Key decisions

1. **Education is a module, not a neighbour app.** Fees write AR; that
   already lives here.
2. **New aggregates, not Customer-as-student and not Sale-as-tuition.**
   Guardian is the `Customer`. Student is `EducationStudent`.
3. **Teacher = Employee with a login**, on the web app. No Flutter tab in v1.
4. **Class-and-section spine.** Offering is per section so 7-A Math and
   7-B Math may have different teachers.
5. **Office owns money.** `EDUCATION_TEACHER` cannot collect, waive, or
   see fee nav.
6. **v1 users are staff only.** SMS goes out; nobody logs in as a parent.
7. **Daily section register, not period attendance.** The weekly
    schedule is still in v1; it does not change how attendance is marked.
8. **Issue moves money; the monthly schedule does not.** ONCE auto-issues
   on enroll; MONTHLY waits for Issue (button + optional cron).
9. **`education_invoice` bootstraps credit only.** Collect uses
   `customer_payment`. No VAT in v1.
10. **Fee issue skips customer credit-limit checks.** Tuition is not a
    till credit sale.
11. **`premiumEducation` default false.** Existing shops do not see
    Education until a plan or add-on grants it. Platform switch off hides
    it globally.
12. **One current academic year.** Previous years remain readable.
13. **One enrollment per student per year.** Promote writes a new row.
14. **PUBLISHED terms are final in v1.**
15. **Grade scales are a catalog** the school defines. A starter A+/GPA
    scale is created once so they are not blank. Terms pick a scale, or
    none when `result_mode = MARKS`.
16. **Campus is `Store`.** Shift is a field on the section, not a second
    branch.
17. **Unlinked employees may be named as teachers** and cannot open the
    desk.
18. **Changing guardian does not move already-issued charges.**
19. **Plan vs add-on price** for `premiumEducation` is left to platform
    admin, same as Service. The flag exists default false; no add-on row
    until a price is chosen.
20. **Implementation is three PRs** (spine, fees, schedule + teacher desk)
    under this one spec.
21. **Collect is household FIFO** on the guardian, with optional charge
    ticks. One receipt may cover siblings.
22. **Generic customer payments refuse** while open education charges
    exist (`PAY_VIA_EDUCATION`). Education dues are collected on
    `/education/fees`.
23. **MONTHLY charges start at `enrolled_on`**, never months before.
    Issue upserts from the current plan; ISSUED amounts stay frozen.
24. **Leave/transfer VOID remaining SCHEDULED** and leave ISSUED unpaid
    on the guardian. Repeat is its own command.
25. **Ad-hoc extra charge** is a first-class office POST, ISSUED
    immediately.
26. **Campus is the section store.** Admit copies it; money documents
    use it; existing guardian `Customer.store_id` is not rewritten.
27. **Fee plan resolve:** campus-specific, else tenant-wide, else no
    charges. Duplicate year+class+store is refused.
28. **Office (`MANAGE_STUDENTS`) may enter marks** on an OPEN term.
    Publish stays a separate permission.
29. **Issue is `COLLECT_EDUCATION_FEES`**, same as collect.
30. **Weekly repeating timetable** (year weekdays × bell periods ×
    section). Default weekdays Sun–Thu; office ticks extra days. Room is
    a string. Teacher clash and non-empty room clash refuse the save.
    Teachers read; office writes.
31. **Fee heads are a managed catalog**, not a hard-coded enum. Office
    adds Tuition Fee, Library Fee, Lab Fee, etc. Plans pick heads. Heads
    in use are deactivated, not deleted.
32. **Results are per exam term:** `result_mode` MARKS | GRADES | BOTH,
    a chosen grade scale, and weighted components (MARKS typed, ATTENDANCE
    computed from the daily register). Default term is a single 100% Exam
    component so a marks-only school never fills a distribution grid.
    Same **weights** for every subject on that term. Grade is always
    derived from the weighted percent; nobody types a letter.
33. **Best N of M** is a MARKS-component rule (`attempt_count`,
    `count_best`), default 1/1. A teacher (or office) may override it on
    their offering while OPEN — five class tests, count the highest
    three, average those percents. Automatic highest, not hand-picked
    rows. Report card shows the collapsed score.
34. **Marks deadline** is optional on the term, overridable per MARKS
    component. After `now > effective_due`, teachers cannot enter or
    change attempts (`MARKS_DEADLINE`). Office can still enter until
    PUBLISH, and can extend or clear the deadline while OPEN. No due
    date means teachers enter until publish. No new push channel in v1.

---

## Open for the builder

- Exact Prisma field names and index list, as long as the uniques and
  statuses above hold.
- Whether `EducationFeeReceipt` tenders are a child table or JSON mirroring
  an existing document-tender helper — pick the Service bill / sale tender
  shape already in the repo.
- Cron vs office-only for monthly issue: ship the button in slice 2; add
  the cron in the same slice if the notifications job is an easy wrap,
  otherwise a follow-up inside slice 2.
- Report-card HTML: follow payslip / detailed invoice print, not a new
  PDF engine.
- Voice-nav target ids and i18n key trees, as long as all nine locales
  match.

Price of the module, Bangladesh board packs, parent app, period
attendance, substitute teachers, per-subject **weight** overrides, and
teacher-ticked “these three count” (vs automatic highest) are **not**
builder calls — they wait on a later spec.
