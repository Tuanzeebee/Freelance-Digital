import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/config/theme/app_colors.dart';
import '../../core/config/theme/app_typography.dart';
import '../../core/network/api_exception.dart';
import '../../core/config/app_prefs.dart';

/// Loading spinner, error with "Thử lại", or [data] for an [AsyncValue].
class AsyncView<T> extends StatelessWidget {
  const AsyncView({
    super.key,
    required this.value,
    required this.data,
    this.onRetry,
  });

  final AsyncValue<T> value;
  final Widget Function(T value) data;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) => value.when(
    data: data,
    loading: () => const Padding(
      padding: EdgeInsets.all(24),
      child: Center(child: CircularProgressIndicator()),
    ),
    error: (error, _) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 16),
      child: Column(
        children: [
          Text(
            errorText(error),
            textAlign: TextAlign.center,
            style: AppTypography.bodyMD.copyWith(color: AppColors.textPrimary),
          ),
          if (onRetry != null)
            TextButton(
              onPressed: onRetry,
              child: Text(tr('Thử lại', 'Try again')),
            ),
        ],
      ),
    ),
  );
}

/// What to show for a failed call.
String errorText(Object error) => error is ApiException
    ? error.message
    : tr(
        'Đã có lỗi xảy ra. Vui lòng thử lại.',
        'Something went wrong. Please try again.',
      );
