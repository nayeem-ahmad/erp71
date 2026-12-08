import 'package:erp71_shop/app/app.dart';
import 'package:erp71_shop/config/app_config.dart';
import 'package:erp71_shop/core/auth/token_store.dart';
import 'package:erp71_shop/core/providers.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fake_backend.dart';

/// The whole app against [backend], on a 360 × 780 phone — the narrowest
/// width the UI rules require to work without horizontal scrolling — unless
/// [size] says otherwise. A layout that overflows fails the test.
Future<void> pumpApp(
  WidgetTester tester, {
  required FakeBackend backend,
  FakeGoogleAuth? google,
  FakePhoneAuth? phone,
  InMemoryKeyValueStore? storage,
  Size size = const Size(360, 780),
  String location = '/splash',
}) async {
  tester.view.physicalSize = size * 3;
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  SharedPreferences.setMockInitialValues({});

  await tester.pumpWidget(
    ProviderScope(
      retry: (_, _) => null,
      overrides: [
        appConfigProvider.overrideWithValue(
          const AppConfig(apiBaseUrl: apiBase),
        ),
        keyValueStoreProvider.overrideWithValue(
          storage ?? InMemoryKeyValueStore(),
        ),
        httpClientProvider.overrideWithValue(backend.client),
        googleAuthProvider.overrideWithValue(google ?? FakeGoogleAuth()),
        phoneAuthProvider.overrideWithValue(phone ?? FakePhoneAuth()),
        initialLocationProvider.overrideWithValue(location),
      ],
      child: const ShopApp(),
    ),
  );
  await tester.pumpAndSettle();
}

/// A backend a shopper can sign in against, which tests then adjust.
FakeBackend shopBackend() {
  final backend = FakeBackend();
  backend
    ..on(
      'GET',
      '/auth/google/config',
      (_) => {'enabled': true, 'client_id': 'web-client'},
    )
    ..on(
      'GET',
      '/auth/firebase/config',
      (_) => {
        'enabled': true,
        'project_id': 'erp71-test',
        'api_key': 'test-key',
        'auth_domain': 'erp71-test.firebaseapp.com',
      },
    )
    ..on('POST', '/shopper/auth/google', (_) => shopperAuthResponse())
    ..on('POST', '/shopper/auth/mobile', (_) => shopperAuthResponse())
    ..on('POST', '/shopper/auth/2fa/verify', (_) => shopperAuthResponse())
    ..on('POST', '/shopper/auth/logout', (_) => null)
    ..on('GET', '/shopper/me', (request) {
      if (bearerToken(request) == null) {
        return apiError(401, 'Sign in to continue');
      }
      return shopperMeJson();
    })
    ..on('GET', '/shopper/me/shops', (_) => [])
    ..on('GET', '/shopper/directory', (_) => [])
    ..on('GET', '/storefront/:slug', (request) {
      final slug = request.url.pathSegments.isEmpty
          ? ''
          : request.url.pathSegments.last;
      return {
        'tenant': {
          'name': slug,
          'storefront_banner': null,
          'storefront_hero_image': null,
          'storefront_hero_headline': null,
          'storefront_logo': null,
          'storefront_logo_show_name': true,
          'brand_primary_color': '#2563EB',
        },
        'categories': <Object?>[],
        'trending_products': <Object?>[],
        'all_products': <Object?>[],
        'menu_links': <Object?>[],
        'payment_methods': [
          {'code': 'CASH_ON_DELIVERY', 'name': 'Cash on delivery'},
        ],
      };
    });
  return backend;
}

/// From the sign-in screen, through Google, onto Home.
Future<void> signInWithGoogle(WidgetTester tester) async {
  await tester.tap(find.text('Continue with Google'));
  await tester.pumpAndSettle();
}
