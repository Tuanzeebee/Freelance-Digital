import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../shared/media/open_url.dart';
import '../../../shared/widgets/store_purchase_notice.dart';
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
    title: 'Thiết bị đăng nhập',
    content: (_) => const AppText.body(
      'Danh sách thiết bị sẽ xuất hiện khi Prova kết nối đăng nhập.',
    ),
  );

  void _showDisplay() => showProvaSettingsSheet<void>(
    context,
    title: 'Chế độ hiển thị',
    content: (_) => const ListTile(
      title: AppText('Sáng'),
      trailing: Icon(HomeIcons.circleCheck, color: AppColors.primary),
      subtitle: AppText.bodySM('Giao diện hiện được hỗ trợ trên Prova.'),
    ),
  );

  Future<void> _pickBackground() async {
    final current = widget.preview.illustratedHome.value;
    final choice = await showProvaSettingsSheet<bool>(
      context,
      title: 'Ảnh nền trang chủ',
      content: (sheetContext) => Column(
        children: [
          for (final (illustrated, label) in [
            (true, 'Sóng xanh Prova'),
            (false, 'Xanh tối giản'),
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
                      ? 'Đã bật đăng nhập sinh trắc học.'
                      : 'Đã tắt đăng nhập sinh trắc học.')
                : auth.error ?? 'Chưa thể thay đổi cài đặt.',
          ),
        ),
      );
      return;
    }
    setState(() => widget.preview.biometricEnabled = enabled);
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        const SnackBar(content: Text('Tuỳ chọn sinh trắc học đang mô phỏng.')),
      );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: AppColors.surfaceSecondary,
    body: AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark,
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
                          const AppText.bodySM(
                            'Kiểm soát tài khoản, bảo mật và trải nghiệm của bạn.',
                            color: AppColors.textSecondary,
                          ),
                          const SizedBox(height: 21),
                          _SettingsGroup(
                            title: 'Tài khoản & bảo mật',
                            rows: [
                              ProvaSettingsRow(
                                icon: HomeIcons.user,
                                title: 'Thông tin tài khoản',
                                onTap: () =>
                                    context.push(RouteNames.profileEdit),
                              ),
                              ProvaSettingsRow(
                                icon: HomeIcons.monitorSmartphone,
                                title: 'Thiết bị đăng nhập',
                                onTap: _showDevices,
                              ),
                              ProvaSettingsRow(
                                icon: HomeIcons.shieldCheck,
                                title: 'Xác thực hai bước',
                                subtitle: 'Tăng bảo vệ khi đăng nhập',
                                onTap: () =>
                                    context.push(RouteNames.profileTotp),
                              ),
                              ProvaSettingsRow(
                                icon: Icons.block_rounded,
                                title: 'Người đã chặn',
                                onTap: () =>
                                    context.push(RouteNames.settingsBlocked),
                              ),
                              if (!storeBuildOf(context))
                                ProvaSettingsRow(
                                  icon: HomeIcons.wallet,
                                  title: 'Ví đã liên kết',
                                  onTap: () =>
                                      context.push(RouteNames.settingsWallets),
                                ),
                              MergeSemantics(
                                child: ProvaSettingsRow(
                                  icon: HomeIcons.fingerprint,
                                  title: 'Đăng nhập sinh trắc học',
                                  trailing: Transform.scale(
                                    alignment: AlignmentDirectional.centerEnd,
                                    scale: 0.86,
                                    transformHitTests: false,
                                    child: Switch(
                                      value:
                                          widget.auth?.quickLoginEnabled ??
                                          widget.preview.biometricEnabled,
                                      thumbColor: const WidgetStatePropertyAll(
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
                                title: 'Xoá tài khoản',
                                onTap: () =>
                                    context.push(RouteNames.settingsDelete),
                              ),
                            ],
                          ),
                          const SizedBox(height: 20),
                          _SettingsGroup(
                            title: 'Giao diện',
                            rows: [
                              ProvaSettingsRow(
                                icon: HomeIcons.palette,
                                title: 'Chế độ hiển thị',
                                value: 'Sáng',
                                onTap: _showDisplay,
                              ),
                              ProvaSettingsRow(
                                icon: HomeIcons.image,
                                title: 'Ảnh nền trang chủ',
                                subtitle: 'Cá nhân hoá giao diện Prova',
                                onTap: _pickBackground,
                              ),
                              ProvaSettingsRow(
                                icon: HomeIcons.globe,
                                title: 'Ngôn ngữ',
                                value: provaLanguage,
                                onTap: () => showProvaLanguage(context),
                              ),
                            ],
                          ),
                          const SizedBox(height: 20),
                          _SettingsGroup(
                            title: 'Pháp lý',
                            rows: [
                              ProvaSettingsRow(
                                icon: Icons.description_outlined,
                                title: 'Điều khoản',
                                onTap: () =>
                                    openLegalPage(context, LegalPage.terms),
                              ),
                              ProvaSettingsRow(
                                icon: Icons.privacy_tip_outlined,
                                title: 'Chính sách bảo mật',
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
    decoration: const BoxDecoration(
      color: AppColors.surface,
      border: Border(bottom: BorderSide(color: AppColors.borderSoft)),
    ),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 9),
      child: Row(
        children: [
          IconButton(
            tooltip: 'Quay lại',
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
              child: const AppText.headingXL(
                'Cài đặt',
                weight: FontWeight.w800,
                color: provaSettingsInk,
              ),
            ),
          ),
          IconButton(
            tooltip: 'Về Trang chủ',
            onPressed: onHome,
            style: IconButton.styleFrom(
              backgroundColor: AppColors.primary.withValues(alpha: 0.06),
              shape: RoundedRectangleBorder(borderRadius: AppRadius.cardSM),
            ),
            icon: const Icon(
              HomeIcons.house,
              size: 22,
              color: provaSettingsInk,
            ),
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
            side: const BorderSide(color: AppColors.borderSoft),
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14),
            child: Column(
              children: [
                for (var i = 0; i < rows.length; i++) ...[
                  if (i != 0)
                    const Divider(height: 1, color: AppColors.borderSoft),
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
