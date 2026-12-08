import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../shared/media/open_url.dart';
import '../../../shared/widgets/store_purchase_notice.dart';
import '../../../core/config/app_prefs.dart';
import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_shadows.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/app_text.dart';
import '../../home/presentation/widgets/home_icons.dart';
import '../../auth/data/auth_controller.dart';
import '../data/account_settings_preview.dart';
import 'widgets/prova_settings_widgets.dart';

class ProvaSettings extends StatefulWidget {
  const ProvaSettings({super.key, required this.preview, this.auth});

  final AccountSettingsPreview preview;
  final AuthController? auth;

  @override
  State<ProvaSettings> createState() => _ProvaSettingsState();
}

class _ProvaSettingsState extends State<ProvaSettings> {
  void _showDevices() => showProvaSettingsSheet<void>(
    context,
    title: tr('Thiết bị đăng nhập', 'Signed-in devices'),
    content: (_) => AppText.body(
      tr(
        'Danh sách thiết bị sẽ xuất hiện khi Prova kết nối đăng nhập.',
        'Your devices will appear here once Prova links sign-ins.',
      ),
    ),
  );

  Future<void> _pickBackground() async {
    final current = widget.preview.illustratedHome.value;
    final choice = await showProvaSettingsSheet<bool>(
      context,
      title: tr('Ảnh nền trang chủ', 'Home background'),
      content: (sheetContext) => Column(
        children: [
          for (final (illustrated, label) in [
            (true, tr('Sóng xanh Prova', 'Prova blue wave')),
            (false, tr('Xanh tối giản', 'Plain blue')),
          ])
            ListTile(
              title: AppText(label),
              trailing: current == illustrated
                  ? const Icon(HomeIcons.circleCheck, color: AppColors.primary)
                  : null,
              selected: current == illustrated,
              onTap: () => Navigator.of(sheetContext).pop(illustrated),
            ),
        ],
      ),
    );
    if (mounted && choice != null) {
      widget.preview.illustratedHome.value = choice;
    }
  }

  Future<void> _setBiometrics(bool enabled) async {
    final auth = widget.auth;
    if (auth != null) {
      final success = enabled
          ? await auth.enableBiometrics()
          : await auth.disableBiometrics();
      if (!mounted) return;
      setState(() {});
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            success
                ? (enabled
                      ? tr(
                          'Đã bật đăng nhập sinh trắc học.',
                          'Biometric sign-in turned on.',
                        )
                      : tr(
                          'Đã tắt đăng nhập sinh trắc học.',
                          'Biometric sign-in turned off.',
                        ))
                : auth.error ??
                      tr(
                        'Chưa thể thay đổi cài đặt.',
                        'Could not change the setting.',
                      ),
          ),
        ),
      );
      return;
    }
    setState(() => widget.preview.biometricEnabled = enabled);
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(
            tr(
              'Tuỳ chọn sinh trắc học đang mô phỏng.',
              'The biometric option is simulated in this preview.',
            ),
          ),
        ),
      );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: AppColors.surfaceSecondary,
    body: AnnotatedRegion<SystemUiOverlayStyle>(
      value: AppColors.statusBarStyle,
      child: Stack(
        fit: StackFit.expand,
        children: [
          PositionedDirectional(
            top: -75,
            end: -52,
            child: Transform.rotate(
              angle: -0.37,
              child: Container(
                width: 240,
                height: 268,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(58),
                  gradient: LinearGradient(
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                    colors: [
                      AppColors.primary.withValues(alpha: 0.055),
                      AppColors.secondary.withValues(alpha: 0.015),
                    ],
                  ),
                ),
              ),
            ),
          ),
          SafeArea(
            child: Column(
              children: [
                _SettingsHeader(
                  onBack: () => context.canPop()
                      ? context.pop()
                      : context.go(RouteNames.home),
                  onHome: () => context.go(RouteNames.home),
                ),
                Expanded(
                  child: Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 620),
                      child: ListView(
                        padding: const EdgeInsets.fromLTRB(
                          AppSpacing.screenH,
                          19,
                          AppSpacing.screenH,
                          24,
                        ),
                        children: [
                          AppText.bodySM(
                            tr(
                              'Kiểm soát tài khoản, bảo mật và trải nghiệm của bạn.',
                              'Control your account, security and experience.',
                            ),
                            color: AppColors.textSecondary,
                          ),
                          const SizedBox(height: 21),
                          _SettingsGroup(
                            title: tr(
                              'Tài khoản & bảo mật',
                              'Account & security',
                            ),
                            rows: [
                              ProvaSettingsRow(
                                icon: HomeIcons.user,
                                title: tr(
                                  'Thông tin tài khoản',
                                  'Account details',
                                ),
                                onTap: () =>
                                    context.push(RouteNames.profileEdit),
                              ),
                              ProvaSettingsRow(
                                icon: HomeIcons.monitorSmartphone,
                                title: tr(
                                  'Thiết bị đăng nhập',
                                  'Signed-in devices',
                                ),
                                onTap: _showDevices,
                              ),
                              ProvaSettingsRow(
                                icon: HomeIcons.shieldCheck,
                                title: tr(
                                  'Xác thực hai bước',
                                  'Two-step verification',
                                ),
                                subtitle: tr(
                                  'Tăng bảo vệ khi đăng nhập',
                                  'Extra protection when signing in',
                                ),
                                onTap: () =>
                                    context.push(RouteNames.profileTotp),
                              ),
                              ProvaSettingsRow(
                                icon: Icons.block_rounded,
                                title: tr('Người đã chặn', 'Blocked people'),
                                onTap: () =>
                                    context.push(RouteNames.settingsBlocked),
                              ),
                              if (!storeBuildOf(context))
                                ProvaSettingsRow(
                                  icon: HomeIcons.wallet,
                                  title: tr('Ví đã liên kết', 'Linked wallets'),
                                  onTap: () =>
                                      context.push(RouteNames.settingsWallets),
                                ),
                              MergeSemantics(
                                child: ProvaSettingsRow(
                                  icon: HomeIcons.fingerprint,
                                  title: tr(
                                    'Đăng nhập sinh trắc học',
                                    'Biometric sign-in',
                                  ),
                                  trailing: Transform.scale(
                                    alignment: AlignmentDirectional.centerEnd,
                                    scale: 0.86,
                                    transformHitTests: false,
                                    child: Switch(
                                      value:
                                          widget.auth?.quickLoginEnabled ??
                                          widget.preview.biometricEnabled,
                                      thumbColor: WidgetStatePropertyAll(
                                        AppColors.surface,
                                      ),
                                      activeTrackColor: AppColors.primary,
                                      onChanged: widget.auth?.busy == true
                                          ? null
                                          : _setBiometrics,
                                    ),
                                  ),
                                ),
                              ),
                              ProvaSettingsRow(
                                icon: Icons.delete_outline_rounded,
                                title: tr('Xoá tài khoản', 'Delete account'),
                                onTap: () =>
                                    context.push(RouteNames.settingsDelete),
                              ),
                            ],
                          ),
                          const SizedBox(height: 20),
                          _SettingsGroup(
                            title: tr('Giao diện', 'Appearance'),
                            rows: [
                              ProvaSettingsRow(
                                icon: HomeIcons.palette,
                                title: tr('Chế độ hiển thị', 'Display mode'),
                                value: provaDisplayMode,
                                onTap: () => showProvaDisplayMode(context),
                              ),
                              ProvaSettingsRow(
                                icon: HomeIcons.image,
                                title: tr(
                                  'Ảnh nền trang chủ',
                                  'Home background',
                                ),
                                subtitle: tr(
                                  'Cá nhân hoá giao diện Prova',
                                  'Personalize how Prova looks',
                                ),
                                onTap: _pickBackground,
                              ),
                              ProvaSettingsRow(
                                icon: HomeIcons.globe,
                                title: tr('Ngôn ngữ', 'Language'),
                                value: provaLanguage,
                                onTap: () => showProvaLanguage(context),
                              ),
                            ],
                          ),
                          const SizedBox(height: 20),
                          _SettingsGroup(
                            title: tr('Pháp lý', 'Legal'),
                            rows: [
                              ProvaSettingsRow(
                                icon: Icons.description_outlined,
                                title: tr('Điều khoản', 'Terms'),
                                onTap: () =>
                                    openLegalPage(context, LegalPage.terms),
                              ),
                              ProvaSettingsRow(
                                icon: Icons.privacy_tip_outlined,
                                title: tr(
                                  'Chính sách bảo mật',
                                  'Privacy Policy',
                                ),
                                onTap: () =>
                                    openLegalPage(context, LegalPage.privacy),
                              ),
                            ],
                          ),
                        ],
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

class _SettingsHeader extends StatelessWidget {
  const _SettingsHeader({required this.onBack, required this.onHome});

  final VoidCallback onBack;
  final VoidCallback onHome;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: AppColors.surface,
      border: Border(bottom: BorderSide(color: AppColors.borderSoft)),
    ),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 9),
      child: Row(
        children: [
          IconButton(
            tooltip: tr('Quay lại', 'Back'),
            onPressed: onBack,
            icon: const Icon(
              HomeIcons.chevronLeft,
              size: 25,
              color: AppColors.primary,
            ),
          ),
          const SizedBox(width: 4),
          Expanded(
            child: Semantics(
              header: true,
              child: AppText.headingXL(
                tr('Cài đặt', 'Settings'),
                weight: FontWeight.w800,
                color: provaSettingsInk,
              ),
            ),
          ),
          IconButton(
            tooltip: tr('Về Trang chủ', 'Back to Home'),
            onPressed: onHome,
            style: IconButton.styleFrom(
              backgroundColor: AppColors.primary.withValues(alpha: 0.06),
              shape: RoundedRectangleBorder(borderRadius: AppRadius.cardSM),
            ),
            icon: Icon(HomeIcons.house, size: 22, color: provaSettingsInk),
          ),
        ],
      ),
    ),
  );
}

class _SettingsGroup extends StatelessWidget {
  const _SettingsGroup({required this.title, required this.rows});

  final String title;
  final List<Widget> rows;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Padding(
        padding: const EdgeInsetsDirectional.only(start: 2),
        child: Semantics(
          header: true,
          child: AppText.headingMD(
            title,
            color: provaSettingsInk,
            weight: FontWeight.w800,
          ),
        ),
      ),
      const SizedBox(height: 11),
      DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: AppRadius.cardMD,
          boxShadow: AppShadows.card,
        ),
        child: Material(
          color: AppColors.surface,
          shape: RoundedRectangleBorder(
            borderRadius: AppRadius.cardMD,
            side: BorderSide(color: AppColors.borderSoft),
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14),
            child: Column(
              children: [
                for (var i = 0; i < rows.length; i++) ...[
                  if (i != 0) Divider(height: 1, color: AppColors.borderSoft),
                  rows[i],
                ],
              ],
            ),
          ),
        ),
      ),
    ],
  );
}
