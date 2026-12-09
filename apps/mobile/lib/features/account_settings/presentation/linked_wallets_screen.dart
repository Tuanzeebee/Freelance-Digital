import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/providers/core_providers.dart';
import '../../auth/data/auth_session.dart';
import '../../auth/data/me.dart';
import '../../auth/data/wallet_connector.dart';
import '../../auth/presentation/widgets/login_reference_icon.dart';
import '../../auth/providers/me_provider.dart';
import '../../home/presentation/widgets/home_icons.dart';
import '../../inbox/data/inbox_preview.dart';
import 'widgets/account_settings_ui.dart';
import '../../../core/config/app_prefs.dart';

/// Wallets linked to the account (T14), as web `LinkedWalletsPanel`.
class LinkedWalletsScreen extends ConsumerStatefulWidget {
  const LinkedWalletsScreen({super.key, required this.inbox});

  final InboxPreview inbox;

  @override
  ConsumerState<LinkedWalletsScreen> createState() =>
      _LinkedWalletsScreenState();
}

/// Brand artwork inside `login_reference.png`, as on the wallet login screen.
const _brandIcon = {
  WalletBrand.core: Rect.fromLTWH(180, 1025, 49, 48),
  WalletBrand.metamask: Rect.fromLTWH(404, 1027, 47, 45),
  WalletBrand.okx: Rect.fromLTWH(633, 1025, 51, 48),
};

String shortAddress(String address) => address.length > 12
    ? '${address.substring(0, 6)}…${address.substring(address.length - 4)}'
    : address;

class _LinkedWalletsScreenState extends ConsumerState<LinkedWalletsScreen> {
  bool _busy = false;

  Future<void> _guard(Future<void> Function() action) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await action();
    } on AuthFailure catch (e) {
      if (!e.isCancelled) _say(e.message);
    } on ApiException catch (e) {
      _say(e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _say(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _link() async {
    final wallets = ref.read(authControllerProvider).wallets;
    if (!wallets.configured) {
      return _say(
        tr('Liên kết ví sẽ sớm khả dụng.', 'Wallet linking is coming soon.'),
      );
    }
    final brand = await showModalBottomSheet<WalletBrand>(
      context: context,
      showDragHandle: true,
      builder: (sheet) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final brand in WalletBrand.values)
              ListTile(
                leading: LoginReferenceIcon(
                  region: _brandIcon[brand]!,
                  width: 32,
                  height: 32,
                ),
                title: Text(brand.label),
                onTap: () => Navigator.pop(sheet, brand),
              ),
          ],
        ),
      ),
    );
    if (brand == null) return;
    await _guard(() async {
      final repo = ref.read(meRepositoryProvider);
      final address = await wallets.connect(brand);
      final message = await repo.walletLinkNonce(address, fujiChainId);
      final signature = await wallets.personalSign(message, address);
      await repo.linkWallet(message, signature, brand.api);
      await ref.read(currentMeProvider.notifier).reload();
    });
  }

  Future<void> _unlink(LinkedWallet wallet) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(tr('Gỡ ví này?', 'Remove this wallet?')),
        content: Text(
          tr(
            'Ví ${shortAddress(wallet.address)} sẽ không còn đăng nhập được vào tài khoản.',
            'Wallet ${shortAddress(wallet.address)} will no longer sign in to this account.',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialog, false),
            child: Text(tr('Huỷ', 'Cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialog, true),
            child: Text(tr('Gỡ ví', 'Remove wallet')),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    await _guard(() async {
      await ref.read(meRepositoryProvider).unlinkWallet(wallet.id);
      // The access token carries the primary wallet.
      if (wallet.primary) await ref.read(authControllerProvider).refresh();
      await ref.read(currentMeProvider.notifier).reload();
    });
  }

  @override
  Widget build(BuildContext context) {
    final me = ref.watch(currentMeProvider);
    return AccountSettingsFrame(
      inbox: widget.inbox,
      title: tr('Ví đã liên kết', 'Linked wallets'),
      description: tr(
        'Ví dùng để đăng nhập và nhận NFT trên Prova.',
        'Wallets used to sign in and receive NFTs on Prova.',
      ),
      footer: AccountAction(
        tr('Liên kết ví', 'Link wallet'),
        onPressed: _busy ? null : _link,
      ),
      child: me.when(
        loading: () => const Padding(
          padding: EdgeInsets.all(24),
          child: Center(child: CircularProgressIndicator()),
        ),
        error: (_, _) => Column(
          children: [
            Text(
              tr('Chưa tải được danh sách ví.', 'Could not load your wallets.'),
            ),
            TextButton(
              onPressed: () => ref.read(currentMeProvider.notifier).reload(),
              child: Text(tr('Thử lại', 'Try again')),
            ),
          ],
        ),
        data: (me) => me == null || me.wallets.isEmpty
            ? AccountPanel(
                child: Text(tr('Chưa liên kết ví nào.', 'No wallets linked.')),
              )
            : Column(
                children: [
                  for (final wallet in me.wallets) ...[
                    _WalletRow(
                      wallet: wallet,
                      onUnlink: _busy ? null : () => _unlink(wallet),
                    ),
                    const SizedBox(height: 10),
                  ],
                ],
              ),
      ),
    );
  }
}

class _WalletRow extends StatelessWidget {
  const _WalletRow({required this.wallet, required this.onUnlink});

  final LinkedWallet wallet;
  final VoidCallback? onUnlink;

  @override
  Widget build(BuildContext context) {
    final brand = WalletBrand.values.asNameMap()[wallet.type];
    final linked = wallet.linkedAt?.toLocal();
    final details = [
      brand?.label ?? tr('Ví', 'Wallet'),
      if (linked != null)
        tr(
          'Liên kết ${_two(linked.day)}/${_two(linked.month)}/${linked.year}',
          'Linked ${_two(linked.day)}/${_two(linked.month)}/${linked.year}',
        ),
    ].join(' · ');
    final short = shortAddress(wallet.address);
    return AccountPanel(
      child: Row(
        children: [
          brand == null
              ? const Icon(HomeIcons.wallet, size: 32, color: AppColors.primary)
              : LoginReferenceIcon(
                  region: _brandIcon[brand]!,
                  width: 32,
                  height: 32,
                ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(short, style: AppTypography.labelLG),
                    if (wallet.primary)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: AppColors.primary.withValues(alpha: 0.1),
                          borderRadius: AppRadius.cardSM,
                        ),
                        child: Text(
                          tr('Chính', 'Primary'),
                          style: AppTypography.bodySM.copyWith(
                            color: AppColors.primary,
                          ),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 2),
                Text(details, style: AppTypography.bodySM),
              ],
            ),
          ),
          TextButton(
            onPressed: onUnlink,
            child: Text(
              tr('Gỡ', 'Remove'),
              semanticsLabel: tr('Gỡ ví $short', 'Remove wallet $short'),
            ),
          ),
        ],
      ),
    );
  }
}

String _two(int n) => n.toString().padLeft(2, '0');
