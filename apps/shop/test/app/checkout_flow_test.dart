import 'package:erp71_shop/core/auth/token_store.dart';
import 'package:erp71_shop/features/shop/shop_widgets.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/app_harness.dart';
import '../support/fake_backend.dart';

const _storefrontToken = 'storefront-kh';
const _orderId = 'clx1abc2def3ghi4jk5lmno6p';

void main() {
  testWidgets(
    'COD checkout posts storefront orders with the storefront token and shows the ref',
    (tester) async {
      final storage = InMemoryKeyValueStore();
      final backend = shopBackend()
        ..on('GET', '/shopper/me/shops', (_) => [])
        ..on('GET', '/shopper/directory', (_) => [])
        ..on('POST', '/shopper/shops/:slug/enter', (_) => khEnterJson())
        ..on('GET', '/storefront/:slug', (request) {
          expect(
            bearerToken(request),
            _storefrontToken,
            reason: 'catalog GET sends the storefront Bearer',
          );
          return khCatalogJson();
        })
        ..on('GET', '/storefront/:slug/customer/me', (_) => khCustomerMeJson())
        ..on(
          'POST',
          '/storefront/:slug/orders',
          (_) => {'id': _orderId, 'status': 'PENDING', 'totalAmount': 450},
        );

      await pumpApp(tester, backend: backend, storage: storage);
      await signInWithGoogle(tester);
      await _enterKh(tester);

      expect(find.text('Knee Brace'), findsOneWidget);
      await tester.tap(find.byTooltip('Add to cart'));
      await tester.pumpAndSettle();

      await tester.tap(find.byTooltip('Cart'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Checkout'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Place order'));
      await tester.tap(find.text('Place order'));
      await tester.pumpAndSettle();

      final orders = backend.sent('POST', '/storefront/kh/orders');
      expect(orders, isNotEmpty);
      expect(orders.last.headers['Authorization'], 'Bearer $_storefrontToken');
      expect(
        orders.last.headers['Authorization'],
        isNot('Bearer shopper-access-1'),
      );
      expect(
        backend.lastBody('POST', '/storefront/kh/orders')['paymentMethod'],
        'CASH_ON_DELIVERY',
      );
      expect(backend.lastBody('POST', '/storefront/kh/orders')['items'], [
        {'productId': 'prod-knee', 'quantity': 1},
      ]);
      expect(
        backend
            .lastBody('POST', '/storefront/kh/orders')
            .containsKey('pointsToRedeem'),
        isFalse,
      );
      expect(find.text('K5LMNO6P'), findsOneWidget);
    },
  );

  testWidgets(
    'catalog shows a square product photo and posts the chosen quantity',
    (tester) async {
      final backend = shopBackend()
        ..on('GET', '/shopper/me/shops', (_) => [])
        ..on('GET', '/shopper/directory', (_) => [])
        ..on('POST', '/shopper/shops/:slug/enter', (_) => khEnterJson())
        ..on('GET', '/storefront/:slug', (_) => khCatalogJson())
        ..on('GET', '/storefront/:slug/customer/me', (_) => khCustomerMeJson())
        ..on(
          'POST',
          '/storefront/:slug/orders',
          (_) => {'id': _orderId, 'status': 'PENDING', 'totalAmount': 900},
        );

      await pumpApp(tester, backend: backend);
      await signInWithGoogle(tester);
      await _enterKh(tester);

      expect(find.byType(ProductPhoto), findsOneWidget);
      expect(find.byIcon(Icons.image_outlined), findsOneWidget);

      await tester.tap(find.byTooltip('Add to cart'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Increase quantity'));
      await tester.pumpAndSettle();
      expect(find.text('2'), findsWidgets);

      await tester.tap(find.byTooltip('Cart'));
      await tester.pumpAndSettle();
      expect(find.byType(ProductPhoto), findsOneWidget);
      expect(find.text('2'), findsAtLeastNWidgets(1));
      expect(find.text('Total ৳ 900.00'), findsOneWidget);

      await tester.tap(find.text('Checkout'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Place order'));
      await tester.tap(find.text('Place order'));
      await tester.pumpAndSettle();

      expect(backend.lastBody('POST', '/storefront/kh/orders')['items'], [
        {'productId': 'prod-knee', 'quantity': 2},
      ]);
    },
  );

  testWidgets(
    'storefront 401 with live shopper session retries enter then the GET',
    (tester) async {
      var catalogGets = 0;
      final backend = shopBackend()
        ..on('GET', '/shopper/me/shops', (_) => [])
        ..on('GET', '/shopper/directory', (_) => [])
        ..on('POST', '/shopper/shops/:slug/enter', (_) => khEnterJson())
        ..on('GET', '/storefront/:slug', (request) {
          catalogGets++;
          if (catalogGets == 1) {
            return apiError(401, 'Sign in to this store to continue');
          }
          expect(bearerToken(request), _storefrontToken);
          return khCatalogJson();
        });

      await pumpApp(tester, backend: backend);
      await signInWithGoogle(tester);
      await _enterKh(tester);

      expect(find.text('Continue with Google'), findsNothing);
      expect(find.text('Knee Brace'), findsOneWidget);
      expect(backend.sent('POST', '/shopper/shops/kh/enter'), hasLength(2));
      expect(backend.sent('GET', '/storefront/kh'), hasLength(2));
      expect(catalogGets, 2);
    },
  );
}

Future<void> _enterKh(WidgetTester tester) async {
  await tester.enterText(find.byType(TextField), 'kh');
  await tester.testTextInput.receiveAction(TextInputAction.done);
  await tester.pumpAndSettle();
}
