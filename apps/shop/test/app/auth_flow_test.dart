import 'package:erp71_shop/core/auth/token_store.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/app_harness.dart';
import '../support/fake_backend.dart';

void main() {
  testWidgets('signed out cannot open /home or /shop/kh', (tester) async {
    await pumpApp(tester, backend: shopBackend(), location: '/home');

    expect(find.text('Sign in'), findsOneWidget);
    expect(find.text('Continue with Google'), findsOneWidget);
    expect(find.text('My shops'), findsNothing);

    await pumpApp(tester, backend: shopBackend(), location: '/shop/kh');

    expect(find.text('Sign in'), findsOneWidget);
    expect(find.text('Continue with Google'), findsOneWidget);
    expect(find.text('My shops'), findsNothing);
  });

  testWidgets('fake Google sign-in lands on Home', (tester) async {
    final backend = shopBackend();
    await pumpApp(tester, backend: backend);

    expect(find.text('Continue with Google'), findsOneWidget);
    expect(find.textContaining('By continuing you agree to'), findsOneWidget);

    await signInWithGoogle(tester);

    expect(find.text('My shops'), findsOneWidget);
    expect(backend.lastBody('POST', '/shopper/auth/google'), {
      'credential': 'google-id-token',
    });
  });

  testWidgets('sign-in scrolls when the keyboard covers the footer', (
    tester,
  ) async {
    await pumpApp(tester, backend: shopBackend());

    tester.view.viewInsets = const FakeViewPadding(bottom: 400);
    await tester.pump();

    await tester.ensureVisible(
      find.textContaining('By continuing you agree to'),
    );
    expect(find.text('Continue with Google'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('stored shopper session restores onto Home', (tester) async {
    final storage = InMemoryKeyValueStore();
    await TokenStore(storage).saveShopperAccess('shopper-access-1');
    final backend = shopBackend();

    await pumpApp(tester, backend: backend, storage: storage);

    expect(find.text('My shops'), findsOneWidget);
    expect(
      backend.sent('GET', '/shopper/me').single.headers['Authorization'],
      'Bearer shopper-access-1',
    );
  });

  testWidgets(
    'stored shopper session that the server refuses lands on Sign in',
    (tester) async {
      final storage = InMemoryKeyValueStore();
      await TokenStore(storage).saveShopperAccess('dead-token');
      final backend = shopBackend()
        ..on('GET', '/shopper/me', (request) {
          expect(request.headers['Authorization'], 'Bearer dead-token');
          return apiError(401, 'Sign in to continue');
        });

      await pumpApp(tester, backend: backend, storage: storage);

      expect(find.text('Continue with Google'), findsOneWidget);
      expect(find.text('My shops'), findsNothing);
      expect(await storage.read(TokenStore.shopperAccessKey), isNull);
    },
  );
}
