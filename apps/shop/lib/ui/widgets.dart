import 'package:flutter/material.dart';

import '../core/api/api_exception.dart';
import 'theme.dart';

enum Tone { neutral, primary, success, warning, danger }

extension ToneColors on Tone {
  Color get foreground => switch (this) {
    Tone.neutral => AppColors.label,
    Tone.primary => AppColors.primaryDark,
    Tone.success => AppColors.success,
    Tone.warning => AppColors.warningText,
    Tone.danger => AppColors.danger,
  };

  Color get background => switch (this) {
    Tone.neutral => AppColors.neutralTint,
    Tone.primary => AppColors.primaryTint,
    Tone.success => AppColors.successTint,
    Tone.warning => AppColors.warningTint,
    Tone.danger => AppColors.dangerTint,
  };
}

final GlobalKey<ScaffoldMessengerState> rootMessengerKey =
    GlobalKey<ScaffoldMessengerState>();

String describeError(Object? error) =>
    error is ApiException ? error.message : 'Something went wrong. Try again.';

class InlineNotice extends StatelessWidget {
  const InlineNotice({
    super.key,
    required this.message,
    this.tone = Tone.warning,
    this.icon,
  });

  final String message;
  final Tone tone;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: tone.background,
        borderRadius: BorderRadius.circular(AppRadius.card),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(
            icon ??
                switch (tone) {
                  Tone.danger => Icons.error_outline,
                  Tone.success => Icons.check_circle_outline,
                  _ => Icons.info_outline,
                },
            size: 18,
            color: tone.foreground,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              message,
              style: TextStyle(
                fontSize: 13,
                color: tone.foreground,
                height: 1.35,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class LoadingView extends StatelessWidget {
  const LoadingView({super.key});

  @override
  Widget build(BuildContext context) =>
      const Center(child: CircularProgressIndicator());
}

class ErrorView extends StatelessWidget {
  const ErrorView({super.key, required this.message, this.onRetry});

  final String message;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(
              Icons.cloud_off_outlined,
              size: 40,
              color: AppColors.textHint,
            ),
            const SizedBox(height: 12),
            Text(
              "Couldn't load this",
              style: Theme.of(context).textTheme.titleMedium,
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 8),
            Text(
              message,
              textAlign: TextAlign.center,
              style: const TextStyle(color: AppColors.textSecondary),
            ),
            if (onRetry != null) ...[
              const SizedBox(height: 16),
              OutlinedButton.icon(
                onPressed: onRetry,
                icon: const Icon(Icons.refresh, size: 18),
                label: const Text('Try again'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
