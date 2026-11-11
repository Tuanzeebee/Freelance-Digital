// Public, server-rendered pages for search engines (ADR-043). The workspace stays a SPA on `/`;
// these are the only indexable URLs besides the landing, and the ones Google can show as sitelinks.
// Copy is Vietnamese only on purpose: the target searches are Vietnamese. Keep claims true to the
// product (beta, VietQR, testnet hashes): no invented user counts, fees or reviews.

export type SeoSection = { heading: string; body?: string; items?: string[] };
export type SeoFaq = { q: string; a: string };
export type SeoPage = {
  slug: string;
  /** Short label: the <title> (before "| Prova"), the nav/footer link and the sitelink text. */
  label: string;
  title: string;
  description: string;
  h1: string;
  intro: string;
  sections: SeoSection[];
  faqs?: SeoFaq[];
  cta: { label: string; href: string };
};

const START = '/?v=dashboard';

export const SEO_PAGES: SeoPage[] = [
  {
    slug: 'thue-freelancer',
    label: 'Thuê freelancer',
    title: 'Thuê freelancer Việt Nam: lập trình, thiết kế, viết lách',
    description:
      'Đăng job miễn phí, AI gợi ý freelancer Việt Nam hợp kỹ năng, tiền ký quỹ qua VietQR chỉ chuyển khi bạn nghiệm thu. Thuê freelancer lập trình, thiết kế, marketing.',
    h1: 'Thuê freelancer Việt Nam, trả tiền khi đã nhận việc',
    intro:
      'Prova giúp doanh nghiệp và cá nhân thuê freelancer Việt Nam cho dự án lập trình, thiết kế, marketing, viết nội dung, dịch thuật. Bạn đăng job, AI gợi ý người phù hợp, hai bên ký hợp đồng ngay trên nền tảng, và tiền chỉ đến tay freelancer khi bạn nghiệm thu bàn giao.',
    sections: [
      {
        heading: 'Thuê freelancer trên Prova diễn ra thế nào',
        items: [
          'Đăng job: mô tả công việc, kỹ năng cần có, ngân sách và thời hạn. Prova gợi ý mức ngân sách theo mặt bằng giá thị trường Việt Nam.',
          'Nhận đề xuất: AI Matching gợi ý freelancer theo kỹ năng và kinh nghiệm, hiểu cả tiếng Việt có dấu và không dấu. Bạn cũng có thể mời trực tiếp người mình chọn.',
          'Ký hợp đồng và NDA: với job bảo mật, freelancer phải ký NDA trước khi xem chi tiết.',
          'Thanh toán ký quỹ qua VietQR: tiền được giữ lại cho đến khi bạn xác nhận đã nhận đủ sản phẩm.',
          'Theo dõi tiến độ: bảng task, chat, gọi thoại/video và bàn giao file đều nằm trong một dự án.',
        ],
      },
      {
        heading: 'Lĩnh vực có thể thuê',
        items: [
          'Lập trình web, app mobile, backend, smart contract',
          'Thiết kế UI/UX, logo, nhận diện thương hiệu, ảnh và video',
          'Marketing, SEO, quảng cáo, quản lý mạng xã hội',
          'Viết nội dung, biên tập, dịch thuật',
        ],
      },
      {
        heading: 'Vì sao an toàn hơn chuyển khoản trước',
        body:
          'Khi thuê freelancer qua tin nhắn, rủi ro lớn nhất là trả tiền rồi không nhận được việc, hoặc nhận việc rồi bị quỵt tiền. Trên Prova, tiền được giữ ở ký quỹ và chỉ giải ngân khi bạn nghiệm thu. Nếu hai bên không thống nhất, bạn mở tranh chấp và đội ngũ Prova xem xét bằng chứng của cả hai phía.',
      },
    ],
    faqs: [
      {
        q: 'Đăng job thuê freelancer có mất phí không?',
        a: 'Đăng job trên Prova là miễn phí. Bạn chỉ thanh toán khi đã chọn freelancer và chốt hợp đồng.',
      },
      {
        q: 'Nếu freelancer bàn giao không đúng yêu cầu thì sao?',
        a: 'Tiền vẫn nằm trong ký quỹ cho đến khi bạn nghiệm thu. Bạn có thể yêu cầu sửa, hoặc mở tranh chấp để Prova xem xét.',
      },
    ],
    cta: { label: 'Đăng job miễn phí', href: START },
  },
  {
    slug: 'viec-freelance',
    label: 'Việc freelance',
    title: 'Việc freelance online cho freelancer Việt Nam',
    description:
      'Tìm việc freelance online về lập trình, thiết kế, marketing, viết lách. AI gợi ý job hợp kỹ năng, nhận tiền chắc chắn nhờ ký quỹ VietQR, hợp đồng rõ ràng trên Prova.',
    h1: 'Việc freelance cho người làm tự do ở Việt Nam',
    intro:
      'Prova là nơi freelancer Việt Nam tìm việc làm thêm và dự án dài hạn: lập trình, thiết kế, marketing, viết lách, dịch thuật. Khách hàng nạp tiền vào ký quỹ trước khi bạn bắt đầu, nên bạn làm việc mà không lo bị quỵt tiền.',
    sections: [
      {
        heading: 'Bắt đầu nhận việc',
        items: [
          'Đăng nhập bằng email, Google, GitHub hoặc ví, không cần mật khẩu.',
          'Hoàn thiện hồ sơ: kỹ năng, kinh nghiệm, portfolio, mức giá theo giờ.',
          'Xem job được AI gợi ý theo kỹ năng của bạn và gửi đề xuất.',
          'Khi được chọn, hai bên ký hợp đồng; tiền của khách nằm sẵn trong ký quỹ.',
          'Bàn giao trên Prova, khách nghiệm thu, tiền được chuyển cho bạn.',
        ],
      },
      {
        heading: 'Uy tín được xây bằng giao dịch thật',
        body:
          'Đánh giá trên hồ sơ chỉ đến từ khách hàng đã thực sự giao dịch với bạn. Hồ sơ mới không bị gắn điểm ảo: chưa có đánh giá thì hiển thị là chưa có, để khách hàng nhìn thấy đúng năng lực của bạn qua portfolio và lịch sử dự án.',
      },
      {
        heading: 'Bán sản phẩm làm sẵn',
        body:
          'Ngoài nhận job, bạn có thể đăng bán source code, template thiết kế, nhạc và các tài sản số khác. Xem thêm ở trang mua bán source code.',
      },
    ],
    faqs: [
      {
        q: 'Làm freelance trên Prova có cần kinh nghiệm không?',
        a: 'Không bắt buộc. Một hồ sơ rõ ràng với portfolio thật giúp bạn được AI gợi ý và được khách chọn nhiều hơn.',
      },
      {
        q: 'Khi nào tôi nhận được tiền?',
        a: 'Khi khách hàng nghiệm thu phần bàn giao, khoản tiền trong ký quỹ được chuyển cho bạn.',
      },
    ],
    cta: { label: 'Tạo hồ sơ freelancer', href: START },
  },
  {
    slug: 'mua-ban-source-code',
    label: 'Mua bán source code',
    title: 'Mua bán source code, template, tài sản số tại Việt Nam',
    description:
      'Chợ mua bán source code, template thiết kế, nhạc và tài sản số. AI kiểm tra trùng lặp, mã băm ghi trên blockchain làm bằng chứng sở hữu, thanh toán ký quỹ VietQR.',
    h1: 'Mua bán source code và tài sản số có bằng chứng sở hữu',
    intro:
      'Trên Prova, người bán đăng source code, template thiết kế, nhạc và các tài sản số khác; người mua thanh toán qua VietQR và chỉ xác nhận khi đã nhận đúng sản phẩm. Mỗi tài sản có dấu vân tay riêng và mã băm ghi trên blockchain, nên ai cũng kiểm tra được nguồn gốc.',
    sections: [
      {
        heading: 'Chống bán lại code của người khác',
        body:
          'Khi một tài sản được đăng, AI Similarity so sánh nó với kho hiện có (với source code là so cấu trúc, không chỉ so chữ) để phát hiện bản sao. Nội dung trùng lặp bị từ chối hoặc chuyển sang kiểm duyệt trước khi lên chợ, và chủ sở hữu thật có thể báo cáo vi phạm bản quyền.',
      },
      {
        heading: 'Bằng chứng sở hữu on-chain',
        body:
          'Mã băm của tài sản được lưu trên IPFS và ghi vào hợp đồng AssetRegistry trên Avalanche. Trong giai đoạn beta, bản ghi nằm trên Fuji testnet. Ai cũng tra được thời điểm đăng ký và người đăng mà không cần tài khoản.',
      },
      {
        heading: 'Loại tài sản đang hỗ trợ',
        items: [
          'Source code: website, app, plugin, script, smart contract',
          'Thiết kế: UI kit, template, logo, bộ icon',
          'Âm thanh: nhạc nền, hiệu ứng âm thanh',
          'Hình ảnh và tài liệu số khác',
        ],
      },
    ],
    faqs: [
      {
        q: 'Mua source code trên Prova có an toàn không?',
        a: 'Tiền thanh toán qua VietQR được giữ lại và chỉ chuyển cho người bán khi bạn xác nhận đã nhận đúng sản phẩm.',
      },
      {
        q: 'Làm sao biết source code không phải hàng sao chép?',
        a: 'Mỗi tài sản qua bước kiểm tra trùng lặp bằng AI trước khi được bán, và có mã băm on-chain cho biết ai đăng ký trước.',
      },
    ],
    cta: { label: 'Đăng bán tài sản số', href: START },
  },
  {
    slug: 'thanh-toan-ky-quy',
    label: 'Thanh toán ký quỹ',
    title: 'Thanh toán ký quỹ VietQR cho freelancer và người mua',
    description:
      'Cách Prova giữ tiền ký quỹ: thanh toán bằng VietQR, tiền chỉ chuyển cho người bán khi nghiệm thu, có quy trình tranh chấp khi hai bên không thống nhất.',
    h1: 'Thanh toán ký quỹ: tiền chỉ chuyển khi đã nghiệm thu',
    intro:
      'Ký quỹ (escrow) là cách Prova bảo vệ cả hai phía. Người mua trả tiền trước vào ký quỹ, người bán thấy tiền đã sẵn sàng nên yên tâm làm, và khoản tiền chỉ được giải ngân khi người mua nghiệm thu.',
    sections: [
      {
        heading: 'Các bước thanh toán',
        items: [
          'Chốt hợp đồng hoặc chọn mua tài sản: giá tính bằng VND.',
          'Quét mã VietQR bằng app ngân hàng bất kỳ để thanh toán.',
          'Tiền được giữ trong ký quỹ trong lúc người bán thực hiện và bàn giao.',
          'Người mua nghiệm thu: tiền chuyển cho người bán.',
          'Không thống nhất: mở tranh chấp, Prova xem xét bằng chứng và quyết định.',
        ],
      },
      {
        heading: 'Minh bạch, ai cũng kiểm tra được',
        body:
          'Lịch sử đơn hàng và vụ việc được neo mã băm lên blockchain. Bất kỳ ai cũng tra được bằng mã đơn mà không cần đăng nhập, nên không bên nào sửa lại lịch sử sau khi sự việc xảy ra.',
      },
    ],
    faqs: [
      {
        q: 'Prova có nhận thanh toán bằng tiền mã hóa không?',
        a: 'Thanh toán thật trên Prova chỉ dùng VietQR bằng VND. Thanh toán bằng ví crypto chỉ là bản demo trên testnet.',
      },
      {
        q: 'Mở tranh chấp thế nào?',
        a: 'Trong dự án hoặc đơn hàng, chọn mở tranh chấp và nộp bằng chứng. Cả hai bên đều được trình bày trước khi có quyết định.',
      },
    ],
    cta: { label: 'Bắt đầu giao dịch', href: START },
  },
  {
    slug: 'cau-hoi-thuong-gap',
    label: 'Câu hỏi thường gặp',
    title: 'Câu hỏi thường gặp',
    description:
      'Giải đáp về Prova: đăng nhập không mật khẩu, thuê freelancer, nhận việc, thanh toán ký quỹ VietQR, mua bán source code và bằng chứng sở hữu trên blockchain.',
    h1: 'Câu hỏi thường gặp',
    intro: 'Những câu hỏi người dùng hay hỏi nhất khi bắt đầu dùng Prova.',
    sections: [],
    faqs: [
      { q: 'Prova là gì?', a: 'Prova là nền tảng freelance và giao dịch tài sản số tại Việt Nam: AI ghép job với freelancer, giữ tiền ký quỹ qua VietQR đến khi nghiệm thu, và ghi bằng chứng sở hữu tài sản lên blockchain.' },
      { q: 'Đăng nhập Prova thế nào?', a: 'Bằng mã gửi qua email, tài khoản Google, GitHub hoặc ví crypto. Prova không dùng mật khẩu.' },
      { q: 'Dùng Prova có mất phí không?', a: 'Tạo tài khoản và đăng job là miễn phí.' },
      { q: 'Tiền của tôi được giữ ở đâu khi thanh toán?', a: 'Trong ký quỹ của Prova, cho đến khi bạn nghiệm thu bàn giao hoặc tranh chấp được giải quyết.' },
      { q: 'Blockchain được dùng vào việc gì?', a: 'Để ghi mã băm tài sản và lịch sử giao dịch, giúp ai cũng kiểm tra được nguồn gốc. Bạn không cần biết về crypto để dùng Prova.' },
      { q: 'Prova đang ở giai đoạn nào?', a: 'Prova đang chạy bản beta. Bản ghi on-chain hiện nằm trên Avalanche Fuji testnet.' },
    ],
    cta: { label: 'Bắt đầu với Prova', href: START },
  },
  {
    slug: 'gioi-thieu',
    label: 'Giới thiệu',
    title: 'Giới thiệu nền tảng freelance và tài sản số',
    description:
      'Prova là nền tảng freelance và giao dịch tài sản số tại Việt Nam, kết hợp AI Matching, thanh toán ký quỹ VietQR và bằng chứng sở hữu trên blockchain Avalanche.',
    h1: 'Về Prova',
    intro:
      'Prova được xây dựng để freelancer và khách hàng Việt Nam làm việc với nhau mà không phải đặt niềm tin mù quáng: tiền được giữ an toàn, sản phẩm có bằng chứng sở hữu, và người phù hợp được tìm thấy nhanh hơn.',
    sections: [
      {
        heading: 'Ba thứ Prova làm',
        items: [
          'AI Matching: ghép job với freelancer theo kỹ năng và kinh nghiệm, hiểu tiếng Việt.',
          'Ký quỹ VietQR: tiền chỉ chuyển cho người bán khi người mua nghiệm thu.',
          'Bằng chứng sở hữu: mã băm tài sản số ghi trên Avalanche, kèm AI chống sao chép.',
        ],
      },
      {
        heading: 'Dành cho ai',
        body:
          'Doanh nghiệp và cá nhân cần thuê freelancer; freelancer muốn nhận việc với tiền được đảm bảo; người sáng tạo muốn bán source code, thiết kế, âm nhạc mà vẫn giữ được quyền sở hữu.',
      },
    ],
    cta: { label: 'Dùng thử Prova', href: START },
  },
];

export const seoPage = (slug: string) => SEO_PAGES.find((p) => p.slug === slug);
