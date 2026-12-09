import 'package:flutter/material.dart';

import '../data/auth_controller.dart';
import '../data/wallet_connector.dart';
import 'widgets/auth_option_scaffold.dart';
import 'widgets/complete_sign_in.dart';
import 'widgets/login_reference_icon.dart';
import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/app_prefs.dart';

class WalletLoginScreen extends StatefulWidget {
  const WalletLoginScreen({super.key, this.initialProvider, this.auth});
  final String? initialProvider;
  final AuthController? auth;
  @override
  State<WalletLoginScreen> createState() => _WalletLoginScreenState();
}

class _WalletLoginScreenState extends State<WalletLoginScreen> {
  late String? _selected = widget.initialProvider;
  static List<(String, String, String, Rect)> get _wallets => [
    (
      'core',
      'Core.app',
      tr('Kết nối với ví Core.app', 'Connect with Core.app'),
      const Rect.fromLTWH(180, 1025, 49, 48),
    ),
    (
      'metamask',
      'MetaMask',
      tr('Kết nối với ví MetaMask', 'Connect with MetaMask'),
      const Rect.fromLTWH(404, 1027, 47, 45),
    ),
    (
      'okx',
      'OKX Wallet',
      tr('Kết nối với ví OKX Wallet', 'Connect with OKX Wallet'),
      const Rect.fromLTWH(633, 1025, 51, 48),
    ),
  ];

  @override
  Widget build(BuildContext context) => AuthOptionScaffold(
    page: AuthOptionPage.wallet,
    body: (context, scale) => Column(
      children: [
        for (int i = 0; i < _wallets.length; i++) ...[
          if (i != 0) SizedBox(height: 14 * scale),
          Material(
            color: AppColors.surface,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(15 * scale),
              side: BorderSide(
                color: _selected == _wallets[i].$1
                    ? const Color(0xFF005BFF)
                    : AppColors.tone(
                        const Color(0xFFE1E8F4),
                        const Color(0xFF1E293B),
                      ),
              ),
            ),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: () {
                setState(() => _selected = _wallets[i].$1);
                final auth = widget.auth;
                if (auth != null && auth.wallets.configured) {
                  final brand = WalletBrand.values.byName(_wallets[i].$1);
                  runSignIn(context, auth, () => auth.signInWithWallet(brand));
                } else {
                  authUnavailable(
                    context,
                    tr(
                      'Kết nối ${_wallets[i].$2} sẽ sớm khả dụng.',
                      'Connecting ${_wallets[i].$2} is coming soon.',
                    ),
                  );
                }
              },
              child: Padding(
                padding: EdgeInsets.all(16 * scale),
                child: Row(
                  children: [
                    LoginReferenceIcon(
                      region: _wallets[i].$4,
                      width: 48 * scale,
                      height: 48 * scale,
                    ),
                    SizedBox(width: 16 * scale),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            _wallets[i].$2,
                            style: authText(
                              18,
                              weight: FontWeight.w700,
                              height: 1.2,
                            ),
                          ),
                          SizedBox(height: 5 * scale),
                          Text(
                            _wallets[i].$3,
                            style: authText(
                              13,
                              color: AppColors.tone(
                                const Color(0xFF7B8AA8),
                                const Color(0xFF94A3B8),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    Icon(
                      Icons.chevron_right_rounded,
                      color: AppColors.tone(
                        const Color(0xFF7585A2),
                        const Color(0xFF94A3B8),
                      ),
                      size: 22 * scale,
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
        SizedBox(height: 22 * scale),
        Container(
          padding: EdgeInsets.all(16 * scale),
          decoration: BoxDecoration(
            color: AppColors.tone(
              const Color(0xFFF0F5FE),
              const Color(0xFF0F172A),
            ),
            borderRadius: BorderRadius.circular(14 * scale),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                Icons.lock_outline_rounded,
                color: const Color(0xFF005BFF),
                size: 20 * scale,
              ),
              SizedBox(width: 9 * scale),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      tr('Kết nối ví an toàn', 'Safe wallet connection'),
                      style: authText(13, weight: FontWeight.w600),
                    ),
                    SizedBox(height: 5 * scale),
                    Text(
                      tr(
                        'Chúng tôi chỉ yêu cầu quyền xem địa chỉ ví.\nKhông truy cập và không thể chuyển tài sản của bạn.',
                        'We only ask to see your wallet address.\nWe cannot access or move your assets.',
                      ),
                      style: authText(
                        12,
                        color: AppColors.tone(
                          const Color(0xFF7B8AA8),
                          const Color(0xFF94A3B8),
                        ),
                        height: 1.45,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ],
    ),
  );
}
