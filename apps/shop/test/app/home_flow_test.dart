import 'package:erp71_shop/core/auth/token_store.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../support/app_harness.dart';
import '../support/fake_backend.dart';

void main() {
  testWidgets('Home shows My shops, Enter code, Discover after sign-in', (
    tester,
  ) async {
    final backend = shopBackend()
      ..on('GET', '/shopper/me/shops', (_) => [shopCardJson()])
      ..on(
        'GET',
        '/shopper/directory',
        (_) => [shopCardJson(slug: 'listed', name: 'Listed Shop')],
      );
    await pumpApp(tester, backend: backend);
    await signInWithGoogle(tester);

    expect(find.text('My shops'), findsOneWidget);
    expect(find.text('Enter code'), findsOneWidget);
    expect(find.text('Discover'), findsOneWidget);
    expect(find.text('KH Trading'), findsOneWidget);
    expect(find.text('Listed Shop'), findsOneWidget);

    await tester.tap(find.byIcon(Icons.more_vert));
    await tester.pumpAndSettle();
    expect(find.text('Sign out'), findsOneWidget);
  });

  testWidgets('Discover empty state when directory is []', (tester) async {
    final backend = shopBackend()
      ..on('GET', '/shopper/me/shops', (_) => [])
      ..on('GET', '/shopper/directory', (_) => []);
    await pumpApp(tester, backend: backend);
    await signInWithGoogle(tester);

    expect(find.text('Discover'), findsOneWidget);
    expect(find.text('No shops to discover yet'), findsOneWidget);
    expect(find.byIcon(Icons.storefront_outlined), findsOneWidget);
  });

  testWidgets('entering kh and a pasted store URL opens /shop/kh', (
    tester,
  ) async {
    const storefrontToken = 'storefront-kh';
    final storage = InMemoryKeyValueStore();
    final backend = shopBackend()
      ..on('GET', '/shopper/me/shops', (_) => [])
      ..on('GET', '/shopper/directory', (_) => [])
      ..on(
        'POST',
        '/shopper/shops/:slug/enter',
        (_) => {
          'access_token': storefrontToken,
          'customer': {
            'id': 'c1',
            'name': 'Karim',
            'email': 'karim@example.com',
            'phone': null,
          },
        },
      );

    await pumpApp(tester, backend: backend, storage: storage);
    await signInWithGoogle(tester);

    await _submitShopCode(tester, 'KH');
    expect(find.text('kh'), findsOneWidget);
    expect(
      backend.sent('POST', '/shopper/shops/kh/enter').single.headers,
      containsPair('Authorization', 'Bearer shopper-access-1'),
    );
    expect(await storage.read(TokenStore.storefrontAccessKey), storefrontToken);
    expect(await storage.read(TokenStore.storefrontSlugKey), 'kh');

    GoRouter.of(tester.element(find.text('kh'))).go('/home');
    await tester.pumpAndSettle();

    await _submitShopCode(tester, 'https://app.erp71.com/store/kh');
    expect(find.text('kh'), findsOneWidget);
    expect(backend.sent('POST', '/shopper/shops/kh/enter'), hasLength(2));
  });

  testWidgets('enter 404 shows the API message', (tester) async {
    final backend = shopBackend()
      ..on('GET', '/shopper/me/shops', (_) => [])
      ..on('GET', '/shopper/directory', (_) => [])
      ..on(
        'POST',
        '/shopper/shops/:slug/enter',
        (_) => apiError(404, 'Storefront not found or not available'),
      );
    await pumpApp(tester, backend: backend);
    await signInWithGoogle(tester);

    await _submitShopCode(tester, 'gone');

    expect(find.text('Storefront not found or not available'), findsOneWidget);
    expect(find.text('My shops'), findsOneWidget);
    expect(find.text('Continue with Google'), findsNothing);
  });
}

Future<void> _submitShopCode(WidgetTester tester, String input) async {
  await tester.enterText(find.byType(TextField), input);
  await tester.testTextInput.receiveAction(TextInputAction.done);
  await tester.pumpAndSettle();
}
