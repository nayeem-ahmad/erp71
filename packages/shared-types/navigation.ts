import { z } from 'zod';

// ---------------------------------------------------------------------------
// Navigation layout (platform-admin editable tree)
// ---------------------------------------------------------------------------

export const NavScope = {
  TENANT: 'tenant',
  PLATFORM_ADMIN: 'platform_admin',
} as const;
export type NavScope = (typeof NavScope)[keyof typeof NavScope];

export const NAV_SCOPES = Object.values(NavScope);

export const NavNodeKind = {
  MODULE: 'module',
  SUBGROUP: 'subgroup',
  LINK: 'link',
} as const;
export type NavNodeKind = (typeof NavNodeKind)[keyof typeof NavNodeKind];

export interface NavRegistryEntry {
  id: string;
  kind: NavNodeKind;
  icon: string;
  labelKey: string;
  href?: string;
  exact?: boolean;
  advancedOnly?: boolean;
  premiumOnly?: boolean;
  entitlement?: string;
  soon?: boolean;
  /** Used by Sidebar permission / feature filters */
  moduleKey?: string;
  platformFeature?: 'help' | 'support';
  billingGated?: boolean;
  teamGated?: boolean;
}

export interface NavLayoutNode {
  id: string;
  parentId: string | null;
  sortOrder: number;
  visible: boolean;
}

export const navLayoutNodeSchema = z.object({
  id: z.string().min(1),
  parentId: z.string().nullable(),
  sortOrder: z.number().int().min(0),
  visible: z.boolean(),
});

export const navLayoutSchema = z.array(navLayoutNodeSchema);

export const NAV_REGISTRY: Record<string, NavRegistryEntry> = {
  dashboard: { id: 'dashboard', kind: 'module', icon: 'LayoutDashboard', labelKey: 'sidebar.modules.dashboard', href: '/dashboard' },
  sales: { id: 'sales', kind: 'module', icon: 'ShoppingBag', labelKey: 'sidebar.modules.sales', moduleKey: 'sales' },
  'sales.overview': { id: 'sales.overview', kind: 'link', icon: 'LayoutDashboard', labelKey: 'sidebar.items.overview', href: '/sales', exact: true },
  'sales.pos': { id: 'sales.pos', kind: 'link', icon: 'ShoppingCart', labelKey: 'sidebar.items.pos', href: '/sales/pos' },
  'sales.list': { id: 'sales.list', kind: 'link', icon: 'TrendingUp', labelKey: 'sidebar.items.sales', href: '/sales/list' },
  'sales.new': { id: 'sales.new', kind: 'link', icon: 'FileText', labelKey: 'sidebar.items.newSalesEntry', href: '/sales/new' },
  'sales.cashier-sessions': { id: 'sales.cashier-sessions', kind: 'link', icon: 'Clock', labelKey: 'sidebar.items.cashierSessions', href: '/sales/cashier-sessions' },
  // NBR Mushak 6.2 / 6.10. Deliberately NOT inside the `sales.reports`
  // subgroup: that one is `advancedOnly`, and the sales book is a statutory
  // record every VAT-registered shop has to keep — not an analytics extra to
  // be sold as an upgrade.
  'sales.mushak': { id: 'sales.mushak', kind: 'link', icon: 'FileCheck', labelKey: 'sidebar.items.mushakBooks', href: '/sales/reports/mushak' },
  'sales.daily-report': { id: 'sales.daily-report', kind: 'link', icon: 'ClipboardList', labelKey: 'sidebar.items.dailyReport', href: '/sales/daily-report' },
  'sales.receivables': { id: 'sales.receivables', kind: 'subgroup', icon: 'Wallet', labelKey: 'sales.hub.receivables' },
  'sales.receivables.customer-payments': { id: 'sales.receivables.customer-payments', kind: 'link', icon: 'Wallet', labelKey: 'sidebar.items.customerPayment', href: '/sales/customer-payments' },
  'sales.receivables.customer-ledger': { id: 'sales.receivables.customer-ledger', kind: 'link', icon: 'BookOpen', labelKey: 'sidebar.items.customerLedger', href: '/sales/customer-ledger' },
  'sales.receivables.due-aging': { id: 'sales.receivables.due-aging', kind: 'link', icon: 'Clock', labelKey: 'sidebar.items.dueAging', href: '/sales/customers/reports/due-aging' },
  'sales.receivables.dues-summary': { id: 'sales.receivables.dues-summary', kind: 'link', icon: 'HandCoins', labelKey: 'sidebar.items.customerDuesSummary', href: '/sales/customers/reports/dues-summary' },
  'sales.receivables.bad-debts': { id: 'sales.receivables.bad-debts', kind: 'link', icon: 'Ban', labelKey: 'sidebar.items.badDebts', href: '/sales/customers/reports/bad-debts' },
  'sales.order-flow': { id: 'sales.order-flow', kind: 'subgroup', icon: 'ClipboardList', labelKey: 'sales.hub.orderFlow' },
  'sales.order-flow.quotes': { id: 'sales.order-flow.quotes', kind: 'link', icon: 'FileText', labelKey: 'sidebar.items.salesQuotations', href: '/sales/quotes' },
  'sales.order-flow.orders': { id: 'sales.order-flow.orders', kind: 'link', icon: 'ClipboardList', labelKey: 'sidebar.items.salesOrders', href: '/sales/orders' },
  'sales.order-flow.delivery': { id: 'sales.order-flow.delivery', kind: 'link', icon: 'MapPin', labelKey: 'sidebar.items.delivery', href: '/sales/delivery' },
  'sales.order-flow.returns': { id: 'sales.order-flow.returns', kind: 'link', icon: 'ArrowLeftRight', labelKey: 'sidebar.items.salesReturns', href: '/sales/returns' },
  'sales.order-flow.exchanges': { id: 'sales.order-flow.exchanges', kind: 'link', icon: 'ArrowLeftRight', labelKey: 'sidebar.items.salesExchanges', href: '/sales/exchanges' },
  'sales.order-flow.warranty-claims': { id: 'sales.order-flow.warranty-claims', kind: 'link', icon: 'ShieldCheck', labelKey: 'sidebar.items.warrantyClaims', href: '/sales/warranty-claims' },
  'sales.customers': { id: 'sales.customers', kind: 'subgroup', icon: 'Users', labelKey: 'sales.hub.customersCrm' },
  'sales.customers.list': { id: 'sales.customers.list', kind: 'link', icon: 'Users', labelKey: 'sidebar.items.customers', href: '/sales/customers' },
  'sales.customers.loyalty': { id: 'sales.customers.loyalty', kind: 'link', icon: 'Gift', labelKey: 'sidebar.items.loyaltyPoints', href: '/sales/loyalty' },
  // The subgroup carries `advancedOnly` so the whole group is gated; the links omit it so no "Advanced" badge renders.
  'sales.reports': { id: 'sales.reports', kind: 'subgroup', icon: 'BarChart3', labelKey: 'sales.hub.reports', advancedOnly: true },
  'sales.reports.summary': { id: 'sales.reports.summary', kind: 'link', icon: 'TrendingUp', labelKey: 'sidebar.items.salesSummary', href: '/sales/reports/summary' },
  'sales.reports.products': { id: 'sales.reports.products', kind: 'link', icon: 'Package', labelKey: 'sidebar.items.salesByProduct', href: '/sales/reports/products' },
  'sales.reports.line-items': { id: 'sales.reports.line-items', kind: 'link', icon: 'ScrollText', labelKey: 'sidebar.items.salesLineItems', href: '/sales/reports/line-items' },
  'sales.reports.consolidated': { id: 'sales.reports.consolidated', kind: 'link', icon: 'BarChart3', labelKey: 'sidebar.items.consolidated', href: '/sales/reports/consolidated' },
  'sales.reports.branch-report': { id: 'sales.reports.branch-report', kind: 'link', icon: 'BarChart3', labelKey: 'sidebar.items.branchReport', href: '/sales/reports/branch-report' },
  // `exact` on the by-product entry: the other three sit under its href, and the
  // sidebar's isActive falls back to a prefix match, so without it all four would
  // highlight at once.
  'sales.reports.gross-profit': { id: 'sales.reports.gross-profit', kind: 'link', icon: 'HandCoins', labelKey: 'sidebar.items.grossProfitByProduct', href: '/sales/reports/gross-profit', exact: true, advancedOnly: true },
  'sales.reports.gross-profit-salespeople': { id: 'sales.reports.gross-profit-salespeople', kind: 'link', icon: 'Users', labelKey: 'sidebar.items.grossProfitBySalesperson', href: '/sales/reports/gross-profit/salespeople', advancedOnly: true },
  'sales.reports.gross-profit-exceptions': { id: 'sales.reports.gross-profit-exceptions', kind: 'link', icon: 'AlertTriangle', labelKey: 'sidebar.items.marginExceptions', href: '/sales/reports/gross-profit/exceptions', advancedOnly: true },
  'sales.reports.gross-profit-bridge': { id: 'sales.reports.gross-profit-bridge', kind: 'link', icon: 'BadgePercent', labelKey: 'sidebar.items.marginBridge', href: '/sales/reports/gross-profit/bridge', advancedOnly: true },
  'sales.setup': { id: 'sales.setup', kind: 'subgroup', icon: 'Layers', labelKey: 'sales.hub.setup' },
  'sales.setup.customer-groups': { id: 'sales.setup.customer-groups', kind: 'link', icon: 'FolderTree', labelKey: 'sidebar.items.customerGroups', href: '/sales/customer-groups' },
  'sales.setup.price-lists': { id: 'sales.setup.price-lists', kind: 'link', icon: 'Tag', labelKey: 'sidebar.items.priceLists', href: '/sales/price-lists' },
  'sales.setup.territories': { id: 'sales.setup.territories', kind: 'link', icon: 'MapPin', labelKey: 'sidebar.items.territories', href: '/sales/territories' },
  'sales.setup.settings': { id: 'sales.setup.settings', kind: 'link', icon: 'Cog', labelKey: 'sidebar.items.salesSettings', href: '/settings/sales' },

  // The shop's own public website. Promoted out of Sales on 2026-09-17: its
  // parts had been scattered across two places — web orders sat beside the POS
  // in `sales`, while the settings, pages and menu that shape the site were
  // filed under `sales.setup` among price lists and territories, and the shop
  // blog was in the registry under `account-settings` and in no layout at all,
  // so it had no sidebar entry anywhere. Running a website is its own job; it
  // now reads as one.
  storefront: { id: 'storefront', kind: 'module', icon: 'Globe', labelKey: 'sidebar.modules.storefront', moduleKey: 'storefront' },
  'storefront.orders': { id: 'storefront.orders', kind: 'link', icon: 'ShoppingBag', labelKey: 'sidebar.items.storefrontOrders', href: '/storefront', exact: true },
  'storefront.pages': { id: 'storefront.pages', kind: 'link', icon: 'FileText', labelKey: 'sidebar.items.storefrontPages', href: '/storefront/pages' },
  'storefront.menu': { id: 'storefront.menu', kind: 'link', icon: 'Menu', labelKey: 'sidebar.items.storefrontMenu', href: '/storefront/menu' },
  // Lives at /settings/blog because that is where the page has always been; the
  // nav id says where it belongs, not where it is served from.
  'storefront.blog': { id: 'storefront.blog', kind: 'link', icon: 'Newspaper', labelKey: 'sidebar.items.storefrontBlog', href: '/settings/blog' },
  'storefront.settings': { id: 'storefront.settings', kind: 'link', icon: 'Globe', labelKey: 'sidebar.items.storefrontSettings', href: '/storefront/settings' },

  purchase: { id: 'purchase', kind: 'module', icon: 'Truck', labelKey: 'sidebar.modules.purchase', moduleKey: 'purchase' },
  'purchase.overview': { id: 'purchase.overview', kind: 'link', icon: 'LayoutDashboard', labelKey: 'sidebar.items.overview', href: '/purchases', exact: true },
  'purchase.list': { id: 'purchase.list', kind: 'link', icon: 'ClipboardList', labelKey: 'sidebar.items.purchases', href: '/purchases/list' },
  'purchase.payables': { id: 'purchase.payables', kind: 'subgroup', icon: 'Wallet', labelKey: 'purchases.hub.payables' },
  'purchase.payables.supplier-payments': { id: 'purchase.payables.supplier-payments', kind: 'link', icon: 'Wallet', labelKey: 'sidebar.items.supplierPayment', href: '/purchases/supplier-payments' },
  'purchase.payables.supplier-ledger': { id: 'purchase.payables.supplier-ledger', kind: 'link', icon: 'BookOpen', labelKey: 'sidebar.items.supplierLedger', href: '/purchases/supplier-ledger' },
  'purchase.order-flow': { id: 'purchase.order-flow', kind: 'subgroup', icon: 'ClipboardList', labelKey: 'purchases.hub.orderFlow' },
  'purchase.order-flow.orders': { id: 'purchase.order-flow.orders', kind: 'link', icon: 'FileText', labelKey: 'sidebar.items.purchaseOrders', href: '/purchases/orders' },
  'purchase.order-flow.quotations': { id: 'purchase.order-flow.quotations', kind: 'link', icon: 'FileSearch', labelKey: 'sidebar.items.purchaseQuotations', href: '/purchases/quotations' },
  'purchase.order-flow.returns': { id: 'purchase.order-flow.returns', kind: 'link', icon: 'Undo2', labelKey: 'sidebar.items.purchaseReturns', href: '/purchases/returns' },
  'purchase.reports': { id: 'purchase.reports', kind: 'subgroup', icon: 'BarChart3', labelKey: 'purchases.hub.reports', advancedOnly: true },
  'purchase.reports.summary': { id: 'purchase.reports.summary', kind: 'link', icon: 'TrendingUp', labelKey: 'sidebar.items.purchaseSummary', href: '/purchases/reports/summary', advancedOnly: true },
  'purchase.reports.by-product': { id: 'purchase.reports.by-product', kind: 'link', icon: 'Package', labelKey: 'sidebar.items.purchasesByProduct', href: '/purchases/reports/by-product', advancedOnly: true },
  'purchase.reports.by-supplier': { id: 'purchase.reports.by-supplier', kind: 'link', icon: 'Truck', labelKey: 'sidebar.items.purchasesBySupplier', href: '/purchases/reports/by-supplier', advancedOnly: true },
  'purchase.reports.line-items': { id: 'purchase.reports.line-items', kind: 'link', icon: 'ScrollText', labelKey: 'sidebar.items.purchaseLineItems', href: '/purchases/reports/line-items', advancedOnly: true },
  'purchase.setup': { id: 'purchase.setup', kind: 'subgroup', icon: 'Layers', labelKey: 'purchases.hub.setup' },
  'purchase.setup.suppliers': { id: 'purchase.setup.suppliers', kind: 'link', icon: 'Truck', labelKey: 'sidebar.items.suppliers', href: '/purchases/suppliers' },

  // Imports is a top-level module, not a Purchase subgroup. LC, duty and landed
  // cost are their own finance workflow, and an importer works in them daily —
  // one accordion deep inside Purchase they were invisible at a glance. The
  // pages stay under /purchases/imports, the same way Expenses kept
  // /accounting/expenses when it split out of Accounting.
  imports: { id: 'imports', kind: 'module', icon: 'Ship', labelKey: 'sidebar.modules.imports', moduleKey: 'imports' },
  'imports.shipments': { id: 'imports.shipments', kind: 'link', icon: 'Ship', labelKey: 'sidebar.items.importShipments', href: '/purchases/imports' },
  'imports.lc-register': { id: 'imports.lc-register', kind: 'link', icon: 'FileText', labelKey: 'sidebar.items.lcRegister', href: '/purchases/imports/lc-register' },
  'imports.duty-report': { id: 'imports.duty-report', kind: 'link', icon: 'Receipt', labelKey: 'sidebar.items.dutyReport', href: '/purchases/imports/duty-report', advancedOnly: true },

  accounting: { id: 'accounting', kind: 'module', icon: 'Calculator', labelKey: 'sidebar.modules.accounting', moduleKey: 'accounting' },
  'accounting.overview': { id: 'accounting.overview', kind: 'link', icon: 'LayoutDashboard', labelKey: 'sidebar.items.overview', href: '/accounting', exact: true },
  'accounting.vouchers': { id: 'accounting.vouchers', kind: 'link', icon: 'FileText', labelKey: 'accounting.links.vouchers.title', href: '/accounting/vouchers/new' },
  'accounting.vouchers-list': { id: 'accounting.vouchers-list', kind: 'link', icon: 'Receipt', labelKey: 'accounting.links.vouchersList.title', href: '/accounting/vouchers' },
  'accounting.journal': { id: 'accounting.journal', kind: 'link', icon: 'ClipboardList', labelKey: 'accounting.links.journal.title', href: '/accounting/journal' },
  'accounting.ledger': { id: 'accounting.ledger', kind: 'link', icon: 'BookOpen', labelKey: 'accounting.links.ledger.title', href: '/accounting/ledger' },
  'accounting.loans': { id: 'accounting.loans', kind: 'link', icon: 'HandCoins', labelKey: 'accounting.links.loans.title', href: '/accounting/loans' },
  'accounting.investors': { id: 'accounting.investors', kind: 'link', icon: 'Users', labelKey: 'accounting.links.investors.title', href: '/accounting/investors' },
  'accounting.reconciliation': { id: 'accounting.reconciliation', kind: 'subgroup', icon: 'GitMerge', labelKey: 'accounting.hub.reconciliation' },
  'accounting.reconciliation.posting-exceptions': { id: 'accounting.reconciliation.posting-exceptions', kind: 'link', icon: 'AlertTriangle', labelKey: 'accounting.links.postingExceptions.title', href: '/accounting/reconciliation' },
  'accounting.reconciliation.bank': { id: 'accounting.reconciliation.bank', kind: 'link', icon: 'GitMerge', labelKey: 'accounting.links.bankReconciliation.title', href: '/accounting/reconciliation/bank' },
  'accounting.reports': { id: 'accounting.reports', kind: 'subgroup', icon: 'BarChart3', labelKey: 'sidebar.sections.accountingReports' },
  'accounting.reports.pl': { id: 'accounting.reports.pl', kind: 'link', icon: 'TrendingUp', labelKey: 'accounting.links.pl.title', href: '/accounting/reports/pl' },
  'accounting.reports.balance-sheet': { id: 'accounting.reports.balance-sheet', kind: 'link', icon: 'LayoutDashboard', labelKey: 'accounting.links.balanceSheet.title', href: '/accounting/reports/balance-sheet' },
  'accounting.reports.cashbook': { id: 'accounting.reports.cashbook', kind: 'link', icon: 'BookOpen', labelKey: 'accounting.links.cashbook.title', href: '/accounting/reports/cashbook' },
  'accounting.reports.bankbook': { id: 'accounting.reports.bankbook', kind: 'link', icon: 'Landmark', labelKey: 'accounting.links.bankbook.title', href: '/accounting/reports/bankbook' },
  'accounting.reports.trial-balance': { id: 'accounting.reports.trial-balance', kind: 'link', icon: 'Scale', labelKey: 'accounting.links.trialBalance.title', href: '/accounting/reports/trial-balance' },
  'accounting.reports.comparative-pl': { id: 'accounting.reports.comparative-pl', kind: 'link', icon: 'BarChart3', labelKey: 'accounting.links.comparativePl.title', href: '/accounting/reports/comparative-pl', advancedOnly: true },
  'accounting.reports.ar-aging': { id: 'accounting.reports.ar-aging', kind: 'link', icon: 'Calculator', labelKey: 'accounting.links.arAging.title', href: '/accounting/reports/ar-aging' },
  'accounting.reports.ap-aging': { id: 'accounting.reports.ap-aging', kind: 'link', icon: 'Calculator', labelKey: 'accounting.links.apAging.title', href: '/accounting/reports/ap-aging' },
  'accounting.reports.vat-tax': { id: 'accounting.reports.vat-tax', kind: 'link', icon: 'FileText', labelKey: 'accounting.links.vatTax.title', href: '/accounting/reports/vat-tax' },
  'accounting.reports.budget-vs-actual': { id: 'accounting.reports.budget-vs-actual', kind: 'link', icon: 'Target', labelKey: 'accounting.links.budgetVsActual.title', href: '/accounting/reports/budget-vs-actual', advancedOnly: true },
  'accounting.reports.cash-flow': { id: 'accounting.reports.cash-flow', kind: 'link', icon: 'Waves', labelKey: 'accounting.links.cashFlow.title', href: '/accounting/reports/cash-flow', advancedOnly: true },
  'accounting.reports.financial-ratios': { id: 'accounting.reports.financial-ratios', kind: 'link', icon: 'Calculator', labelKey: 'accounting.links.financialRatios.title', href: '/accounting/reports/financial-ratios', advancedOnly: true },
  'accounting.setup': { id: 'accounting.setup', kind: 'subgroup', icon: 'Layers', labelKey: 'sidebar.sections.accountingSetup' },
  'accounting.setup.coa': { id: 'accounting.setup.coa', kind: 'link', icon: 'BookOpen', labelKey: 'accounting.links.coa.title', href: '/accounting/coa' },
  'accounting.setup.account-groups': { id: 'accounting.setup.account-groups', kind: 'link', icon: 'FolderTree', labelKey: 'accounting.links.accountGroups.title', href: '/accounting/account-groups' },
  'accounting.setup.posting-rules': { id: 'accounting.setup.posting-rules', kind: 'link', icon: 'Settings', labelKey: 'accounting.links.postingRules.title', href: '/accounting/posting-rules' },
  'accounting.setup.fiscal-periods': { id: 'accounting.setup.fiscal-periods', kind: 'link', icon: 'Lock', labelKey: 'accounting.links.fiscalPeriods.title', href: '/accounting/fiscal-periods' },
  'accounting.setup.opening-balances': { id: 'accounting.setup.opening-balances', kind: 'link', icon: 'Upload', labelKey: 'accounting.links.openingBalances.title', href: '/accounting/opening-balances' },
  'accounting.setup.cost-centers': { id: 'accounting.setup.cost-centers', kind: 'link', icon: 'Building2', labelKey: 'accounting.links.costCenters.title', href: '/accounting/cost-centers' },
  'accounting.setup.fixed-assets': { id: 'accounting.setup.fixed-assets', kind: 'link', icon: 'Cpu', labelKey: 'accounting.links.fixedAssets.title', href: '/accounting/fixed-assets' },
  'accounting.setup.recurring-journals': { id: 'accounting.setup.recurring-journals', kind: 'link', icon: 'RefreshCw', labelKey: 'accounting.links.recurringJournals.title', href: '/accounting/recurring-journals' },
  'accounting.setup.recurring-vouchers': { id: 'accounting.setup.recurring-vouchers', kind: 'link', icon: 'RefreshCw', labelKey: 'accounting.links.recurringVouchers.title', href: '/accounting/recurring-vouchers' },
  'accounting.setup.voucher-templates': { id: 'accounting.setup.voucher-templates', kind: 'link', icon: 'Copy', labelKey: 'accounting.links.voucherTemplates.title', href: '/accounting/voucher-templates' },
  'accounting.setup.settings': { id: 'accounting.setup.settings', kind: 'link', icon: 'Settings', labelKey: 'accounting.links.accountingSettings.title', href: '/accounting/settings' },

  // Expenses is its own sidebar module, but the pages still live under
  // /accounting/expenses, so the labels stay on the accounting message keys.
  expenses: { id: 'expenses', kind: 'module', icon: 'Receipt', labelKey: 'sidebar.modules.expenses', moduleKey: 'expenses' },
  'expenses.list': { id: 'expenses.list', kind: 'link', icon: 'Receipt', labelKey: 'accounting.links.expenses.title', href: '/accounting/expenses', exact: true },
  'expenses.categories': { id: 'expenses.categories', kind: 'link', icon: 'FolderTree', labelKey: 'accounting.links.expenseCategories.title', href: '/accounting/expenses/categories' },
  'expenses.heads': { id: 'expenses.heads', kind: 'link', icon: 'Tags', labelKey: 'accounting.links.expenseHeads.title', href: '/accounting/expenses/heads' },
  'expenses.reports': { id: 'expenses.reports', kind: 'link', icon: 'BarChart3', labelKey: 'accounting.links.expenseReports.title', href: '/accounting/expenses/reports' },

  inventory: { id: 'inventory', kind: 'module', icon: 'Package', labelKey: 'sidebar.modules.inventory', moduleKey: 'inventory' },
  'inventory.overview': { id: 'inventory.overview', kind: 'link', icon: 'LayoutDashboard', labelKey: 'sidebar.items.overview', href: '/inventory', exact: true },
  'inventory.products': { id: 'inventory.products', kind: 'link', icon: 'Package', labelKey: 'sidebar.items.products', href: '/inventory/products' },
  'inventory.transfers': { id: 'inventory.transfers', kind: 'link', icon: 'Boxes', labelKey: 'sidebar.items.transfers', href: '/inventory/transfers' },
  'inventory.demands': { id: 'inventory.demands', kind: 'link', icon: 'ClipboardList', labelKey: 'sidebar.items.demands', href: '/inventory/demands' },
  'inventory.stock-takes': { id: 'inventory.stock-takes', kind: 'link', icon: 'ClipboardCheck', labelKey: 'sidebar.items.stockTakes', href: '/inventory/stock-takes' },
  'inventory.shrinkage': { id: 'inventory.shrinkage', kind: 'link', icon: 'AlertTriangle', labelKey: 'sidebar.items.shrinkage', href: '/inventory/shrinkage' },
  'inventory.labels': { id: 'inventory.labels', kind: 'link', icon: 'Tag', labelKey: 'sidebar.items.printLabels', href: '/inventory/labels' },
  'inventory.reports': { id: 'inventory.reports', kind: 'subgroup', icon: 'BarChart3', labelKey: 'inventory.hub.reports' },
  'inventory.reports.ledger': { id: 'inventory.reports.ledger', kind: 'link', icon: 'BookOpen', labelKey: 'sidebar.items.stockLedger', href: '/inventory/ledger' },
  'inventory.reports.product-transaction-history': { id: 'inventory.reports.product-transaction-history', kind: 'link', icon: 'History', labelKey: 'sidebar.items.productTransactionHistory', href: '/inventory/reports/product-transaction-history', advancedOnly: true },
  'inventory.reports.stock-on-hand': { id: 'inventory.reports.stock-on-hand', kind: 'link', icon: 'Warehouse', labelKey: 'sidebar.items.stockOnHand', href: '/inventory/reports/stock-on-hand', advancedOnly: true },
  'inventory.reports.reorder': { id: 'inventory.reports.reorder', kind: 'link', icon: 'TrendingUp', labelKey: 'sidebar.items.reorderReport', href: '/inventory/reports/reorder', advancedOnly: true },
  'inventory.reports.shrinkage': { id: 'inventory.reports.shrinkage', kind: 'link', icon: 'AlertTriangle', labelKey: 'sidebar.items.shrinkageReport', href: '/inventory/reports/shrinkage', advancedOnly: true },
  'inventory.reports.valuation': { id: 'inventory.reports.valuation', kind: 'link', icon: 'Calculator', labelKey: 'sidebar.items.valuation', href: '/inventory/reports/valuation', advancedOnly: true },
  'inventory.setup': { id: 'inventory.setup', kind: 'subgroup', icon: 'Layers', labelKey: 'inventory.hub.setup' },
  'inventory.setup.brands': { id: 'inventory.setup.brands', kind: 'link', icon: 'Tag', labelKey: 'sidebar.items.brands', href: '/inventory/brands' },
  'inventory.setup.categories': { id: 'inventory.setup.categories', kind: 'link', icon: 'FolderTree', labelKey: 'sidebar.items.categories', href: '/inventory/categories' },
  'inventory.setup.warehouses': { id: 'inventory.setup.warehouses', kind: 'link', icon: 'Warehouse', labelKey: 'sidebar.items.warehouses', href: '/inventory/warehouses' },
  'inventory.setup.settings': { id: 'inventory.setup.settings', kind: 'link', icon: 'Settings', labelKey: 'sidebar.items.inventorySettings', href: '/inventory/settings' },
  'inventory.setup.product-costs': { id: 'inventory.setup.product-costs', kind: 'link', icon: 'Calculator', labelKey: 'sidebar.items.productCosts', href: '/inventory/product-costs' },

  // The module keeps no `href` of its own: its four screens are child links, and
  // a module that is both a link and an accordion swallows the click that opens
  // the submenu. `manufacturing.boms` carries the old `/manufacturing` path, so
  // existing links and bookmarks still land on the tab that used to open first.
  service: { id: 'service', kind: 'module', icon: 'Headset', labelKey: 'sidebar.modules.service', moduleKey: 'service', entitlement: 'premiumService' },
  'service.overview': { id: 'service.overview', kind: 'link', icon: 'LayoutDashboard', labelKey: 'sidebar.items.serviceOverview', href: '/service', exact: true },
  'service.complaints': { id: 'service.complaints', kind: 'link', icon: 'Inbox', labelKey: 'sidebar.items.serviceComplaints', href: '/service/complaints' },
  'service.jobs': { id: 'service.jobs', kind: 'link', icon: 'ClipboardList', labelKey: 'sidebar.items.serviceJobs', href: '/service/jobs' },
  'service.objects': { id: 'service.objects', kind: 'link', icon: 'Cpu', labelKey: 'sidebar.items.serviceObjects', href: '/service/objects' },
  'service.bills': { id: 'service.bills', kind: 'link', icon: 'FileText', labelKey: 'sidebar.items.serviceBills', href: '/service/bills' },
  'service.setup': { id: 'service.setup', kind: 'link', icon: 'Settings', labelKey: 'sidebar.items.serviceSetup', href: '/service/setup' },

  education: { id: 'education', kind: 'module', icon: 'GraduationCap', labelKey: 'sidebar.modules.education', moduleKey: 'education', entitlement: 'premiumEducation' },
  'education.overview': { id: 'education.overview', kind: 'link', icon: 'LayoutDashboard', labelKey: 'sidebar.items.educationOverview', href: '/education', exact: true },
  'education.my-classes': { id: 'education.my-classes', kind: 'link', icon: 'BookOpen', labelKey: 'sidebar.items.educationMyClasses', href: '/education/my-classes' },
  'education.students': { id: 'education.students', kind: 'link', icon: 'Users', labelKey: 'sidebar.items.educationStudents', href: '/education/students' },
  'education.fees': { id: 'education.fees', kind: 'link', icon: 'Wallet', labelKey: 'sidebar.items.educationFees', href: '/education/fees' },
  'education.schedule': { id: 'education.schedule', kind: 'link', icon: 'CalendarDays', labelKey: 'sidebar.items.educationSchedule', href: '/education/schedule' },
  'education.attendance': { id: 'education.attendance', kind: 'link', icon: 'ClipboardCheck', labelKey: 'sidebar.items.educationAttendance', href: '/education/attendance' },
  'education.exams': { id: 'education.exams', kind: 'link', icon: 'FileCheck', labelKey: 'sidebar.items.educationExams', href: '/education/exams' },
  'education.setup': { id: 'education.setup', kind: 'link', icon: 'Settings', labelKey: 'sidebar.items.educationSetup', href: '/education/setup' },

  manufacturing: { id: 'manufacturing', kind: 'module', icon: 'Factory', labelKey: 'sidebar.modules.manufacturing', moduleKey: 'manufacturing' },
  // `exact` because the other three screens sit under this href and the sidebar's
  // `isActive` falls back to a prefix match — without it every entry lights up at once.
  'manufacturing.boms': { id: 'manufacturing.boms', kind: 'link', icon: 'Cog', labelKey: 'sidebar.items.manufacturingBoms', href: '/manufacturing', exact: true },
  'manufacturing.jobs': { id: 'manufacturing.jobs', kind: 'link', icon: 'Factory', labelKey: 'sidebar.items.manufacturingJobs', href: '/manufacturing/jobs' },
  'manufacturing.analytics': { id: 'manufacturing.analytics', kind: 'link', icon: 'BarChart3', labelKey: 'sidebar.items.manufacturingAnalytics', href: '/manufacturing/analytics' },
  'manufacturing.product-pl': { id: 'manufacturing.product-pl', kind: 'link', icon: 'Calculator', labelKey: 'sidebar.items.manufacturingProductPL', href: '/manufacturing/product-pl' },

  projects: { id: 'projects', kind: 'module', icon: 'FolderKanban', labelKey: 'sidebar.modules.projects', moduleKey: 'projects' },
  'projects.list': { id: 'projects.list', kind: 'link', icon: 'FolderKanban', labelKey: 'sidebar.items.projectsList', href: '/projects', exact: true },
  'projects.staffing': { id: 'projects.staffing', kind: 'link', icon: 'Users', labelKey: 'sidebar.items.projectsStaffing', href: '/projects/staffing' },
  'projects.boards': { id: 'projects.boards', kind: 'link', icon: 'KanbanSquare', labelKey: 'sidebar.items.projectsBoards', href: '/projects/boards' },
  'projects.tasks': { id: 'projects.tasks', kind: 'link', icon: 'ListChecks', labelKey: 'sidebar.items.projectsTasks', href: '/projects/tasks' },
  // The cross-project backlog. The per-project one lives on the project page
  // and always will — this is the same rows read the other way round, for
  // whoever grooms scope across every project at once rather than one.
  'projects.stories': { id: 'projects.stories', kind: 'link', icon: 'ScrollText', labelKey: 'sidebar.items.projectsStories', href: '/projects/stories' },
  // The parent of a story, read across every project like the backlog above.
  'projects.epics': { id: 'projects.epics', kind: 'link', icon: 'Layers', labelKey: 'sidebar.items.projectsEpics', href: '/projects/epics' },
  'projects.sprints': { id: 'projects.sprints', kind: 'link', icon: 'Timer', labelKey: 'sidebar.items.projectsSprints', href: '/projects/sprints' },
  // `exact` because the report sits under /projects/hour-logs; without it both entries light up at once.
  'projects.hour-logs': { id: 'projects.hour-logs', kind: 'link', icon: 'Clock', labelKey: 'sidebar.items.projectsHourLogs', href: '/projects/hour-logs', exact: true },
  'projects.hour-log-report': { id: 'projects.hour-log-report', kind: 'link', icon: 'BarChart3', labelKey: 'sidebar.items.projectsHourLogReport', href: '/projects/hour-logs/report' },
  'projects.profitability': { id: 'projects.profitability', kind: 'link', icon: 'TrendingUp', labelKey: 'sidebar.items.projectsProfitability', href: '/projects/profitability' },
  'projects.setup': { id: 'projects.setup', kind: 'link', icon: 'Settings', labelKey: 'sidebar.items.projectsSetup', href: '/projects/settings' },

  crm: { id: 'crm', kind: 'module', icon: 'Users', labelKey: 'sidebar.modules.crm', moduleKey: 'crm' },
  'crm.overview': { id: 'crm.overview', kind: 'link', icon: 'LayoutDashboard', labelKey: 'sidebar.items.overview', href: '/crm', exact: true },
  'crm.leads': { id: 'crm.leads', kind: 'link', icon: 'UserPlus', labelKey: 'sidebar.items.crmLeads', href: '/crm/leads', premiumOnly: true },
  'crm.lead-generation': { id: 'crm.lead-generation', kind: 'link', icon: 'Sparkles', labelKey: 'sidebar.items.crmLeadGeneration', href: '/crm/lead-generation', premiumOnly: true },
  'crm.contacts': { id: 'crm.contacts', kind: 'link', icon: 'Contact', labelKey: 'sidebar.items.crmContacts', href: '/crm/contacts', premiumOnly: true },
  // Both of these pointed at the two lists R2 merged into /crm/activities. They
  // are repointed rather than replaced by a new id: resolveTenantSidebarLayout
  // returns a saved layout verbatim, so a tenant who customised their sidebar
  // before the merge would have been left with no entry at all — the exact trap
  // the crm.setup rename hit. 'crm.conversations' also leaves the default layout
  // below, so a fresh tenant sees one Activities item instead of two.
  'crm.conversations': { id: 'crm.conversations', kind: 'link', icon: 'MessageSquare', labelKey: 'sidebar.items.crmActivities', href: '/crm/activities', premiumOnly: true },
  'crm.follow-ups': { id: 'crm.follow-ups', kind: 'link', icon: 'ListChecks', labelKey: 'sidebar.items.crmActivities', href: '/crm/activities', premiumOnly: true },
  // Overdue LinkedIn follow-up drafts. Its own item so a reviewer does not
  // have to rebuild this queue from the activities filters.
  'crm.approvals-inbox': { id: 'crm.approvals-inbox', kind: 'link', icon: 'Inbox', labelKey: 'sidebar.items.crmApprovalsInbox', href: '/crm/approvals-inbox', premiumOnly: true },
  'crm.campaigns': { id: 'crm.campaigns', kind: 'link', icon: 'Megaphone', labelKey: 'sidebar.items.crmCampaigns', href: '/crm/campaigns', premiumOnly: true },
  // No `crm.customers` node: it was a read-only slice of /sales/customers. The
  // CRM hub still links there, but the sidebar keeps one Customers entry.
  'crm.reports': { id: 'crm.reports', kind: 'subgroup', icon: 'BarChart3', labelKey: 'sidebar.items.crmReports' },
  'crm.reports.lead-sources': { id: 'crm.reports.lead-sources', kind: 'link', icon: 'TrendingUp', labelKey: 'sidebar.items.crmLeadSourceReport', href: '/crm/reports/lead-sources', premiumOnly: true },
  'crm.reports.scorecard': { id: 'crm.reports.scorecard', kind: 'link', icon: 'Users', labelKey: 'sidebar.items.crmScorecard', href: '/crm/reports/scorecard', premiumOnly: true },
  'crm.reports.follow-up-compliance': { id: 'crm.reports.follow-up-compliance', kind: 'link', icon: 'ListChecks', labelKey: 'sidebar.items.crmFollowUpCompliance', href: '/crm/reports/follow-up-compliance', premiumOnly: true },
  'crm.reports.cold-customers': { id: 'crm.reports.cold-customers', kind: 'link', icon: 'Clock', labelKey: 'sidebar.items.crmColdCustomers', href: '/crm/reports/cold-customers' },
  'crm.reports.lead-aging': { id: 'crm.reports.lead-aging', kind: 'link', icon: 'Hourglass', labelKey: 'sidebar.items.crmLeadAging', href: '/crm/reports/lead-aging', premiumOnly: true },
  'crm.reports.activity-summary': { id: 'crm.reports.activity-summary', kind: 'link', icon: 'Activity', labelKey: 'sidebar.items.crmActivitySummary', href: '/crm/reports/activity-summary', premiumOnly: true },
  'crm.reports.campaigns': { id: 'crm.reports.campaigns', kind: 'link', icon: 'Megaphone', labelKey: 'sidebar.items.crmCampaignReport', href: '/crm/reports/campaigns', premiumOnly: true },
  'crm.reports.lead-funnel': { id: 'crm.reports.lead-funnel', kind: 'link', icon: 'Filter', labelKey: 'sidebar.items.crmLeadFunnel', href: '/crm/reports/lead-funnel', premiumOnly: true },
  'crm.reports.lead-movement': { id: 'crm.reports.lead-movement', kind: 'link', icon: 'ArrowRightLeft', labelKey: 'sidebar.items.crmLeadMovement', href: '/crm/reports/lead-movement', premiumOnly: true },
  'crm.reports.lost-leads': { id: 'crm.reports.lost-leads', kind: 'link', icon: 'Ban', labelKey: 'sidebar.items.crmLostLeads', href: '/crm/reports/lost-leads', premiumOnly: true },
  'crm.reports.rfm': { id: 'crm.reports.rfm', kind: 'link', icon: 'Crown', labelKey: 'sidebar.items.crmRfm', href: '/crm/reports/rfm', premiumOnly: true },
  'crm.reports.contact-coverage': { id: 'crm.reports.contact-coverage', kind: 'link', icon: 'PhoneCall', labelKey: 'sidebar.items.crmContactCoverage', href: '/crm/reports/contact-coverage', premiumOnly: true },
  'crm.reports.birthdays': { id: 'crm.reports.birthdays', kind: 'link', icon: 'Cake', labelKey: 'sidebar.items.crmBirthdays', href: '/crm/reports/birthdays', premiumOnly: true },
  // Replaces the separate 'crm.lead-taxonomy' and 'crm.custom-fields' nodes — both
  // lists are now tabs of one page. Layouts a tenant customised before this still
  // name the old ids; buildNavModulesFromLayout drops ids missing from this
  // registry, so they simply stop rendering. `sync-nav-layout.ts --nodes=crm.setup`
  // is what adds the replacement to those customised layouts.
  'crm.setup': { id: 'crm.setup', kind: 'link', icon: 'Settings', labelKey: 'sidebar.items.crmSetup', href: '/crm/setup', premiumOnly: true },

  hr: { id: 'hr', kind: 'module', icon: 'UserCog', labelKey: 'sidebar.modules.hr', moduleKey: 'hr' },
  'hr.overview': { id: 'hr.overview', kind: 'link', icon: 'LayoutDashboard', labelKey: 'sidebar.items.overview', href: '/hr', exact: true },
  'hr.employees': { id: 'hr.employees', kind: 'link', icon: 'Users', labelKey: 'sidebar.items.employees', href: '/hr/employees' },
  'hr.attendance': { id: 'hr.attendance', kind: 'subgroup', icon: 'Clock', labelKey: 'hr.hub.attendanceLeave' },
  // `exact` on the records entry: the punches page sits under its href, and the
  // sidebar's `isActive` falls back to a prefix match, so without it both
  // highlight whenever /hr/attendance/punches is open.
  'hr.attendance.records': { id: 'hr.attendance.records', kind: 'link', icon: 'Clock', labelKey: 'sidebar.items.attendanceRecords', href: '/hr/attendance', exact: true },
  'hr.attendance.punches': { id: 'hr.attendance.punches', kind: 'link', icon: 'ArrowLeftRight', labelKey: 'sidebar.items.attendancePunches', href: '/hr/attendance/punches' },
  'hr.attendance.leaves': { id: 'hr.attendance.leaves', kind: 'link', icon: 'CalendarOff', labelKey: 'sidebar.items.leaves', href: '/hr/leaves' },
  'hr.payroll': { id: 'hr.payroll', kind: 'subgroup', icon: 'Banknote', labelKey: 'hr.hub.payroll' },
  'hr.payroll.salary-payments': { id: 'hr.payroll.salary-payments', kind: 'link', icon: 'Banknote', labelKey: 'sidebar.items.salaryPayments', href: '/hr/salary-payments' },
  'hr.recruitment': { id: 'hr.recruitment', kind: 'subgroup', icon: 'Briefcase', labelKey: 'hr.hub.recruitment' },
  'hr.recruitment.job-posts': { id: 'hr.recruitment.job-posts', kind: 'link', icon: 'Briefcase', labelKey: 'sidebar.items.jobPosts', href: '/hr/recruitment/job-posts' },
  'hr.recruitment.applicants': { id: 'hr.recruitment.applicants', kind: 'link', icon: 'UserSearch', labelKey: 'sidebar.items.applicants', href: '/hr/recruitment/applicants' },
  'hr.recruitment.applications': { id: 'hr.recruitment.applications', kind: 'link', icon: 'ClipboardList', labelKey: 'sidebar.items.applications', href: '/hr/recruitment/applications' },
  // Reports sit above HR Setup, matching Sales and Inventory. Deliberately NOT
  // `advancedOnly`: the wages and employee registers are compliance basics, not
  // power-user analytics, and hiding them behind the Advanced toggle would put
  // the two reports a labour inspection asks for out of reach by default.
  'hr.reports': { id: 'hr.reports', kind: 'subgroup', icon: 'BarChart3', labelKey: 'hr.hub.reports' },
  'hr.reports.attendance': { id: 'hr.reports.attendance', kind: 'link', icon: 'Clock', labelKey: 'sidebar.items.hrAttendanceReport', href: '/hr/reports/attendance' },
  'hr.reports.leave-balance': { id: 'hr.reports.leave-balance', kind: 'link', icon: 'CalendarOff', labelKey: 'sidebar.items.hrLeaveBalanceReport', href: '/hr/reports/leave-balance' },
  'hr.reports.payroll-cost': { id: 'hr.reports.payroll-cost', kind: 'link', icon: 'Banknote', labelKey: 'sidebar.items.hrPayrollCostReport', href: '/hr/reports/payroll-cost' },
  'hr.reports.wages-register': { id: 'hr.reports.wages-register', kind: 'link', icon: 'ScrollText', labelKey: 'sidebar.items.hrWagesRegister', href: '/hr/reports/wages-register' },
  'hr.reports.employee-register': { id: 'hr.reports.employee-register', kind: 'link', icon: 'Users', labelKey: 'sidebar.items.hrEmployeeRegister', href: '/hr/reports/employee-register' },
  'hr.reports.tax-deduction': { id: 'hr.reports.tax-deduction', kind: 'link', icon: 'Landmark', labelKey: 'sidebar.items.hrTaxDeduction', href: '/hr/reports/tax-deduction' },
  'hr.reports.provident-fund': { id: 'hr.reports.provident-fund', kind: 'link', icon: 'Wallet', labelKey: 'sidebar.items.hrProvidentFund', href: '/hr/reports/provident-fund' },
  'hr.reports.service-book': { id: 'hr.reports.service-book', kind: 'link', icon: 'BookOpen', labelKey: 'sidebar.items.hrServiceBook', href: '/hr/reports/service-book' },
  'hr.setup': { id: 'hr.setup', kind: 'subgroup', icon: 'Layers', labelKey: 'hr.hub.setup' },
  'hr.setup.departments': { id: 'hr.setup.departments', kind: 'link', icon: 'Layers', labelKey: 'sidebar.items.departments', href: '/hr/employees/departments' },
  'hr.setup.designations': { id: 'hr.setup.designations', kind: 'link', icon: 'BadgeCheck', labelKey: 'sidebar.items.designations', href: '/hr/employees/designations' },
  'hr.setup.designationLevels': { id: 'hr.setup.designationLevels', kind: 'link', icon: 'LayoutList', labelKey: 'sidebar.items.designationLevels', href: '/hr/employees/designation-levels' },
  'hr.setup.skills': { id: 'hr.setup.skills', kind: 'link', icon: 'Sparkles', labelKey: 'sidebar.items.skills', href: '/hr/employees/skills' },
  'hr.setup.schedules': { id: 'hr.setup.schedules', kind: 'link', icon: 'CalendarDays', labelKey: 'sidebar.items.schedules', href: '/hr/schedules' },

  'account-settings': { id: 'account-settings', kind: 'module', icon: 'Cog', labelKey: 'sidebar.modules.accountSettings', moduleKey: 'account-settings' },
  'account-settings.overview': { id: 'account-settings.overview', kind: 'link', icon: 'Settings', labelKey: 'sidebar.items.settingsHub', href: '/settings', exact: true },
  // The CEO KPI scorecard (`kpis.ts`). A link under Admin rather than a root
  // module: it reads across every module, and owners reach it from the menu
  // they already use for cross-cutting screens.
  'account-settings.scorecard': { id: 'account-settings.scorecard', kind: 'link', icon: 'Target', labelKey: 'sidebar.modules.scorecard', href: '/scorecard' },
  'account-settings.profile': { id: 'account-settings.profile', kind: 'link', icon: 'CircleUser', labelKey: 'sidebar.items.myProfile', href: '/profile' },
  'account-settings.team': { id: 'account-settings.team', kind: 'link', icon: 'ShieldCheck', labelKey: 'sidebar.items.teamPermissions', href: '/team', teamGated: true },
  'account-settings.audit-logs': { id: 'account-settings.audit-logs', kind: 'link', icon: 'ScrollText', labelKey: 'sidebar.items.auditLogs', href: '/settings/audit-logs', teamGated: true },
  'account-settings.localization': { id: 'account-settings.localization', kind: 'link', icon: 'Globe', labelKey: 'sidebar.items.localization', href: '/settings/localization' },
  'account-settings.branding': { id: 'account-settings.branding', kind: 'link', icon: 'Palette', labelKey: 'sidebar.items.branding', href: '/settings/branding' },
  'account-settings.tax': { id: 'account-settings.tax', kind: 'link', icon: 'Receipt', labelKey: 'sidebar.items.taxVat', href: '/settings/tax' },
  'account-settings.loyalty': { id: 'account-settings.loyalty', kind: 'link', icon: 'Gift', labelKey: 'sidebar.items.loyaltyProgram', href: '/settings/loyalty' },
  'account-settings.sms': { id: 'account-settings.sms', kind: 'link', icon: 'MessageSquare', labelKey: 'sidebar.items.smsNotifications', href: '/settings/sms' },
  'account-settings.report-emails': { id: 'account-settings.report-emails', kind: 'link', icon: 'BarChart3', labelKey: 'sidebar.items.reportEmails', href: '/settings/reports' },
  'account-settings.email-server': { id: 'account-settings.email-server', kind: 'link', icon: 'Mail', labelKey: 'sidebar.items.emailServer', href: '/settings/email' },
  'account-settings.counters': { id: 'account-settings.counters', kind: 'link', icon: 'Monitor', labelKey: 'sidebar.items.posCounters', href: '/settings/counters' },
  'account-settings.sales': { id: 'account-settings.sales', kind: 'link', icon: 'ShoppingBag', labelKey: 'sidebar.items.salesSettings', href: '/settings/sales' },
  'account-settings.print-templates': { id: 'account-settings.print-templates', kind: 'link', icon: 'Printer', labelKey: 'sidebar.items.printTemplates', href: '/settings/print-templates' },
  'account-settings.payment-methods': { id: 'account-settings.payment-methods', kind: 'link', icon: 'CreditCard', labelKey: 'sidebar.items.paymentMethods', href: '/settings/payment-methods' },
  'account-settings.discount-codes': { id: 'account-settings.discount-codes', kind: 'link', icon: 'Tag', labelKey: 'sidebar.items.discountCodes', href: '/settings/discount-codes' },
  'account-settings.data': { id: 'account-settings.data', kind: 'link', icon: 'Database', labelKey: 'sidebar.items.dataManagement', href: '/settings/data' },
  'account-settings.billing': { id: 'account-settings.billing', kind: 'link', icon: 'Wallet', labelKey: 'sidebar.modules.billing', href: '/billing', billingGated: true },
  'account-settings.sms-credits': { id: 'account-settings.sms-credits', kind: 'link', icon: 'MessageSquare', labelKey: 'sidebar.items.smsCredits', href: '/sms-credits' },
  'account-settings.ai-credits': { id: 'account-settings.ai-credits', kind: 'link', icon: 'Sparkles', labelKey: 'sidebar.items.aiCredits', href: '/ai-credits' },

  // Everyday helpers that belong to no one business app. A utility on the
  // rail, so an owner cannot hide it; each tool is a link under it.
  tools: { id: 'tools', kind: 'module', icon: 'Wrench', labelKey: 'sidebar.modules.tools', moduleKey: 'tools' },
  // A member's own rich-text notes, pictures included. Private to the author.
  'tools.notes': { id: 'tools.notes', kind: 'link', icon: 'StickyNote', labelKey: 'sidebar.items.toolsNotes', href: '/tools/notes' },
  // Business-plan tool. The Sidebar also hides it from users without MANAGE_SHORT_LINKS.
  'tools.url-shortener': { id: 'tools.url-shortener', kind: 'link', icon: 'Link2', labelKey: 'sidebar.items.urlShortener', href: '/settings/url-shortener', entitlement: 'urlShortener' },
  // Meet71 is a separate product on its own origin, so this is the one nav
  // link whose href is absolute — the sidebar opens it in a new tab.
  'tools.meet71': { id: 'tools.meet71', kind: 'link', icon: 'Video', labelKey: 'sidebar.items.meet71', href: 'https://meet.erp71.com/' },
  // Sign71 is a separate product on its own origin; the sidebar opens it in a new tab.
  'tools.sign71': { id: 'tools.sign71', kind: 'link', icon: 'FilePen', labelKey: 'sidebar.items.sign71', href: 'https://sign.erp71.com/' },
  // The 2026-11-22 tools. Cheques and Documents keep a shared register, so
  // they carry permission tags below; the converter is a page of pure
  // browser code with nothing to gate.
  'tools.cheques': { id: 'tools.cheques', kind: 'link', icon: 'Banknote', labelKey: 'sidebar.items.toolsCheques', href: '/tools/cheques' },
  'tools.price-checker': { id: 'tools.price-checker', kind: 'link', icon: 'ScanBarcode', labelKey: 'sidebar.items.toolsPriceChecker', href: '/tools/price-checker' },
  'tools.documents': { id: 'tools.documents', kind: 'link', icon: 'FolderLock', labelKey: 'sidebar.items.toolsDocuments', href: '/tools/documents' },
  'tools.bill-scan': { id: 'tools.bill-scan', kind: 'link', icon: 'ScanText', labelKey: 'sidebar.items.toolsBillScan', href: '/tools/scan' },
  'tools.bijoy': { id: 'tools.bijoy', kind: 'link', icon: 'Languages', labelKey: 'sidebar.items.toolsBijoy', href: '/tools/bijoy' },
  // The 2026-11-23 helpers: pure browser arithmetic, nothing stored, so no tag.
  'tools.calculators': { id: 'tools.calculators', kind: 'link', icon: 'Calculator', labelKey: 'sidebar.items.toolsCalculators', href: '/tools/calculators' },
  'tools.unit-converter': { id: 'tools.unit-converter', kind: 'link', icon: 'Ruler', labelKey: 'sidebar.items.toolsUnitConverter', href: '/tools/units' },
  'tools.amount-words': { id: 'tools.amount-words', kind: 'link', icon: 'SpellCheck', labelKey: 'sidebar.items.toolsAmountWords', href: '/tools/amount-in-words' },
  'tools.note-counter': { id: 'tools.note-counter', kind: 'link', icon: 'Coins', labelKey: 'sidebar.items.toolsNoteCounter', href: '/tools/note-counter' },
  // Minutes moved from the rail's business apps to Tools on 2026-11-18. It is a
  // subgroup, not a module, because only links and subgroups render inside a
  // parent. The `VIEW_MEETINGS` tag replaces the APP_REGISTRY gate the module
  // used to carry: a member without it is not offered minutes at all.
  'tools.meetings': { id: 'tools.meetings', kind: 'subgroup', icon: 'CalendarDays', labelKey: 'sidebar.modules.meetings' },
  'tools.meetings.list': { id: 'tools.meetings.list', kind: 'link', icon: 'CalendarDays', labelKey: 'sidebar.items.meetingsList', href: '/meetings', exact: true },
  'tools.meetings.actions': { id: 'tools.meetings.actions', kind: 'link', icon: 'ListChecks', labelKey: 'sidebar.items.meetingActions', href: '/meetings/actions', exact: true },
  'tools.meetings.actions-all': { id: 'tools.meetings.actions-all', kind: 'link', icon: 'ClipboardList', labelKey: 'sidebar.items.meetingActionsAll', href: '/meetings/actions/all' },

  'whats-new': { id: 'whats-new', kind: 'module', icon: 'Megaphone', labelKey: 'sidebar.items.whatsNew', href: '/whats-new' },
  // Entitlement-gated rather than plan-gated: `teamChat` is off on every plan
  // and granted by the Team Chat add-on, which is how a workspace turns it on.
  chat: { id: 'chat', kind: 'module', icon: 'MessagesSquare', labelKey: 'sidebar.modules.chat', href: '/chat', moduleKey: 'chat', entitlement: 'teamChat' },
  // Meet71 calling lives on Support (`SupportCallControl`), not as its own menu.
  // `/call` remains as a full-directory page (admin Open dialer) without a nav node.
  support: { id: 'support', kind: 'module', icon: 'MessageSquare', labelKey: 'sidebar.items.support', href: '/support', moduleKey: 'support', platformFeature: 'support' },
  admin: { id: 'admin', kind: 'module', icon: 'ShieldCheck', labelKey: 'sidebar.modules.admin', moduleKey: 'admin' },
  'admin.overview': { id: 'admin.overview', kind: 'link', icon: 'LayoutDashboard', labelKey: 'sidebar.items.overview', href: '/admin' },
  'admin.kpis': { id: 'admin.kpis', kind: 'link', icon: 'Target', labelKey: 'sidebar.items.platformKpis', href: '/admin/kpis' },
  'admin.tenant-management': { id: 'admin.tenant-management', kind: 'subgroup', icon: 'Crown', labelKey: 'sidebar.sections.tenantManagement' },
  'admin.tenant-management.tenants': { id: 'admin.tenant-management.tenants', kind: 'link', icon: 'Building2', labelKey: 'sidebar.items.tenants', href: '/admin/tenants' },
  'admin.tenant-management.ledger': { id: 'admin.tenant-management.ledger', kind: 'link', icon: 'BookOpen', labelKey: 'sidebar.items.tenantLedger', href: '/admin/tenants/ledger' },
  'admin.tenant-management.reminders': { id: 'admin.tenant-management.reminders', kind: 'link', icon: 'BellRing', labelKey: 'sidebar.items.tenantReminders', href: '/admin/tenants/reminders' },
  // Payments a workspace says it sent, queued for a human to check against the
  // bKash/Nagad merchant app. Sits beside the ledger it posts into once approved.
  'admin.tenant-management.activation-requests': { id: 'admin.tenant-management.activation-requests', kind: 'link', icon: 'ShieldCheck', labelKey: 'sidebar.items.activationRequests', href: '/admin/activation-requests' },
  // bKash payments a workspace says it sent for SMS, WhatsApp or email credits,
  // queued for a human to verify. Approving is what adds the credits.
  'admin.tenant-management.credit-topups': { id: 'admin.tenant-management.credit-topups', kind: 'link', icon: 'HandCoins', labelKey: 'sidebar.items.creditTopups', href: '/admin/credit-topups' },
  // The platform's own books, in the admin console. Hidden unless the
  // `platformAccounting` switch is on — like `projects` under platform-admin,
  // this is the operator's own tooling rather than anything a shop is sold.
  'admin.platform-accounting': { id: 'admin.platform-accounting', kind: 'subgroup', icon: 'Calculator', labelKey: 'sidebar.sections.platformAccounting' },
  'admin.platform-accounting.overview': { id: 'admin.platform-accounting.overview', kind: 'link', icon: 'BarChart3', labelKey: 'sidebar.items.platformAccountingOverview', href: '/admin/accounting', exact: true },
  'admin.platform-accounting.expenses': { id: 'admin.platform-accounting.expenses', kind: 'link', icon: 'Receipt', labelKey: 'sidebar.items.platformAccountingExpenses', href: '/admin/accounting/expenses' },
  'admin.platform-accounting.ledger': { id: 'admin.platform-accounting.ledger', kind: 'link', icon: 'BookOpen', labelKey: 'sidebar.items.platformAccountingLedger', href: '/admin/accounting/ledger' },
  'admin.platform-accounting.reports': { id: 'admin.platform-accounting.reports', kind: 'link', icon: 'FileText', labelKey: 'sidebar.items.platformAccountingReports', href: '/admin/accounting/reports' },
  'admin.inbox': { id: 'admin.inbox', kind: 'subgroup', icon: 'Inbox', labelKey: 'sidebar.sections.adminInbox' },
  'admin.growth': { id: 'admin.growth', kind: 'subgroup', icon: 'Megaphone', labelKey: 'sidebar.sections.adminGrowth' },
  'admin.plans-billing': { id: 'admin.plans-billing', kind: 'subgroup', icon: 'BadgePercent', labelKey: 'sidebar.sections.adminPlansBilling' },
  'admin.channels': { id: 'admin.channels', kind: 'subgroup', icon: 'MessageSquare', labelKey: 'sidebar.sections.adminChannels' },
  'admin.platform': { id: 'admin.platform', kind: 'subgroup', icon: 'Settings', labelKey: 'sidebar.sections.adminPlatform' },
  'admin.users': { id: 'admin.users', kind: 'link', icon: 'Users', labelKey: 'sidebar.items.platformStaff', href: '/admin/users' },
  'admin.meet71': { id: 'admin.meet71', kind: 'link', icon: 'Video', labelKey: 'sidebar.items.meet71', href: '/admin/meet71' },
  'admin.referrals': { id: 'admin.referrals', kind: 'link', icon: 'Gift', labelKey: 'sidebar.items.referrals', href: '/admin/referrals' },
  'admin.url-shortener': { id: 'admin.url-shortener', kind: 'link', icon: 'Link2', labelKey: 'sidebar.items.shortLinks', href: '/admin/url-shortener' },
  'admin.blog': { id: 'admin.blog', kind: 'link', icon: 'Newspaper', labelKey: 'sidebar.items.blog', href: '/admin/blog' },
  'admin.social-media': { id: 'admin.social-media', kind: 'link', icon: 'Share2', labelKey: 'sidebar.items.socialMedia', href: '/admin/social-media' },
  'admin.feedback': { id: 'admin.feedback', kind: 'link', icon: 'MessageSquare', labelKey: 'sidebar.items.feedback', href: '/admin/feedback' },
  'admin.support': { id: 'admin.support', kind: 'link', icon: 'Headset', labelKey: 'sidebar.items.adminSupport', href: '/admin/support' },
  'admin.system-health': { id: 'admin.system-health', kind: 'link', icon: 'Activity', labelKey: 'sidebar.items.systemHealth', href: '/admin/system-health' },
  'admin.audit-logs': { id: 'admin.audit-logs', kind: 'link', icon: 'ScrollText', labelKey: 'sidebar.items.adminAuditLogs', href: '/admin/audit-logs' },
  'admin.record-history': { id: 'admin.record-history', kind: 'link', icon: 'History', labelKey: 'sidebar.items.adminRecordHistory', href: '/admin/record-history' },
  'admin.status': { id: 'admin.status', kind: 'link', icon: 'Globe', labelKey: 'sidebar.items.platformStatus', href: '/status' },
  'admin.platform-settings': { id: 'admin.platform-settings', kind: 'link', icon: 'Settings', labelKey: 'sidebar.sections.platformSettings', href: '/admin/platform-settings' },
  'admin.platform-settings.sms': { id: 'admin.platform-settings.sms', kind: 'link', icon: 'MessageSquare', labelKey: 'sidebar.items.platformSettingsSms', href: '/admin/platform-settings/sms' },
  'admin.platform-settings.email': { id: 'admin.platform-settings.email', kind: 'link', icon: 'Mail', labelKey: 'sidebar.items.platformSettingsEmail', href: '/admin/platform-settings/email' },
  'admin.platform-settings.whatsapp': { id: 'admin.platform-settings.whatsapp', kind: 'link', icon: 'MessageCircle', labelKey: 'sidebar.items.platformSettingsWhatsapp', href: '/admin/platform-settings/whatsapp' },
  'admin.platform-settings.payments': { id: 'admin.platform-settings.payments', kind: 'link', icon: 'CreditCard', labelKey: 'sidebar.items.platformSettingsPayments', href: '/admin/platform-settings/payments' },
  'admin.platform-settings.general': { id: 'admin.platform-settings.general', kind: 'link', icon: 'Settings', labelKey: 'sidebar.items.platformSettingsGeneral', href: '/admin/platform-settings/general' },
  'admin.platform-settings.tenant-features': { id: 'admin.platform-settings.tenant-features', kind: 'link', icon: 'ToggleLeft', labelKey: 'sidebar.items.platformSettingsTenantFeatures', href: '/admin/platform-settings/tenant-features' },
  'admin.platform-settings.ai': { id: 'admin.platform-settings.ai', kind: 'link', icon: 'Sparkles', labelKey: 'sidebar.items.platformSettingsAi', href: '/admin/platform-settings/ai' },
  'admin.platform-settings.navigation': { id: 'admin.platform-settings.navigation', kind: 'link', icon: 'LayoutList', labelKey: 'sidebar.items.platformSettingsNavigation', href: '/admin/platform-settings/navigation' },
  'admin.platform-settings.plans': { id: 'admin.platform-settings.plans', kind: 'link', icon: 'BadgePercent', labelKey: 'sidebar.items.platformSettingsPlans', href: '/admin/platform-settings/plans' },
  'admin.platform-settings.addons': { id: 'admin.platform-settings.addons', kind: 'link', icon: 'PackagePlus', labelKey: 'sidebar.items.platformSettingsAddons', href: '/admin/platform-settings/addons' },
  'admin.platform-settings.feedback-automation': { id: 'admin.platform-settings.feedback-automation', kind: 'link', icon: 'Bot', labelKey: 'sidebar.items.platformSettingsFeedbackAutomation', href: '/admin/platform-settings/feedback-automation' },
  'admin.platform-settings.buffer': { id: 'admin.platform-settings.buffer', kind: 'link', icon: 'Share2', labelKey: 'sidebar.items.platformSettingsBuffer', href: '/admin/platform-settings/buffer' },
  'admin.platform-settings.deploy': { id: 'admin.platform-settings.deploy', kind: 'link', icon: 'Rocket', labelKey: 'sidebar.items.platformSettingsDeploy', href: '/admin/platform-settings/deploy' },

  help: { id: 'help', kind: 'module', icon: 'HelpCircle', labelKey: 'sidebar.modules.help', href: '/help', moduleKey: 'help', platformFeature: 'help' },
};

function layoutNode(id: string, parentId: string | null, sortOrder: number, visible = true): NavLayoutNode {
  return { id, parentId, sortOrder, visible };
}

/**
 * What a member must hold to see a nav node, by registry id — **any one** of the
 * listed permissions is enough.
 *
 * A tag on a module or subgroup covers everything under it, so most modules are
 * tagged once and only the links that need a narrower key carry their own. A node
 * with no entry is open to every member (Dashboard, What's new, Profile). Owners
 * are never filtered; the sidebar skips this map for them.
 *
 * This decides what is *shown*, not what is allowed — the API enforces access on
 * its own. It exists so a member is not offered pages that can only refuse them.
 *
 * Deliberately generous at module level (every permission that opens at least one
 * page in the module), because a wrong entry here hides a page someone needs,
 * while a missing one only leaves a menu item that already existed. Link-level
 * tags are added only where the page is useless without the one permission. The
 * built-in role templates are pinned by `navigation.test.ts`: each must still see
 * its own module.
 */
const SALES_ANY = [
  'CREATE_SALE',
  'CREATE_SALES_ORDER',
  'CREATE_QUOTATION',
  'CREATE_RETURN',
  'VIEW_CUSTOMER_CREDIT',
  'MANAGE_CUSTOMER_CREDIT',
  'WRITE_OFF_CUSTOMER_DEBT',
  'EDIT_PRODUCT_PRICES',
  'VIEW_CONSOLIDATED_REPORTS',
] as const;
const PURCHASE_ANY = [
  'CREATE_PURCHASE',
  'EDIT_SUPPLIERS',
  'CREATE_PRODUCT_DEMAND',
  'APPROVE_PRODUCT_DEMAND',
  'VIEW_CONSOLIDATED_REPORTS',
] as const;
const INVENTORY_ANY = [
  'VIEW_PRODUCT_CATALOG',
  'EDIT_PRODUCTS',
  'EDIT_PRODUCT_PRICES',
  'EDIT_BRANDS',
  'CREATE_INVENTORY_MOVEMENTS',
  'CREATE_GOODS_TRANSFER',
  'APPROVE_GOODS_TRANSFER',
  'STOCK_TAKE',
  'CREATE_PRODUCT_DEMAND',
  'APPROVE_PRODUCT_DEMAND',
  'VIEW_CONSOLIDATED_REPORTS',
] as const;
const CRM_ANY = [
  'VIEW_CRM_INTERACTIONS',
  'CREATE_CRM_INTERACTIONS',
  'MANAGE_CRM_TASKS',
  'APPROVE_CRM_ACTIVITY',
  'VIEW_LEADS',
  'MANAGE_LEADS',
  'VIEW_LEAD_CONVERSATIONS',
  'CREATE_LEAD_CONVERSATIONS',
  'MANAGE_CRM_SETTINGS',
] as const;
const SERVICE_ANY = [
  'VIEW_SERVICE',
  'CREATE_SERVICE_JOB',
  'ASSIGN_SERVICE_JOB',
  'SERVICE_TECH',
  'ISSUE_SERVICE_SPARE',
  'CLOSE_SERVICE_JOB',
  'MANAGE_SERVICE_BILL',
  'MANAGE_SERVICE_SETTINGS',
] as const;
const EDUCATION_ANY = [
  'VIEW_EDUCATION',
  'MANAGE_STUDENTS',
  'EDUCATION_TEACHER',
  'VIEW_EDUCATION_FEES',
  'COLLECT_EDUCATION_FEES',
  'WAIVE_EDUCATION_FEE',
  'PUBLISH_EDUCATION_RESULTS',
  'MANAGE_EDUCATION_SETTINGS',
] as const;
const HR_ANY = ['VIEW_HR', 'MANAGE_HR', 'VIEW_PAYROLL'] as const;
/** Tenant configuration screens: whoever administers users, branches or counters. */
const SETTINGS_ANY = ['MANAGE_USERS', 'MANAGE_STORES', 'MANAGE_COUNTERS'] as const;

export const NAV_PERMISSIONS: Record<string, readonly string[]> = {
  // The API gates `/kpis` on VIEW_FINANCIAL_REPORTS: margins, cash and runway
  // are the business's books, read by whoever may read its financial reports.
  'account-settings.scorecard': ['VIEW_FINANCIAL_REPORTS'],
  sales: SALES_ANY,
  'sales.pos': ['CREATE_SALE'],
  'sales.new': ['CREATE_SALE'],
  'sales.cashier-sessions': ['CREATE_SALE', 'MANAGE_COUNTERS'],
  'sales.order-flow.quotes': ['CREATE_QUOTATION'],
  'sales.order-flow.orders': ['CREATE_SALES_ORDER'],
  'sales.order-flow.returns': ['CREATE_RETURN'],
  'sales.order-flow.exchanges': ['CREATE_RETURN'],
  'sales.daily-report': ['VIEW_FINANCIAL_REPORTS'],
  // The API's CUSTOMER_CREDIT_READ: who may read what customers owe.
  'sales.receivables.dues-summary': [
    'VIEW_CUSTOMER_CREDIT',
    'MANAGE_CUSTOMER_CREDIT',
    'WRITE_OFF_CUSTOMER_DEBT',
    'VIEW_FINANCIAL_REPORTS',
    'CREATE_SALE',
  ],
  // The register is gated on WRITE_OFF_CUSTOMER_DEBT — listing and reversing
  // a write-off are the same permission, so a member who cannot forgive a
  // debt is not offered the page that would only 403.
  'sales.receivables.bad-debts': ['WRITE_OFF_CUSTOMER_DEBT'],

  storefront: [
    'MANAGE_STOREFRONT_PAGES',
    'VIEW_BLOG',
    'MANAGE_BLOG',
    'PUBLISH_BLOG',
    'CREATE_SALE',
    'MANAGE_USERS',
  ],
  'storefront.blog': ['VIEW_BLOG', 'MANAGE_BLOG', 'PUBLISH_BLOG'],

  purchase: PURCHASE_ANY,
  'purchase.setup.suppliers': ['EDIT_SUPPLIERS', 'CREATE_PURCHASE'],

  imports: ['VIEW_IMPORTS', 'MANAGE_IMPORTS', 'MANAGE_IMPORT_COSTS'],

  inventory: INVENTORY_ANY,
  // What stock cost is financial information, gated like the gross-profit
  // reports; changing it is ADJUST_PRODUCT_COST alone.
  'inventory.setup.product-costs': ['ADJUST_PRODUCT_COST', 'VIEW_FINANCIAL_REPORTS'],

  service: SERVICE_ANY,
  'service.complaints': ['VIEW_SERVICE', 'CREATE_SERVICE_JOB'],
  'service.jobs': ['VIEW_SERVICE', 'SERVICE_TECH', 'ASSIGN_SERVICE_JOB'],
  'service.objects': ['VIEW_SERVICE'],
  'service.bills': ['VIEW_SERVICE', 'MANAGE_SERVICE_BILL'],
  'service.setup': ['MANAGE_SERVICE_SETTINGS'],

  education: EDUCATION_ANY,
  'education.my-classes': ['EDUCATION_TEACHER', 'MANAGE_STUDENTS'],
  'education.students': ['VIEW_EDUCATION', 'MANAGE_STUDENTS'],
  'education.fees': ['VIEW_EDUCATION_FEES', 'COLLECT_EDUCATION_FEES'],
  'education.schedule': ['MANAGE_EDUCATION_SETTINGS', 'MANAGE_STUDENTS'],
  'education.attendance': ['VIEW_EDUCATION', 'MANAGE_STUDENTS', 'EDUCATION_TEACHER'],
  'education.exams': ['VIEW_EDUCATION', 'MANAGE_STUDENTS', 'EDUCATION_TEACHER', 'PUBLISH_EDUCATION_RESULTS'],
  'education.setup': ['MANAGE_EDUCATION_SETTINGS'],

  manufacturing: [
    'CREATE_INVENTORY_MOVEMENTS',
    'STOCK_TAKE',
    'EDIT_PRODUCTS',
    'CREATE_GOODS_TRANSFER',
  ],

  // Every Projects read is `VIEW_PROJECTS` on the API, so only the screen that
  // is useless without its own management permission carries a tag.
  'projects.setup': ['MANAGE_PROJECT_SETTINGS'],
  // Cost and margin are labour priced from pay, so the report is as narrow
  // as each project's Financials.
  'projects.profitability': ['VIEW_PROJECT_FINANCIALS'],

  // Meetings used to be a root module, so APP_REGISTRY's `VIEW_MEETINGS` gate
  // covered it. Under Tools there is no app gate any more, so the subgroup
  // carries the tag itself — a member without VIEW_MEETINGS loses the whole
  // group, exactly as they lost the module before. The all-actions list keeps
  // its own tag on top: VIEW_ALL_MEETINGS is owner/admin-only.
  'tools.meetings': ['VIEW_MEETINGS'],
  'tools.meetings.actions-all': ['VIEW_ALL_MEETINGS'],
  // The API's CHEQUE_READ: the people who record payments and read the books.
  'tools.cheques': ['CREATE_VOUCHER', 'VIEW_FINANCIAL_REPORTS'],
  // The API's CATALOG_READ — price and stock, never cost.
  'tools.price-checker': ['VIEW_PRODUCT_CATALOG'],
  // The API's BUSINESS_DOCUMENTS: licences are the business's own papers.
  'tools.documents': ['MANAGE_STORES', 'MANAGE_USERS'],
  // A scanned bill lands in the purchase or expense form, so either right will do.
  'tools.bill-scan': ['CREATE_PURCHASE', 'CREATE_VOUCHER'],

  crm: CRM_ANY,
  'crm.reports.lead-sources': ['VIEW_LEADS'],
  'crm.reports.scorecard': ['VIEW_LEADS'],
  'crm.reports.lead-aging': ['VIEW_LEADS'],
  'crm.reports.activity-summary': ['VIEW_CRM_INTERACTIONS'],
  'crm.reports.campaigns': ['VIEW_CRM_INTERACTIONS'],
  'crm.reports.lead-funnel': ['VIEW_LEADS'],
  'crm.reports.lead-movement': ['VIEW_LEADS'],
  'crm.reports.lost-leads': ['VIEW_LEADS'],
  'crm.reports.rfm': ['VIEW_CRM_INTERACTIONS'],
  'crm.reports.contact-coverage': ['VIEW_CRM_INTERACTIONS'],
  'crm.reports.birthdays': ['VIEW_CRM_INTERACTIONS'],
  'crm.reports.follow-up-compliance': ['VIEW_CRM_INTERACTIONS'],
  'crm.reports.cold-customers': ['VIEW_CRM_INTERACTIONS'],

  hr: HR_ANY,
  'hr.payroll': ['VIEW_PAYROLL', 'MANAGE_HR'],
  'hr.reports.payroll-cost': ['VIEW_PAYROLL', 'MANAGE_HR'],
  'hr.reports.wages-register': ['VIEW_PAYROLL', 'MANAGE_HR'],

  'account-settings.localization': SETTINGS_ANY,
  'account-settings.branding': SETTINGS_ANY,
  'account-settings.tax': SETTINGS_ANY,
  'account-settings.loyalty': SETTINGS_ANY,
  'account-settings.sms': SETTINGS_ANY,
  'account-settings.report-emails': SETTINGS_ANY,
  'account-settings.email-server': SETTINGS_ANY,
  'account-settings.counters': ['MANAGE_COUNTERS', 'MANAGE_STORES'],
  'account-settings.sales': SETTINGS_ANY,
  'account-settings.print-templates': SETTINGS_ANY,
  'account-settings.payment-methods': SETTINGS_ANY,
  'account-settings.discount-codes': SETTINGS_ANY,
  'account-settings.data': SETTINGS_ANY,
  'account-settings.sms-credits': ['MANAGE_USERS'],
  'account-settings.ai-credits': ['MANAGE_USERS'],

  chat: ['USE_TEAM_CHAT'],
};

/**
 * Default tenant sidebar tree — mirrors the original hardcoded Sidebar structure.
 *
 * The 2026-09-08 Imports split promoted the `purchase.imports` subgroup to a
 * top-level `imports` module. For a **saved** layout:
 * `npx tsx prisma/sync-nav-layout.ts --nodes=imports,imports.shipments,imports.lc-register,imports.duty-report`
 * adds the new module, but `addNavNodesToLayout` cannot reparent or drop nodes,
 * so a saved layout keeps its old `purchase.imports` subgroup alongside it and
 * has to be reset from Navigation settings to lose the duplicate. A layout that
 * still names `purchase.imports*` also now fails `validateNavLayout` — those ids
 * are gone from the registry — which means it is replaced by this default at
 * read time and needs nothing at all.
 *
 * The 2026-09-17 Storefront split did the same for the shop's own website,
 * and the same two cases apply. A saved layout naming `sales.storefront.*` or
 * `account-settings.blog` now fails `validateNavLayout` and is replaced by this
 * default at read time, so it needs nothing. A layout that somehow keeps
 * validating can take the new module with
 * `npx tsx prisma/sync-nav-layout.ts --nodes=storefront,storefront.orders,storefront.pages,storefront.menu,storefront.blog,storefront.settings`
 * and then needs a reset from Navigation settings to drop the old placements,
 * since `addNavNodesToLayout` adds but never reparents.
 *
 * The 2026-09-20 cross-project backlog added `projects.stories`. It is a new
 * leaf under an existing module, so a saved layout takes it with
 * `npx tsx prisma/sync-nav-layout.ts --nodes=projects.stories`
 * and needs no reset — the `sortOrder` shuffle below only reorders this default,
 * and a saved layout keeps whatever order its admin arranged.
 *
 * The 2026-09-24 epics added `projects.epics` the same way:
 * `npx tsx prisma/sync-nav-layout.ts --nodes=projects.epics`.
 *
 * `npx tsx prisma/sync-nav-layout.ts --nodes=projects.staffing`.
 *
 * The 2026-11-20 project profitability report added `projects.profitability`
 * the same way, no reset needed:
 * `npx tsx prisma/sync-nav-layout.ts --nodes=projects.profitability`.
 *
 * The 2026-09-26 line-item searches added one leaf to each of the two report
 * subgroups, again with no reset needed:
 * `npx tsx prisma/sync-nav-layout.ts --nodes=sales.reports.line-items,purchase.reports.line-items`.
 *
 * The 2026-10-13 sales exchange added `sales.order-flow.exchanges` next to
 * Returns. A saved layout does not grow new nodes on its own:
 * `npx tsx prisma/sync-nav-layout.ts --nodes=sales.order-flow.exchanges`.
 *
 * The 2026-10-18 Customer Dues Summary added `sales.receivables.dues-summary`
 * under Reports, after Due Aging:
 * `npx tsx prisma/sync-nav-layout.ts --nodes=sales.receivables.dues-summary`.
 *
 * The 2026-10-29 expense heads page added `expenses.heads` under Expenses.
 * A saved layout takes it with
 * `npx tsx prisma/sync-nav-layout.ts --nodes=expenses.heads`
 * (also run from db-prepare). No reset: it is a new leaf, not a move.
 *
 * The 2026-11-11 HR skills catalogue added `hr.setup.skills` under HR Setup.
 * A saved layout takes it with
 * `npx tsx prisma/sync-nav-layout.ts --nodes=hr.setup.skills`.
 *
 * The 2026-11-17 KPI scorecard first shipped as a root `scorecard` module beside
 * the dashboard, plus `admin.kpis` under the admin console's Overview. It then
 * moved into the tenant Admin module as `account-settings.scorecard`; a saved
 * layout still naming the root `scorecard` id fails `validateNavLayout` and is
 * replaced by this default at read time, so it needs nothing. The URL shortener
 * moved the same way, from `account-settings.url-shortener` to
 * `tools.url-shortener`. `admin.kpis` was not moved.
 *
 * The 2026-11-17 Meet71 link added `tools.meet71` under Tools, after the URL
 * shortener. It is a new leaf, so a saved layout takes it with
 * `npx tsx prisma/sync-nav-layout.ts --nodes=tools.meet71` and needs no reset.
 *
 * The 2026-11-18 Meetings move retired the root `meetings` module and hung its
 * three screens under Tools as the `tools.meetings` subgroup. A saved layout
 * still naming `meetings*` fails `validateNavLayout` — those ids are gone from
 * the registry — and is replaced by this default at read time, so it needs no
 * sync run at all. `addNavNodesToLayout` cannot reparent anyway, so this is the
 * only path that leaves a customised sidebar with minutes in the right place.
 *
 * The 2026-11-22 tools added five leaves under Tools, after Meetings:
 * `tools.cheques`, `tools.price-checker`, `tools.documents`, `tools.bill-scan`
 * and `tools.bijoy`. New leaves, so a saved layout takes them with
 * `npx tsx prisma/sync-nav-layout.ts --nodes=tools.cheques,tools.price-checker,tools.documents,tools.bill-scan,tools.bijoy`
 * (also run from db-prepare) and needs no reset.
 *
 * The 2026-11-23 helpers added four more leaves under Tools, after Bijoy:
 * `tools.calculators`, `tools.unit-converter`, `tools.amount-words` and
 * `tools.note-counter`. New leaves again, merged by db-prepare's
 * `sync:nav-tools-2026-11b`.
 *
 * The 2026-12-06 Sign71 link added `tools.sign71` under Tools, after Note
 * counter (sortOrder 13). A saved layout takes it with
 * `npx tsx prisma/sync-nav-layout.ts --nodes=tools.sign71` and needs no reset.
 */
export const DEFAULT_TENANT_NAV_LAYOUT: NavLayoutNode[] = [
  layoutNode('dashboard', null, 0),
  layoutNode('sales', null, 1),
  layoutNode('sales.overview', 'sales', 0),
  layoutNode('sales.list', 'sales', 1),
  layoutNode('sales.order-flow.returns', 'sales', 2),
  layoutNode('sales.order-flow.exchanges', 'sales', 3),
  layoutNode('sales.receivables.customer-payments', 'sales', 4),
  layoutNode('sales.pos', 'sales', 5),
  layoutNode('sales.order-flow.quotes', 'sales', 6),
  layoutNode('sales.order-flow.orders', 'sales', 7),
  layoutNode('sales.order-flow.delivery', 'sales', 8),
  layoutNode('sales.order-flow.warranty-claims', 'sales', 9),
  layoutNode('sales.mushak', 'sales', 10),
  layoutNode('sales.daily-report', 'sales', 11),
  layoutNode('sales.reports', 'sales', 12),
  layoutNode('sales.reports.summary', 'sales.reports', 0),
  layoutNode('sales.reports.products', 'sales.reports', 1),
  layoutNode('sales.reports.line-items', 'sales.reports', 2),
  layoutNode('sales.reports.consolidated', 'sales.reports', 3),
  layoutNode('sales.reports.branch-report', 'sales.reports', 4),
  layoutNode('sales.reports.gross-profit', 'sales.reports', 5),
  layoutNode('sales.reports.gross-profit-salespeople', 'sales.reports', 6),
  layoutNode('sales.reports.gross-profit-exceptions', 'sales.reports', 7),
  layoutNode('sales.reports.gross-profit-bridge', 'sales.reports', 8),
  layoutNode('sales.receivables.customer-ledger', 'sales.reports', 9),
  layoutNode('sales.receivables.due-aging', 'sales.reports', 10),
  layoutNode('sales.receivables.dues-summary', 'sales.reports', 11),
  layoutNode('sales.customers.loyalty', 'sales.reports', 12),
  layoutNode('sales.receivables.bad-debts', 'sales.reports', 13),
  layoutNode('sales.setup', 'sales', 13),
  layoutNode('sales.setup.customer-groups', 'sales.setup', 0),
  layoutNode('sales.setup.price-lists', 'sales.setup', 1),
  layoutNode('sales.setup.territories', 'sales.setup', 2),
  layoutNode('sales.customers.list', 'sales.setup', 3),
  layoutNode('sales.cashier-sessions', 'sales.setup', 4),
  layoutNode('sales.setup.settings', 'sales.setup', 5),

  layoutNode('storefront', null, 3),
  layoutNode('storefront.orders', 'storefront', 0),
  layoutNode('storefront.pages', 'storefront', 1),
  layoutNode('storefront.menu', 'storefront', 2),
  layoutNode('storefront.blog', 'storefront', 3),
  layoutNode('storefront.settings', 'storefront', 4),

  layoutNode('purchase', null, 4),
  layoutNode('purchase.overview', 'purchase', 0),
  layoutNode('purchase.list', 'purchase', 1),
  layoutNode('purchase.payables.supplier-payments', 'purchase', 2),
  layoutNode('purchase.payables.supplier-ledger', 'purchase', 3),
  layoutNode('purchase.order-flow.orders', 'purchase', 4),
  layoutNode('purchase.order-flow.quotations', 'purchase', 5),
  layoutNode('purchase.order-flow.returns', 'purchase', 6),
  layoutNode('purchase.reports', 'purchase', 7),
  layoutNode('purchase.reports.summary', 'purchase.reports', 0),
  layoutNode('purchase.reports.by-product', 'purchase.reports', 1),
  layoutNode('purchase.reports.by-supplier', 'purchase.reports', 2),
  layoutNode('purchase.reports.line-items', 'purchase.reports', 3),
  layoutNode('purchase.setup', 'purchase', 8),
  layoutNode('purchase.setup.suppliers', 'purchase.setup', 0),

  layoutNode('imports', null, 5),
  layoutNode('imports.shipments', 'imports', 0),
  layoutNode('imports.lc-register', 'imports', 1),
  layoutNode('imports.duty-report', 'imports', 2),

  layoutNode('accounting', null, 6),
  layoutNode('accounting.overview', 'accounting', 0),
  layoutNode('accounting.vouchers', 'accounting', 1),
  layoutNode('accounting.vouchers-list', 'accounting', 2),
  layoutNode('accounting.journal', 'accounting', 3),
  layoutNode('accounting.ledger', 'accounting', 4),
  layoutNode('accounting.loans', 'accounting', 5),
  layoutNode('accounting.investors', 'accounting', 6),
  layoutNode('accounting.reconciliation.posting-exceptions', 'accounting', 7),
  layoutNode('accounting.reconciliation.bank', 'accounting', 8),
  layoutNode('accounting.reports', 'accounting', 9),
  layoutNode('accounting.reports.pl', 'accounting.reports', 0),
  layoutNode('accounting.reports.balance-sheet', 'accounting.reports', 1),
  layoutNode('accounting.reports.cashbook', 'accounting.reports', 2),
  layoutNode('accounting.reports.bankbook', 'accounting.reports', 3),
  layoutNode('accounting.reports.trial-balance', 'accounting.reports', 4),
  layoutNode('accounting.reports.comparative-pl', 'accounting.reports', 5),
  layoutNode('accounting.reports.ar-aging', 'accounting.reports', 6),
  layoutNode('accounting.reports.ap-aging', 'accounting.reports', 7),
  layoutNode('accounting.reports.vat-tax', 'accounting.reports', 8),
  layoutNode('accounting.reports.budget-vs-actual', 'accounting.reports', 9),
  layoutNode('accounting.reports.cash-flow', 'accounting.reports', 10),
  layoutNode('accounting.reports.financial-ratios', 'accounting.reports', 11),
  layoutNode('accounting.setup', 'accounting', 9),
  layoutNode('accounting.setup.coa', 'accounting.setup', 0),
  layoutNode('accounting.setup.account-groups', 'accounting.setup', 1),
  layoutNode('accounting.setup.posting-rules', 'accounting.setup', 2),
  layoutNode('accounting.setup.fiscal-periods', 'accounting.setup', 3),
  layoutNode('accounting.setup.opening-balances', 'accounting.setup', 4),
  layoutNode('accounting.setup.cost-centers', 'accounting.setup', 5),
  layoutNode('accounting.setup.fixed-assets', 'accounting.setup', 6),
  layoutNode('accounting.setup.recurring-journals', 'accounting.setup', 7),
  layoutNode('accounting.setup.recurring-vouchers', 'accounting.setup', 8),
  layoutNode('accounting.setup.voucher-templates', 'accounting.setup', 9),
  layoutNode('accounting.setup.settings', 'accounting.setup', 10),

  layoutNode('expenses', null, 7),
  layoutNode('expenses.list', 'expenses', 0),
  layoutNode('expenses.categories', 'expenses', 1),
  layoutNode('expenses.heads', 'expenses', 2),
  layoutNode('expenses.reports', 'expenses', 3),

  layoutNode('inventory', null, 8),
  layoutNode('inventory.overview', 'inventory', 0),
  layoutNode('inventory.demands', 'inventory', 1),
  layoutNode('inventory.transfers', 'inventory', 2),
  layoutNode('inventory.stock-takes', 'inventory', 3),
  layoutNode('inventory.shrinkage', 'inventory', 4),
  layoutNode('inventory.reports', 'inventory', 5),
  layoutNode('inventory.reports.stock-on-hand', 'inventory.reports', 0),
  layoutNode('inventory.reports.ledger', 'inventory.reports', 1),
  layoutNode('inventory.reports.product-transaction-history', 'inventory.reports', 2),
  layoutNode('inventory.reports.reorder', 'inventory.reports', 3),
  layoutNode('inventory.reports.shrinkage', 'inventory.reports', 4),
  layoutNode('inventory.reports.valuation', 'inventory.reports', 5),
  layoutNode('inventory.labels', 'inventory.reports', 6),
  layoutNode('inventory.setup', 'inventory', 6),
  layoutNode('inventory.products', 'inventory.setup', 0),
  layoutNode('inventory.setup.categories', 'inventory.setup', 1),
  layoutNode('inventory.setup.brands', 'inventory.setup', 2),
  layoutNode('inventory.setup.warehouses', 'inventory.setup', 3),
  layoutNode('inventory.setup.settings', 'inventory.setup', 4),
  layoutNode('inventory.setup.product-costs', 'inventory.setup', 5),

  layoutNode('crm', null, 9),
  layoutNode('crm.overview', 'crm', 0),
  layoutNode('crm.leads', 'crm', 1),
  layoutNode('crm.lead-generation', 'crm', 3),
  layoutNode('crm.contacts', 'crm', 2),
  layoutNode('crm.follow-ups', 'crm', 4),
  layoutNode('crm.approvals-inbox', 'crm', 4),
  layoutNode('crm.campaigns', 'crm', 5),
  layoutNode('crm.reports', 'crm', 7),
  layoutNode('crm.reports.lead-sources', 'crm.reports', 0),
  layoutNode('crm.reports.scorecard', 'crm.reports', 1),
  layoutNode('crm.reports.lead-aging', 'crm.reports', 2),
  layoutNode('crm.reports.activity-summary', 'crm.reports', 3),
  layoutNode('crm.reports.follow-up-compliance', 'crm.reports', 4),
  layoutNode('crm.reports.cold-customers', 'crm.reports', 5),
  layoutNode('crm.reports.campaigns', 'crm.reports', 6),
  layoutNode('crm.reports.lead-funnel', 'crm.reports', 7),
  layoutNode('crm.reports.lead-movement', 'crm.reports', 8),
  layoutNode('crm.reports.lost-leads', 'crm.reports', 9),
  layoutNode('crm.reports.rfm', 'crm.reports', 10),
  layoutNode('crm.reports.contact-coverage', 'crm.reports', 11),
  layoutNode('crm.reports.birthdays', 'crm.reports', 12),
  layoutNode('crm.setup', 'crm', 8),

  layoutNode('projects', null, 10),
  layoutNode('projects.list', 'projects', 0),
  layoutNode('projects.staffing', 'projects', 1),
  layoutNode('projects.boards', 'projects', 2),
  layoutNode('projects.tasks', 'projects', 3),
  layoutNode('projects.epics', 'projects', 4),
  layoutNode('projects.stories', 'projects', 5),
  layoutNode('projects.sprints', 'projects', 6),
  layoutNode('projects.hour-logs', 'projects', 7),
  layoutNode('projects.hour-log-report', 'projects', 8),
  layoutNode('projects.profitability', 'projects', 9),
  layoutNode('projects.setup', 'projects', 10),

  layoutNode('service', null, 11),
  layoutNode('service.overview', 'service', 0),
  layoutNode('service.complaints', 'service', 1),
  layoutNode('service.jobs', 'service', 2),
  layoutNode('service.objects', 'service', 3),
  layoutNode('service.bills', 'service', 4),
  layoutNode('service.setup', 'service', 5),

  layoutNode('education', null, 12),
  layoutNode('education.overview', 'education', 0),
  layoutNode('education.my-classes', 'education', 1),
  layoutNode('education.students', 'education', 2),
  layoutNode('education.fees', 'education', 3),
  layoutNode('education.schedule', 'education', 4),
  layoutNode('education.attendance', 'education', 5),
  layoutNode('education.exams', 'education', 6),
  layoutNode('education.setup', 'education', 7),

  layoutNode('manufacturing', null, 13),
  layoutNode('manufacturing.boms', 'manufacturing', 0),
  layoutNode('manufacturing.jobs', 'manufacturing', 1),
  layoutNode('manufacturing.analytics', 'manufacturing', 2),
  layoutNode('manufacturing.product-pl', 'manufacturing', 3),

  layoutNode('hr', null, 14),
  layoutNode('hr.overview', 'hr', 0),
  layoutNode('hr.employees', 'hr', 1),
  layoutNode('hr.attendance', 'hr', 2),
  layoutNode('hr.attendance.records', 'hr.attendance', 0),
  layoutNode('hr.attendance.punches', 'hr.attendance', 1),
  layoutNode('hr.attendance.leaves', 'hr.attendance', 2),
  layoutNode('hr.payroll', 'hr', 3),
  layoutNode('hr.payroll.salary-payments', 'hr.payroll', 0),
  layoutNode('hr.recruitment', 'hr', 4),
  layoutNode('hr.recruitment.job-posts', 'hr.recruitment', 0),
  layoutNode('hr.recruitment.applicants', 'hr.recruitment', 1),
  layoutNode('hr.recruitment.applications', 'hr.recruitment', 2),
  layoutNode('hr.reports', 'hr', 5),
  layoutNode('hr.reports.attendance', 'hr.reports', 0),
  layoutNode('hr.reports.leave-balance', 'hr.reports', 1),
  layoutNode('hr.reports.payroll-cost', 'hr.reports', 2),
  layoutNode('hr.reports.wages-register', 'hr.reports', 3),
  layoutNode('hr.reports.employee-register', 'hr.reports', 4),
  layoutNode('hr.reports.tax-deduction', 'hr.reports', 5),
  layoutNode('hr.reports.provident-fund', 'hr.reports', 6),
  layoutNode('hr.reports.service-book', 'hr.reports', 7),
  layoutNode('hr.setup', 'hr', 6),
  layoutNode('hr.setup.departments', 'hr.setup', 0),
  layoutNode('hr.setup.designations', 'hr.setup', 1),
  layoutNode('hr.setup.designationLevels', 'hr.setup', 2),
  layoutNode('hr.setup.skills', 'hr.setup', 3),
  layoutNode('hr.setup.schedules', 'hr.setup', 4),

  layoutNode('account-settings', null, 15),
  layoutNode('account-settings.overview', 'account-settings', 0),
  layoutNode('account-settings.profile', 'account-settings', 1),
  layoutNode('account-settings.team', 'account-settings', 2),
  layoutNode('account-settings.billing', 'account-settings', 3),
  layoutNode('account-settings.scorecard', 'account-settings', 4),

  layoutNode('chat', null, 16),
  layoutNode('tools', null, 17),
  layoutNode('tools.notes', 'tools', 0),
  layoutNode('tools.url-shortener', 'tools', 1),
  layoutNode('tools.meet71', 'tools', 2),
  layoutNode('tools.meetings', 'tools', 3),
  layoutNode('tools.meetings.list', 'tools.meetings', 0),
  layoutNode('tools.meetings.actions', 'tools.meetings', 1),
  layoutNode('tools.meetings.actions-all', 'tools.meetings', 2),
  layoutNode('tools.cheques', 'tools', 4),
  layoutNode('tools.price-checker', 'tools', 5),
  layoutNode('tools.documents', 'tools', 6),
  layoutNode('tools.bill-scan', 'tools', 7),
  layoutNode('tools.bijoy', 'tools', 8),
  layoutNode('tools.calculators', 'tools', 9),
  layoutNode('tools.unit-converter', 'tools', 10),
  layoutNode('tools.amount-words', 'tools', 11),
  layoutNode('tools.note-counter', 'tools', 12),
  layoutNode('tools.sign71', 'tools', 13),
  layoutNode('support', null, 18),
  layoutNode('admin', null, 19),
  layoutNode('admin.overview', 'admin', 0),
  layoutNode('admin.kpis', 'admin', 1),
  layoutNode('admin.tenant-management', 'admin', 2),
  layoutNode('admin.tenant-management.tenants', 'admin.tenant-management', 0),
  layoutNode('admin.tenant-management.activation-requests', 'admin.tenant-management', 1),
  layoutNode('admin.tenant-management.credit-topups', 'admin.tenant-management', 2),
  layoutNode('admin.tenant-management.ledger', 'admin.tenant-management', 3),
  layoutNode('admin.tenant-management.reminders', 'admin.tenant-management', 4),
  layoutNode('admin.users', 'admin', 3),
  layoutNode('admin.feedback', 'admin', 4),
  layoutNode('admin.support', 'admin', 5),
  layoutNode('admin.url-shortener', 'admin', 6),
  layoutNode('admin.blog', 'admin', 7),
  layoutNode('admin.social-media', 'admin', 8),
  layoutNode('whats-new', null, 20),
  layoutNode('help', null, 21),
];

/**
 * Platform-admin console sidebar (admin module only).
 *
 * Grouped by job (tenants, inbox, growth, plans, channels, platform) so the
 * settings hub is no longer the only path to those screens. New node ids from
 * the 2026-08-18 grouping, for `sync-nav-layout.ts --nodes=...`:
 * admin.inbox, admin.growth, admin.plans-billing, admin.channels, admin.platform,
 * admin.feedback, admin.platform-settings.plans, admin.platform-settings.addons,
 * admin.platform-settings.payments, admin.platform-settings.sms,
 * admin.platform-settings.email, admin.platform-settings.whatsapp,
 * admin.platform-settings.buffer, admin.platform-settings.deploy,
 * admin.platform-settings.general, admin.platform-settings.tenant-features,
 * admin.platform-settings.navigation, admin.platform-settings.ai,
 * admin.platform-settings.feedback-automation.
 *
 * `addNavNodesToLayout` will not reparent items already on a saved layout.
 * If a custom `platform_admin_layout` exists, reset it from Navigation settings
 * to pick up the new tree; an unset layout already uses this default.
 *
 * The 2026-09-02 platform project workspace added the `projects` module and its
 * seven links here. For a saved layout:
 * `npx tsx prisma/sync-nav-layout.ts --nodes=projects,projects.list,projects.boards,projects.tasks,projects.sprints,projects.hour-logs,projects.hour-log-report,projects.setup`
 * and, from 2026-09-20, `projects.stories` alongside them — the same one node
 * the tenant layout takes, since one set of pages serves both consoles. Likewise
 * `projects.epics` from 2026-09-24.
 *
 * Meet71 console: `npx tsx packages/database/prisma/sync-nav-layout.ts --nodes=admin.meet71`
 * (dry-run first). Not on boot.
 */
export const DEFAULT_PLATFORM_ADMIN_NAV_LAYOUT: NavLayoutNode[] = [
  layoutNode('admin', null, 0),
  layoutNode('admin.overview', 'admin', 0),
  layoutNode('admin.kpis', 'admin', 1),

  layoutNode('admin.tenant-management', 'admin', 2),
  layoutNode('admin.tenant-management.tenants', 'admin.tenant-management', 0),
  layoutNode('admin.tenant-management.activation-requests', 'admin.tenant-management', 1),
  layoutNode('admin.tenant-management.credit-topups', 'admin.tenant-management', 2),
  layoutNode('admin.tenant-management.ledger', 'admin.tenant-management', 3),
  layoutNode('admin.tenant-management.reminders', 'admin.tenant-management', 4),

  // Directly under Tenant Management: the books are read alongside the tenant
  // ledger they are projected from, not filed away under Platform.
  layoutNode('admin.platform-accounting', 'admin', 3),
  layoutNode('admin.platform-accounting.overview', 'admin.platform-accounting', 0),
  layoutNode('admin.platform-accounting.expenses', 'admin.platform-accounting', 1),
  layoutNode('admin.platform-accounting.ledger', 'admin.platform-accounting', 2),
  layoutNode('admin.platform-accounting.reports', 'admin.platform-accounting', 3),

  layoutNode('admin.inbox', 'admin', 4),
  layoutNode('admin.support', 'admin.inbox', 0),
  layoutNode('admin.feedback', 'admin.inbox', 1),

  layoutNode('admin.growth', 'admin', 5),
  layoutNode('admin.referrals', 'admin.growth', 0),
  layoutNode('admin.blog', 'admin.growth', 1),
  layoutNode('admin.social-media', 'admin.growth', 2),
  layoutNode('admin.url-shortener', 'admin.growth', 3),

  layoutNode('admin.plans-billing', 'admin', 6),
  layoutNode('admin.platform-settings.plans', 'admin.plans-billing', 0),
  layoutNode('admin.platform-settings.addons', 'admin.plans-billing', 1),
  layoutNode('admin.platform-settings.payments', 'admin.plans-billing', 2),

  layoutNode('admin.channels', 'admin', 7),
  layoutNode('admin.platform-settings.sms', 'admin.channels', 0),
  layoutNode('admin.platform-settings.email', 'admin.channels', 1),
  layoutNode('admin.platform-settings.whatsapp', 'admin.channels', 2),
  layoutNode('admin.platform-settings.buffer', 'admin.channels', 3),

  layoutNode('admin.platform', 'admin', 8),
  layoutNode('admin.system-health', 'admin.platform', 0),
  layoutNode('admin.audit-logs', 'admin.platform', 1),
  layoutNode('admin.record-history', 'admin.platform', 2),
  layoutNode('admin.status', 'admin.platform', 3),
  layoutNode('admin.platform-settings.deploy', 'admin.platform', 4),
  layoutNode('admin.users', 'admin.platform', 5),
  layoutNode('admin.platform-settings.general', 'admin.platform', 6),
  layoutNode('admin.platform-settings.tenant-features', 'admin.platform', 7),
  layoutNode('admin.platform-settings.navigation', 'admin.platform', 8),
  layoutNode('admin.platform-settings.ai', 'admin.platform', 9),
  layoutNode('admin.platform-settings.feedback-automation', 'admin.platform', 10),
  layoutNode('admin.meet71', 'admin.platform', 11),

  // The platform team's own project workspace. Same nodes as the tenant module —
  // one set of pages serves both — hung off the admin console instead of a shop
  // sidebar. Hidden unless the `platformProjects` switch is on.
  layoutNode('projects', null, 1),
  layoutNode('projects.list', 'projects', 0),
  layoutNode('projects.staffing', 'projects', 1),
  layoutNode('projects.boards', 'projects', 2),
  layoutNode('projects.tasks', 'projects', 3),
  layoutNode('projects.epics', 'projects', 4),
  layoutNode('projects.stories', 'projects', 5),
  layoutNode('projects.sprints', 'projects', 6),
  layoutNode('projects.hour-logs', 'projects', 7),
  layoutNode('projects.hour-log-report', 'projects', 8),
  layoutNode('projects.profitability', 'projects', 9),
  layoutNode('projects.setup', 'projects', 10),

  layoutNode('whats-new', null, 2),
  layoutNode('help', null, 3),
];

export function getDefaultNavLayout(scope: NavScope): NavLayoutNode[] {
  return scope === NavScope.PLATFORM_ADMIN
    ? DEFAULT_PLATFORM_ADMIN_NAV_LAYOUT.map((node) => ({ ...node }))
    : DEFAULT_TENANT_NAV_LAYOUT.map((node) => ({ ...node }));
}

/**
 * Add newly-registered nav nodes to an already-saved layout.
 *
 * Saved layouts are returned verbatim — `resolveTenantSidebarLayout` does not
 * merge the registry into them — so a node added to NAV_REGISTRY after an admin
 * customised the sidebar never appears for anyone on that saved layout. That is
 * silent: the code looks correct and the menu item simply is not there.
 *
 * The merge is deliberately **explicit-list only** rather than "append anything
 * missing". Hiding a node is `visible: false` rather than omission, so absence
 * does normally mean "postdates this layout" — but `validateNavLayout` does not
 * require completeness, so nothing structurally prevents a layout from dropping
 * a node outright. Passing ids by hand keeps each addition a deliberate call.
 *
 * Added nodes arrive `visible: true`; an admin can hide them afterwards and this
 * will not undo that, because a present node is skipped regardless of its flag.
 *
 * Idempotent, and a no-op for any id already present or whose parent is absent
 * (no parent means that whole module is gone — adding an orphan child would fail
 * validation and make the entire saved layout unloadable).
 */
export function addNavNodesToLayout(
  layout: NavLayoutNode[],
  nodeIds: string[],
  registry: Record<string, NavRegistryEntry> = NAV_REGISTRY,
  defaults: NavLayoutNode[] = DEFAULT_TENANT_NAV_LAYOUT,
): { layout: NavLayoutNode[]; added: string[]; skipped: { id: string; reason: string }[] } {
  const next = layout.map((node) => ({ ...node }));
  const added: string[] = [];
  const skipped: { id: string; reason: string }[] = [];

  for (const id of nodeIds) {
    if (next.some((node) => node.id === id)) {
      skipped.push({ id, reason: 'already present' });
      continue;
    }
    if (!registry[id]) {
      skipped.push({ id, reason: 'not in registry' });
      continue;
    }
    const fromDefaults = defaults.find((node) => node.id === id);
    if (!fromDefaults) {
      skipped.push({ id, reason: 'not in the default layout' });
      continue;
    }
    const parentId = fromDefaults.parentId;
    if (parentId !== null && !next.some((node) => node.id === parentId)) {
      skipped.push({ id, reason: `parent "${parentId}" is not in this layout` });
      continue;
    }

    // Append after the parent's existing children rather than reusing the
    // default sortOrder, so a customised sibling ordering is left intact and the
    // new node cannot collide with one.
    const siblingOrders = next
      .filter((node) => node.parentId === parentId)
      .map((node) => node.sortOrder);
    const sortOrder = siblingOrders.length ? Math.max(...siblingOrders) + 1 : 0;

    next.push({ ...fromDefaults, sortOrder, visible: true });
    added.push(id);
  }

  return { layout: next, added, skipped };
}

const CONTAINER_KINDS = new Set<NavNodeKind>([NavNodeKind.MODULE, NavNodeKind.SUBGROUP]);

export function validateNavLayout(
  layout: NavLayoutNode[],
  registry: Record<string, NavRegistryEntry> = NAV_REGISTRY,
): { valid: true } | { valid: false; errors: string[] } {
  const errors: string[] = [];
  const ids = new Set<string>();

  for (const node of layout) {
    if (ids.has(node.id)) {
      errors.push(`Duplicate layout node id "${node.id}"`);
      continue;
    }
    ids.add(node.id);

    const entry = registry[node.id];
    if (!entry) {
      errors.push(`Unknown nav id "${node.id}"`);
    }
  }

  for (const node of layout) {
    if (node.parentId === null) continue;
    if (!ids.has(node.parentId)) {
      errors.push(`Node "${node.id}" references missing parent "${node.parentId}"`);
      continue;
    }
    const parent = registry[node.parentId];
    if (!parent || !CONTAINER_KINDS.has(parent.kind)) {
      errors.push(`Parent "${node.parentId}" of "${node.id}" is not a module or subgroup`);
    }
  }

  for (const node of layout) {
    const entry = registry[node.id];
    if (!entry) continue;
    if (node.parentId === null && entry.kind === NavNodeKind.LINK) {
      errors.push(`Link "${node.id}" cannot be a root node`);
    }
    if (node.parentId === null && entry.kind === NavNodeKind.SUBGROUP) {
      errors.push(`Subgroup "${node.id}" cannot be a root node`);
    }
  }

  const childrenByParent = new Map<string | null, string[]>();
  for (const node of layout) {
    const list = childrenByParent.get(node.parentId) ?? [];
    list.push(node.id);
    childrenByParent.set(node.parentId, list);
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();

  function visit(id: string) {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      errors.push(`Cycle detected involving "${id}"`);
      return;
    }
    visiting.add(id);
    for (const childId of childrenByParent.get(id) ?? []) {
      visit(childId);
    }
    visiting.delete(id);
    visited.add(id);
  }

  for (const node of layout) {
    if (node.parentId === null) visit(node.id);
  }

  return errors.length === 0 ? { valid: true } : { valid: false, errors };
}

export function parseNavLayoutJson(raw: string | null | undefined, scope: NavScope): NavLayoutNode[] {
  if (!raw?.trim()) return getDefaultNavLayout(scope);
  try {
    const parsed = navLayoutSchema.parse(JSON.parse(raw)) as NavLayoutNode[];
    const result = validateNavLayout(parsed);
    if (!result.valid) return getDefaultNavLayout(scope);
    return parsed;
  } catch {
    return getDefaultNavLayout(scope);
  }
}

export const NAV_LAYOUT_SETTING_KEYS: Record<NavScope, string> = {
  [NavScope.TENANT]: 'tenant_layout',
  [NavScope.PLATFORM_ADMIN]: 'platform_admin_layout',
};