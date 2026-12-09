import '../../../core/config/app_prefs.dart';

/// License tiers (ADR-050, web `lib/licenses.ts`): names, what each allows and
/// the terms printed on a certificate. Draft wording, reviewed before real use.
const licenseTiers = ['personal', 'commercial', 'extended'];

String tierName(String tier) => switch (tier) {
  'personal' => tr('Cá nhân', 'Personal'),
  'commercial' => tr('Thương mại', 'Commercial'),
  'extended' => tr('Mở rộng', 'Extended'),
  _ => tier,
};

String get _resaleFile => tr(
  'Bán lại, chia sẻ hoặc phát tán file gốc',
  'Resell, share or distribute the original files',
);
String get _thirdParty =>
    tr('Vi phạm quyền của bên thứ ba', 'Infringe third-party rights');

/// What a holder may and may not do under [tier] (ADR-050 D2).
({List<String> can, List<String> cannot}) tierRights(String tier) =>
    switch (tier) {
      'commercial' => (
        can: [
          tr(
            'Dùng trong 1 sản phẩm cuối thương mại (ghi tên dự án khi mua)',
            'Use in 1 commercial end product (name the project when buying)',
          ),
          tr(
            'Làm sản phẩm đó cho khách hàng của bạn',
            'Build that product for your client',
          ),
        ],
        cannot: [
          tr(
            'Bán lại sản phẩm cuối dưới dạng template hoặc bộ công cụ',
            'Resell the end product as a template or toolkit',
          ),
          tr(
            'Dùng cho sản phẩm thứ hai (cần một giấy phép khác)',
            'Use it in a second product (needs another license)',
          ),
          _resaleFile,
        ],
      ),
      'extended' => (
        can: [
          tr(
            'Dùng thương mại trong nhiều sản phẩm cuối',
            'Commercial use in many end products',
          ),
          tr(
            'Bán lại sản phẩm cuối xây dựng từ tài sản',
            'Resell end products built from the asset',
          ),
        ],
        cannot: [_resaleFile, _thirdParty],
      ),
      _ => (
        can: [
          tr(
            'Dùng cho dự án cá nhân, học tập, không thu tiền',
            'Use for personal or study projects, not for money',
          ),
        ],
        cannot: [
          tr(
            'Dùng trong sản phẩm hoặc dịch vụ thương mại',
            'Use in a commercial product or service',
          ),
          tr('Làm sản phẩm cho khách hàng', 'Build products for clients'),
          _resaleFile,
        ],
      ),
    };

List<({String title, String body})> licenseTerms(String tier) {
  final rights = tierRights(tier);
  return [
    (
      // vi-only-begin: license clauses are a legal text under Vietnamese law.
      title: 'Các bên',
      body:
          'Bên cấp phép là người bán đăng tài sản trên Prova. Bên nhận phép là người mua đứng tên đơn hàng. Prova là sàn trung gian, không phải một bên của giấy phép.',
    ),
    (
      title: 'Đối tượng',
      body:
          'Đúng phiên bản nội dung và mã băm ghi trên chứng nhận. Bản cập nhật sau này của người bán không thuộc giấy phép này nếu không được cấp riêng.',
    ),
    (
      title: 'Phạm vi',
      body:
          'Lãnh thổ: toàn cầu. Không chuyển nhượng giấy phép cho người khác. Được: ${rights.can.join('; ')}. Không được: ${rights.cannot.join('; ')}.',
    ),
    (
      title: 'Thời hạn',
      body:
          'Vô thời hạn kể từ ngày cấp. Giấy phép chấm dứt khi đơn được hoàn tiền hoặc khi có quyết định vi phạm. Giấy phép độc quyền có hiệu lực từ ngày cấp, không áp dụng ngược cho giấy phép đã cấp trước đó.',
    ),
    (
      title: 'Luật áp dụng',
      body: 'Giấy phép chịu sự điều chỉnh của pháp luật Việt Nam.',
      // vi-only-end
    ),
  ];
}
