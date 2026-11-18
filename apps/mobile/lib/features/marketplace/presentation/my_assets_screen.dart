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
      _say('Đã cập nhật các gói.');
    }
  }

  Future<void> _details(SellerAsset a) async {
    final saved = await context.push<bool>(RouteNames.editAssetPath(a.id));
    if (saved == true && mounted) _say('Đã cập nhật thông tin.');
  }

  Future<void> _price(SellerAsset a) async {
    final input = TextEditingController(text: a.priceVnd?.toString() ?? '');
    final vnd = await showDialog<int>(
      context: context,
      builder: (d) => AlertDialog(
        title: const Text('Giá bán (VND)'),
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
            child: const Text('Huỷ'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(d, int.tryParse(input.text)),
            child: const Text('Lưu giá'),
          ),
        ],
      ),
    );
    if (vnd == null || !mounted) return;
    if (vnd <= 0) return _say('Giá phải lớn hơn 0.');
    await _run(a.id, () => _repo.setPrice(a, vnd), 'Đã cập nhật giá.');
  }

  @override
  Widget build(BuildContext context) => LoadMoreScope(
    onNearEnd: () {
      if (mounted) ref.read(myAssetsProvider.notifier).loadMore();
    },
    child: JobWorkspaceFrame(
      title: 'Tài sản của tôi',
      subtitle: 'Giá bán, trạng thái và chứng nhận NFT',
      backFallback: RouteNames.more,
      children: [
        if (ref.watch(assetLimitProvider).value case final limit?)
          ProjectLimitLine(
            limit: limit,
            noun: 'tài sản đang bán',
            whenFull: 'Tạm ngừng bán một tài sản để đăng thêm.',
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
                    'Bạn chưa có tài sản nào. Đăng tài sản mới trên web Prova. '
                    'Chứng nhận NFT của sản phẩm đã mua nằm trong Chi tiết đơn.',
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
                                a.title.isEmpty ? 'Chưa đặt tên' : a.title,
                                style: workspaceText(13, strong: true),
                              ),
                            ),
                            WorkspaceBadge(a.statusLabel, neutral: !a.listed),
                          ],
                        ),
                        Text(
                          a.priceVnd == null
                              ? 'Chưa đặt giá'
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
                                a.hasLicenses ? 'Sửa giá theo gói' : 'Sửa giá',
                              ),
                            ),
                            TextButton(
                              onPressed: _busy == null
                                  ? () => _details(a)
                                  : null,
                              child: const Text('Sửa thông tin'),
                            ),
                            if (a.registered)
                              TextButton(
                                onPressed: _busy == null
                                    ? () => _run(
                                        a.id,
                                        () => _repo.setListed(a.id, !a.listed),
                                        a.listed
                                            ? 'Đã tạm ngừng bán.'
                                            : 'Đã đăng bán.',
                                      )
                                    : null,
                                child: Text(
                                  a.listed ? 'Tạm ngừng bán' : 'Đăng bán',
                                ),
                              ),
                            if (a.registered)
                              TextButton(
                                onPressed: () =>
                                    context.push(RouteNames.nftProofPath(a.id)),
                                child: const Text('Chứng nhận NFT'),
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
    title: 'Chứng nhận NFT',
    subtitle: storeBuildOf(context)
        ? 'Bản ghi xác minh tài sản'
        : 'Bản ghi trên Avalanche',
    backFallback: RouteNames.more,
    children: [
      AsyncView(
        value: ref.watch(assetOwnershipProvider(assetId)),
        onRetry: () => ref.invalidate(assetOwnershipProvider(assetId)),
        data: (o) => !o.registered
            ? JobPanel(
                child: Text(
                  'Tài sản chưa đăng ký on-chain.',
                  style: workspaceText(12),
                ),
              )
            : JobPanel(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (final (label, value) in [
                      (
                        'Mạng',
                        storeBuildOf(context)
                            ? 'Mạng thử nghiệm'
                            : o.chainId == 43113
                            ? 'Avalanche Fuji (demo)'
                            : 'Chain ${o.chainId}',
                      ),
                      ('Hợp đồng', o.contract),
                      ('Mã tài sản', o.onchainAssetId),
                      ('Hash nội dung', o.contentHash),
                      ('Ví sở hữu', o.ownerWallet),
                      ('Giao dịch', o.txHash),
                      if (o.registeredAt case final at?)
                        ('Đăng ký lúc', formatDateTime(at.toLocal())),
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
                            tooltip: 'Sao chép $label',
                            icon: const Icon(Icons.copy_rounded, size: 18),
                            onPressed: () async {
                              await Clipboard.setData(
                                ClipboardData(text: value),
                              );
                              if (context.mounted) {
                                ScaffoldMessenger.of(context)
                                  ..hideCurrentSnackBar()
                                  ..showSnackBar(
                                    const SnackBar(
                                      content: Text('Đã sao chép.'),
                                    ),
                                  );
                              }
                            },
                          ),
                        ),
                    if (o.explorerTxUrl.isNotEmpty)
                      Text(
                        'Tra cứu: ${o.explorerTxUrl}',
                        style: workspaceText(11),
                      ),
                  ],
                ),
              ),
      ),
    ],
  );
}
