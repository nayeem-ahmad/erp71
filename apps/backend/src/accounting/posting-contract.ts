import type { PostingEventType } from './posting.utils';

export type PostingConditionKey =
    | 'payment_mode'
    | 'reason_type'
    | 'transfer_scope'
    | 'loan_direction'
    | 'payment_direction'
    | 'none';

export interface PostingContractEntry {
    eventType: PostingEventType;
    conditionKey: PostingConditionKey;
    conditionValue: string | null;
    /** Where this tuple is emitted — file:line, for whoever this test fails on. */
    emittedBy: string;
    /**
     * 'rule'  = a default rule must exist.
     * 'skip'  = posting nothing is correct.
     * 'multi-leg' = the event posts through `postMultiLeg`, which resolves no
     *   PostingRule at all. Such an event MUST NOT have a rule, and in
     *   particular must not have a condition_key:'none' fallback: the rules
     *   engine is two-legged, so a fallback here would post a two-line voucher
     *   for an entry that needs five, silently.
     */
    expectation: 'rule' | 'skip' | 'multi-leg';
    skipReason?: string;
}

/**
 * Every (eventType, conditionKey, conditionValue) tuple the services can emit.
 *
 * autoPostFromRules resolves a rule by exact match, then falls back to a
 * condition_key:'none' rule, and silently skips if neither exists. Both failure
 * modes are invisible at runtime: a missing rule posts nothing, and a wrong
 * fallback posts fiction. This registry plus posting-contract.spec.ts is the only
 * thing that makes either one fail loudly.
 *
 * WHEN YOU ADD OR CHANGE AN autoPostFromRules CALL, ADD ITS TUPLE HERE.
 */
export const POSTING_CONTRACT: PostingContractEntry[] = [
    // ── imports under an LC ──────────────────────────────────────────────────
    // These do not go through autoPostFromRules at all. They are listed so the
    // registry stays a complete census of what posts, and so the guard below
    // proves no rule ever shadows them.
    { eventType: 'import_cost', conditionKey: 'none', conditionValue: null, emittedBy: 'imports.service.ts addCost / payCost', expectation: 'multi-leg' },
    { eventType: 'import_acceptance', conditionKey: 'none', conditionValue: null, emittedBy: 'imports.service.ts accept', expectation: 'multi-leg' },
    { eventType: 'import_receipt', conditionKey: 'none', conditionValue: null, emittedBy: 'imports.service.ts receive', expectation: 'multi-leg' },
    { eventType: 'import_settlement', conditionKey: 'none', conditionValue: null, emittedBy: 'imports.service.ts settle', expectation: 'multi-leg' },
    { eventType: 'import_write_off', conditionKey: 'none', conditionValue: null, emittedBy: 'imports.service.ts cancel', expectation: 'multi-leg' },

    // ── the platform's own books ─────────────────────────────────────────────
    // Neither goes through autoPostFromRules either, and neither is posted into
    // a tenant's ledger: both land in the internal platform workspace, whose
    // accounts are fixed by the platform chart of accounts rather than chosen by
    // a rule. Listed for the same two reasons as the imports above — the census
    // stays complete, and the guard proves no rule can shadow them. In
    // particular, a condition_key:'none' fallback here would let a tenant's own
    // posting rules capture the platform's entries.
    { eventType: 'platform_billing', conditionKey: 'none', conditionValue: null, emittedBy: 'platform-accounting.service.ts syncBillingEvents', expectation: 'multi-leg' },
    { eventType: 'platform_expense', conditionKey: 'none', conditionValue: null, emittedBy: 'platform-accounting.service.ts postExpenseVoucher', expectation: 'multi-leg' },

    // ── imported opening dues ────────────────────────────────────────────────
    // A party's due from before the imported history, posted against Opening
    // Balance Equity. A rule could only ever map it onto revenue or purchases,
    // which is the previous system's trading, not ours.
    { eventType: 'party_opening_balance', conditionKey: 'none', conditionValue: null, emittedBy: 'external-sync.impacts.ts applyOpeningBalance', expectation: 'multi-leg' },

    // ── sales ────────────────────────────────────────────────────────────────
    { eventType: 'sale', conditionKey: 'payment_mode', conditionValue: 'cash', emittedBy: 'sales.service.ts:325', expectation: 'rule' },
    { eventType: 'sale', conditionKey: 'payment_mode', conditionValue: 'bank', emittedBy: 'sales.service.ts:325', expectation: 'rule' },
    { eventType: 'sale', conditionKey: 'payment_mode', conditionValue: 'bkash', emittedBy: 'sales.service.ts:325', expectation: 'rule' },
    { eventType: 'sale', conditionKey: 'payment_mode', conditionValue: 'nagad', emittedBy: 'sales.service.ts:325', expectation: 'rule' },
    { eventType: 'sale', conditionKey: 'payment_mode', conditionValue: 'credit', emittedBy: 'sales.service.ts:289', expectation: 'rule' },

    { eventType: 'service_invoice', conditionKey: 'payment_mode', conditionValue: 'credit', emittedBy: 'service/bills.service.ts confirm', expectation: 'rule' },
    { eventType: 'education_invoice', conditionKey: 'payment_mode', conditionValue: 'credit', emittedBy: 'education/fees.service.ts issue', expectation: 'rule' },
    { eventType: 'service_spare_issue', conditionKey: 'none', conditionValue: null, emittedBy: 'service/spares.service.ts', expectation: 'skip', skipReason: 'v1 stock qty only; warranty expense is v2' },

    // ── sales returns ────────────────────────────────────────────────────────
    // settleSalesReturn: a full refund is one voucher on its first tender's
    // mode (:788); a partial one posts AR for what came off the due (:763) and
    // the refund on legKey 'paid' (:775). Without tenders the mode is guessed
    // from the sale, as before (:861).
    { eventType: 'sale_return', conditionKey: 'payment_mode', conditionValue: 'cash', emittedBy: 'sales-returns.service.ts:788 / :775 / :861', expectation: 'rule' },
    { eventType: 'sale_return', conditionKey: 'payment_mode', conditionValue: 'bank', emittedBy: 'sales-returns.service.ts:788 / :775 / :861', expectation: 'rule' },
    { eventType: 'sale_return', conditionKey: 'payment_mode', conditionValue: 'bkash', emittedBy: 'sales-returns.service.ts:788 / :775 / :861', expectation: 'rule' },
    { eventType: 'sale_return', conditionKey: 'payment_mode', conditionValue: 'nagad', emittedBy: 'sales-returns.service.ts:788 / :775 / :861', expectation: 'rule' },
    { eventType: 'sale_return', conditionKey: 'payment_mode', conditionValue: 'credit', emittedBy: 'sales-returns.service.ts:763 / :861', expectation: 'rule' },
    // An exchange posts the same sale / sale_return tuples. No new rule.
    { eventType: 'sale', conditionKey: 'payment_mode', conditionValue: 'cash', emittedBy: 'sales-exchanges.service.ts postLegs', expectation: 'rule' },
    { eventType: 'sale', conditionKey: 'payment_mode', conditionValue: 'bank', emittedBy: 'sales-exchanges.service.ts postLegs', expectation: 'rule' },
    { eventType: 'sale', conditionKey: 'payment_mode', conditionValue: 'bkash', emittedBy: 'sales-exchanges.service.ts postLegs', expectation: 'rule' },
    { eventType: 'sale', conditionKey: 'payment_mode', conditionValue: 'nagad', emittedBy: 'sales-exchanges.service.ts postLegs', expectation: 'rule' },
    { eventType: 'sale', conditionKey: 'payment_mode', conditionValue: 'credit', emittedBy: 'sales-exchanges.service.ts postLegs', expectation: 'rule' },
    { eventType: 'sale_return', conditionKey: 'payment_mode', conditionValue: 'cash', emittedBy: 'sales-exchanges.service.ts postLegs', expectation: 'rule' },
    { eventType: 'sale_return', conditionKey: 'payment_mode', conditionValue: 'bank', emittedBy: 'sales-exchanges.service.ts postLegs', expectation: 'rule' },
    { eventType: 'sale_return', conditionKey: 'payment_mode', conditionValue: 'bkash', emittedBy: 'sales-exchanges.service.ts postLegs', expectation: 'rule' },
    { eventType: 'sale_return', conditionKey: 'payment_mode', conditionValue: 'nagad', emittedBy: 'sales-exchanges.service.ts postLegs', expectation: 'rule' },
    { eventType: 'sale_return', conditionKey: 'payment_mode', conditionValue: 'credit', emittedBy: 'sales-exchanges.service.ts postLegs', expectation: 'rule' },

    // ── purchases ────────────────────────────────────────────────────────────
    // Only 'credit' — and that is still accurate, not a shortcut. The bill always
    // raises the payable in full, exactly as the supplier's invoice does. A purchase
    // entry can now be settled at the counter, but that money posts as its own
    // supplier_payment leg (below) rather than netting into the bill, so
    // purchase/cash and purchase/bank rules would still be unreachable and do not
    // exist.
    { eventType: 'purchase', conditionKey: 'payment_mode', conditionValue: 'credit', emittedBy: 'purchases.service.ts:140', expectation: 'rule' },
    { eventType: 'purchase', conditionKey: 'payment_mode', conditionValue: 'credit', emittedBy: 'purchase-orders.service.ts:137', expectation: 'rule' },
    { eventType: 'purchase', conditionKey: 'payment_mode', conditionValue: 'credit', emittedBy: 'external-sync.impacts.ts:applyPurchaseImpacts', expectation: 'rule' },

    // ── purchase returns ─────────────────────────────────────────────────────
    // settlePurchaseReturn: the bill posts the whole return, with tenders
    // (:616) or without them as before (:687); money the supplier hands back
    // posts on legKey 'received' under the supplier_payment 'receive' tuple
    // (below).
    { eventType: 'purchase_return', conditionKey: 'none', conditionValue: null, emittedBy: 'purchase-returns.service.ts:616 / :687', expectation: 'rule' },

    // ── expenses ─────────────────────────────────────────────────────────────
    { eventType: 'expense', conditionKey: 'payment_mode', conditionValue: 'cash', emittedBy: 'expenses.service.ts:224', expectation: 'rule' },
    { eventType: 'expense', conditionKey: 'payment_mode', conditionValue: 'bank', emittedBy: 'expenses.service.ts:224', expectation: 'rule' },

    // ── customer payments ────────────────────────────────────────────────────
    // Now plain DEFAULT_POSTING_RULES entries (formerly lazy
    // ensureCustomerPaymentPostingSetup).
    { eventType: 'customer_payment', conditionKey: 'payment_direction', conditionValue: 'receive', emittedBy: 'customers.service.ts:566', expectation: 'rule' },
    { eventType: 'customer_payment', conditionKey: 'payment_direction', conditionValue: 'pay', emittedBy: 'customers.service.ts:669', expectation: 'rule' },
    // Discount allowed alongside a receipt, posted on legKey 'discount'.
    { eventType: 'customer_payment', conditionKey: 'payment_direction', conditionValue: 'discount', emittedBy: 'customers.service.ts postPaymentLegs', expectation: 'rule' },

    // ── bad debt ─────────────────────────────────────────────────────────────
    // Unconditional: there is one way to forgive a receivable. The reason the
    // shopkeeper gives for it rides on the transaction, not in the rule.
    { eventType: 'bad_debt_write_off', conditionKey: 'none', conditionValue: null, emittedBy: 'customers.service.ts writeOffDebt', expectation: 'rule' },

    // ── supplier payments ────────────────────────────────────────────────────
    // Keyed on payment_direction rather than payment_mode because
    // SupplierCreditTransaction has no payment_method column. See TODO.md.
    { eventType: 'supplier_payment', conditionKey: 'payment_direction', conditionValue: 'pay', emittedBy: 'suppliers.service.ts:670', expectation: 'rule' },
    { eventType: 'supplier_payment', conditionKey: 'payment_direction', conditionValue: 'receive', emittedBy: 'suppliers.service.ts:670', expectation: 'rule' },
    // Imported payments (post_impacts on) emit all four direction tuples.
    { eventType: 'supplier_payment', conditionKey: 'payment_direction', conditionValue: 'pay', emittedBy: 'external-sync.impacts.ts:applyPaymentImpacts', expectation: 'rule' },
    { eventType: 'supplier_payment', conditionKey: 'payment_direction', conditionValue: 'receive', emittedBy: 'external-sync.impacts.ts:applyPaymentImpacts', expectation: 'rule' },
    { eventType: 'customer_payment', conditionKey: 'payment_direction', conditionValue: 'receive', emittedBy: 'external-sync.impacts.ts:applyPaymentImpacts', expectation: 'rule' },
    { eventType: 'customer_payment', conditionKey: 'payment_direction', conditionValue: 'pay', emittedBy: 'external-sync.impacts.ts:applyPaymentImpacts', expectation: 'rule' },
    // Discount received alongside a payment, posted on legKey 'discount'.
    { eventType: 'supplier_payment', conditionKey: 'payment_direction', conditionValue: 'discount', emittedBy: 'suppliers.service.ts postPaymentLegs', expectation: 'rule' },
    // A purchase paid at the counter posts the same 'pay' tuple, on legKey 'paid'
    // against the Purchase rather than a standalone SupplierCreditTransaction —
    // same rule, same accounts, so the payable is debited whichever screen the
    // money was entered on.
    { eventType: 'supplier_payment', conditionKey: 'payment_direction', conditionValue: 'pay', emittedBy: 'purchases.service.ts create (paid leg)', expectation: 'rule' },
    // A purchase return's money back posts the same 'receive' tuple, on legKey
    // 'received' against the PurchaseReturn — Dr each tender's account / Cr
    // Purchase Payable, the paid leg above turned round.
    { eventType: 'supplier_payment', conditionKey: 'payment_direction', conditionValue: 'receive', emittedBy: 'purchase-returns.service.ts:629 (received leg)', expectation: 'rule' },

    // ── depreciation ─────────────────────────────────────────────────────────
    { eventType: 'depreciation', conditionKey: 'none', conditionValue: null, emittedBy: 'accounting.service.ts:runDepreciation', expectation: 'rule' },

    // ── cashier cash-out ─────────────────────────────────────────────────────
    // DROP/OTHER are intentionally absent (both sides are Cash in Hand), so they
    // are not listed here — only the two that post.
    { eventType: 'cash_transaction', conditionKey: 'reason_type', conditionValue: 'PAYOUT', emittedBy: 'cashier-sessions.service.ts:addCashTransaction', expectation: 'rule' },
    { eventType: 'cash_transaction', conditionKey: 'reason_type', conditionValue: 'LOAN', emittedBy: 'cashier-sessions.service.ts:addCashTransaction', expectation: 'rule' },

    // ── inter-branch fund transfer ───────────────────────────────────────────
    { eventType: 'fund_transfer', conditionKey: 'transfer_scope', conditionValue: 'initiate', emittedBy: 'fund-transfers.service.ts:initiate', expectation: 'rule' },
    { eventType: 'fund_transfer', conditionKey: 'transfer_scope', conditionValue: 'receive', emittedBy: 'fund-transfers.service.ts:receive', expectation: 'rule' },

    // ── fixed-asset acquisition ──────────────────────────────────────────────
    { eventType: 'asset_acquisition', conditionKey: 'payment_mode', conditionValue: 'cash', emittedBy: 'accounting.service.ts:createFixedAsset', expectation: 'rule' },
    { eventType: 'asset_acquisition', conditionKey: 'payment_mode', conditionValue: 'bank', emittedBy: 'accounting.service.ts:createFixedAsset', expectation: 'rule' },
    { eventType: 'asset_acquisition', conditionKey: 'payment_mode', conditionValue: 'bkash', emittedBy: 'accounting.service.ts:createFixedAsset', expectation: 'rule' },
    { eventType: 'asset_acquisition', conditionKey: 'payment_mode', conditionValue: 'nagad', emittedBy: 'accounting.service.ts:createFixedAsset', expectation: 'rule' },

    // ── payroll accrual ──────────────────────────────────────────────────────
    { eventType: 'salary_accrual', conditionKey: 'none', conditionValue: null, emittedBy: 'salary-payments.service.ts:runMonthlyAccrual', expectation: 'rule' },
    // HRIS Phase 7: the payroll run emits the same two events per line, so a
    // tenant can accrue either by the month-wide sweep or by running payroll.
    // Both are idempotent on (employee, period) through SalaryAccrual's unique
    // key, so using both does not double the expense.
    { eventType: 'salary_accrual', conditionKey: 'none', conditionValue: null, emittedBy: 'payroll-disbursement.service.ts:disburse', expectation: 'rule' },

    // ── payroll payment ──────────────────────────────────────────────────────
    { eventType: 'salary_payment', conditionKey: 'payment_mode', conditionValue: 'cash', emittedBy: 'salary-payments.service.ts:create', expectation: 'rule' },
    { eventType: 'salary_payment', conditionKey: 'payment_mode', conditionValue: 'bank', emittedBy: 'salary-payments.service.ts:create', expectation: 'rule' },
    { eventType: 'salary_payment', conditionKey: 'payment_mode', conditionValue: 'bkash', emittedBy: 'salary-payments.service.ts:create', expectation: 'rule' },
    { eventType: 'salary_payment', conditionKey: 'payment_mode', conditionValue: 'nagad', emittedBy: 'salary-payments.service.ts:create', expectation: 'rule' },
    { eventType: 'salary_payment', conditionKey: 'payment_mode', conditionValue: 'cash', emittedBy: 'payroll-disbursement.service.ts:disburse', expectation: 'rule' },
    { eventType: 'salary_payment', conditionKey: 'payment_mode', conditionValue: 'bank', emittedBy: 'payroll-disbursement.service.ts:disburse', expectation: 'rule' },
    { eventType: 'salary_payment', conditionKey: 'payment_mode', conditionValue: 'bkash', emittedBy: 'payroll-disbursement.service.ts:disburse', expectation: 'rule' },
    { eventType: 'salary_payment', conditionKey: 'payment_mode', conditionValue: 'nagad', emittedBy: 'payroll-disbursement.service.ts:disburse', expectation: 'rule' },

    // ── loans ────────────────────────────────────────────────────────────────
    // Now plain DEFAULT_POSTING_RULES entries (formerly lazy ensureLoanPostingSetup).
    { eventType: 'loan_disbursement', conditionKey: 'loan_direction', conditionValue: 'PAYABLE', emittedBy: 'loans.service.ts:83', expectation: 'rule' },
    { eventType: 'loan_disbursement', conditionKey: 'loan_direction', conditionValue: 'RECEIVABLE', emittedBy: 'loans.service.ts:83', expectation: 'rule' },
    { eventType: 'loan_repayment', conditionKey: 'loan_direction', conditionValue: 'PAYABLE', emittedBy: 'loans.service.ts:175', expectation: 'rule' },
    { eventType: 'loan_repayment', conditionKey: 'loan_direction', conditionValue: 'RECEIVABLE', emittedBy: 'loans.service.ts:175', expectation: 'rule' },

    // ── investors ────────────────────────────────────────────────────────────
    // Capital in/out and the profit payout all carry a payment method, so they key
    // on payment_mode exactly like salary_payment does. The monthly accrual moves
    // no cash, so it has a single condition_key:'none' rule.
    { eventType: 'investor_contribution', conditionKey: 'payment_mode', conditionValue: 'cash', emittedBy: 'investors.service.ts:addCapitalTxn', expectation: 'rule' },
    { eventType: 'investor_contribution', conditionKey: 'payment_mode', conditionValue: 'bank', emittedBy: 'investors.service.ts:addCapitalTxn', expectation: 'rule' },
    { eventType: 'investor_contribution', conditionKey: 'payment_mode', conditionValue: 'bkash', emittedBy: 'investors.service.ts:addCapitalTxn', expectation: 'rule' },
    { eventType: 'investor_contribution', conditionKey: 'payment_mode', conditionValue: 'nagad', emittedBy: 'investors.service.ts:addCapitalTxn', expectation: 'rule' },
    { eventType: 'investor_withdrawal', conditionKey: 'payment_mode', conditionValue: 'cash', emittedBy: 'investors.service.ts:addCapitalTxn', expectation: 'rule' },
    { eventType: 'investor_withdrawal', conditionKey: 'payment_mode', conditionValue: 'bank', emittedBy: 'investors.service.ts:addCapitalTxn', expectation: 'rule' },
    { eventType: 'investor_withdrawal', conditionKey: 'payment_mode', conditionValue: 'bkash', emittedBy: 'investors.service.ts:addCapitalTxn', expectation: 'rule' },
    { eventType: 'investor_withdrawal', conditionKey: 'payment_mode', conditionValue: 'nagad', emittedBy: 'investors.service.ts:addCapitalTxn', expectation: 'rule' },
    { eventType: 'investor_profit_accrual', conditionKey: 'none', conditionValue: null, emittedBy: 'investors.service.ts:postProfitRun', expectation: 'rule' },
    { eventType: 'investor_profit_payout', conditionKey: 'payment_mode', conditionValue: 'cash', emittedBy: 'investors.service.ts:payShare', expectation: 'rule' },
    { eventType: 'investor_profit_payout', conditionKey: 'payment_mode', conditionValue: 'bank', emittedBy: 'investors.service.ts:payShare', expectation: 'rule' },
    { eventType: 'investor_profit_payout', conditionKey: 'payment_mode', conditionValue: 'bkash', emittedBy: 'investors.service.ts:payShare', expectation: 'rule' },
    { eventType: 'investor_profit_payout', conditionKey: 'payment_mode', conditionValue: 'nagad', emittedBy: 'investors.service.ts:payShare', expectation: 'rule' },

    // ── PERIODIC INVENTORY: these MUST post nothing ──────────────────────────
    { eventType: 'fund_movement', conditionKey: 'transfer_scope', conditionValue: 'inter_store', emittedBy: 'warehouse-transfers.service.ts:dispatch', expectation: 'skip', skipReason: 'Periodic inventory: moving own stock between own warehouses is not an economic event. A none-fallback here fabricated Dr Bank / Cr Cash vouchers.' },
    { eventType: 'fund_movement', conditionKey: 'transfer_scope', conditionValue: 'intra_store', emittedBy: 'warehouse-transfers.service.ts:dispatch', expectation: 'skip', skipReason: 'Periodic inventory: moving own stock between own warehouses is not an economic event. A none-fallback here fabricated Dr Bank / Cr Cash vouchers.' },
    { eventType: 'inventory_adjustment', conditionKey: 'reason_type', conditionValue: 'DISCREPANCY', emittedBy: 'stock-takes.service.ts:190', expectation: 'skip', skipReason: 'Periodic inventory: stock was expensed at purchase, so a count variance has no further journal entry.' },
    { eventType: 'inventory_adjustment', conditionKey: 'reason_type', conditionValue: '*', emittedBy: 'inventory-shrinkage.service.ts:106', expectation: 'skip', skipReason: 'Periodic inventory: written-off stock was already expensed at purchase, and stock found over the book (direction FOUND, same call site) was expensed at purchase too. conditionValue is any InventoryReason.code, hence the wildcard.' },
];
