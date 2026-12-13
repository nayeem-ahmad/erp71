import 'auth/models.dart';
import '../features/crm/access.dart' show canUseCrm;

/// The store permissions behind each area of the app, mirroring the sets in
/// apps/backend/src/auth/permission-sets.ts. The server enforces them; these
/// only decide what the app offers, so a member is never shown a tab every
/// request from which would be refused.
abstract final class AreaPermissions {
  /// `SALES_READ`: the business pulse, guarded as Sales › Overview.
  static const sales = {
    'CREATE_SALE',
    'CREATE_SALES_ORDER',
    'CREATE_QUOTATION',
    'CREATE_RETURN',
    'VIEW_CUSTOMER_CREDIT',
    'MANAGE_CUSTOMER_CREDIT',
    'WRITE_OFF_CUSTOMER_DEBT',
    'VIEW_FINANCIAL_REPORTS',
    'VIEW_CONSOLIDATED_REPORTS',
    'EDIT_PRODUCT_PRICES',
  };

  /// `POS_STAFF`: the till monitor, guarded as the cashier-session reads.
  static const tills = {'CREATE_SALE', 'MANAGE_COUNTERS'};

  /// Any of the permissions behind the approvals inbox (the server narrows
  /// it to the kinds each one decides).
  static const approvals = {
    'MANAGE_HR',
    'APPROVE_PRODUCT_DEMAND',
    'APPROVE_GOODS_TRANSFER',
    'APPROVE_VOUCHER',
  };

  /// Reading every branch at once (`storeId=all`).
  static const consolidated = 'VIEW_CONSOLIDATED_REPORTS';

  /// Service Operations jobs: assigned work, photos, bag spares.
  static const service = {'SERVICE_TECH', 'VIEW_SERVICE'};
}

/// What the signed-in member can open on the phone in one workspace.
class MobileAccess {
  const MobileAccess({
    required this.home,
    required this.cashiers,
    required this.crm,
    this.approvals = false,
    this.ask = false,
    this.jobs = false,
  });

  factory MobileAccess.of(Workspace workspace) {
    bool any(Set<String> permissions) =>
        workspace.isOwner || permissions.any(workspace.permissions.contains);
    return MobileAccess(
      // The pulse sits behind SubscriptionAccessGuard like every paid module.
      home: workspace.subscriptionActive && any(AreaPermissions.sales),
      cashiers: any(AreaPermissions.tills),
      crm: canUseCrm(workspace),
      approvals: any(AreaPermissions.approvals),
      // The assistant's endpoints check the plan and the platform switch; this
      // only keeps the button off for a workspace whose plan has no AI.
      ask:
          workspace.subscriptionActive && workspace.hasPlanFeature('premiumAi'),
      jobs:
          workspace.subscriptionActive &&
          workspace.hasPlanFeature('premiumService') &&
          any(AreaPermissions.service),
    );
  }

  /// The business pulse on the home tab.
  final bool home;

  /// Open tills and today's closed shifts.
  final bool cashiers;

  /// Leads, activities and contacts.
  final bool crm;

  /// Entries waiting for this member's decision.
  final bool approvals;

  /// Asking the assistant about the business.
  final bool ask;

  /// Assigned service jobs for a technician (or anyone who can view them).
  final bool jobs;

  bool get any => home || cashiers || crm || approvals || jobs;

  /// Someone who runs the shop, not only its sales pipeline. They get the
  /// business tabs, with the CRM folded into one; a CRM-only member keeps the
  /// CRM's own four tabs.
  bool get business => home || cashiers || approvals;

  /// Where signing in, or a link to somewhere this member cannot go, lands.
  String get startLocation => home
      ? '/home'
      : approvals
      ? '/approvals'
      : cashiers
      ? '/cashiers'
      : jobs
      ? '/jobs'
      : '/crm';

  /// Whether [location] is an area this member may open. Anything outside the
  /// three areas (account, workspace picker) is always allowed.
  bool allows(String location) {
    bool under(String root) =>
        location == root || location.startsWith('$root/');
    if (under('/more')) return business;
    if (under('/ask')) return ask;
    if (under('/home')) return home;
    if (under('/approvals')) return approvals;
    if (under('/cashiers')) return cashiers;
    if (under('/jobs')) return jobs;
    if (under('/crm') ||
        under('/leads') ||
        under('/activities') ||
        under('/contacts')) {
      return crm;
    }
    return true;
  }
}
