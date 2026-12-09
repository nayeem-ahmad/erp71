import '../auth/token_store.dart';
import '../../features/home/shopper_repository.dart';
import 'api_client.dart';
import 'api_exception.dart';

/// Storefront HTTP using the storefront Bearer.
///
/// A storefront 401 does not sign the shopper out. If a shopper token is
/// still live, enter is called once and the request is retried. A shopper
/// 401 on that enter ends the session the usual way.
class StorefrontSession {
  StorefrontSession(this._api, this._tokens, this._shopper);

  final ApiClient _api;
  final TokenStore _tokens;
  final ShopperRepository _shopper;

  Future<dynamic> get(String path, {Map<String, Object?>? query}) => _send(
    path,
    (bearer) => _api.get(
      path,
      query: query,
      bearer: bearer,
      expireOnUnauthorized: false,
    ),
  );

  Future<dynamic> post(String path, {Object? body}) => _send(
    path,
    (bearer) => _api.post(
      path,
      body: body,
      bearer: bearer,
      expireOnUnauthorized: false,
    ),
  );

  Future<dynamic> patch(String path, {Object? body}) => _send(
    path,
    (bearer) => _api.patch(
      path,
      body: body,
      bearer: bearer,
      expireOnUnauthorized: false,
    ),
  );

  Future<dynamic> _send(
    String path,
    Future<dynamic> Function(String bearer) run,
  ) async {
    var bearer = _tokens.storefrontAccess;
    if (bearer == null) {
      await _reenter(path);
      bearer = _tokens.storefrontAccess;
      if (bearer == null) throw ApiException.sessionEnded();
    }
    try {
      return await run(bearer);
    } on ApiException catch (e) {
      if (!e.isUnauthorized) rethrow;
      await _reenter(path);
      final retry = _tokens.storefrontAccess;
      if (retry == null) rethrow;
      return await run(retry);
    }
  }

  Future<void> _reenter(String path) async {
    final slug = _slugOf(path) ?? _tokens.storefrontSlug;
    if (slug == null || slug.isEmpty) {
      throw ApiException.sessionEnded();
    }
    await _shopper.enter(slug);
  }

  String? _slugOf(String path) {
    final parts = path.split('/');
    final i = parts.indexOf('storefront');
    if (i >= 0 && i + 1 < parts.length && parts[i + 1].isNotEmpty) {
      return parts[i + 1];
    }
    return null;
  }
}
