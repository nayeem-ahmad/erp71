import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../api/api_exception.dart';
import '../providers.dart';
import 'auth_repository.dart';
import 'google_auth.dart';
import 'models.dart';

/// Where the app is in signing someone in. The router redirects on this.
sealed class AuthState {
  const AuthState();
}

class AuthRestoring extends AuthState {
  const AuthRestoring();
}

/// A stored session exists but could not be checked. Not signed out.
class AuthRestoreFailed extends AuthState {
  const AuthRestoreFailed(this.message);

  final String message;
}

class AuthSignedOut extends AuthState {
  const AuthSignedOut({this.notice});

  final String? notice;
}

class AuthNeedsTwoFactor extends AuthState {
  const AuthNeedsTwoFactor(this.userId);

  final String userId;
}

/// Holds the shopper token. No workspace list.
class AuthSignedIn extends AuthState {
  const AuthSignedIn({required this.user, required this.accessToken});

  final AuthUser user;
  final String accessToken;
}

final authControllerProvider = NotifierProvider<AuthController, AuthState>(
  AuthController.new,
);

class AuthController extends Notifier<AuthState> {
  @override
  AuthState build() {
    ref.read(apiClientProvider).onSessionExpired = _sessionExpired;
    Future.microtask(restore);
    return const AuthRestoring();
  }

  AuthRepository get _repo => ref.read(authRepositoryProvider);

  Future<void> restore() async {
    state = const AuthRestoring();
    final store = ref.read(tokenStoreProvider);
    try {
      await store.load();
    } catch (_) {
      await store.clearAll().catchError((_) {});
      state = const AuthSignedOut();
      return;
    }
    final token = store.shopperAccess;
    if (token == null) {
      state = const AuthSignedOut();
      return;
    }
    try {
      final user = await _repo.me();
      state = AuthSignedIn(user: user, accessToken: token);
    } on ApiException catch (e) {
      if (e.isUnauthorized) {
        await store.clearAll();
        state = const AuthSignedOut(notice: ApiException.sessionEndedMessage);
      } else {
        state = AuthRestoreFailed(e.message);
      }
    } catch (_) {
      state = const AuthRestoreFailed(
        "ERP71 sent something this version of the app can't read. "
        'Try again, or update the app.',
      );
    }
  }

  Future<void> signInWithGoogle() async {
    final config = await _repo.googleConfig();
    if (!config.enabled) {
      throw const GoogleAuthException(
        'Google sign-in is turned off on this ERP71 server.',
      );
    }
    final idToken = await ref
        .read(googleAuthProvider)
        .obtainIdToken(serverClientId: config.clientId!);
    if (idToken == null) return;
    await _complete(await _repo.signInWithGoogle(idToken));
  }

  Future<SignInOutcome> signInWithMobile(
    String idToken, {
    String? email,
    String? name,
  }) async {
    final outcome = await _repo.signInWithMobile(
      idToken,
      email: email,
      name: name,
    );
    await _complete(outcome);
    return outcome;
  }

  Future<void> verifyTwoFactor(String code) async {
    final current = state;
    if (current is! AuthNeedsTwoFactor) return;
    await _complete(await _repo.verify2fa(userId: current.userId, code: code));
  }

  void cancelTwoFactor() {
    state = const AuthSignedOut();
    unawaited(ref.read(googleAuthProvider).signOut());
  }

  Future<void> signOut() async {
    final store = ref.read(tokenStoreProvider);
    await _repo.logout().timeout(const Duration(seconds: 5), onTimeout: () {});
    await store.clearAll();
    state = const AuthSignedOut();
    try {
      await ref.read(googleAuthProvider).signOut();
    } catch (_) {
      // The shopper session is already gone.
    }
  }

  Future<void> _complete(SignInOutcome outcome) async {
    switch (outcome) {
      case TwoFactorRequired(:final userId):
        state = AuthNeedsTwoFactor(userId);
      case SignedIn(:final accessToken, :final user):
        final store = ref.read(tokenStoreProvider);
        await store.saveShopperAccess(accessToken);
        await store.clearStorefront();
        state = AuthSignedIn(user: user, accessToken: accessToken);
    }
  }

  void _sessionExpired() {
    if (state is AuthSignedOut) return;
    unawaited(ref.read(tokenStoreProvider).clearAll());
    state = const AuthSignedOut(notice: ApiException.sessionEndedMessage);
  }
}
