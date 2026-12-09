import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../shared/widgets/app_text.dart';
import '../../../../core/config/app_prefs.dart';

class ProductMedia extends StatelessWidget {
  const ProductMedia(this.name, {super.key, this.fit = BoxFit.cover});

  final String name;
  final BoxFit fit;

  @override
  Widget build(BuildContext context) => Image.asset(
    'assets/images/product/$name.png',
    fit: fit,
    excludeFromSemantics: true,
  );
}

class ProductGallery extends StatefulWidget {
  const ProductGallery({super.key, this.cover});

  /// Other listings can show their own cover or category placeholder.
  final Widget? cover;

  @override
  State<ProductGallery> createState() => _ProductGalleryState();
}

class _ProductGalleryState extends State<ProductGallery> {
  static const _photos = [
    'storefront',
    'catalog',
    'product',
    'dashboard',
    'source',
    'mobile',
  ];
  static const _thumbWidth = 56.0;
  static const _thumbGap = 7.0;
  final _pages = PageController();
  final _thumbnails = ScrollController();
  int _selected = 0;

  @override
  void dispose() {
    _pages.dispose();
    _thumbnails.dispose();
    super.dispose();
  }

  void _select(int index) {
    setState(() => _selected = index);
    if (!_thumbnails.hasClients) return;
    final position = _thumbnails.position;
    final start = index * (_thumbWidth + _thumbGap);
    final end = start + _thumbWidth;
    final target = start < position.pixels
        ? start
        : end > position.pixels + position.viewportDimension
        ? end - position.viewportDimension
        : position.pixels;
    if (target != position.pixels) {
      _thumbnails.animateTo(
        target.clamp(0.0, position.maxScrollExtent),
        duration: const Duration(milliseconds: 160),
        curve: Curves.easeOut,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final cover = widget.cover;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AspectRatio(
          aspectRatio: 754 / 396,
          child: ClipRRect(
            borderRadius: AppRadius.cardMD,
            child: cover != null
                ? Semantics(
                    image: true,
                    label: tr('Ảnh sản phẩm', 'Product image'),
                    child: cover,
                  )
                : PageView.builder(
                    controller: _pages,
                    itemCount: _photos.length,
                    onPageChanged: _select,
                    itemBuilder: (context, index) => LayoutBuilder(
                      builder: (context, constraints) => Stack(
                        fit: StackFit.expand,
                        children: [
                          Semantics(
                            image: true,
                            label: tr(
                              'Ảnh sản phẩm ${index + 1} trên ${_photos.length}',
                              'Product image ${index + 1} of ${_photos.length}',
                            ),
                            child: ColoredBox(
                              color: AppColors.surfaceSecondary,
                              child: ProductMedia(
                                _photos[index],
                                fit: index == 0 ? BoxFit.cover : BoxFit.contain,
                              ),
                            ),
                          ),
                          Positioned(
                            right: constraints.maxWidth * .025,
                            bottom: constraints.maxHeight * .048,
                            child: Container(
                              constraints: BoxConstraints(
                                minWidth: constraints.maxWidth * .11,
                                minHeight: constraints.maxHeight * .12,
                              ),
                              alignment: Alignment.center,
                              padding: const EdgeInsets.symmetric(
                                horizontal: 6,
                              ),
                              decoration: BoxDecoration(
                                color: AppColors.gradientDarkMid,
                                borderRadius: AppRadius.chip,
                              ),
                              child: AppText.labelSM(
                                '${index + 1} / ${_photos.length}',
                                color: AppColors.textOnDark,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
          ),
        ),
        if (cover == null) ...[
          const SizedBox(height: 9),
          SingleChildScrollView(
            controller: _thumbnails,
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (final (index, photo) in _photos.indexed) ...[
                  if (index != 0) const SizedBox(width: _thumbGap),
                  Semantics(
                    label: tr(
                      'Xem ảnh ${index + 1}',
                      'View image ${index + 1}',
                    ),
                    selected: _selected == index,
                    button: true,
                    child: InkWell(
                      borderRadius: AppRadius.cardSM,
                      onTap: () => _pages.jumpToPage(index),
                      child: Container(
                        width: _thumbWidth,
                        height: 44,
                        padding: const EdgeInsets.all(3),
                        decoration: BoxDecoration(
                          color: AppColors.surface,
                          borderRadius: AppRadius.cardSM,
                          border: Border.all(
                            color: _selected == index
                                ? AppColors.primary
                                : AppColors.border,
                            width: _selected == index ? 2 : 1,
                          ),
                        ),
                        child: ClipRRect(
                          borderRadius: BorderRadius.circular(AppRadius.xs),
                          child: ProductMedia(
                            index == 0 ? 'storefront-thumb' : photo,
                            fit: index == 5 ? BoxFit.contain : BoxFit.cover,
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ],
    );
  }
}
