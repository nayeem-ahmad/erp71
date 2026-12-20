/**
 * The census that makes a missing posting path fail loudly.
 *
 * POSTING_CONTRACT starts from the calls that EXIST, so a model that moves money
 * and never calls autoPostFromRules is invisible to it — that is exactly how
 * supplier payments, depreciation, salary, and cashier payouts each silently
 * skipped the ledger for months. This registry starts from the DATA MODEL, which
 * cannot hide: every model in schema.prisma with a `@db.Decimal` field must be
 * classified here, and money-model-contract.spec.ts fails the build if one is not.
 *
 * A new model with a money column therefore cannot merge until its author decides,
 * on the record, whether it posts (`postsVia`), legitimately does not (`exempt`),
 * or should but is not wired yet (`gap`). The `gap` entries double as a live,
 * test-enforced inventory of the remaining coverage work.
 *
 * WHEN YOU ADD A MODEL WITH A `@db.Decimal` FIELD, ADD IT HERE.
 */
export type MoneyModelEntry =
    // Rows of this model drive a posting through the named event type. For a
    // model whose money is a line/among many, `postsVia` marks the PARENT that
    // posts; the lines themselves are `exempt`.
    | { model: string; postsVia: string; note?: string }
    // This model's money legitimately never posts on its own. The reason is not
    // decoration — it is the argument a reviewer checks.
    | { model: string; exempt: string }
    // This model moves money that SHOULD reach the GL but does not yet. Tracked,
    // not hidden. Keep the TODO/spec reference current.
    | { model: string; gap: string };

export const MONEY_MODEL_CONTRACT: MoneyModelEntry[] = [
    // ── Posts a voucher ──────────────────────────────────────────────────────
    { model: 'Sale', postsVia: 'sale' },
    { model: 'SalesReturn', postsVia: 'sale_return' },
    {
        model: 'SalesExchange',
        postsVia: 'sale',
        note: 'A higher replacement posts sale; a lower one posts sale_return (a refund larger than the due is two sale_return legs, due and tender). An even swap posts nothing.',
    },
    { model: 'Purchase', postsVia: 'purchase' },
    { model: 'PurchaseOrder', postsVia: 'purchase', note: 'posts on receipt' },
    { model: 'PurchaseReturn', postsVia: 'purchase_return' },
    { model: 'ExpenseEntry', postsVia: 'expense' },
    { model: 'Loan', postsVia: 'loan_disbursement' },
    { model: 'LoanPayment', postsVia: 'loan_repayment' },
    { model: 'FundTransfer', postsVia: 'fund_transfer', note: 'inter-branch cash: initiate + receive legs, both through autoPostFromRules' },
    { model: 'AssetDepreciationEntry', postsVia: 'depreciation' },
    { model: 'CashTransaction', postsVia: 'cash_transaction', note: 'PAYOUT/LOAN post; DROP/OTHER post nothing by design' },
    { model: 'SalaryAccrual', postsVia: 'salary_accrual' },

    // ── Imports under an LC ──────────────────────────────────────────────────
    // The only models in the system that post through `postMultiLeg` rather than
    // `autoPostFromRules`: an import receipt is inventory against
    // goods-in-transit, duty, C&F and transport, which the two-legged rules
    // engine cannot express.
    {
        model: 'ImportShipment',
        postsVia: 'import_receipt',
        note: 'Receipt emits an ordinary Purchase at landed cost and posts Dr Inventory / Cr Goods in Transit + Purchase Payable. Acceptance (import_acceptance) then moves that payable from the supplier to the bank, and import_settlement clears the bank and recognises the realised FX difference. Cancelling before receipt writes any capitalised charges off via import_write_off.',
    },
    {
        model: 'ImportCost',
        postsVia: 'import_cost',
        note: 'Capitalised charges Dr Goods in Transit; rebatable VAT, creditable AIT and financing costs Dr their own account and never reach inventory. A charge with no source account credits Accrued Import Charges instead of cash, so it reaches the ledger when recorded; paying it later posts a second voucher (legKey "payment") clearing that accrual.',
    },
    { model: 'SalaryPayment', postsVia: 'salary_payment' },
    { model: 'CustomerCreditTransaction', postsVia: 'customer_payment', note: 'PAYMENT/PAYOUT rows post customer_payment and WRITE_OFF rows post bad_debt_write_off (Dr Bad Debt Expense / Cr Accounts Receivable); a CREDIT_SALE row mirrors the Sale, which posts, and an ADJUSTMENT row mirrors the SalesReturn, which posts — except an imported opening due, which posts party_opening_balance (Dr Accounts Receivable / Cr Opening Balance Equity)' },
    { model: 'SupplierCreditTransaction', postsVia: 'supplier_payment', note: 'PAYMENT/PAYOUT rows post; a CREDIT_PURCHASE row mirrors the Purchase, which posts; an imported opening due posts party_opening_balance (Dr Opening Balance Equity / Cr Purchase Payable)' },

    { model: 'FixedAsset', postsVia: 'asset_acquisition', note: 'acquisition posts Dr Fixed Assets / Cr <mode>; depreciation posts separately via AssetDepreciationEntry' },
    { model: 'InvestorCapitalTxn', postsVia: 'investor_contribution', note: 'CONTRIBUTION rows post investor_contribution, WITHDRAWAL rows investor_withdrawal — both equity vs cash' },
    { model: 'InvestorProfitShare', postsVia: 'investor_profit_accrual', note: 'accrual on run post (Dr Investor Profit Distribution / Cr Investor Profit Payable, tagged per investor); the payout posts investor_profit_payout' },

    // ── Gaps: should post, not yet wired ─────────────────────────────────────
    { model: 'OrderDeposit', gap: 'Sales-order deposit takes customer cash but posts nothing; needs Customer Advances + the SalesOrder→Sale conversion. TODO Phase 4/5.' },

    // ── Exempt: line items (the parent posts the total) ──────────────────────
    { model: 'SaleItem', exempt: 'Line item of Sale, which posts the total.' },
    { model: 'SalesOrderItem', exempt: 'Line item of SalesOrder (a commitment, not yet a sale).' },
    { model: 'SalesReturnItem', exempt: 'Line item of SalesReturn, which posts the total.' },
    { model: 'SalesExchangeLine', exempt: 'Line item of SalesExchange, which posts the difference.' },
    { model: 'PurchaseItem', exempt: 'Line item of Purchase, which posts the total.' },
    { model: 'PurchaseOrderItem', exempt: 'Line item of PurchaseOrder, which posts on receipt.' },
    { model: 'PurchaseReturnItem', exempt: 'Line item of PurchaseReturn, which posts the total.' },
    { model: 'PurchaseQuotationItem', exempt: 'Line item of a quotation — not an economic event.' },
    { model: 'QuotationItem', exempt: 'Line item of a quotation — not an economic event.' },
    { model: 'StorefrontOrderItem', exempt: 'Line item of a pending storefront order.' },
    { model: 'StorefrontPayment', exempt: 'One gateway attempt for a storefront order; a verified payment bills the order as a Sale, which posts.' },
    { model: 'PriceListItem', exempt: 'Catalog pricing line, not a transaction.' },
    { model: 'InventoryShrinkageItem', exempt: 'Line item; periodic inventory posts nothing for stock loss.' },
    { model: 'ProductionJobCost', exempt: 'Cost line of a ProductionJob; periodic inventory reclassification.' },
    { model: 'PaymentRecord', exempt: 'Payment-method breakdown line of a Sale; the Sale posts.' },
    { model: 'PurchasePayment', exempt: 'Payment-method breakdown line of a Purchase; the bill\'s paid leg (supplier_payment) posts the total.' },
    { model: 'SalesReturnPayment', exempt: 'Refund-tender breakdown line of a SalesReturn; the return posts (sale_return), its refund leg split per tender.' },
    { model: 'PurchaseReturnPayment', exempt: 'Money-received breakdown line of a PurchaseReturn; the return\'s received leg (supplier_payment) posts the total, split per tender.' },
    { model: 'SupplierPaymentAllocation', exempt: 'Allocation of a supplier payment to bills; the payment (SupplierCreditTransaction) posts.' },

    // ── Exempt: catalog / pricing / config (not a transaction) ───────────────
    { model: 'Product', exempt: 'Catalog price/vat config, not a transaction.' },
    { model: 'ProductPrice', exempt: 'Catalog price/cost, not a transaction.' },
    { model: 'PriceList', exempt: 'Pricing config.' },
    { model: 'DiscountCode', exempt: 'Discount config; the discount lands in the Sale total.' },
    { model: 'CustomerGroup', exempt: 'Default-discount config.' },
    { model: 'Customer', exempt: 'Config (credit_limit, discount) + denormalized due_balance/total_spent derived from the AR ledger.' },
    { model: 'CustomerSegmentSettings', exempt: 'VIP spend and recency thresholds for customer segmentation. Config, not a transaction.' },
    { model: 'Tenant', exempt: 'Tenant-level rate config (vat, loyalty).' },
    { model: 'AlertSettings', exempt: 'Alert thresholds (config): the amounts at which a sale, refund or short till notifies managers. Nothing posts.' },

    // ── Exempt: denormalized balance / cache ─────────────────────────────────
    { model: 'Supplier', exempt: 'Denormalized due_balance; the AP ledger (vouchers / SupplierCreditTransaction) is the source.' },
    { model: 'CashierSession', exempt: 'Till counts (opening/closing cash); individual CashTransactions post.' },

    // ── Exempt: periodic inventory (deliberately no journal) ─────────────────
    { model: 'InventoryMovement', exempt: 'Periodic inventory: stock is expensed at purchase, so a movement posts nothing.' },
    { model: 'ProductCost', exempt: 'Running weighted-average cost, a reporting basis rather than a balance; periodic inventory posts nothing when it changes.' },
    { model: 'ProductCostAdjustment', exempt: 'Someone setting the ProductCost basis (opening cost, correction, write-down). Periodic inventory carries no Inventory balance for it to move: purchases were expensed when billed, so the change reaches profit through the COGS of later sales, never through a voucher. Keeps before/after/qty so a perpetual model could post Dr/Cr Inventory against revaluation from it.' },
    { model: 'ProductionJob', exempt: 'Manufacturing cost reclassification; periodic inventory, no new money.' },
    { model: 'ProductionWastage', exempt: 'Quantity, not money; periodic inventory.' },
    { model: 'BomComponent', exempt: 'Quantity, not money.' },

    // ── Exempt: accounting-internal (voucher building blocks) ────────────────
    { model: 'VoucherDetail', exempt: 'The voucher line itself — the RESULT of posting, not a source event. Carries the party dimension.' },
    { model: 'RecurringVoucherLine', exempt: 'Recurring-voucher template line; posts when the recurring voucher runs.' },
    { model: 'RecurringJournalLine', exempt: 'Recurring-journal template line.' },
    { model: 'VoucherTemplateLine', exempt: 'Voucher template line; a blueprint, not a transaction.' },
    { model: 'AccountBudget', exempt: 'Budget target for reporting, not a transaction.' },

    // ── Exempt: bank reconciliation (matches existing vouchers) ──────────────
    { model: 'BankReconciliation', exempt: 'Bank-rec statement balance; matches against existing vouchers, does not post.' },
    { model: 'BankStatementEntry', exempt: 'Imported statement line for matching, not a source transaction.' },

    // ── Exempt: quotations (not economic events) ─────────────────────────────
    { model: 'Quotation', exempt: 'Sales quotation — an offer, not an economic event.' },
    { model: 'PurchaseQuotation', exempt: 'Purchase quotation — an offer, not an economic event.' },

    // ── Exempt: order intake (not yet economic) ──────────────────────────────
    { model: 'SalesOrder', exempt: 'Order commitment; the money rides on OrderDeposit (a tracked gap), not here.' },
    { model: 'StorefrontOrder', exempt: 'Storefront order intake at status PENDING; becomes a Sale on fulfilment.' },

    // ── Exempt: employee/asset registers (posted elsewhere) ──────────────────
    { model: 'Employee', exempt: 'basic_salary is the pay rate (config); SalaryAccrual posts it monthly.' },
    { model: 'EmployeeSalaryStructureLine', exempt: 'Pay-rate composition (config), the same category as Employee.basic_salary that replaced it. SalaryAccrual posts the monthly figure.' },

    // ── HRIS payroll: posts through the existing salary events ───────────────
    // Disbursing an approved run (Phase 7) emits a `salary_accrual` and a
    // `salary_payment` per line, both tagged with the employee party, so Salary
    // Payable stays a per-employee ledger. Idempotent on (employee, period) via
    // SalaryAccrual's unique key.
    //
    // Known limitation, deliberately not approximated: the accrual is **net**
    // pay, not gross. The textbook entry splits gross into net payable plus one
    // liability per deduction, and autoPostFromRules writes exactly two
    // VoucherDetail rows — the same multi-leg limit logged against perpetual
    // inventory. Net keeps Salary Payable reconciling to zero after payment
    // instead of carrying a phantom balance; the employer's separate obligation
    // for withheld PF and tax is not modelled. See TODO.md.
    { model: 'PayrollLine', postsVia: 'salary_accrual', note: 'disbursement emits salary_accrual then salary_payment per line; accrues net pay — see the limitation above' },
    { model: 'PayrollAdjustment', exempt: 'One-off earning/deduction; it lands in the PayrollLine total, which posts.' },
    { model: 'PayrollLineItem', exempt: 'Payslip presentation line; the PayrollLine carries the totals.' },

    // ── HRIS expense claims ──────────────────────────────────────────────────
    // A claim is a request, not an economic event: nothing is owed until it is
    // approved, and nothing moves until it is reimbursed. Settlement takes one
    // of two routes that both already post — PAYROLL creates a PayrollAdjustment
    // that lands in a PayrollLine (which posts salary_accrual/salary_payment),
    // and DIRECT is recorded through the existing ExpenseEntry flow. Neither
    // needs a third path to the GL, which is why this is exempt rather than a
    // gap.
    { model: 'ExpenseClaim', exempt: 'Reimbursement request; settles through PayrollAdjustment→PayrollLine or through the existing ExpenseEntry flow, both of which post.' },
    { model: 'ExpenseClaimLine', exempt: 'Line item of ExpenseClaim, which carries the total.' },

    // ── Recruitment: pre-employment figures, none of them owed ───────────────
    // Every amount here is a number somebody hopes for, not one the business
    // owes: an advertised band, a candidate's expectation, the figure discussed
    // for one application. Nothing is payable until a hire, and a hire writes an
    // Employee whose basic_salary posts monthly through SalaryAccrual — the same
    // route the Employee entry above describes. There is no event in between for
    // a voucher to attach to, which is why these are exempt and not gaps.
    { model: 'JobPost', exempt: 'Advertised salary band (config on a vacancy); nothing is owed until a hire, and the resulting Employee.basic_salary posts via SalaryAccrual.' },
    { model: 'Applicant', exempt: "Candidate's expected salary — a pre-employment expectation, never an obligation." },
    { model: 'JobApplication', exempt: 'Expected salary for one application; same category as Applicant. The hire it may lead to posts through Employee/SalaryAccrual.' },
    { model: 'Investor', exempt: 'profit_share_pct is the agreed rate (config); loss_carry_forward is a derived balance the profit run maintains. Capital and shares post through their own models.' },
    { model: 'InvestorProfitRun', exempt: 'Snapshot of the month P&L that the run allocated from — a reporting basis, not money moved. Its InvestorProfitShare rows post.' },

    {
        model: 'ImportShipmentItem',
        exempt: 'A line on an ImportShipment. unit_price_fc is the supplier\'s foreign-currency price and landed_unit_cost is what the receipt stamped on the inventory movement — both are inputs to, or records of, the parent\'s posting rather than money of their own.',
    },

    // ── Platform billing / SaaS revenue (the platform's own GL, not a tenant's) ──
    // These reach a ledger, just not the one this contract was written for. The
    // platform keeps its own books in the internal platform workspace — see
    // PlatformAccountingService — so a tenant-GL exemption is still the right
    // answer for every entry below, but "exempt" would now read as "posts
    // nowhere", which for the two money-moving ones is no longer true.
    {
        model: 'BillingEvent',
        postsVia: 'platform_billing',
        note: 'Projected into the PLATFORM books, not the tenant GL: fees debit Subscription Receivable against revenue, payments credit it back. Nothing here touches a tenant ledger.',
    },
    { model: 'SubscriptionPlan', exempt: 'Platform plan catalog.' },
    { model: 'TenantSubscription', exempt: 'Platform subscription record.' },
    { model: 'TenantMrrSnapshot', exempt: 'Derived reporting figure: a tenant\'s MRR on a day, recomputed from TenantSubscription for the platform KPIs. No money moves; fees are BillingEvents.' },
    // An unverified claim that money was sent, not the money itself. Approving one
    // writes the BillingEvent above, and that row is what reaches the platform
    // books — which is the whole reason this is a separate table.
    { model: 'ActivationRequest', exempt: 'Tenant-submitted payment claim awaiting manual verification; the manual_payment BillingEvent an approval writes is the money event.' },
    { model: 'AddonModule', exempt: 'Platform add-on catalog.' },
    { model: 'SmsPackage', exempt: 'Platform messaging-credit catalog (SMS, WhatsApp, email).' },
    { model: 'CreditTopupRequest', exempt: 'Tenant-submitted bKash payment claim for a messaging-credit package, awaiting manual verification; the *_credit_sale_payment BillingEvent an approval writes is the money event.' },
    { model: 'Referee', exempt: 'Referral-program config (rates).' },
    { model: 'RefereePayment', exempt: 'Referral payout at the platform level, not the tenant GL. Recorded in the platform books as an ordinary PlatformExpense under Referral Commission, rather than posting itself.' },
    // A request is an intent, not a movement: raising one changes no commission and
    // moves no cash. The payout it asks for becomes real as a RefereePayment, which
    // is the row that would post if referral payouts posted at all.
    { model: 'RefereePayoutRequest', exempt: 'Partner-raised payout intent; the RefereePayment it settles is the money event.' },
    { model: 'ReferralSignup', exempt: 'Referral analytics/attribution.' },
    {
        model: 'PlatformExpense',
        postsVia: 'platform_expense',
        note: 'The platform\'s own spend — servers, gateways, salaries. Posts Dr <the category\'s expense account> / Cr <what it was paid from> into the PLATFORM books, not a tenant GL.',
    },
    { model: 'CrmCampaign', exempt: 'Attributed-revenue analytics, not a ledger entry.' },

    // ── Exempt: project management (Phase 1 carries no costing) ──────────────
    // Four of these five hold hours, not money — Decimal is the right column
    // type for 1.25h and that is all it means here. Project.budget_amount is a
    // plan figure with nothing rolling up into it until Phase 2 costing lands,
    // at which point these entries need revisiting rather than extending.
    { model: 'Project', exempt: 'budget_amount is a planning figure; no costing rolls up into it in Phase 1.' },
    { model: 'ProjectTask', exempt: 'estimate_hours/remaining_hours are hours, not money.' },
    { model: 'ProjectTaskRemainingLog', exempt: 'Audit trail of remaining hours; no monetary amount.' },
    // Project costing is management accounting: the hourly cost is the salary
    // seen per hour, and that salary already posts through SalaryAccrual.
    // Posting hours too would count the same pay twice.
    { model: 'ProjectTimeEntry', exempt: 'Logged hours, priced for project costing (cost_rate/cost_amount); the pay behind the price posts once, via SalaryAccrual.' },
    { model: 'EmployeeCostRate', exempt: 'Hourly cost rate (config) used to price project hours; same category as Employee.basic_salary.' },
    { model: 'ProjectCostingSettings', exempt: 'Costing configuration (standard hours, overhead %); moves no money.' },
    { model: 'ProjectCostEntry', exempt: 'A project cost for management accounting — a share of a bill that already posted, or a cost recorded only to price the project. Posting it would count the money twice.' },
    { model: 'ProjectBudgetLine', exempt: 'A planned amount for one cost category of a project (config): budget vs actual compares it with costs that posted elsewhere.' },
    { model: 'ProjectMilestone', exempt: 'A milestone\'s amount is what reaching it will bill (config); the invoice it raises is a Sale, which posts.' },
    { model: 'ProjectMember', exempt: 'A member\'s bill rate (config); hours billed at it are invoiced as a Sale, which posts.' },
    { model: 'ProjectMaterialIssueLine', exempt: 'Stock issued to a project at its average cost. Under periodic inventory stock was expensed at purchase, so an issue — like a transfer or a write-off — posts nothing.' },
    { model: 'ServiceBill', postsVia: 'service_invoice', note: 'Confirm posts service_invoice/credit when total > 0; collect posts customer_payment. Zero-total (warranty) confirm posts nothing.' },
    { model: 'EducationFeeCharge', postsVia: 'education_invoice', note: 'Issue posts education_invoice/credit when amount > 0; collect posts customer_payment. Amount 0 posts nothing. SCHEDULED charges post nothing until issued.' },
    { model: 'EducationFeeReceipt', postsVia: 'customer_payment', note: 'Office collect on the guardian; FIFO across open education charges. Generic customer payments refuse while education charges are open (PAY_VIA_EDUCATION).' },
    { model: 'EducationFeeReceiptLine', exempt: 'Line of EducationFeeReceipt, which posts the total via customer_payment.' },
    { model: 'EducationFeeReceiptTender', exempt: 'Tender of EducationFeeReceipt; the receipt posts customer_payment.' },
    { model: 'EducationFeeHead', exempt: 'Fee-head catalog (config); charges that use a head post.' },
    { model: 'EducationFeePlan', exempt: 'Fee plan (config); Issue materialises charges that post.' },
    { model: 'EducationFeePlanLine', exempt: 'Plan line (config); Issue materialises charges that post.' },
    { model: 'EducationResultComponent', exempt: 'Exam-term weight table (config); publish stores numbers, no GL.' },
    { model: 'EducationGradeBand', exempt: 'Grade-scale band percents and GPA (config); no money.' },
    { model: 'EducationExamMark', exempt: 'Marks entered for a term; report cards print them, they never post.' },
    { model: 'EducationPublishedAttendance', exempt: 'Frozen attendance percent on a published report card; no money.' },
    { model: 'ServiceBillLine', exempt: 'Line item of ServiceBill, which posts the total.' },
    { model: 'ServiceChargeRate', exempt: 'Visit/labour rate table (config); the bill that uses the rate posts.' },
    { model: 'ServiceSpareIssueLine', exempt: 'Stock issued to a work order at its average cost. v1 spare movements skip GL; the bill posts revenue.' },
    { model: 'SprintSnapshot', exempt: 'Daily burndown totals in hours.' },
    { model: 'SprintBurndownPoint', exempt: 'Burndown totals in hours, one per sprint change.' },
    { model: 'SprintTask', exempt: 'A task\'s stay in a sprint; remaining_at_close is hours.' },
    { model: 'Cheque', exempt: 'Tools → Cheques is a register of the paper, not a payment: the money moves through the supplier or customer payment that records the cheque, which posts on its own.' },
];
