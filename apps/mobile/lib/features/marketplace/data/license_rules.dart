/// License tiers (ADR-050, web `lib/licenses.ts`): names, what each allows and
/// the terms printed on a certificate. Draft wording, reviewed before real use.
const licenseTiers = ['personal', 'commercial', 'extended'];

String tierName(String tier) => switch (tier) {
  'personal' => 'Cá nhân',
  'commercial' => 'Thương mại',
  'extended' => 'Mở rộng',
  _ => tier,
};

const _resaleFile = 'Bán lại, chia sẻ hoặc phát tán file gốc';
const _thirdParty = 'Vi phạm quyền của bên thứ ba';

/// What a holder may and may not do under [tier] (ADR-050 D2).
({List<String> can, List<String> cannot}) tierRights(String tier) =>
    switch (tier) {
      'commercial' => (
        can: const [
          'Dùng trong 1 sản phẩm cuối thương mại (ghi tên dự án khi mua)',
          'Làm sản phẩm đó cho khách hàng của bạn',
        ],
        cannot: const [
          'Bán lại sản phẩm cuối dưới dạng template hoặc bộ công cụ',
          'Dùng cho sản phẩm thứ hai (cần một giấy phép khác)',
          _resaleFile,
        ],
      ),
      'extended' => (
        can: const [
          'Dùng thương mại trong nhiều sản phẩm cuối',
          'Bán lại sản phẩm cuối xây dựng từ tài sản',
        ],
        cannot: const [_resaleFile, _thirdParty],
      ),
      _ => (
        can: const ['Dùng cho dự án cá nhân, học tập, không thu tiền'],
        cannot: const [
          'Dùng trong sản phẩm hoặc dịch vụ thương mại',
          'Làm sản phẩm cho khách hàng',
          _resaleFile,
        ],
      ),
    };

List<({String title, String body})> licenseTerms(String tier) {
  final rights = tierRights(tier);
  return [
    (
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
    ),
  ];
}
