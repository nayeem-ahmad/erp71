export type VoiceNavTargetId =
    | 'dashboard'
    | 'sales-entry'
    | 'pos'
    | 'sales'
    | 'all-sales'
    | 'customer-payment'
    | 'supplier-payment'
    | 'customer-ledger'
    | 'supplier-ledger'
    | 'expense-entry'
    | 'voucher-entry'
    | 'purchase-entry'
    | 'purchases'
    | 'sales-order'
    | 'online-order'
    | 'sales-quote'
    | 'sales-return'
    | 'purchase-order'
    | 'purchase-quote'
    | 'purchase-return'
    | 'products'
    | 'customers'
    | 'suppliers'
    | 'inventory'
    | 'crm'
    | 'leads'
    | 'lead-generation'
    | 'lead-entry'
    | 'contacts'
    | 'crm-activities'
    | 'crm-campaigns'
    | 'projects'
    | 'user-stories'
    | 'epics'
    | 'tasks'
    | 'sprints'
    | 'project-boards'
    | 'hour-logs'
    | 'staffing'
    | 'meetings'
    | 'meeting-actions'
    | 'hr'
    | 'employees'
    | 'hr-skills'
    | 'attendance'
    | 'leaves'
    | 'salary-payments'
    | 'service'
    | 'service-jobs'
    | 'service-complaints'
    | 'education'
    | 'education-students'
    | 'education-my-classes'
    | 'education-fees'
    | 'education-schedule';

export interface VoiceNavRoute {
    id: VoiceNavTargetId;
    path: string;
    aliases: string[];
}

/** Phrase → route map for global voice navigation. Aliases are normalized before matching. */
export const VOICE_NAV_ROUTES: VoiceNavRoute[] = [
    {
        id: 'dashboard',
        path: '/dashboard',
        aliases: ['dashboard', 'home', 'business monitor', 'ড্যাশবোর্ড', 'হোম'],
    },
    {
        id: 'sales-entry',
        path: '/sales/new',
        aliases: [
            'sales entry',
            'new sales entry',
            'new sale',
            'new sales',
            'sale entry',
            'create sale',
            'সেলস এন্ট্রি',
            'নতুন সেলস',
            'বিক্রয় এন্ট্রি',
            'entri jualan',
            'jualan baru',
        ],
    },
    {
        id: 'pos',
        path: '/sales/pos',
        aliases: ['pos', 'point of sale', 'cash register', 'ক্যাশ', 'পস'],
    },
    {
        id: 'sales',
        path: '/sales',
        aliases: ['sales', 'sales overview', 'বিক্রয়', 'jualan'],
    },
    {
        id: 'all-sales',
        path: '/sales/list',
        aliases: ['all sales', 'sales list', 'sales history', 'সব বিক্রয়'],
    },
    {
        id: 'customer-payment',
        path: '/sales/customer-payments',
        aliases: [
            'customer payment',
            'customer payments',
            'receive payment',
            'কাস্টমার পেমেন্ট',
            'গ্রাহক পেমেন্ট',
            'bayaran pelanggan',
        ],
    },
    {
        id: 'supplier-payment',
        path: '/purchases/supplier-payments',
        aliases: [
            'supplier payment',
            'supplier payments',
            'pay supplier',
            'সাপ্লায়ার পেমেন্ট',
            'সরবরাহকারী পেমেন্ট',
            'bayaran pembekal',
        ],
    },
    {
        id: 'customer-ledger',
        path: '/sales/customer-ledger',
        aliases: ['customer ledger', 'customer account', 'কাস্টমার লেজার', 'গ্রাহক খাতা'],
    },
    {
        id: 'supplier-ledger',
        path: '/purchases/supplier-ledger',
        aliases: ['supplier ledger', 'supplier account', 'সাপ্লায়ার লেজার'],
    },
    {
        id: 'expense-entry',
        path: '/accounting/expenses?new=1',
        aliases: [
            'expense entry',
            'new expense',
            'add expense',
            'expenses',
            'খরচ এন্ট্রি',
            'খরচ',
            'entri perbelanjaan',
            'perbelanjaan',
        ],
    },
    {
        id: 'voucher-entry',
        path: '/accounting/vouchers/new',
        aliases: ['voucher entry', 'new voucher', 'journal voucher', 'ভাউচার', 'ভাউচার এন্ট্রি'],
    },
    {
        id: 'purchase-entry',
        path: '/purchases/new',
        aliases: [
            'purchase entry',
            'new purchase',
            'create purchase',
            'ক্রয় এন্ট্রি',
            'নতুন ক্রয়',
            'entri pembelian',
            'pembelian baru',
        ],
    },
    {
        id: 'purchases',
        path: '/purchases',
        aliases: ['purchases', 'purchase overview', 'ক্রয়', 'pembelian'],
    },
    {
        id: 'sales-order',
        path: '/sales/orders',
        aliases: ['sales order', 'sales orders', 'order entry', 'সেলস অর্ডার', 'বিক্রয় অর্ডার'],
    },
    {
        id: 'online-order',
        path: '/storefront',
        aliases: ['online order', 'online orders', 'storefront orders', 'অনলাইন অর্ডার'],
    },
    {
        id: 'sales-quote',
        path: '/sales/quotes',
        aliases: ['sales quote', 'sales quotation', 'quotation', 'কোট', 'কোটেশন'],
    },
    {
        id: 'sales-return',
        path: '/sales/returns',
        aliases: ['sales return', 'sales returns', 'return', 'সেলস রিটার্ন', 'ফেরত'],
    },
    {
        id: 'purchase-order',
        path: '/purchases/orders',
        aliases: ['purchase order', 'purchase orders', 'ক্রয় অর্ডার'],
    },
    {
        id: 'purchase-quote',
        path: '/purchases/quotations',
        aliases: ['purchase quotation', 'purchase quote', 'rfq', 'ক্রয় কোট'],
    },
    {
        id: 'purchase-return',
        path: '/purchases/returns',
        aliases: ['purchase return', 'purchase returns', 'ক্রয় ফেরত'],
    },
    {
        id: 'products',
        path: '/inventory/products',
        aliases: ['products', 'inventory products', 'product list', 'পণ্য', 'প্রোডাক্ট'],
    },
    {
        id: 'customers',
        path: '/sales/customers',
        aliases: ['customers', 'customer list', 'গ্রাহক', 'কাস্টমার', 'pelanggan'],
    },
    {
        id: 'suppliers',
        path: '/purchases/suppliers',
        aliases: ['suppliers', 'supplier list', 'সরবরাহকারী', 'সাপ্লায়ার', 'pembekal'],
    },
    {
        id: 'inventory',
        path: '/inventory',
        aliases: ['inventory', 'stock', 'ইনভেন্টরি', 'স্টক', 'inventori'],
    },
    {
        id: 'crm',
        path: '/crm',
        aliases: ['crm', 'crm dashboard', 'সিআরএম'],
    },
    {
        id: 'leads',
        path: '/crm/leads',
        aliases: ['leads', 'lead', 'lead list', 'all leads', 'লিড', 'লিড তালিকা', 'prospek'],
    },
    {
        id: 'lead-generation',
        path: '/crm/lead-generation',
        aliases: [
            'lead generation',
            'ai leads',
            'find leads',
            'b2b leads',
            'software leads',
            'লিড জেনারেশন',
        ],
    },
    {
        id: 'lead-entry',
        path: '/crm/leads/new',
        aliases: [
            'new lead',
            'add lead',
            'create lead',
            'lead entry',
            'নতুন লিড',
            'লিড এন্ট্রি',
            'prospek baharu',
        ],
    },
    {
        id: 'contacts',
        path: '/crm/contacts',
        aliases: ['contacts', 'contact', 'contact list', 'কন্টাক্ট', 'kenalan'],
    },
    {
        id: 'crm-activities',
        path: '/crm/activities',
        aliases: [
            'activities',
            'activity',
            'crm activities',
            'follow up',
            'follow ups',
            'ফলো আপ',
            'কার্যক্রম',
        ],
    },
    {
        id: 'crm-campaigns',
        path: '/crm/campaigns',
        aliases: ['campaigns', 'campaign', 'ক্যাম্পেইন', 'kempen'],
    },
    {
        id: 'projects',
        path: '/projects',
        aliases: ['projects', 'project', 'project list', 'all projects', 'প্রকল্প', 'প্রজেক্ট', 'projek'],
    },
    {
        id: 'tasks',
        path: '/projects/tasks',
        aliases: ['tasks', 'task', 'task list', 'my tasks', 'টাস্ক', 'কাজ', 'tugasan'],
    },
    {
        id: 'sprints',
        path: '/projects/sprints',
        aliases: ['sprints', 'sprint', 'স্প্রিন্ট'],
    },
    {
        id: 'epics',
        path: '/projects/epics',
        aliases: ['epics', 'epic', 'এপিক', 'epik'],
    },
    {
        id: 'user-stories',
        path: '/projects/stories',
        aliases: [
            'user stories',
            'user story',
            'stories',
            'story',
            'backlog',
            'ইউজার স্টোরি',
            'স্টোরি',
            'cerita pengguna',
        ],
    },
    {
        id: 'project-boards',
        path: '/projects/boards',
        aliases: ['boards', 'board', 'project board', 'project boards', 'kanban', 'বোর্ড'],
    },
    {
        id: 'hour-logs',
        path: '/projects/hour-logs',
        aliases: [
            'hour log',
            'hour logs',
            'time log',
            'time logs',
            'timesheet',
            'log hours',
            'ঘণ্টা লগ',
            'log jam',
        ],
    },
    {
        id: 'staffing',
        path: '/projects/staffing',
        aliases: [
            'staffing',
            'who is on which project',
            'project team',
            'স্টাফিং',
        ],
    },
    {
        id: 'meetings',
        path: '/meetings',
        aliases: ['meetings', 'meeting', 'meeting minutes', 'minutes', 'মিটিং', 'মিটিং মিনিট', 'mesyuarat'],
    },
    {
        id: 'meeting-actions',
        path: '/meetings/actions',
        aliases: [
            'my action points',
            'action points',
            'meeting actions',
            'my actions',
            'অ্যাকশন পয়েন্ট',
            'perkara tindakan',
        ],
    },
    {
        id: 'hr',
        path: '/hr',
        aliases: ['hr', 'human resources', 'এইচআর'],
    },
    {
        id: 'employees',
        path: '/hr/employees',
        aliases: ['employees', 'employee', 'employee list', 'staff', 'কর্মচারী', 'pekerja'],
    },
    {
        id: 'hr-skills',
        path: '/hr/employees/skills',
        aliases: ['skills', 'skill catalogue', 'employee skills', 'দক্ষতা', 'kemahiran'],
    },
    {
        id: 'attendance',
        path: '/hr/attendance',
        aliases: ['attendance', 'উপস্থিতি', 'হাজিরা', 'kehadiran'],
    },
    {
        id: 'leaves',
        path: '/hr/leaves',
        aliases: ['leaves', 'leave', 'leave request', 'ছুটি', 'cuti'],
    },
    {
        id: 'salary-payments',
        path: '/hr/salary-payments',
        aliases: ['salary payment', 'salary payments', 'payroll', 'salary', 'বেতন', 'বেতন প্রদান', 'gaji'],
    },
    {
        id: 'service',
        path: '/service',
        aliases: ['service', 'after sales', 'after-sales', 'সার্ভিস'],
    },
    {
        id: 'service-jobs',
        path: '/service/jobs',
        aliases: ['jobs', 'service jobs', 'work orders', 'জব', 'কাজের অর্ডার'],
    },
    {
        id: 'service-complaints',
        path: '/service/complaints',
        aliases: ['complaints', 'service complaints', 'অভিযোগ'],
    },
    {
        id: 'education',
        path: '/education',
        aliases: ['education', 'school', 'sis', 'শিক্ষা', 'স্কুল'],
    },
    {
        id: 'education-students',
        path: '/education/students',
        aliases: ['students', 'education students', 'শিক্ষার্থী', 'ছাত্র'],
    },
    {
        id: 'education-my-classes',
        path: '/education/my-classes',
        aliases: ['my classes', 'my-classes', 'teacher desk', 'আমার ক্লাস'],
    },
    {
        id: 'education-fees',
        path: '/education/fees',
        aliases: ['fees', 'tuition', 'school fees', 'ফি', 'বেতন ফি'],
    },
    {
        id: 'education-schedule',
        path: '/education/schedule',
        aliases: ['schedule', 'timetable', 'routine', 'রুটিন', 'ক্লাস রুটিন'],
    },
];
