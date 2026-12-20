/**
 * Central route registry for authenticated app pages.
 * Use these constants instead of hardcoded path strings.
 */
export const routes = {
    home: '/dashboard',
    onboarding: '/dashboard/onboarding',
    /** The CEO KPI scorecard — see `@erp71/shared-types` `kpis.ts`. */
    scorecard: '/scorecard',
    profile: '/profile',
    selectAccount: '/select-account',
    /**
     * A link that opens one specific workspace, skipping the account chooser.
     * `slug` is any name that workspace answers to — see `lib/workspace-slug.ts`.
     */
    workspaceEntry: (slug: string, target = '') =>
        `/w/${slug}${target && target !== '/' ? (target.startsWith('/') ? target : `/${target}`) : ''}` as const,

    sales: {
        root: '/sales',
        list: '/sales/list',
        new: '/sales/new',
        detail: (id: string) => `/sales/${id}` as const,
        invoice: (id: string) => `/sales/${id}/invoice` as const,
        /** মূসক-৬.৩ · the NBR tax invoice, as opposed to the shop's own. */
        mushak: (id: string) => `/sales/${id}/mushak` as const,
        pos: '/sales/pos',
        customerPayments: '/sales/customer-payments',
        customerLedger: '/sales/customer-ledger',
        customerLedgerFor: (id: string) =>
            `/sales/customer-ledger?customerId=${encodeURIComponent(id)}` as const,
        delivery: '/sales/delivery',
        returns: '/sales/returns',
        returnNew: '/sales/returns/new',
        returnDetail: (id: string) => `/sales/returns/${id}` as const,
        /** মূসক-৬.৭ · the credit note raised against a return. */
        returnMushak: (id: string) => `/sales/returns/${id}/mushak` as const,
        exchanges: '/sales/exchanges',
        exchangeNew: '/sales/exchanges/new',
        exchangeDetail: (id: string) => `/sales/exchanges/${id}` as const,
        exchangeMushak: (id: string) => `/sales/exchanges/${id}/mushak` as const,
        exchangeCreditNote: (id: string) => `/sales/exchanges/${id}/credit-note` as const,
        orders: '/sales/orders',
        orderNew: '/sales/orders/new',
        orderDetail: (id: string) => `/sales/orders/${id}` as const,
        quotes: '/sales/quotes',
        quoteNew: '/sales/quotes/new',
        quoteDetail: (id: string) => `/sales/quotes/${id}` as const,
        quoteEdit: (id: string) => `/sales/quotes/${id}/edit` as const,
        warrantyClaims: '/sales/warranty-claims',
        cashierSessions: '/sales/cashier-sessions',
        dailyReport: '/sales/daily-report',
        loyalty: '/sales/loyalty',
        crm: {
            followUps: '/crm/follow-ups',
            campaigns: '/crm/campaigns',
        },
        customers: '/sales/customers',
        customerDetail: (id: string) => `/sales/customers/${id}` as const,
        customerHistory: (id: string) => `/sales/customers/${id}/history` as const,
        customerDueAging: '/sales/customers/reports/due-aging',
        customerDuesSummary: '/sales/customers/reports/dues-summary',
        customerBadDebts: '/sales/customers/reports/bad-debts',
        customerGroups: '/sales/customer-groups',
        priceLists: '/sales/price-lists',
        priceListDetail: (id: string) => `/sales/price-lists/${id}` as const,
        territories: '/sales/territories',
        reports: {
            summary: '/sales/reports/summary',
            /** মূসক-৬.২ and মূসক-৬.১০, on one screen. */
            mushak: '/sales/reports/mushak',
            products: '/sales/reports/products',
            lineItems: '/sales/reports/line-items',
            monthly: '/sales/reports/monthly',
            customers: '/sales/reports/customers',
            consolidated: '/sales/reports/consolidated',
            branchReport: '/sales/reports/branch-report',
            grossProfit: '/sales/reports/gross-profit',
            grossProfitExceptions: '/sales/reports/gross-profit/exceptions',
            grossProfitSalespeople: '/sales/reports/gross-profit/salespeople',
            grossProfitBridge: '/sales/reports/gross-profit/bridge',
        },
    },

    purchases: {
        root: '/purchases',
        list: '/purchases/list',
        newPurchase: '/purchases/new',
        purchaseDetail: (id: string) => `/purchases/${id}` as const,
        purchaseInvoice: (id: string) => `/purchases/${id}/invoice` as const,
        supplierPayments: '/purchases/supplier-payments',
        supplierLedger: '/purchases/supplier-ledger',
        supplierLedgerFor: (id: string) =>
            `/purchases/supplier-ledger?supplierId=${encodeURIComponent(id)}` as const,
        orders: '/purchases/orders',
        orderDetail: (id: string) => `/purchases/orders/${id}` as const,
        orderInvoice: (id: string) => `/purchases/orders/${id}/invoice` as const,
        quotations: '/purchases/quotations',
        quotationDetail: (id: string) => `/purchases/quotations/${id}` as const,
        returns: '/purchases/returns',
        returnDetail: (id: string) => `/purchases/returns/${id}` as const,
        suppliers: '/purchases/suppliers',
        imports: {
            root: '/purchases/imports',
            shipmentNew: '/purchases/imports/new',
            shipmentDetail: (id: string) => `/purchases/imports/${id}` as const,
            shipmentEdit: (id: string) => `/purchases/imports/${id}/edit` as const,
            lcRegister: '/purchases/imports/lc-register',
            dutyReport: '/purchases/imports/duty-report',
        },
        reports: {
            summary: '/purchases/reports/summary',
            byProduct: '/purchases/reports/by-product',
            bySupplier: '/purchases/reports/by-supplier',
            lineItems: '/purchases/reports/line-items',
        },
    },

    accounting: {
        root: '/accounting',
        vouchers: '/accounting/vouchers',
        voucherEntry: '/accounting/vouchers/new',
        voucherDetail: (id: string) => `/accounting/vouchers/${id}` as const,
        journal: '/accounting/journal',
        journalDetail: (id: string) => `/accounting/vouchers/${id}` as const,
        ledger: '/accounting/ledger',
        reconciliation: '/accounting/reconciliation',
        reconciliationBank: '/accounting/reconciliation/bank',
        coa: '/accounting/coa',
        accountGroups: '/accounting/account-groups',
        postingRules: '/accounting/posting-rules',
        costCenters: '/accounting/cost-centers',
        fiscalPeriods: '/accounting/fiscal-periods',
        settings: '/accounting/settings',
        approvalQueue: '/accounting/vouchers?approvalStatus=PENDING',
        fixedAssets: '/accounting/fixed-assets',
        openingBalances: '/accounting/opening-balances',
        recurringJournals: '/accounting/recurring-journals',
        recurringVouchers: '/accounting/recurring-vouchers',
        voucherTemplates: '/accounting/voucher-templates',
        expenses: '/accounting/expenses',
        expenseCategories: '/accounting/expenses/categories',
        expenseHeads: '/accounting/expenses/heads',
        expenseReports: '/accounting/expenses/reports',
        loans: '/accounting/loans',
        investors: '/accounting/investors',
        interBranchFundTransfers: '/accounting/inter-branch/fund-transfers',
        reports: {
            pl: '/accounting/reports/pl',
            balanceSheet: '/accounting/reports/balance-sheet',
            cashbook: '/accounting/reports/cashbook',
            bankbook: '/accounting/reports/bankbook',
            trialBalance: '/accounting/reports/trial-balance',
            arAging: '/accounting/reports/ar-aging',
            apAging: '/accounting/reports/ap-aging',
            cashFlow: '/accounting/reports/cash-flow',
            vatTax: '/accounting/reports/vat-tax',
            comparativePl: '/accounting/reports/comparative-pl',
            budgetVsActual: '/accounting/reports/budget-vs-actual',
            financialRatios: '/accounting/reports/financial-ratios',
        },
    },

    inventory: {
        root: '/inventory',
        products: '/inventory/products',
        demands: '/inventory/demands',
        transfers: '/inventory/transfers',
        transferDetail: (id: string) => `/inventory/transfers/${id}` as const,
        shrinkage: '/inventory/shrinkage',
        stockTakes: '/inventory/stock-takes',
        stockTakeDetail: (id: string) => `/inventory/stock-takes/${id}` as const,
        labels: '/inventory/labels',
        ledger: '/inventory/ledger',
        categories: '/inventory/categories',
        warehouses: '/inventory/warehouses',
        settings: '/inventory/settings',
        brands: '/inventory/brands',
        productCosts: '/inventory/product-costs',
        reports: {
            reorder: '/inventory/reports/reorder',
            shrinkage: '/inventory/reports/shrinkage',
            valuation: '/inventory/reports/valuation',
            stockOnHand: '/inventory/reports/stock-on-hand',
            productTransactionHistory: '/inventory/reports/product-transaction-history',
        },
    },

    crm: {
        root: '/crm',
        // Superseded by `sales.customers`, which this path now redirects to; the
        // route stays so old bookmarks and saved sidebar layouts keep resolving.
        customers: '/crm/customers',
        leads: '/crm/leads',
        leadNew: '/crm/leads/new' as const,
        leadDetail: (id: string) => `/crm/leads/${id}` as const,
        leadGeneration: '/crm/lead-generation',
        contacts: '/crm/contacts',
        contactNew: '/crm/contacts/new' as const,
        contactDetail: (id: string) => `/crm/contacts/${id}` as const,
        activities: '/crm/activities',
        approvalsInbox: '/crm/approvals-inbox',
        // Both superseded by `activities` in R2; the pages redirect there and the
        // routes stay so old bookmarks and saved sidebar layouts keep resolving.
        conversations: '/crm/conversations',
        followUps: '/crm/follow-ups',
        campaigns: '/crm/campaigns',
        reports: {
            leadSources: '/crm/reports/lead-sources',
            scorecard: '/crm/reports/scorecard',
            leadAging: '/crm/reports/lead-aging',
            activitySummary: '/crm/reports/activity-summary',
            campaigns: '/crm/reports/campaigns',
            birthdays: '/crm/reports/birthdays',
            contactCoverage: '/crm/reports/contact-coverage',
            rfm: '/crm/reports/rfm',
            leadFunnel: '/crm/reports/lead-funnel',
            leadMovement: '/crm/reports/lead-movement',
            lostLeads: '/crm/reports/lost-leads',
            followUpCompliance: '/crm/reports/follow-up-compliance',
            coldCustomers: '/crm/reports/cold-customers',
        },
        setup: '/crm/setup',
        // The two old single-list settings pages. Both now redirect into the tabs
        // of /crm/setup; kept as constants so nothing has to hardcode a stale path.
        customFields: '/crm/settings/custom-fields',
        leadTaxonomy: '/crm/settings/lead-taxonomy',
    },

    tools: {
        root: '/tools',
        notes: '/tools/notes',
        cheques: '/tools/cheques',
        priceChecker: '/tools/price-checker',
        documents: '/tools/documents',
        billScan: '/tools/scan',
        bijoy: '/tools/bijoy',
        calculators: '/tools/calculators',
        units: '/tools/units',
        amountWords: '/tools/amount-in-words',
        noteCounter: '/tools/note-counter',
    },

    meetings: {
        root: '/meetings',
        new: '/meetings/new',
        detail: (id: string) => `/meetings/${id}` as const,
        edit: (id: string) => `/meetings/${id}/edit` as const,
        print: (id: string) => `/meetings/${id}/print` as const,
        actions: '/meetings/actions',
        actionsAll: '/meetings/actions/all',
        public: (token: string) => `/m/${token}` as const,
    },

    projects: {
        root: '/projects',
        new: '/projects/new' as const,
        detail: (id: string) => `/projects/${id}` as const,
        boards: '/projects/boards',
        boardDetail: (id: string) => `/projects/boards/${id}` as const,
        boardColumns: (id: string) => `/projects/boards/${id}/columns` as const,
        columns: (id: string) => `/projects/${id}/columns` as const,
        backlog: (id: string) => `/projects/${id}/backlog` as const,
        edit: (id: string) => `/projects/${id}/edit` as const,
        /** Labour cost against budget — VIEW_PROJECT_FINANCIALS. */
        financials: (id: string) => `/projects/${id}/financials` as const,
        tasks: '/projects/tasks',
        // A card is normally a modal opened from a list or a board. This is the
        // same card as a page, so a link to one task can be pasted somewhere.
        taskDetail: (id: string) => `/projects/tasks/${id}` as const,
        // The short, sayable form of the same page: `/t/ERP-14`. What "Copy
        // link" hands out; it resolves the key and lands on `taskDetail`.
        taskShort: (key: string) => `/t/${encodeURIComponent(key)}` as const,
        // Every project's stories on one screen, as the Backlog tree grouped by
        // project and opened to the stories.
        stories: '/projects/stories',
        /**
         * A story opened in its project's Backlog, beside the rest of that
         * project's scope. `/projects/<id>?story=` still works — the project
         * page forwards it here.
         */
        storyInProject: (projectId: string, storyId: string) =>
            `/projects/${projectId}/backlog?story=${storyId}` as const,
        // Every project's epics on one screen, as the same tree folded to epics.
        epics: '/projects/epics',
        epicInProject: (projectId: string, epicId: string) =>
            `/projects/${projectId}/backlog?epic=${epicId}` as const,
        sprints: '/projects/sprints',
        sprintDetail: (id: string) => `/projects/sprints/${id}` as const,
        hourLogs: '/projects/hour-logs',
        hourLogReport: '/projects/hour-logs/report',
        /** Every project's cost, revenue and margin — VIEW_PROJECT_FINANCIALS. */
        profitability: '/projects/profitability',
        staffing: '/projects/staffing',
        settings: '/projects/settings',
    },

    hr: {
        root: '/hr',
        employees: '/hr/employees',
        employeeDetail: (id: string) => `/hr/employees/${id}` as const,
        /** Bulk "which login is which employee" — static, so it wins over `[id]`. */
        employeeLinkLogins: '/hr/employees/link-logins',
        departments: '/hr/employees/departments',
        designations: '/hr/employees/designations',
        designationLevels: '/hr/employees/designation-levels',
        skills: '/hr/employees/skills',
        attendance: '/hr/attendance',
        attendancePunches: '/hr/attendance/punches',
        schedules: '/hr/schedules',
        leaves: '/hr/leaves',
        salaryPayments: '/hr/salary-payments',
        jobPosts: '/hr/recruitment/job-posts',
        jobPostDetail: (id: string) => `/hr/recruitment/job-posts/${id}` as const,
        applicants: '/hr/recruitment/applicants',
        applications: '/hr/recruitment/applications',
        reports: {
            attendance: '/hr/reports/attendance',
            leaveBalance: '/hr/reports/leave-balance',
            payrollCost: '/hr/reports/payroll-cost',
            wagesRegister: '/hr/reports/wages-register',
            employeeRegister: '/hr/reports/employee-register',
            taxDeduction: '/hr/reports/tax-deduction',
            providentFund: '/hr/reports/provident-fund',
            serviceBook: '/hr/reports/service-book',
        },
    },

    /**
     * The careers surface. Outside `(app)` — these pages are served to job
     * seekers who hold no ERP session, so they must not depend on the app
     * shell, the tenant header, or `access_token`.
     */
    careers: {
        root: '/careers',
        jobDetail: (id: string) => `/careers/jobs/${id}` as const,
        login: '/careers/login',
        register: '/careers/register',
        portal: '/careers/portal',
        profile: '/careers/portal/profile',
        applicationDetail: (id: string) => `/careers/portal/applications/${id}` as const,
    },

    storefront: {
        root: '/storefront',
        settings: '/storefront/settings',
        pages: '/storefront/pages',
        newPage: '/storefront/pages/new',
        page: (id: string) => `/storefront/pages/${id}` as const,
        menu: '/storefront/menu',
    },

    settings: {
        root: '/settings',
        branding: '/settings/branding',
        tax: '/settings/tax',
        auditLogs: '/settings/audit-logs',
        loyalty: '/settings/loyalty',
        sms: '/settings/sms',
        reports: '/settings/reports',
        email: '/settings/email',
        discountCodes: '/settings/discount-codes',
        urlShortener: '/settings/url-shortener',
        paymentMethods: '/settings/payment-methods',
        sales: '/settings/sales',
        printTemplates: '/settings/print-templates',
        documentNumbering: '/settings/document-numbering',
        team: '/team',
        counters: '/settings/counters',
        localization: '/settings/localization',
        passwordPolicy: '/settings/password-policy',
        dashboard: '/settings/dashboard',
        apps: '/settings/apps',
        data: '/settings/data',
        stores: '/settings/stores',
    },

    admin: {
        root: '/admin',
        tenants: '/admin/tenants',
        tenantDetail: (tenantId: string) => `/admin/tenants/${tenantId}`,
        tenantPayments: '/admin/tenants/payments',
        tenantLedger: '/admin/tenants/ledger',
        // Payments submitted by workspaces awaiting their first activation,
        // queued for a human to check against the bKash/Nagad merchant app.
        activationRequests: '/admin/activation-requests',
        // bKash payments for SMS, WhatsApp and email credits, verified by hand.
        creditTopups: '/admin/credit-topups',
        users: '/admin/users',
        meet71: '/admin/meet71',
        kpis: '/admin/kpis',
        // The platform's own books. Deliberately `/admin/accounting`, not a
        // second entrance to `/accounting` — that one is a shop's ledger and
        // needs a workspace, a plan and a store; this one needs none of them.
        accounting: {
            root: '/admin/accounting',
            expenses: '/admin/accounting/expenses',
            ledger: '/admin/accounting/ledger',
            reports: '/admin/accounting/reports',
        },
        referrals: '/admin/referrals',
        urlShortener: '/admin/url-shortener',
        socialMedia: '/admin/social-media',
        feedback: '/admin/feedback',
        support: '/admin/support',
        systemHealth: '/admin/system-health',
        auditLogs: '/admin/audit-logs',
        recordHistory: '/admin/record-history',
        platformSettings: {
            root: '/admin/platform-settings',
            general: '/admin/platform-settings/general',
            tenantFeatures: '/admin/platform-settings/tenant-features',
            email: '/admin/platform-settings/email',
            sms: '/admin/platform-settings/sms',
            whatsapp: '/admin/platform-settings/whatsapp',
            payments: '/admin/platform-settings/payments',
            storefrontPayments: '/admin/platform-settings/storefront-payments',
            ai: '/admin/platform-settings/ai',
            navigation: '/admin/platform-settings/navigation',
            plans: '/admin/platform-settings/plans',
            addons: '/admin/platform-settings/addons',
            buffer: '/admin/platform-settings/buffer',
            feedbackAutomation: '/admin/platform-settings/feedback-automation',
            deploy: '/admin/platform-settings/deploy',
        },
    },

    referralsPortal: {
        root: '/referrals',
        signups: '/referrals/signups',
        payments: '/referrals/payments',
        /** Payout details the partner owns, plus raising and tracking requests. */
        payouts: '/referrals/payouts',
    },

    /**
     * Employee self-service. Short path because employees type it. One route
     * with tabs rather than four — this is a phone screen and a tab strip beats
     * a back button for four small views.
     */
    employeePortal: {
        root: '/my',
    },
    billing: '/billing',
    team: '/team',
    help: '/help',
    status: '/status',
    support: '/support',
    chat: '/chat',
    call: '/call',
    smsCredits: '/sms-credits',
    aiCredits: '/ai-credits',
    /**
     * Manufacturing was one page with a tab strip; the tabs are sidebar submenu
     * items now, so each has its own route. `root` is the Bill of Materials
     * screen — the tab that used to open by default — rather than a separate hub.
     */
    manufacturing: {
        root: '/manufacturing',
        jobs: '/manufacturing/jobs',
        analytics: '/manufacturing/analytics',
        productPL: '/manufacturing/product-pl',
    },
    service: {
        root: '/service',
        complaints: '/service/complaints',
        complaintNew: '/service/complaints/new',
        jobs: '/service/jobs',
        jobDetail: (id: string) => `/service/jobs/${id}` as const,
        objects: '/service/objects',
        objectDetail: (id: string) => `/service/objects/${id}` as const,
        bills: '/service/bills',
        setup: '/service/setup',
    },
    education: {
        root: '/education',
        myClasses: '/education/my-classes',
        students: '/education/students',
        studentNew: '/education/students/new',
        studentDetail: (id: string) => `/education/students/${id}` as const,
        fees: '/education/fees',
        schedule: '/education/schedule',
        attendance: '/education/attendance',
        exams: '/education/exams',
        examMarkbook: (termId: string) => `/education/exams/${termId}/markbook` as const,
        setup: '/education/setup',
    },
} as const;