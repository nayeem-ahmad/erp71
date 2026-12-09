/// The short reference a shopper quotes and staff look up: the last eight
/// characters of the order's id, upper-cased.
///
/// Matches `storefrontOrderRef` in `packages/shared-types/storefront-orders.ts`.
String storefrontOrderRef(String orderId) => orderId.length <= 8
    ? orderId.toUpperCase()
    : orderId.substring(orderId.length - 8).toUpperCase();
