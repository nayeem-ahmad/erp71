import { coreMessages } from './core';
import { salesMessages } from './sales';
import { purchasesMessages } from './purchases';
import { accountingMessages } from './accounting';
import { customersMessages } from './customers';
import { inventoryExtrasMessages } from './inventoryExtras';
import { crmHrMessages } from './crmHr';
import { adminMessages } from './admin';
import { storefrontMessages } from './storefront';
import { marketingMessages } from './marketing';
import { settingsExtrasMessages } from './settingsExtras';
import { reportsMessages } from './reports';
import { componentsMessages } from './components';
import { helpMessages } from './help';
import { projectsMessages } from './projects';
import { chatMessages } from './chat';
import { meetingsMessages } from './meetings';
import { serviceMessages } from './service';
import { educationMessages } from './education';
import { kpisMessages } from './kpis';
import { notesMessages } from './notes';
import { toolsMessages } from './tools';
import { productVariantsMessages } from './productVariants';
import { accountingVouchersUiMessages } from './accountingListUi/vouchers';
import { accountingMastersUiMessages } from './accountingListUi/masters';
import { accountingFinanceUiMessages } from './accountingListUi/finance';
import { accountingBooksUiMessages } from './accountingListUi/books';
import { accountingReportsUiMessages } from './accountingListUi/reports';

export const urMessages = {
    ...coreMessages,
    ...salesMessages,
    ...purchasesMessages,
    ...accountingMessages,
    ...customersMessages,
    ...inventoryExtrasMessages,
    ...crmHrMessages,
    ...accountingVouchersUiMessages,
    ...accountingMastersUiMessages,
    ...accountingFinanceUiMessages,
    ...accountingBooksUiMessages,
    ...accountingReportsUiMessages,
    admin: adminMessages,
    storefront: storefrontMessages,
    marketing: marketingMessages,
    settingsExtras: settingsExtrasMessages,
    reports: reportsMessages,
    components: componentsMessages,
    help: helpMessages,
    projects: projectsMessages,
    chat: chatMessages,
    meetings: meetingsMessages,
    service: serviceMessages,
    education: educationMessages,
    kpis: kpisMessages,
    notes: notesMessages,
    tools: toolsMessages,
    productVariants: productVariantsMessages,
} as const;