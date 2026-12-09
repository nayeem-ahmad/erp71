import '../api/api_client.dart';
import 'models.dart';

/// What `/shopper/auth/*` (or the 2FA step after it) answered.
sealed class SignInOutcome {
  const SignInOutcome();
}

/// Signed in: shopper token issued. No workspace list.
class SignedIn extends SignInOutcome {
  const SignedIn({required this.accessToken, required this.user});

  final String accessToken;
  final AuthUser user;
}

/// The account has an authenticator app; a 6-digit code finishes sign-in.
class TwoFactorRequired extends SignInOutcome {
  const TwoFactorRequired(this.userId);

  final String userId;
}

/// A new mobile number needs an email before an account can be created.
class SignupRequired implements Exception {
  const SignupRequired(this.mobile);

  final String mobile;
}

class GoogleConfig {
  const GoogleConfig({required this.enabled, this.clientId});

  final bool enabled;
  final String? clientId;
}

class FirebaseConfig {
  const FirebaseConfig({required this.enabled});

  final bool enabled;
}

class AuthRepository {
  AuthRepository(this._api);

  final ApiClient _api;

  Future<GoogleConfig> googleConfig() async {
    final json =
        await _api.get('/auth/google/config', authenticated: false)
            as Map<String, dynamic>;
    final clientId = json['client_id'] as String?;
    return GoogleConfig(
      enabled: json['enabled'] == true && (clientId?.isNotEmpty ?? false),
      clientId: clientId,
    );
  }

  Future<FirebaseConfig> firebaseConfig() async {
    try {
      final json =
          await _api.get('/auth/firebase/config', authenticated: false)
              as Map<String, dynamic>;
      return FirebaseConfig(
        enabled:
            json['enabled'] == true &&
            (json['api_key'] as String?)?.isNotEmpty == true &&
            (json['project_id'] as String?)?.isNotEmpty == true,
      );
    } catch (_) {
      return const FirebaseConfig(enabled: false);
    }
  }

  Future<SignInOutcome> signInWithGoogle(String idToken) async {
    final json =
        await _api.post(
              '/shopper/auth/google',
              authenticated: false,
              body: {'credential': idToken},
            )
            as Map<String, dynamic>;
    return _outcome(json);
  }

  Future<SignInOutcome> signInWithMobile(
    String idToken, {
    String? email,
    String? name,
  }) async {
    final json =
        await _api.post(
              '/shopper/auth/mobile',
              authenticated: false,
              body: {
                'idToken': idToken,
                if (email != null && email.isNotEmpty) 'email': email,
                if (name != null && name.isNotEmpty) 'name': name,
              },
            )
            as Map<String, dynamic>;
    if (json['requires_signup'] == true) {
      throw SignupRequired(json['mobile'] as String);
    }
    return _outcome(json);
  }

  Future<SignInOutcome> verify2fa({
    required String userId,
    required String code,
  }) async {
    final json =
        await _api.post(
              '/shopper/auth/2fa/verify',
              authenticated: false,
              body: {'userId': userId, 'code': code},
            )
            as Map<String, dynamic>;
    return _outcome(json);
  }

  Future<AuthUser> me() async {
    final json = await _api.get('/shopper/me') as Map<String, dynamic>;
    return AuthUser.fromJson(json['user'] as Map<String, dynamic>);
  }

  /// Best effort: the tokens still leave the phone even if this fails.
  Future<void> logout() async {
    try {
      await _api.post('/shopper/auth/logout');
    } catch (_) {
      // See above.
    }
  }

  SignInOutcome _outcome(Map<String, dynamic> json) {
    if (json['requires_2fa'] == true) {
      return TwoFactorRequired(json['user_id'] as String);
    }
    return SignedIn(
      accessToken: json['access_token'] as String,
      user: AuthUser.fromJson(json['user'] as Map<String, dynamic>),
    );
  }
}
