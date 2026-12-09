import 'package:flutter/material.dart';

import '../../core/config/theme/app_colors.dart';
import '../../core/config/theme/app_radius.dart';
import '../../core/config/theme/app_spacing.dart';
import '../../core/config/theme/app_typography.dart';
import '../../core/network/network_status.dart';
import '../../core/config/app_prefs.dart';

String get offlineMessage => tr(
  'Không có kết nối Internet. Vui lòng kiểm tra Wi-Fi hoặc dữ liệu di động rồi thử lại.',
  'No internet connection. Check Wi-Fi or mobile data, then try again.',
);

/// Covers the app with a notice while the device is offline, and checks the
/// network again when the app comes back to the foreground.
class NetworkGate extends StatefulWidget {
  const NetworkGate({super.key, required this.status, required this.child});

  final NetworkStatus status;
  final Widget child;

  @override
  State<NetworkGate> createState() => _NetworkGateState();
}

class _NetworkGateState extends State<NetworkGate> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    if (NetworkStatus.enabled) widget.status.check();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && NetworkStatus.enabled) {
      widget.status.check();
    }
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.status,
    builder: (context, child) => Stack(
      children: [
        // The app underneath keeps its state and scroll position.
        ExcludeSemantics(excluding: widget.status.offline, child: child!),
        if (widget.status.offline) ...[
          const Positioned.fill(
            child: ModalBarrier(dismissible: false, color: Colors.black54),
          ),
          _OfflineCard(status: widget.status),
        ],
      ],
    ),
    child: widget.child,
  );
}

class _OfflineCard extends StatelessWidget {
  const _OfflineCard({required this.status});
  final NetworkStatus status;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(AppSpacing.xxl),
      child: Material(
        color: AppColors.surface,
        borderRadius: AppRadius.cardLG,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.xxl,
            AppSpacing.xxl,
            AppSpacing.xxl,
            AppSpacing.xl,
          ),
          child: Semantics(
            liveRegion: true,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Center(
                  child: CircleAvatar(
                    radius: 28,
                    backgroundColor: AppColors.primary,
                    child: Icon(
                      Icons.wifi_off_rounded,
                      color: AppColors.textOnDark,
                      size: 28,
                    ),
                  ),
                ),
                const SizedBox(height: AppSpacing.lg),
                Text(
                  offlineMessage,
                  textAlign: TextAlign.center,
                  style: AppTypography.bodyLG,
                ),
                const SizedBox(height: AppSpacing.xl),
                FilledButton(
                  onPressed: status.checking ? null : status.check,
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                  ),
                  child: status.checking
                      ? const SizedBox.square(
                          dimension: 20,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : Text(tr('Thử lại', 'Try again')),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
