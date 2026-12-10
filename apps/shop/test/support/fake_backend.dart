import 'dart:async';
import 'dart:convert';

import 'package:erp71_shop/core/auth/google_auth.dart';
import 'package:erp71_shop/core/auth/phone_auth.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

const apiBase = 'https://api.test/api/v1';

typedef Handler = FutureOr<Object?> Function(http.Request request);

/// An in-memory ERP71 API. Success is `{data: …}`; errors are the global
/// exception filter's `{error: {code, message}}`.
class FakeBackend {
  final List<http.Request> requests = [];
  final Map<String, Handler> _routes = {};

  late final MockClient client = MockClient((request) async {
    requests.add(request);
    final path = request.url.path.replaceFirst('/api/v1', '');
    final handler = _match(request.method, path);
    if (handler == null) {
      return apiError(404, 'No fake route for ${request.method} $path');
    }
    final result = await handler(request);
    return result is http.Response ? result : jsonResponse(ok(result));
  });

  /// [path] may contain `:param` segments. A handler returning an
  /// [http.Response] is sent as-is; anything else is wrapped in `{data}`.
  void on(String method, String path, Handler handler) =>
      _routes['$method $path'] = handler;

  List<http.Request> sent(String method, String path) => [
    for (final r in requests)
      if (r.method == method && r.url.path == '/api/v1$path') r,
  ];

  Map<String, dynamic> lastBody(String method, String path) =>
      jsonDecode(sent(method, path).last.body) as Map<String, dynamic>;

  Handler? _match(String method, String path) {
    final exact = _routes['$method $path'];
    if (exact != null) return exact;
    final parts = path.split('/');
    for (final entry in _routes.entries) {
      final space = entry.key.indexOf(' ');
      if (entry.key.substring(0, space) != method) continue;
      final pattern = entry.key.substring(space + 1).split('/');
      if (pattern.length != parts.length) continue;
      var matches = true;
      for (var i = 0; i < parts.length; i++) {
        if (!pattern[i].startsWith(':') && pattern[i] != parts[i]) {
          matches = false;
          break;
        }
      }
      if (matches) return entry.value;
    }
    return null;
  }
}

String? bearerToken(http.Request request) {
  final raw = request.headers['authorization'];
  if (raw == null || !raw.startsWith('Bearer ')) return null;
  final token = raw.substring('Bearer '.length).trim();
  return token.isEmpty ? null : token;
}

Map<String, Object?> ok(Object? data) => {'data': data};

http.Response jsonResponse(Object? body, [int status = 200]) =>
    http.Response.bytes(
      utf8.encode(jsonEncode(body)),
      status,
      headers: {'content-type': 'application/json; charset=utf-8'},
    );

http.Response apiError(int status, String message, {String? code}) =>
    jsonResponse({
      'error': {'code': code ?? _statusName(status), 'message': message},
    }, status);

String _statusName(int status) => switch (status) {
  400 => 'BAD_REQUEST',
  401 => 'UNAUTHORIZED',
  403 => 'FORBIDDEN',
  404 => 'NOT_FOUND',
  429 => 'TOO_MANY_REQUESTS',
  _ => 'INTERNAL_SERVER_ERROR',
};

class FakeGoogleAuth implements GoogleAuth {
  FakeGoogleAuth({this.idToken = 'google-id-token'});

  String? idToken;
  Object? error;
  String? lastServerClientId;
  int signOuts = 0;
  Completer<void>? hold;

  @override
  Future<String?> obtainIdToken({required String serverClientId}) async {
    lastServerClientId = serverClientId;
    await hold?.future;
    if (error != null) throw error!;
    return idToken;
  }

  @override
  Future<void> signOut() async => signOuts++;
}

class FakePhoneAuth implements PhoneAuth {
  FakePhoneAuth({this.idToken = 'firebase-id-token'});

  String idToken;
  Object? error;
  String? lastE164;
  String? lastCode;
  Completer<void>? hold;

  @override
  Future<void> sendCode(String e164) async {
    lastE164 = e164;
    await hold?.future;
    if (error != null) throw error!;
  }

  @override
  Future<String> confirmCode(String smsCode) async {
    lastCode = smsCode;
    if (error != null) throw error!;
    return idToken;
  }
}

Map<String, Object?> shopperUserJson({
  String id = 'user-1',
  String email = 'karim@example.com',
  String name = 'Karim',
}) => {'id': id, 'email': email, 'name': name};

Map<String, Object?> shopperAuthResponse({
  String accessToken = 'shopper-access-1',
  Map<String, Object?>? user,
}) => {'access_token': accessToken, 'user': user ?? shopperUserJson()};

Map<String, Object?> shopperMeJson({Map<String, Object?>? user}) => {
  'user': user ?? shopperUserJson(),
};

Map<String, Object?> shopCardJson({
  String slug = 'kh',
  String name = 'KH Trading',
  String? storefrontLogo,
  String? storefrontHeroHeadline = 'Fresh finds',
  String? brandPrimaryColor = '#2563EB',
}) => {
  'slug': slug,
  'name': name,
  'storefront_logo': storefrontLogo,
  'storefront_hero_headline': storefrontHeroHeadline,
  'brand_primary_color': brandPrimaryColor,
};

Map<String, Object?> khEnterJson({String accessToken = 'storefront-kh'}) => {
  'access_token': accessToken,
  'customer': {
    'id': 'c1',
    'name': 'Karim',
    'email': 'karim@example.com',
    'phone': '01711111111',
  },
};

Map<String, Object?> khProductJson({
  String id = 'prod-knee',
  String name = 'Knee Brace',
  num sellingPrice = 450,
  int stock = 5,
  String? groupName = 'Orthopaedic',
  num? compareAtPrice,
  List<Map<String, Object?>>? variants,
  bool priceVaries = false,
}) => {
  'id': id,
  'name': name,
  'selling_price': sellingPrice,
  'compare_at_price': compareAtPrice,
  'image_url': null,
  'group_name': groupName,
  'stock_quantity': stock,
  'price_varies': priceVaries,
  'is_featured': false,
  'variants': ?variants,
};

Map<String, Object?> khCatalogJson({List<Map<String, Object?>>? products}) => {
  'tenant': {
    'name': 'KH Trading',
    'storefront_banner': null,
    'storefront_hero_image': null,
    'storefront_hero_headline': 'Fresh finds',
    'storefront_logo': null,
    'storefront_logo_show_name': true,
    'brand_primary_color': '#f6691e',
    'loyalty_enabled': false,
    'loyalty_earn_rate': null,
    'loyalty_redeem_rate': null,
    'loyalty_min_redeem': null,
  },
  'categories': <Object?>[],
  'trending_products': <Object?>[],
  'all_products': products ?? [khProductJson()],
  'menu_links': <Object?>[],
  'payment_methods': [
    {'code': 'CASH_ON_DELIVERY', 'name': 'Cash on delivery'},
  ],
};

Map<String, Object?> khCustomerMeJson() => {
  'id': 'c1',
  'name': 'Karim',
  'email': 'karim@example.com',
  'phone': '01711111111',
  'address': 'House 5, Road 2',
  'loyalty_points': 0,
  'total_spent': 0,
  'last_delivery': {'address': 'House 5, Road 2', 'area': 'Dhanmondi'},
};
