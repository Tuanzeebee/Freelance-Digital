import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../shared/widgets/store_purchase_notice.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/async_view.dart';
import '../../../shared/widgets/project_limit.dart';
import '../../jobs/presentation/widgets/job_workspace_ui.dart';
import '../../jobs/presentation/widgets/jobs_ui.dart';
import '../data/seller_repository.dart';
import '../providers/seller_providers.dart';
import 'widgets/load_more.dart';
import '../../../core/config/app_prefs.dart';

/// T9: my assets with their price and sale switch. Uploading a new asset
/// stays on web (wallet signature + on-chain registration).
class MyAssetsScreen extends ConsumerStatefulWidget {
  const MyAssetsScreen({super.key});

  @override
  ConsumerState<MyAssetsScreen> createState() => _MyAssetsScreenState();
}

class _MyAssetsScreenState extends ConsumerState<MyAssetsScreen> {
  String? _busy;

  SellerRepository get _repo => ref.read(sellerRepositoryProvider);

  void _say(String m) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(m)));

  Future<void> _run(
    String id,
    Future<void> Function() write,
    String done,
  ) async {
    setState(() => _busy = id);
    try {
      await write();
      ref
        ..invalidate(myAssetsProvider)
        ..invalidate(assetLimitProvider);
      if (mounted) _say(done);
    } on Object catch (e) {
      if (mounted && !showProjectLimitSheet(context, e)) _say(errorText(e));
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _licenses(SellerAsset a) async {
    final saved = await context.push<bool>(RouteNames.editLicensesPath(a.id));
    if (saved == true && mounted) {
      ref.invalidate(assetLimitProvider);
      _say(tr('Đã cập nhật các gói.', 'Tiers updated.'));
    }
  }

  Future<void> _details(SellerAsset a) async {
    final saved = await context.push<bool>(RouteNames.editAssetPath(a.id));
    if (saved == true && mounted) {
      _say(tr('Đã cập nhật thông tin.', 'Details updated.'));
    }
  }

  Future<void> _price(SellerAsset a) async {
    final input = TextEditingController(text: a.priceVnd?.toString() ?? '');
    final vnd = await showDialog<int>(
      context: context,
      builder: (d) => AlertDialog(
        title: Text(tr('Giá bán (VND)', 'Price (VND)')),
        content: TextField(
          key: const Key('asset-price'),
          controller: input,
          autofocus: true,
          keyboardType: TextInputType.number,
          inputFormatters: [
            FilteringTextInputFormatter.digitsOnly,
            LengthLimitingTextInputFormatter(12),
          ],
          decoration: const InputDecoration(suffixText: '₫'),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(d),
            child: Text(tr('Huỷ', 'Cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(d, int.tryParse(input.text)),
            child: Text(tr('Lưu giá', 'Save price')),
          ),
        ],
      ),
    );
    if (vnd == null || !mounted) return;
    if (vnd <= 0) {
      return _say(tr('Giá phải lớn hơn 0.', 'The price must be more than 0.'));
    }
    await _run(
      a.id,
      () => _repo.setPrice(a, vnd),
      tr('Đã cập nhật giá.', 'Price updated.'),
    );
  }

  @override
  Widget build(BuildContext context) => LoadMoreScope(
    onNearEnd: () {
      if (mounted) ref.read(myAssetsProvider.notifier).loadMore();
    },
    child: JobWorkspaceFrame(
      title: tr('Tài sản của tôi', 'My assets'),
      subtitle: storeBuildOf(context)
          ? tr(
              'Giá bán, trạng thái và chứng nhận sở hữu',
              'Prices, status and ownership proofs',
            )
          : tr(
              'Giá bán, trạng thái và chứng nhận NFT',
              'Prices, status and NFT certificates',
            ),
      backFallback: RouteNames.more,
      children: [
        if (ref.watch(assetLimitProvider).value case final limit?)
          ProjectLimitLine(
            limit: limit,
            noun: tr('tài sản đang bán', 'assets on sale'),
            whenFull: tr(
              'Tạm ngừng bán một tài sản để đăng thêm.',
              'Pause an asset to list more.',
            ),
          ),
        AsyncView(
          value: ref.watch(myAssetsProvider),
          onRetry: () => ref.invalidate(myAssetsProvider),
          data: (list) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (list.items.isEmpty)
                JobPanel(
                  child: Text(
                    storeBuildOf(context)
                        ? tr(
                            'Bạn chưa có tài sản nào. Đăng tài sản mới trên web Prova. Chứng nhận sở hữu của sản phẩm đã mua nằm trong Chi tiết đơn.',
                            'You have no assets yet. List a new asset on the Prova web. Ownership proofs for products you bought are in Order details.',
                          )
                        : tr(
                            'Bạn chưa có tài sản nào. Đăng tài sản mới trên web Prova. Chứng nhận NFT của sản phẩm đã mua nằm trong Chi tiết đơn.',
                            'You have no assets yet. List a new asset on the Prova web. NFT certificates for products you bought are in Order details.',
                          ),
                    style: workspaceText(12),
                  ),
                ),
              for (final a in list.items)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: JobPanel(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                a.title.isEmpty
                                    ? tr('Chưa đặt tên', 'Untitled')
                                    : a.title,
                                style: workspaceText(13, strong: true),
                              ),
                            ),
                            WorkspaceBadge(a.statusLabel, neutral: !a.listed),
                          ],
                        ),
                        Text(
                          a.priceVnd == null
                              ? tr('Chưa đặt giá', 'No price')
                              : formatVnd(a.priceVnd!),
                          style: workspaceText(12),
                        ),
                        if (a.statusReason.isNotEmpty)
                          Text(a.statusReason, style: workspaceText(11)),
                        Wrap(
                          spacing: 4,
                          children: [
                            TextButton(
                              onPressed: _busy == null
                                  ? () =>
                                        a.hasLicenses ? _licenses(a) : _price(a)
                                  : null,
                              child: Text(
                                a.hasLicenses
                                    ? tr(
                                        'Sửa giá theo gói',
                                        'Edit prices by tier',
                                      )
                                    : tr('Sửa giá', 'Edit price'),
                              ),
                            ),
                            TextButton(
                              onPressed: _busy == null
                                  ? () => _details(a)
                                  : null,
                              child: Text(tr('Sửa thông tin', 'Edit details')),
                            ),
                            if (a.registered)
                              TextButton(
                                onPressed: _busy == null
                                    ? () => _run(
                                        a.id,
                                        () => _repo.setListed(a.id, !a.listed),
                                        a.listed
                                            ? tr('Đã tạm ngừng bán.', 'Paused.')
                                            : tr(
                                                'Đã đăng bán.',
                                                'Listed for sale.',
                                              ),
                                      )
                                    : null,
                                child: Text(
                                  a.listed
                                      ? tr('Tạm ngừng bán', 'Paused')
                                      : tr('Đăng bán', 'List for sale'),
                                ),
                              ),
                            if (a.registered)
                              TextButton(
                                onPressed: () =>
                                    context.push(RouteNames.nftProofPath(a.id)),
                                child: Text(certificateLabel(context)),
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              LoadMoreFooter(
                loading: list.loadingMore,
                failed: list.moreFailed,
                onRetry: () =>
                    ref.read(myAssetsProvider.notifier).loadMore(retry: true),
                skeleton: const LoadMoreBlock(height: 96),
              ),
            ],
          ),
        ),
      ],
    ),
  );
}

/// The on-chain record of one asset (`/assets/:id/ownership`).
class NftProofScreen extends ConsumerWidget {
  const NftProofScreen({super.key, required this.assetId});
  final String assetId;

  @override
  Widget build(BuildContext context, WidgetRef ref) => JobWorkspaceFrame(
    title: certificateLabel(context),
    subtitle: storeBuildOf(context)
        ? tr('Bản ghi xác minh tài sản', 'Asset verification record')
        : tr('Bản ghi trên Avalanche', 'Record on Avalanche'),
    backFallback: RouteNames.more,
    children: [
      AsyncView(
        value: ref.watch(assetOwnershipProvider(assetId)),
        onRetry: () => ref.invalidate(assetOwnershipProvider(assetId)),
        data: (o) => !o.registered
            ? JobPanel(
                child: Text(
                  tr(
                    'Tài sản chưa đăng ký trên blockchain.',
                    'The asset is not registered on the blockchain yet.',
                  ),
                  style: workspaceText(12),
                ),
              )
            : JobPanel(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (final (label, value) in [
                      (
                        tr('Mạng', 'Network'),
                        storeBuildOf(context)
                            ? tr('Mạng thử nghiệm', 'Test network')
                            : o.chainId == 43113
                            ? 'Avalanche Fuji (demo)'
                            : 'Chain ${o.chainId}',
                      ),
                      (tr('Hợp đồng', 'Contract'), o.contract),
                      (tr('Mã tài sản', 'Asset ID'), o.onchainAssetId),
                      (tr('Hash nội dung', 'Content hash'), o.contentHash),
                      (tr('Ví sở hữu', 'Owner wallet'), o.ownerWallet),
                      (tr('Giao dịch', 'Transaction'), o.txHash),
                      if (o.registeredAt case final at?)
                        (
                          tr('Đăng ký lúc', 'Registered at'),
                          formatDateTime(at.toLocal()),
                        ),
                    ])
                      if (value.isNotEmpty)
                        ListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          title: Text(label, style: workspaceText(11)),
                          subtitle: SelectableText(
                            value,
                            style: workspaceText(12, strong: true),
                          ),
                          trailing: IconButton(
                            tooltip: tr('Sao chép $label', 'Copy $label'),
                            icon: const Icon(Icons.copy_rounded, size: 18),
                            onPressed: () async {
                              await Clipboard.setData(
                                ClipboardData(text: value),
                              );
                              if (context.mounted) {
                                ScaffoldMessenger.of(context)
                                  ..hideCurrentSnackBar()
                                  ..showSnackBar(
                                    SnackBar(
                                      content: Text(
                                        tr('Đã sao chép.', 'Copied.'),
                                      ),
                                    ),
                                  );
                              }
                            },
                          ),
                        ),
                    if (o.explorerTxUrl.isNotEmpty)
                      Text(
                        tr(
                          'Tra cứu: ${o.explorerTxUrl}',
                          'Look up: ${o.explorerTxUrl}',
                        ),
                        style: workspaceText(11),
                      ),
                  ],
                ),
              ),
      ),
    ],
  );
}

/// Play build wording (ADR-055): an ownership proof, not an NFT.
String certificateLabel(BuildContext context) => storeBuildOf(context)
    ? tr('Chứng nhận sở hữu', 'Ownership proof')
    : tr('Chứng nhận NFT', 'NFT certificate');
