import 'package:flutter_test/flutter_test.dart';

import '../support/app_harness.dart';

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
}
