import { Module, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { CorrelationMiddleware } from './common/correlation.middleware';
import { TransformInterceptor } from './common/transform.interceptor';
import { ServerTimingInterceptor } from './common/server-timing.interceptor';
import { CommonModule } from './common/common.module';
import { accountThrottler } from './common/account-throttle.util';
import { defaultThrottler, ipThrottler } from './common/default-throttle.util';
import { ApiThrottlerGuard } from './common/api-throttler.guard';
import { CacheModule } from './cache/cache.module';
import { ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { SentryModule } from '@sentry/nestjs/setup';
import { DatabaseModule } from './database/database.module';
import { EmailModule } from './email/email.module';
import { AuditModule } from './audit/audit.module';
import { RecordHistoryModule } from './record-history/record-history.module';
import { AuditInterceptor } from './audit/audit.interceptor';
import { HealthModule } from './health/health.module';
import { SystemHealthModule } from './system-health/system-health.module';
import { JobsModule } from './system-health/jobs/jobs.module';
import { MetricsModule } from './system-health/metrics/metrics.module';
import { PageTimingsModule } from './system-health/page-timings/page-timings.module';
import { CircuitBreakerModule } from './system-health/resilience/circuit-breaker.module';
import { AuthModule } from './auth/auth.module';
import { BillingSuspensionGuard } from './auth/billing-suspension.guard';
import { PasswordResetModule } from './password-reset/password-reset.module';
import { InvitationsModule } from './invitations/invitations.module';
import { TeamModule } from './team/team.module';
import { StoresModule } from './stores/stores.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ProductsModule } from './products/products.module';
import { ProductCostsModule } from './product-costs/product-costs.module';
import { AssetsModule } from './assets/assets.module';
import { SalesModule } from './sales/sales.module';
import { PaymentMethodsModule } from './payment-methods/payment-methods.module';
import { SalesSettingsModule } from './sales-settings/sales-settings.module';
import { PreferencesModule } from './preferences/preferences.module';
import { DocumentNumberingModule } from './document-numbering/document-numbering.module';
import { PrintTemplatesModule } from './print-templates/print-templates.module';
import { CustomersModule } from './customers/customers.module';
import { CustomerGroupsModule } from './customer-groups/customer-groups.module';
import { PriceListsModule } from './price-lists/price-lists.module';
import { TerritoriesModule } from './territories/territories.module';
import { SalesReturnsModule } from './sales-returns/sales-returns.module';
import { SalesExchangesModule } from './sales-exchanges/sales-exchanges.module';
import { SalesOrdersModule } from './sales-orders/sales-orders.module';
import { SalesQuotationsModule } from './sales-quotations/sales-quotations.module';
import { CashierSessionsModule } from './cashier-sessions/cashier-sessions.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { PurchasesModule } from './purchases/purchases.module';
import { PurchaseReturnsModule } from './purchase-returns/purchase-returns.module';
import { PurchaseOrdersModule } from './purchase-orders/purchase-orders.module';
import { PurchaseQuotationsModule } from './purchase-quotations/purchase-quotations.module';
import { AccountingModule } from './accounting/accounting.module';
import { ProductGroupsModule } from './product-groups/product-groups.module';
import { ProductFamiliesModule } from './product-families/product-families.module';
import { ProductSubgroupsModule } from './product-subgroups/product-subgroups.module';
import { InventoryModule } from './inventory/inventory.module';
import { WarehouseTransfersModule } from './warehouse-transfers/warehouse-transfers.module';
import { InventoryShrinkageModule } from './inventory-shrinkage/inventory-shrinkage.module';
import { StockTakesModule } from './stock-takes/stock-takes.module';
import { ProductDemandsModule } from './product-demands/product-demands.module';
import { InventoryReportsModule } from './inventory-reports/inventory-reports.module';
import { SalesReportsModule } from './sales-reports/sales-reports.module';
import { DailyReportModule } from './daily-report/daily-report.module';
import { MushakModule } from './mushak/mushak.module';
import { PurchaseReportsModule } from './purchase-reports/purchase-reports.module';
import { BillingModule } from './billing/billing.module';
import { ActivationModule } from './activation/activation.module';
import { AdminTenantsModule } from './admin-tenants/admin-tenants.module';
import { TenantBackupModule } from './tenant-backup/tenant-backup.module';
import { ExternalSyncModule } from './external-sync/external-sync.module';
import { WarrantyClaimsModule } from './warranty-claims/warranty-claims.module';
import { AccountModule } from './account/account.module';
import { FeedbackModule } from './feedback/feedback.module';
import { FeedbackAutomationModule } from './feedback-automation/feedback-automation.module';
import { ContactModule } from './contact/contact.module';
import { ApiKeysModule } from './api-keys/api-keys.module';
import { StorefrontModule } from './storefront/storefront.module';
import { ShopperModule } from './shopper/shopper.module';
import { StorefrontPaymentsModule } from './storefront-payments/storefront-payments.module';
import { StorefrontPagesModule } from './storefront-pages/storefront-pages.module';
import { StorefrontEnquiriesModule } from './storefront-enquiries/storefront-enquiries.module';
import { TenantsModule } from './tenants/tenants.module';
import { DeliveryModule } from './delivery/delivery.module';
import { ManufacturingModule } from './manufacturing/manufacturing.module';
import { ServiceModule } from './service/service.module';
import { EducationModule } from './education/education.module';
import { ImportsModule } from './imports/imports.module';
import { AddonModulesModule } from './addon-modules/addon-modules.module';
import { LoyaltyModule } from './loyalty/loyalty.module';
import { PlatformSettingsModule } from './platform-settings/platform-settings.module';
import { PlatformWorkspaceModule } from './platform-workspace/platform-workspace.module';
import { PlatformAccountingModule } from './platform-accounting/platform-accounting.module';
import { NavigationModule } from './navigation/navigation.module';
import { SubscriptionPlansModule } from './subscription-plans/subscription-plans.module';
import { SmsModule } from './sms/sms.module';
import { CreditTopupsModule } from './credit-topups/credit-topups.module';
import { WhatsAppModule } from './whatsapp/whatsapp.module';
import { TenantMessagingModule } from './tenant-messaging/tenant-messaging.module';
import { DiscountCodesModule } from './discount-codes/discount-codes.module';
import { EmployeesModule } from './employees/employees.module';
import { SkillsModule } from './skills/skills.module';
import { CountersModule } from './counters/counters.module';
import { AttendanceModule } from './attendance/attendance.module';
import { EmployeePortalModule } from './employee-portal/employee-portal.module';
import { WorkSchedulesModule } from './work-schedules/work-schedules.module';
import { PayrollModule } from './payroll/payroll.module';
import { ExpenseClaimsModule } from './expense-claims/expense-claims.module';
import { EmployeeRecordsModule } from './employee-records/employee-records.module';
import { EmployeeLifecycleModule } from './employee-lifecycle/employee-lifecycle.module';
import { RecruitmentModule } from './recruitment/recruitment.module';
import { CareersModule } from './careers/careers.module';
import { BrandsModule } from './brands/brands.module';
import { CrmInteractionsModule } from './crm-interactions/crm-interactions.module';
import { CrmFollowUpsModule } from './crm-follow-ups/crm-follow-ups.module';
import { CrmActivitiesModule } from './crm-activities/crm-activities.module';
import { ProjectsModule } from './projects/projects.module';
import { ProjectBillingModule } from './projects/project-billing.module';
import { MeetingsModule } from './meetings/meetings.module';
import { NotesModule } from './notes/notes.module';
import { ChequesModule } from './cheques/cheques.module';
import { BusinessDocumentsModule } from './business-documents/business-documents.module';
import { ToolsModule } from './tools/tools.module';
import { CrmCampaignsModule } from './crm-campaigns/crm-campaigns.module';
import { CrmContactsModule } from './crm-contacts/crm-contacts.module';
import { CrmPhotosModule } from './crm-photos/crm-photos.module';
import { CrmDashboardModule } from './crm-dashboard/crm-dashboard.module';
import { CrmReportsModule } from './crm-reports/crm-reports.module';
import { InventoryDashboardModule } from './inventory-dashboard/inventory-dashboard.module';
import { PurchaseDashboardModule } from './purchase-dashboard/purchase-dashboard.module';
import { SalesDashboardModule } from './sales-dashboard/sales-dashboard.module';
import { MobileModule } from './mobile/mobile.module';
import { HomePulseModule } from './home-pulse/home-pulse.module';
import { PushModule } from './push/push.module';
import { ApprovalsModule } from './approvals/approvals.module';
import { ApprovalNotifyModule } from './approvals/approval-notify.module';
import { AlertsModule } from './alerts/alerts.module';
import { HrDashboardModule } from './hr-dashboard/hr-dashboard.module';
import { HrReportsModule } from './hr-reports/hr-reports.module';
import { AdminDashboardModule } from './admin-dashboard/admin-dashboard.module';
import { KpiModule } from './kpis/kpi.module';
import { NpsModule } from './nps/nps.module';
import { CrmLeadsModule } from './crm-leads/crm-leads.module';
import { CrmLeadGenerationModule } from './crm-lead-generation/crm-lead-generation.module';
import { CrmLeadConversationsModule } from './crm-lead-conversations/crm-lead-conversations.module';
import { CrmLeadTaxonomyModule } from './crm-lead-taxonomy/crm-lead-taxonomy.module';
import { CrmMessageTemplatesModule } from './crm-message-templates/crm-message-templates.module';
import { CustomFieldsModule } from './custom-fields/custom-fields.module';
import { ExpensesModule } from './expenses/expenses.module';
import { LoansModule } from './loans/loans.module';
import { InvestorsModule } from './investors/investors.module';
import { FundTransfersModule } from './fund-transfers/fund-transfers.module';
import { SalaryPaymentsModule } from './salary-payments/salary-payments.module';
import { AiModule } from './ai/ai.module';
import { ChatModule } from './chat/chat.module';
import { SupportModule } from './support/support.module';
import { ReferralsModule } from './referrals/referrals.module';
import { DemoDataModule } from './demo-data/demo-data.module';
import { ShortLinksModule } from './short-links/short-links.module';
import { BlogModule } from './blog/blog.module';
import { TenantBlogModule } from './tenant-blog/tenant-blog.module';
import { SocialMediaModule } from './social-media/social-media.module';
import { Meet71Module } from './meet71/meet71.module';

@Module({
    imports: [
        SentryModule.forRoot(),
        ThrottlerModule.forRoot([
            // Per signed-in user, per address without a valid token; and a
            // per-address ceiling over both. See the file for why.
            defaultThrottler(),
            // Inert except on the routes carrying @ThrottleAccount(). See the
            // file for why sign-in cannot be rate-limited by address alone.
            accountThrottler,
            ipThrottler(),
        ]),
        ScheduleModule.forRoot(),
        CommonModule,
        CacheModule,
        DatabaseModule,
        PlatformSettingsModule,
        PlatformWorkspaceModule,
        PlatformAccountingModule,
        NavigationModule,
        SubscriptionPlansModule,
        TenantMessagingModule,
        EmailModule,
        SmsModule,
        WhatsAppModule,
        AuditModule,
        RecordHistoryModule,
        HealthModule,
        JobsModule,
        CircuitBreakerModule,
        SystemHealthModule,
        MetricsModule,
        PageTimingsModule,
        AuthModule,
        PasswordResetModule,
        InvitationsModule,
        TeamModule,
        StoresModule,
        NotificationsModule,
        ProductsModule,
        ProductCostsModule,
        AssetsModule,
        SalesModule,
        PaymentMethodsModule,
        SalesSettingsModule,
        PreferencesModule,
        DocumentNumberingModule,
        PrintTemplatesModule,
        CustomersModule,
        CustomerGroupsModule,
        PriceListsModule,
        TerritoriesModule,
        SalesReturnsModule,
        SalesExchangesModule,
        SalesOrdersModule,
        SalesQuotationsModule,
        CashierSessionsModule,
        SuppliersModule,
        PurchasesModule,
        PurchaseReturnsModule,
        PurchaseOrdersModule,
        PurchaseQuotationsModule,
        AccountingModule,
        ProductGroupsModule,
        ProductFamiliesModule,
        ProductSubgroupsModule,
        InventoryModule,
        WarehouseTransfersModule,
        InventoryShrinkageModule,
        StockTakesModule,
        ProductDemandsModule,
        InventoryReportsModule,
        SalesReportsModule,
        DailyReportModule,
        MushakModule,
        PurchaseReportsModule,
        BillingModule,
        ActivationModule,
        CreditTopupsModule,
        AdminTenantsModule,
        TenantBackupModule,
        ExternalSyncModule,
        WarrantyClaimsModule,
        AccountModule,
        FeedbackModule,
        FeedbackAutomationModule,
        ContactModule,
        ApiKeysModule,
        StorefrontModule,
        ShopperModule,
        StorefrontPaymentsModule,
        StorefrontPagesModule,
        StorefrontEnquiriesModule,
        TenantsModule,
        DeliveryModule,
        ManufacturingModule,
        ServiceModule,
        EducationModule,
        ImportsModule,
        AddonModulesModule,
        LoyaltyModule,
        DiscountCodesModule,
        EmployeesModule,
        SkillsModule,
        CountersModule,
        AttendanceModule,
        EmployeePortalModule,
        WorkSchedulesModule,
        PayrollModule,
        ExpenseClaimsModule,
        EmployeeRecordsModule,
        EmployeeLifecycleModule,
        RecruitmentModule,
        CareersModule,
        BrandsModule,
        CrmInteractionsModule,
        CrmFollowUpsModule,
        CrmActivitiesModule,
        ProjectsModule,
        ProjectBillingModule,
        MeetingsModule,
        NotesModule,
        ChequesModule,
        BusinessDocumentsModule,
        ToolsModule,
        CrmCampaignsModule,
        CrmContactsModule,
        CrmPhotosModule,
        CrmDashboardModule,
        CrmReportsModule,
        InventoryDashboardModule,
        PurchaseDashboardModule,
        SalesDashboardModule,
        MobileModule,
        HomePulseModule,
        PushModule,
        ApprovalsModule,
        ApprovalNotifyModule,
        AlertsModule,
        HrDashboardModule,
        HrReportsModule,
        AdminDashboardModule,
        KpiModule,
        NpsModule,
        CrmLeadsModule,
        CrmLeadGenerationModule,
        CrmLeadConversationsModule,
        CrmLeadTaxonomyModule,
        CrmMessageTemplatesModule,
        CustomFieldsModule,
        ExpensesModule,
        LoansModule,
        InvestorsModule,
        FundTransfersModule,
        SalaryPaymentsModule,
        AiModule,
        ChatModule,
        SupportModule,
        ReferralsModule,
        DemoDataModule,
        ShortLinksModule,
        BlogModule,
        TenantBlogModule,
        SocialMediaModule,
        Meet71Module,
    ],
    controllers: [],
    providers: [
        { provide: APP_GUARD, useClass: ApiThrottlerGuard },
        // Freezes writes in a workspace suspended for non-payment. Global so a
        // module added later is covered without wiring — the guarantee is that
        // *nothing* can be entered, which a per-controller opt-in would leak.
        { provide: APP_GUARD, useClass: BillingSuspensionGuard },
        // Ends the `auth` phase of `Server-Timing`: interceptors run once every guard has passed.
        { provide: APP_INTERCEPTOR, useClass: ServerTimingInterceptor },
        { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
        // Must stay after TransformInterceptor: it needs to sit inside the
        // response envelope so it can read the raw controller result.
        { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    ],
})
export class AppModule implements NestModule {
    configure(consumer: MiddlewareConsumer): void {
        consumer.apply(CorrelationMiddleware).forRoutes('*');
    }
}

