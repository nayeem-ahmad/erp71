import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;

import '../config/app_config.dart';
import '../features/home/shopper_repository.dart';
import '../features/shop/shop_repository.dart';
import 'api/api_client.dart';
import 'api/storefront_session.dart';
import 'auth/auth_repository.dart';
import 'auth/google_auth.dart';
import 'auth/phone_auth.dart';
import 'auth/token_store.dart';

final appConfigProvider = Provider<AppConfig>(
  (ref) => AppConfig.fromEnvironment(),
);

final keyValueStoreProvider = Provider<KeyValueStore>(
  (ref) => SecureKeyValueStore(),
);

final httpClientProvider = Provider<http.Client>((ref) {
  final client = http.Client();
  ref.onDispose(client.close);
  return client;
});

final tokenStoreProvider = Provider<TokenStore>(
  (ref) => TokenStore(ref.watch(keyValueStoreProvider)),
);

final apiClientProvider = Provider<ApiClient>(
  (ref) => ApiClient(
    baseUrl: ref.watch(appConfigProvider).apiBaseUrl,
    tokens: ref.watch(tokenStoreProvider),
    httpClient: ref.watch(httpClientProvider),
  ),
);

final authRepositoryProvider = Provider<AuthRepository>(
  (ref) => AuthRepository(ref.watch(apiClientProvider)),
);

final shopperRepositoryProvider = Provider<ShopperRepository>(
  (ref) => ShopperRepository(
    ref.watch(apiClientProvider),
    ref.watch(tokenStoreProvider),
  ),
);

final storefrontSessionProvider = Provider<StorefrontSession>(
  (ref) => StorefrontSession(
    ref.watch(apiClientProvider),
    ref.watch(tokenStoreProvider),
    ref.watch(shopperRepositoryProvider),
  ),
);

final shopRepositoryProvider = Provider<ShopRepository>(
  (ref) => ShopRepository(ref.watch(storefrontSessionProvider)),
);

final googleAuthProvider = Provider<GoogleAuth>((ref) => PluginGoogleAuth());

final phoneAuthProvider = Provider<PhoneAuth>((ref) => PluginPhoneAuth());

final initialLocationProvider = Provider<String>((ref) => '/splash');
