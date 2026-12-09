import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/auth/auth_controller.dart';
import '../core/providers.dart';
import '../features/auth/sign_in_screen.dart';
import '../features/auth/splash_screen.dart';
import '../features/auth/two_factor_screen.dart';
import '../features/home/home_screen.dart';
import '../features/shop/account_screen.dart';
import '../features/shop/cart_screen.dart';
import '../features/shop/catalog_screen.dart';
import '../features/shop/checkout_screen.dart';
import '../features/shop/product_screen.dart';

const _entryLocations = {'/splash', '/sign-in', '/two-factor'};

/// Where [auth] says the user must be, or null to let them go to [location].
///
/// Signed-out may only be `/sign-in` (and `/two-factor` while that challenge
/// is active). Everything else redirects to `/sign-in`.
String? redirectFor(AuthState auth, String location) {
  String? only(String page) => location == page ? null : page;

  switch (auth) {
    case AuthRestoring():
    case AuthRestoreFailed():
      return only('/splash');
    case AuthSignedOut():
      return only('/sign-in');
    case AuthNeedsTwoFactor():
      return only('/two-factor');
    case AuthSignedIn():
      if (_entryLocations.contains(location)) return '/home';
      return null;
  }
}

final routerProvider = Provider<GoRouter>((ref) {
  final rootNavigatorKey = GlobalKey<NavigatorState>();
  final refresh = ValueNotifier<int>(0);
  ref.listen(authControllerProvider, (_, _) => refresh.value++);

  final router = GoRouter(
    navigatorKey: rootNavigatorKey,
    initialLocation: ref.watch(initialLocationProvider),
    refreshListenable: refresh,
    redirect: (context, state) =>
        redirectFor(ref.read(authControllerProvider), state.matchedLocation),
    routes: [
      GoRoute(path: '/splash', builder: (_, _) => const SplashScreen()),
      GoRoute(path: '/sign-in', builder: (_, _) => const SignInScreen()),
      GoRoute(path: '/two-factor', builder: (_, _) => const TwoFactorScreen()),
      GoRoute(path: '/home', builder: (_, _) => const HomeScreen()),
      GoRoute(
        path: '/shop/:slug',
        builder: (_, state) =>
            CatalogScreen(slug: state.pathParameters['slug'] ?? ''),
        routes: [
          GoRoute(
            path: 'p/:id',
            builder: (_, state) => ProductScreen(
              slug: state.pathParameters['slug'] ?? '',
              productId: state.pathParameters['id'] ?? '',
            ),
          ),
        ],
      ),
      GoRoute(path: '/cart', builder: (_, _) => const CartScreen()),
      GoRoute(path: '/checkout', builder: (_, _) => const CheckoutScreen()),
      GoRoute(path: '/account', builder: (_, _) => const AccountScreen()),
    ],
  );
  ref.onDispose(() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      router.dispose();
      refresh.dispose();
    });
  });
  return router;
});
