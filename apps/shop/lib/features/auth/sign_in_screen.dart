import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api/api_exception.dart';
import '../../core/auth/auth_controller.dart';
import '../../core/auth/auth_repository.dart';
import '../../core/auth/google_auth.dart';
import '../../core/auth/phone_auth.dart';
import '../../core/providers.dart';
import '../../ui/theme.dart';
import '../../ui/widgets.dart';
import 'google_logo.dart';

final Uri termsUrl = Uri.parse('https://erp71.com/terms');
final Uri privacyUrl = Uri.parse('https://erp71.com/privacy');

enum _PhoneStep { hidden, number, code, account }

class SignInScreen extends ConsumerStatefulWidget {
  const SignInScreen({super.key});

  @override
  ConsumerState<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends ConsumerState<SignInScreen> {
  bool _busy = false;
  String? _error;
  bool _phoneEnabled = false;
  _PhoneStep _phoneStep = _PhoneStep.hidden;
  final _mobile = TextEditingController();
  final _smsCode = TextEditingController();
  final _email = TextEditingController();
  final _name = TextEditingController();
  String? _idToken;
  String? _verifiedMobile;

  @override
  void initState() {
    super.initState();
    _loadFirebase();
  }

  @override
  void dispose() {
    _mobile.dispose();
    _smsCode.dispose();
    _email.dispose();
    _name.dispose();
    super.dispose();
  }

  Future<void> _loadFirebase() async {
    final config = await ref.read(authRepositoryProvider).firebaseConfig();
    if (mounted) setState(() => _phoneEnabled = config.enabled);
  }

  Future<void> _signInGoogle() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(authControllerProvider.notifier).signInWithGoogle();
    } on GoogleAuthException catch (e) {
      _error = e.message;
    } on ApiException catch (e) {
      _error = e.message;
    } catch (_) {
      _error = 'Sign-in failed. Try again.';
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _sendCode() async {
    final e164 = bdMobileToE164(_mobile.text);
    if (e164.length < 12) {
      setState(() => _error = 'Enter a valid mobile number.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(phoneAuthProvider).sendCode(e164);
      _verifiedMobile = e164;
      _phoneStep = _PhoneStep.code;
    } on PhoneAuthException catch (e) {
      _error = e.message;
    } catch (_) {
      _error = 'Could not send a code. Try again.';
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _confirmCode() async {
    final code = _smsCode.text.trim();
    if (code.length != 6) {
      setState(() => _error = 'Enter the 6-digit code we texted you.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final idToken = await ref.read(phoneAuthProvider).confirmCode(code);
      _idToken = idToken;
      await _exchangeMobile(idToken);
    } on PhoneAuthException catch (e) {
      _error = e.message;
    } on SignupRequired catch (e) {
      _verifiedMobile = e.mobile;
      _phoneStep = _PhoneStep.account;
    } on ApiException catch (e) {
      _error = e.message;
    } catch (_) {
      _error = 'Sign-in failed. Try again.';
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _submitAccount() async {
    final idToken = _idToken;
    final email = _email.text.trim();
    if (idToken == null) return;
    if (email.isEmpty || !email.contains('@')) {
      setState(() => _error = 'Enter the email address for this account.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await _exchangeMobile(
        idToken,
        email: email,
        name: _name.text.trim().isEmpty ? null : _name.text.trim(),
      );
    } on SignupRequired {
      _error = 'Could not create the account. Try again.';
    } on ApiException catch (e) {
      _error = e.message;
    } catch (_) {
      _error = 'Sign-in failed. Try again.';
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _exchangeMobile(
    String idToken, {
    String? email,
    String? name,
  }) async {
    await ref
        .read(authControllerProvider.notifier)
        .signInWithMobile(idToken, email: email, name: name);
  }

  void _resetPhone() {
    setState(() {
      _phoneStep = _PhoneStep.hidden;
      _error = null;
      _idToken = null;
      _smsCode.clear();
      _email.clear();
      _name.clear();
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final auth = ref.watch(authControllerProvider);
    final notice = auth is AuthSignedOut ? auth.notice : null;
    final insets = MediaQuery.paddingOf(context);

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light.copyWith(
        statusBarColor: Colors.transparent,
      ),
      child: Scaffold(
        backgroundColor: AppColors.surface,
        body: CustomScrollView(
          slivers: [
            SliverFillRemaining(
              hasScrollBody: false,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _BrandPanel(topInset: insets.top),
                  Expanded(
                    child: ColoredBox(
                      color: AppColors.primary,
                      child: DecoratedBox(
                        decoration: const BoxDecoration(
                          color: AppColors.surface,
                          borderRadius: BorderRadius.vertical(
                            top: Radius.circular(AppRadius.sheet),
                          ),
                        ),
                        child: Align(
                          alignment: Alignment.topCenter,
                          child: ConstrainedBox(
                            constraints: const BoxConstraints(maxWidth: 400),
                            child: Padding(
                              padding: EdgeInsets.fromLTRB(
                                24,
                                26,
                                24,
                                insets.bottom + 8,
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  Text(
                                    'Sign in',
                                    style: theme.textTheme.headlineSmall
                                        ?.copyWith(
                                          fontWeight: FontWeight.w700,
                                          fontSize: 22,
                                        ),
                                  ),
                                  const SizedBox(height: 6),
                                  Text(
                                    'Use Google or your mobile number. A new '
                                    'account is created if you do not have one.',
                                    style: theme.textTheme.bodyMedium?.copyWith(
                                      color: AppColors.textSecondary,
                                    ),
                                  ),
                                  const SizedBox(height: 20),
                                  if (notice != null && _error == null) ...[
                                    InlineNotice(message: notice),
                                    const SizedBox(height: 12),
                                  ],
                                  if (_phoneStep == _PhoneStep.hidden) ...[
                                    _GoogleButton(
                                      busy: _busy,
                                      onPressed: _signInGoogle,
                                    ),
                                    if (_phoneEnabled) ...[
                                      const SizedBox(height: 12),
                                      OutlinedButton(
                                        onPressed: _busy
                                            ? null
                                            : () => setState(
                                                () => _phoneStep =
                                                    _PhoneStep.number,
                                              ),
                                        child: const Text(
                                          'Continue with phone',
                                        ),
                                      ),
                                    ],
                                  ] else
                                    _phoneForm(theme),
                                  if (_error != null) ...[
                                    const SizedBox(height: 12),
                                    InlineNotice(
                                      message: _error!,
                                      tone: Tone.danger,
                                    ),
                                  ],
                                  const Spacer(),
                                  const SizedBox(height: 16),
                                  const _TermsLine(),
                                  if (kDebugMode)
                                    Padding(
                                      padding: const EdgeInsets.only(top: 8),
                                      child: Text(
                                        'API: ${ref.watch(appConfigProvider).apiBaseUrl}',
                                        textAlign: TextAlign.center,
                                        style: theme.textTheme.bodySmall
                                            ?.copyWith(
                                              color: AppColors.textHint,
                                            ),
                                      ),
                                    ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _phoneForm(ThemeData theme) {
    switch (_phoneStep) {
      case _PhoneStep.hidden:
        return const SizedBox.shrink();
      case _PhoneStep.number:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextField(
              controller: _mobile,
              enabled: !_busy,
              keyboardType: TextInputType.phone,
              textInputAction: TextInputAction.done,
              autofillHints: const [AutofillHints.telephoneNumber],
              decoration: const InputDecoration(
                labelText: 'Mobile number',
                prefixText: '+880 ',
              ),
              onSubmitted: (_) => _sendCode(),
            ),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _busy ? null : _sendCode,
              child: Text(_busy ? 'Sending…' : 'Send code'),
            ),
            TextButton(
              onPressed: _busy ? null : _resetPhone,
              child: const Text('Use a different method'),
            ),
          ],
        );
      case _PhoneStep.code:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Enter the 6-digit code we sent to ${_verifiedMobile ?? 'your number'}.',
              style: theme.textTheme.bodyMedium?.copyWith(
                color: AppColors.textSecondary,
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _smsCode,
              enabled: !_busy,
              keyboardType: TextInputType.number,
              textInputAction: TextInputAction.done,
              autofillHints: const [AutofillHints.oneTimeCode],
              inputFormatters: [
                FilteringTextInputFormatter.digitsOnly,
                LengthLimitingTextInputFormatter(6),
              ],
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 22, letterSpacing: 8),
              decoration: const InputDecoration(hintText: '000000'),
              onSubmitted: (_) => _confirmCode(),
            ),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _busy ? null : _confirmCode,
              child: Text(_busy ? 'Verifying…' : 'Verify and continue'),
            ),
            TextButton(
              onPressed: _busy ? null : _resetPhone,
              child: const Text('Use a different number'),
            ),
          ],
        );
      case _PhoneStep.account:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Add an email so we can create your account.',
              style: theme.textTheme.bodyMedium?.copyWith(
                color: AppColors.textSecondary,
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _email,
              enabled: !_busy,
              keyboardType: TextInputType.emailAddress,
              autofillHints: const [AutofillHints.email],
              decoration: const InputDecoration(labelText: 'Email'),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _name,
              enabled: !_busy,
              textCapitalization: TextCapitalization.words,
              autofillHints: const [AutofillHints.name],
              decoration: const InputDecoration(labelText: 'Name (optional)'),
            ),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _busy ? null : _submitAccount,
              child: Text(_busy ? 'Creating…' : 'Create account'),
            ),
            TextButton(
              onPressed: _busy ? null : _resetPhone,
              child: const Text('Use a different method'),
            ),
          ],
        );
    }
  }
}

/// Bangladesh numbers, the default market. Strips a leading 0 and a typed
/// country code so `017…` and `+88017…` both become E.164.
String bdMobileToE164(String raw) {
  var digits = raw.replaceAll(RegExp(r'\D'), '');
  if (digits.startsWith('880')) return '+$digits';
  if (digits.startsWith('0')) digits = digits.substring(1);
  return '+880$digits';
}

class _GoogleButton extends StatelessWidget {
  const _GoogleButton({required this.busy, required this.onPressed});

  final bool busy;
  final VoidCallback onPressed;

  static const _stroke = Color(0xFF747775);
  static const _label = Color(0xFF1F1F1F);

  @override
  Widget build(BuildContext context) {
    return OutlinedButton(
      onPressed: busy ? null : onPressed,
      style: OutlinedButton.styleFrom(
        minimumSize: const Size.fromHeight(48),
        backgroundColor: AppColors.surface,
        foregroundColor: _label,
        side: BorderSide(color: busy ? AppColors.border : _stroke),
        textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500),
      ),
      child: busy
          ? const Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                SizedBox.square(
                  dimension: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
                SizedBox(width: 10),
                Flexible(
                  child: Text('Signing in…', overflow: TextOverflow.ellipsis),
                ),
              ],
            )
          : const Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                GoogleLogo(),
                SizedBox(width: 12),
                Flexible(
                  child: Text(
                    'Continue with Google',
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
    );
  }
}

class _TermsLine extends StatelessWidget {
  const _TermsLine();

  @override
  Widget build(BuildContext context) {
    final style = Theme.of(context).textTheme.bodySmall?.copyWith(fontSize: 13);
    final linkStyle = style?.copyWith(
      color: AppColors.primary,
      fontWeight: FontWeight.w600,
    );
    return Wrap(
      alignment: WrapAlignment.center,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        Text('By continuing you agree to ', style: style),
        GestureDetector(
          onTap: () =>
              launchUrl(termsUrl, mode: LaunchMode.externalApplication),
          child: Text('Terms of Service', style: linkStyle),
        ),
        Text(' and ', style: style),
        GestureDetector(
          onTap: () =>
              launchUrl(privacyUrl, mode: LaunchMode.externalApplication),
          child: Text('Privacy Policy', style: linkStyle),
        ),
        Text('.', style: style),
      ],
    );
  }
}

class _BrandPanel extends StatelessWidget {
  const _BrandPanel({required this.topInset});

  final double topInset;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: AppColors.primary,
      child: Stack(
        children: [
          const Positioned.fill(child: CustomPaint(painter: _DotGrid())),
          Padding(
            padding: EdgeInsets.fromLTRB(24, topInset + 48, 24, 32),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 52,
                  height: 52,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: AppColors.surface,
                    borderRadius: BorderRadius.circular(AppRadius.card),
                  ),
                  child: const Text(
                    '71',
                    style: TextStyle(
                      color: AppColors.primary,
                      fontWeight: FontWeight.w800,
                      fontSize: 19,
                    ),
                  ),
                ),
                const SizedBox(height: 18),
                const Text(
                  'ERP71 Shop',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 28,
                    fontWeight: FontWeight.w800,
                    letterSpacing: -0.6,
                    height: 1.1,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  'Your shops, on your phone.',
                  style: TextStyle(
                    color: Colors.white.withValues(alpha: 0.88),
                    fontSize: 16,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _DotGrid extends CustomPainter {
  const _DotGrid();

  static const _spacing = 18.0;

  @override
  void paint(Canvas canvas, Size size) {
    final dot = Paint();
    for (var y = _spacing / 2; y < size.height; y += _spacing) {
      for (var x = _spacing / 2; x < size.width; x += _spacing) {
        final fade = 1 - (0.35 * x / size.width + 0.9 * y / size.height);
        if (fade <= 0) continue;
        dot.color = Colors.white.withValues(alpha: 0.2 * fade);
        canvas.drawCircle(Offset(x, y), 1.1, dot);
      }
    }
  }

  @override
  bool shouldRepaint(_DotGrid oldDelegate) => false;
}
