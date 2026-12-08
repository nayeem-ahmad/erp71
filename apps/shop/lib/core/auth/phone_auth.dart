import 'dart:async';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';

/// SMS verification that could not produce a Firebase ID token.
class PhoneAuthException implements Exception {
  const PhoneAuthException(this.message);

  final String message;

  @override
  String toString() => 'PhoneAuthException: $message';
}

/// Sends an SMS code and exchanges it for a Firebase ID token. Tests swap this
/// for a fake so they never talk to Firebase.
abstract class PhoneAuth {
  Future<void> sendCode(String e164);
  Future<String> confirmCode(String smsCode);
}

class PluginPhoneAuth implements PhoneAuth {
  String? _verificationId;

  Future<void> _ensureFirebase() async {
    if (Firebase.apps.isEmpty) {
      await Firebase.initializeApp();
    }
  }

  @override
  Future<void> sendCode(String e164) async {
    await _ensureFirebase();
    final done = Completer<void>();
    await FirebaseAuth.instance.verifyPhoneNumber(
      phoneNumber: e164,
      verificationCompleted: (_) {
        // The shopper still types the code; auto-retrieval is ignored.
      },
      verificationFailed: (error) {
        if (!done.isCompleted) {
          done.completeError(PhoneAuthException(_describe(error)));
        }
      },
      codeSent: (verificationId, _) {
        _verificationId = verificationId;
        if (!done.isCompleted) done.complete();
      },
      codeAutoRetrievalTimeout: (verificationId) {
        _verificationId = verificationId;
      },
    );
    await done.future;
  }

  @override
  Future<String> confirmCode(String smsCode) async {
    final verificationId = _verificationId;
    if (verificationId == null) {
      throw const PhoneAuthException('Request a new code and try again.');
    }
    await _ensureFirebase();
    try {
      final credential = PhoneAuthProvider.credential(
        verificationId: verificationId,
        smsCode: smsCode,
      );
      final result = await FirebaseAuth.instance.signInWithCredential(
        credential,
      );
      final token = await result.user?.getIdToken();
      if (token == null || token.isEmpty) {
        throw const PhoneAuthException('Mobile sign-in failed. Try again.');
      }
      return token;
    } on FirebaseAuthException catch (e) {
      throw PhoneAuthException(_describe(e));
    }
  }

  static String _describe(FirebaseAuthException e) {
    return switch (e.code) {
      'invalid-phone-number' =>
        'That does not look like a valid mobile number.',
      'too-many-requests' =>
        'Too many codes sent. Wait a minute and try again.',
      'session-expired' ||
      'invalid-verification-id' => 'That code has expired. Request a new one.',
      'invalid-verification-code' => 'That code is not correct. Try again.',
      _ => 'Mobile sign-in failed. Try again.',
    };
  }
}
