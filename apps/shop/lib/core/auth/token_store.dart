import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// The few strings the app keeps between launches. An interface so tests can
/// swap the platform keychain for a map.
abstract class KeyValueStore {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
  Future<void> delete(String key);
}

class SecureKeyValueStore implements KeyValueStore {
  SecureKeyValueStore([FlutterSecureStorage? storage])
    : _storage = storage ?? const FlutterSecureStorage();

  final FlutterSecureStorage _storage;

  @override
  Future<String?> read(String key) => _storage.read(key: key);

  @override
  Future<void> write(String key, String value) =>
      _storage.write(key: key, value: value);

  @override
  Future<void> delete(String key) => _storage.delete(key: key);
}

class InMemoryKeyValueStore implements KeyValueStore {
  final Map<String, String> values = {};

  @override
  Future<String?> read(String key) async => values[key];

  @override
  Future<void> write(String key, String value) async => values[key] = value;

  @override
  Future<void> delete(String key) async => values.remove(key);
}

/// Shopper session plus the storefront binding for the shop last entered.
///
/// Keys are the ones the plan pins; do not rename them.
class TokenStore {
  TokenStore(this._storage);

  static const shopperAccessKey = 'shopper_access';
  static const storefrontAccessKey = 'storefront_access';
  static const storefrontSlugKey = 'storefront_slug';

  final KeyValueStore _storage;

  String? _shopperAccess;
  String? _storefrontAccess;
  String? _storefrontSlug;

  String? get shopperAccess => _shopperAccess;
  String? get storefrontAccess => _storefrontAccess;
  String? get storefrontSlug => _storefrontSlug;

  Future<void> load() async {
    _shopperAccess = await _storage.read(shopperAccessKey);
    _storefrontAccess = await _storage.read(storefrontAccessKey);
    _storefrontSlug = await _storage.read(storefrontSlugKey);
  }

  Future<void> saveShopperAccess(String token) async {
    _shopperAccess = token;
    await _storage.write(shopperAccessKey, token);
  }

  Future<void> saveStorefront({
    required String access,
    required String slug,
  }) async {
    _storefrontAccess = access;
    _storefrontSlug = slug;
    await _storage.write(storefrontAccessKey, access);
    await _storage.write(storefrontSlugKey, slug);
  }

  Future<void> clearStorefront() async {
    _storefrontAccess = null;
    _storefrontSlug = null;
    await _storage.delete(storefrontAccessKey);
    await _storage.delete(storefrontSlugKey);
  }

  Future<void> clearAll() async {
    _shopperAccess = null;
    _storefrontAccess = null;
    _storefrontSlug = null;
    await _storage.delete(shopperAccessKey);
    await _storage.delete(storefrontAccessKey);
    await _storage.delete(storefrontSlugKey);
  }
}
