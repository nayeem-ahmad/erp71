import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../auth/token_store.dart';
import 'api_exception.dart';

/// JSON over HTTP to the ERP71 API.
///
/// Authenticated requests send the shopper access token unless [bearer] is
/// passed. There is no `/auth/refresh`: a shopper JWT lasts 30 days, and a
/// shopper 401 ends the session. Storefront calls pass the storefront token
/// with [expireOnUnauthorized] false so a storefront 401 does not sign the
/// shopper out.
/// Every success is enveloped as `{"data": …}`; convenience methods return
/// what is inside it.
class ApiClient {
  ApiClient({
    required this.baseUrl,
    required this.tokens,
    http.Client? httpClient,
    this.timeout = const Duration(seconds: 30),
  }) : _http = httpClient ?? http.Client();

  final String baseUrl;
  final TokenStore tokens;
  final Duration timeout;
  final http.Client _http;

  /// Called when an authenticated request is refused with 401.
  void Function()? onSessionExpired;

  Future<dynamic> get(
    String path, {
    Map<String, Object?>? query,
    bool authenticated = true,
    String? bearer,
    bool expireOnUnauthorized = true,
  }) async => (await _send(
    'GET',
    path,
    query: query,
    authenticated: authenticated,
    bearer: bearer,
    expireOnUnauthorized: expireOnUnauthorized,
  ))?['data'];

  Future<dynamic> post(
    String path, {
    Object? body,
    bool authenticated = true,
    String? bearer,
    bool expireOnUnauthorized = true,
  }) async => (await _send(
    'POST',
    path,
    body: body,
    authenticated: authenticated,
    bearer: bearer,
    expireOnUnauthorized: expireOnUnauthorized,
  ))?['data'];

  Future<dynamic> patch(
    String path, {
    Object? body,
    bool authenticated = true,
    String? bearer,
    bool expireOnUnauthorized = true,
  }) async => (await _send(
    'PATCH',
    path,
    body: body,
    authenticated: authenticated,
    bearer: bearer,
    expireOnUnauthorized: expireOnUnauthorized,
  ))?['data'];

  Future<dynamic> put(String path, {Object? body}) async =>
      (await _send('PUT', path, body: body))?['data'];

  Future<dynamic> delete(String path) async =>
      (await _send('DELETE', path))?['data'];

  Uri uri(String path, [Map<String, Object?>? query]) {
    final params = <String, String>{};
    query?.forEach((key, value) {
      if (value == null) return;
      final text = '$value';
      if (text.isNotEmpty) params[key] = text;
    });
    final base = Uri.parse('$baseUrl$path');
    return params.isEmpty ? base : base.replace(queryParameters: params);
  }

  Future<Map<String, dynamic>?> _send(
    String method,
    String path, {
    Map<String, Object?>? query,
    Object? body,
    bool authenticated = true,
    String? bearer,
    bool expireOnUnauthorized = true,
  }) async {
    String? accessToken;
    if (bearer != null) {
      accessToken = bearer;
    } else if (authenticated) {
      accessToken = tokens.shopperAccess;
      if (accessToken == null) {
        _expire();
        throw ApiException.sessionEnded();
      }
    }

    final response = await _perform(method, path, query, body, accessToken);
    if (authenticated && expireOnUnauthorized && response.statusCode == 401) {
      _expire();
    }
    return _decode(response);
  }

  Future<http.Response> _perform(
    String method,
    String path,
    Map<String, Object?>? query,
    Object? body,
    String? accessToken,
  ) async {
    final request = http.Request(method, uri(path, query));
    request.headers['Accept'] = 'application/json';
    if (accessToken != null) {
      request.headers['Authorization'] = 'Bearer $accessToken';
    }
    if (body != null) {
      request.headers['Content-Type'] = 'application/json';
      request.body = jsonEncode(body);
    }

    try {
      final streamed = await _http.send(request).timeout(timeout);
      return await http.Response.fromStream(streamed).timeout(timeout);
    } on TimeoutException {
      throw ApiException.offline();
    } on http.ClientException {
      throw ApiException.offline();
    }
  }

  Map<String, dynamic>? _decode(http.Response response) {
    final status = response.statusCode;
    if (status < 200 || status >= 300) {
      throw ApiException.fromResponse(status, response.body);
    }
    if (response.bodyBytes.isEmpty) return null;
    try {
      final decoded = jsonDecode(utf8.decode(response.bodyBytes));
      if (decoded is Map<String, dynamic>) return decoded;
    } on FormatException {
      // Handled below.
    }
    throw const ApiException(
      statusCode: 502,
      message: 'ERP71 sent a response the app could not read.',
    );
  }

  void _expire() => onSessionExpired?.call();

  void close() => _http.close();
}
