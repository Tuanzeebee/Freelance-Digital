import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../inbox/data/inbox_preview.dart';
import '../../marketplace/data/marketplace_preview.dart';
import '../../marketplace/presentation/widgets/asset_thumb.dart';
import 'widgets/product_media.dart';

/// Product detail measured from the 353 × 817 reference, without device chrome.
class ProjectDetailScreen extends StatefulWidget {
  const ProjectDetailScreen({super.key, this.asset, this.inbox});

  final MarketAsset? asset;
  final InboxPreview? inbox;

  @override
  State<ProjectDetailScreen> createState() => _ProjectDetailScreenState();
}

class _ProjectDetailScreenState extends State<ProjectDetailScreen> {
  bool _favourite = false;
  bool _following = false;
  bool _expanded = false;
  int _previewIndex = 0;
  static const _referenceAssetId = 'a1';
  static const _referenceTitle =
      'Bộ mã nguồn website bán hàng\nhiện đại (Laravel + Vue.js)';
  static const _referenceTechnologies = <String>[
    'Laravel',
    'Vue.js',
    'MySQL',
    'E-commerce',
    'Responsive'
  ];
  static const _previews = <(Rect, Rect)>[
    (Rect.fromLTWH(29, 92, 324, 200), Rect.fromLTWH(33, 311, 46, 36)),
    (Rect.fromLTWH(99, 310, 44, 38), Rect.fromLTWH(99, 310, 44, 38)),
    (Rect.fromLTWH(162, 310, 44, 38), Rect.fromLTWH(162, 310, 44, 38)),
    (Rect.fromLTWH(227, 310, 42, 38), Rect.fromLTWH(227, 310, 42, 38)),
    (Rect.fromLTWH(290, 310, 47, 38), Rect.fromLTWH(290, 310, 47, 38)),
    // shortcut: use a phone detail from the supplied image until full asset media is available.
    (Rect.fromLTWH(269, 145, 78, 140), Rect.fromLTWH(269, 145, 78, 140)),
  ];

  bool get _isReference =>
      widget.asset == null || widget.asset!.id == _referenceAssetId;

  String get _title => widget.asset?.title ?? _referenceTitle;

  TextStyle _text(double size,
          {FontWeight weight = FontWeight.w400,
          Color color = const Color(0xFF071330),
          double height = 1.3}) =>
      AppTypography.sized(size)
          .copyWith(fontWeight: weight, color: color, height: height);

  @override
  Widget build(BuildContext context) {
    final scale = MediaQuery.sizeOf(context).width / 353;
    final inset = EdgeInsets.symmetric(horizontal: 20 * scale);
    final asset = widget.asset;
    final isReference = _isReference;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark.copyWith(
          statusBarColor: Colors.transparent,
          systemNavigationBarColor: Colors.white,
          systemNavigationBarIconBrightness: Brightness.dark),
      child: Scaffold(
        backgroundColor: Colors.white,
        body: SingleChildScrollView(
          padding: EdgeInsets.only(
              top: math.max(46 * scale, MediaQuery.paddingOf(context).top),
              bottom: 16 * scale),
          child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Padding(
                    padding: inset,
                    child: SizedBox(
                      height: 34 * scale,
                      child: Row(children: <Widget>[
                        _headerButton(
                            Icons.arrow_back_rounded,
                            'Quay lại',
                            scale,
                            () => context.canPop()
                                ? context.pop()
                                : context.go(RouteNames.home)),
                        const Spacer(),
                        _headerButton(
                            _favourite
                                ? Icons.favorite_rounded
                                : Icons.favorite_border_rounded,
                            _favourite ? 'Bỏ yêu thích' : 'Yêu thích',
                            scale,
                            () => setState(() => _favourite = !_favourite)),
                        SizedBox(width: 6 * scale),
                        _headerButton(Icons.ios_share_rounded, 'Chia sẻ', scale,
                            () async {
                          await Clipboard.setData(ClipboardData(text: _title));
                          if (context.mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(
                                    content:
                                        Text('Đã sao chép tên sản phẩm.')));
                          }
                        }),
                      ]),
                    )),
                SizedBox(height: 12 * scale),
                Padding(
                    padding: inset,
                    child: SizedBox(
                      height: 200 * scale,
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(10 * scale),
                        child: !isReference && asset != null
                            ? Semantics(
                                image: true,
                                label: 'Ảnh sản phẩm',
                                child: AssetThumb(asset.kind,
                                    scale: scale,
                                    coverAsset: asset.coverAsset,
                                    fit: BoxFit.cover),
                              )
                            : Stack(children: <Widget>[
                                Positioned.fill(
                                    child: Semantics(
                                  image: true,
                                  label:
                                      'Ảnh sản phẩm ${_previewIndex + 1} trên 6',
                                  child: ProductMedia(
                                      region: _previews[_previewIndex].$1,
                                      width: (353 - 40) * scale,
                                      height: 200 * scale),
                                )),
                                Positioned(
                                    right: 0,
                                    bottom: 10 * scale,
                                    child: Container(
                                      width: 40 * scale,
                                      height: 27 * scale,
                                      alignment: Alignment.center,
                                      decoration: BoxDecoration(
                                          color: const Color(0xFF505867),
                                          borderRadius:
                                              BorderRadius.circular(5 * scale)),
                                      child: Text('${_previewIndex + 1}/6',
                                          style:
                                              _text(12, color: Colors.white)),
                                    )),
                              ]),
                      ),
                    )),
                if (isReference) ...[
                  SizedBox(height: 15 * scale),
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    padding: inset,
                    child: Row(
                        children: List<Widget>.generate(
                            _previews.length,
                            (int i) => Padding(
                                  padding: EdgeInsets.only(right: 11 * scale),
                                  child: Semantics(
                                    selected: i == _previewIndex,
                                    button: true,
                                    label: 'Xem ảnh ${i + 1}',
                                    child: InkWell(
                                      onTap: () =>
                                          setState(() => _previewIndex = i),
                                      borderRadius:
                                          BorderRadius.circular(6 * scale),
                                      child: Container(
                                        width: 54 * scale,
                                        height: 45 * scale,
                                        padding: EdgeInsets.all(2 * scale),
                                        decoration: BoxDecoration(
                                            borderRadius: BorderRadius.circular(
                                                6 * scale),
                                            border: Border.all(
                                                color: i == _previewIndex
                                                    ? const Color(0xFF0067FF)
                                                    : const Color(0xFFE6EBF4),
                                                width: 1.5 * scale)),
                                        child: ClipRRect(
                                            borderRadius: BorderRadius.circular(
                                                3 * scale),
                                            child: ProductMedia(
                                                region: _previews[i].$2,
                                                width: 50 * scale,
                                                height: 41 * scale)),
                                      ),
                                    ),
                                  ),
                                ))),
                  ),
                ],
                SizedBox(height: 14 * scale),
                Padding(
                    padding: inset,
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: <Widget>[
                          Text(_title,
                              style: _text(18,
                                  weight: FontWeight.w700, height: 1.39)),
                          SizedBox(height: 5 * scale),
                          Wrap(
                              spacing: 18 * scale,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: <Widget>[
                                Text(formatVnd(asset?.priceVnd ?? 1490000),
                                    style: AppTypography.sized(20,
                                            base: AppTypography.price)
                                        .copyWith(
                                            color: const Color(0xFF0067FF))),
                                if (isReference) ...[
                                  Text('2.000.000đ',
                                      style: _text(14,
                                              color: const Color(0xFF98A5BF))
                                          .copyWith(
                                              decoration:
                                                  TextDecoration.lineThrough)),
                                  Container(
                                    padding: EdgeInsets.symmetric(
                                        horizontal: 8 * scale,
                                        vertical: 3 * scale),
                                    decoration: BoxDecoration(
                                        color: const Color(0xFFE4F9EF),
                                        borderRadius:
                                            BorderRadius.circular(5 * scale)),
                                    child: Text('-26%',
                                        style: _text(12,
                                            color: const Color(0xFF00A875),
                                            weight: FontWeight.w600)),
                                  ),
                                ],
                              ]),
                          SizedBox(height: 17 * scale),
                          Row(children: <Widget>[
                            if (isReference)
                              ClipOval(
                                  child: ProductMedia(
                                      region:
                                          const Rect.fromLTWH(29, 463, 44, 44),
                                      width: 44 * scale,
                                      height: 44 * scale))
                            else
                              CircleAvatar(
                                radius: 22 * scale,
                                backgroundColor: AppColors.surfaceSecondary,
                                foregroundColor: AppColors.primary,
                                child: const Icon(Icons.storefront_outlined),
                              ),
                            SizedBox(width: 11 * scale),
                            Expanded(
                                child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: <Widget>[
                                  Row(children: <Widget>[
                                    Flexible(
                                        child: Text(
                                            asset?.seller ?? 'DevStudio',
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: _text(14,
                                                weight: FontWeight.w600))),
                                    if (isReference) ...[
                                      SizedBox(width: 4 * scale),
                                      Icon(Icons.verified_rounded,
                                          size: 14 * scale,
                                          color: const Color(0xFF0067FF)),
                                    ],
                                  ]),
                                  SizedBox(height: 4 * scale),
                                  Text(
                                      isReference
                                          ? 'Freelancer • 312 sản phẩm'
                                          : 'Người bán',
                                      style: _text(12,
                                          color: const Color(0xFF7281A0))),
                                ])),
                            SizedBox(width: 6 * scale),
                            OutlinedButton(
                              onPressed: () =>
                                  setState(() => _following = !_following),
                              style: OutlinedButton.styleFrom(
                                  foregroundColor: const Color(0xFF0067FF),
                                  padding: EdgeInsets.symmetric(
                                      horizontal: 12 * scale),
                                  minimumSize: Size(78 * scale, 30 * scale),
                                  side: const BorderSide(
                                      color: Color(0xFF8FBDFF)),
                                  shape: RoundedRectangleBorder(
                                      borderRadius:
                                          BorderRadius.circular(8 * scale)),
                                  textStyle:
                                      _text(11, weight: FontWeight.w600)),
                              child: Text(
                                  _following ? 'Đang theo dõi' : 'Theo dõi'),
                            ),
                          ]),
                          if (isReference) ...[
                            SizedBox(height: 8 * scale),
                            SingleChildScrollView(
                              scrollDirection: Axis.horizontal,
                              child: Row(children: <Widget>[
                                Icon(Icons.star_rounded,
                                    color: const Color(0xFFFFB10B),
                                    size: 16 * scale),
                                SizedBox(width: 3 * scale),
                                Text.rich(TextSpan(children: <TextSpan>[
                                  TextSpan(
                                      text: '4.8',
                                      style:
                                          _text(11.5, weight: FontWeight.w600)),
                                  TextSpan(
                                      text: ' (124 đánh giá)',
                                      style: _text(11.5,
                                          color: const Color(0xFF7281A0))),
                                ])),
                                _divider(scale),
                                Icon(Icons.inventory_2_outlined,
                                    size: 13 * scale,
                                    color: const Color(0xFF7281A0)),
                                SizedBox(width: 4 * scale),
                                Text('Đã bán 320+',
                                    style: _text(11.5,
                                        color: const Color(0xFF7281A0))),
                                _divider(scale),
                                Icon(Icons.schedule_outlined,
                                    size: 13 * scale,
                                    color: const Color(0xFF7281A0)),
                                SizedBox(width: 4 * scale),
                                Text('Phản hồi <1h',
                                    style: _text(11.5,
                                        color: const Color(0xFF7281A0))),
                              ]),
                            ),
                          ],
                          SizedBox(height: 9 * scale),
                          SingleChildScrollView(
                            scrollDirection: Axis.horizontal,
                            child: Row(children: <Widget>[
                              for (final tag in (isReference
                                  ? _referenceTechnologies
                                  : asset!.tags))
                                Container(
                                  margin: EdgeInsets.only(right: 5 * scale),
                                  padding: EdgeInsets.symmetric(
                                      horizontal: 10 * scale,
                                      vertical: 4 * scale),
                                  decoration: BoxDecoration(
                                      color: const Color(0xFFF0F3F9),
                                      borderRadius:
                                          BorderRadius.circular(12 * scale)),
                                  child: Text(tag,
                                      style: _text(10.5,
                                          color: const Color(0xFF536589))),
                                ),
                            ]),
                          ),
                          if (isReference || (asset?.onchain ?? false)) ...[
                            SizedBox(height: 13 * scale),
                            Container(
                              padding: EdgeInsets.symmetric(
                                  vertical: 14 * scale, horizontal: 13 * scale),
                              decoration: BoxDecoration(
                                  color: const Color(0xFFEBF3FF),
                                  borderRadius:
                                      BorderRadius.circular(13 * scale)),
                              child: Column(children: <Widget>[
                                _trustRow(
                                    Icons.verified_user_outlined,
                                    'Đã đăng ký trên blockchain',
                                    'Xác thực quyền sở hữu, minh bạch và không thể giả mạo.',
                                    scale),
                                if (isReference) ...[
                                  SizedBox(height: 7 * scale),
                                  _trustRow(
                                      Icons.auto_awesome_rounded,
                                      'Đã kiểm tra trùng lặp bằng AI',
                                      'Đảm bảo mã nguồn nguyên bản, an toàn sử dụng.',
                                      scale),
                                ],
                              ]),
                            ),
                          ],
                          SizedBox(height: 21 * scale),
                          if (!isReference && asset != null) ...[
                            Text('Thông tin sản phẩm',
                                style: _text(14, weight: FontWeight.w700)),
                            SizedBox(height: 9 * scale),
                            Text('Loại tài sản · ${asset.kind.label}',
                                style: _text(12.5)),
                            SizedBox(height: 4 * scale),
                            Text('Giấy phép · ${asset.license.label}',
                                style: _text(12.5)),
                          ] else ...[
                            Row(children: <Widget>[
                              Expanded(
                                  child: Text('Mô tả sản phẩm',
                                      style:
                                          _text(14, weight: FontWeight.w700))),
                              InkWell(
                                  onTap: () =>
                                      setState(() => _expanded = !_expanded),
                                  child: Text(
                                      _expanded ? 'Thu gọn' : 'Xem thêm',
                                      style: _text(12,
                                          weight: FontWeight.w600,
                                          color: const Color(0xFF0067FF)))),
                            ]),
                            SizedBox(height: 9 * scale),
                            Text(
                                'Bộ mã nguồn website bán hàng hiện đại, xây dựng với Laravel và Vue.js. '
                                'Giao diện đẹp, tối ưu SEO, dễ tùy chỉnh và phù hợp với các cửa hàng trực tuyến.',
                                maxLines: _expanded ? null : 2,
                                overflow:
                                    _expanded ? null : TextOverflow.ellipsis,
                                style: _text(12.5,
                                    color: const Color(0xFF7281A0),
                                    height: 1.5)),
                          ],
                        ])),
              ]),
        ),
        bottomNavigationBar: _purchaseBar(context, scale, inset),
      ),
    );
  }

  Widget _headerButton(IconData icon, String tooltip, double scale,
          VoidCallback onPressed) =>
      SizedBox(
          width: 34 * scale,
          height: 34 * scale,
          child: IconButton.filled(
            onPressed: onPressed,
            tooltip: tooltip,
            padding: EdgeInsets.zero,
            style: IconButton.styleFrom(
                backgroundColor: const Color(0xFFFAFBFD),
                foregroundColor: const Color(0xFF071330)),
            icon: Icon(icon, size: 21 * scale),
          ));

  Widget _divider(double scale) => Container(
      width: 1,
      height: 14 * scale,
      margin: EdgeInsets.symmetric(horizontal: 13 * scale),
      color: const Color(0xFFE5EAF3));

  Widget _trustRow(
          IconData icon, String title, String subtitle, double scale) =>
      Row(children: <Widget>[
        Container(
            width: 34 * scale,
            height: 34 * scale,
            decoration: const BoxDecoration(
                color: Color(0xFFDCEBFF), shape: BoxShape.circle),
            child:
                Icon(icon, size: 23 * scale, color: const Color(0xFF0067FF))),
        SizedBox(width: 9 * scale),
        Expanded(
            child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
              Text(title, style: _text(11.5, weight: FontWeight.w700)),
              SizedBox(height: 3 * scale),
              Text(subtitle,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: _text(9.5, color: const Color(0xFF7281A0))),
            ])),
        SizedBox(width: 4 * scale),
        Icon(Icons.chevron_right_rounded,
            size: 17 * scale, color: const Color(0xFF7281A0)),
      ]);

  Widget _purchaseBar(BuildContext context, double scale, EdgeInsets inset) =>
      DecoratedBox(
        decoration: const BoxDecoration(
            color: Colors.white,
            border: Border(top: BorderSide(color: Color(0xFFF0F3F8)))),
        child: SafeArea(
            top: false,
            child: Padding(
              padding: inset.add(EdgeInsets.symmetric(vertical: 8 * scale)),
              child: Row(children: <Widget>[
                SizedBox(
                    width: 50 * scale,
                    height: 52 * scale,
                    child: IconButton(
                      onPressed: _isReference || widget.inbox != null
                          ? () => _openChat(context)
                          : null,
                      tooltip: 'Nhắn tin',
                      icon: Icon(Icons.sms_outlined,
                          size: 22 * scale, color: const Color(0xFF0067FF)),
                      style: IconButton.styleFrom(
                          backgroundColor: const Color(0xFFF5F7FB),
                          disabledBackgroundColor: const Color(0xFFF5F7FB),
                          shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(13 * scale))),
                    )),
                SizedBox(width: 12 * scale),
                Expanded(
                    child: FilledButton.icon(
                  onPressed: () => context.push(RouteNames.checkoutPath(
                      widget.asset?.id ?? _referenceAssetId)),
                  icon: Icon(Icons.shopping_bag_outlined, size: 21 * scale),
                  label: const Text('Mua ngay'),
                  style: FilledButton.styleFrom(
                      backgroundColor: const Color(0xFF0B67FF),
                      foregroundColor: Colors.white,
                      minimumSize: Size.fromHeight(52 * scale),
                      padding: EdgeInsets.symmetric(vertical: 14 * scale),
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(13 * scale)),
                      textStyle: _text(14, weight: FontWeight.w600)),
                )),
              ]),
            )),
      );

  void _openChat(BuildContext context) {
    if (_isReference) {
      context.push(RouteNames.chatThreadPath('devstudio'));
      return;
    }
    final asset = widget.asset!;
    final thread = widget.inbox!.openConversation(
      id: 'listing-${asset.id}',
      name: asset.seller,
      subject: asset.title,
    );
    context.push(RouteNames.chatThreadPath(thread.id));
  }
}
