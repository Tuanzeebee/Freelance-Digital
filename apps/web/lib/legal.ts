// Public legal pages (ADR-055). They open from the mobile app, so they carry no
// link to pricing, the marketplace or payment.

export const LEGAL_VERSION = '2026-11';

export type LegalInfo = { entity: string; address: string; email: string };

// Each variable is named in full: Next.js only inlines literal references.
export const legalInfo = (): LegalInfo => ({
  entity: (process.env.NEXT_PUBLIC_LEGAL_ENTITY ?? '').trim(),
  address: (process.env.NEXT_PUBLIC_LEGAL_ADDRESS ?? '').trim(),
  email: (process.env.NEXT_PUBLIC_PRIVACY_EMAIL ?? '').trim(),
});

export const legalReady = (info: LegalInfo = legalInfo()) =>
  Boolean(info.entity && info.address && info.email);

export type LegalSection = { heading: string; body?: string[]; items?: string[] };
export type LegalPageContent = {
  slug: 'privacy' | 'terms' | 'delete-account' | 'child-safety';
  title: string;
  description: string;
  sections: LegalSection[];
};

export const DELETED_DATA = [
  'Email, tên hiển thị, ảnh đại diện và hồ sơ công khai',
  'Ví đã liên kết, liên kết đăng nhập Google hoặc Privy, xác thực hai bước',
  'Kỹ năng và portfolio',
  'Ảnh giấy tờ và ảnh chân dung dùng để xác minh danh tính',
  'Mã thiết bị nhận thông báo',
  'Nội dung tin nhắn bạn đã gửi và tệp đính kèm trong chat',
];

export const RETAINED_DATA = [
  'Đơn hàng, hoá đơn, tranh chấp và báo cáo vi phạm có liên quan, gắn với mã tài khoản đã ẩn danh',
  'Nhật ký kiểm toán và đánh giá đã ẩn danh',
  'Số giấy tờ ở dạng đã băm, chỉ để chống gian lận',
  'Dữ liệu đã ghi lên blockchain, vì không thể sửa hoặc xoá',
];

export const LEGAL_PAGES: LegalPageContent[] = [
  {
    slug: 'privacy',
    title: 'Chính sách bảo mật',
    description: 'Prova thu thập dữ liệu gì, dùng để làm gì, chia sẻ với ai và bạn có những quyền nào.',
    sections: [
      {
        heading: 'Dữ liệu Prova thu thập',
        items: [
          'Tài khoản: email, tên hiển thị, tên người dùng, phương thức đăng nhập, địa chỉ ví đã liên kết',
          'Hồ sơ: ảnh đại diện, giới thiệu, kỹ năng, portfolio, đánh giá',
          'Xác minh danh tính (KYC): ảnh giấy tờ, ảnh chân dung, họ tên, ngày sinh, số giấy tờ',
          'Tin nhắn, tệp đính kèm và thông tin cuộc gọi trong chat',
          'Tệp và mô tả tài sản số, job, đề xuất, hợp đồng',
          'Giao dịch: đơn hàng, số tiền, trạng thái thanh toán, tài khoản nhận tiền, gói và Credit',
          'Thiết bị: mã nhận thông báo, loại thiết bị, nhật ký truy cập phục vụ bảo mật',
          'Thông báo bạn nhận và trạng thái đã đọc',
        ],
      },
      {
        heading: 'Mục đích sử dụng',
        items: [
          'Tạo và bảo vệ tài khoản, đăng nhập, chống gian lận',
          'Vận hành đăng bán, đăng job, nhắn tin, đơn hàng, thanh toán và tranh chấp',
          'Xác minh danh tính khi tính năng yêu cầu',
          'Gợi ý job, ước tính giá và kiểm tra nội dung trùng lặp hoặc vi phạm',
          'Gửi thông báo liên quan đến tài khoản và công việc của bạn',
          'Xử lý báo cáo vi phạm và thực hiện nghĩa vụ pháp lý',
        ],
      },
      {
        heading: 'Bên nhận dữ liệu',
        body: ['Prova chỉ chia sẻ phần dữ liệu cần cho từng việc:'],
        items: [
          'Privy: đăng nhập và ví nhúng',
          'Firebase Cloud Messaging: gửi thông báo đến thiết bị',
          'OpenAI: xử lý nội dung khi bạn dùng tính năng AI',
          'Ngân hàng và SePay: đối soát chuyển khoản',
          'Nhà cung cấp hạ tầng và lưu trữ tệp của Prova',
          'Cơ quan có thẩm quyền khi pháp luật yêu cầu',
        ],
      },
      {
        heading: 'Bảo mật',
        body: [
          'Dữ liệu được truyền qua kết nối mã hoá. Quyền truy cập nội bộ được giới hạn theo vai trò và các thao tác quản trị được ghi lại.',
        ],
      },
      {
        heading: 'Lưu giữ và xoá',
        body: [
          'Prova giữ dữ liệu trong thời gian bạn dùng tài khoản. Khi bạn yêu cầu xoá, tài khoản bị khoá ngay và dữ liệu cá nhân được xoá sau 30 ngày.',
          'Một số dữ liệu phải được giữ lại:',
        ],
        items: RETAINED_DATA,
      },
      {
        heading: 'Dữ liệu trên blockchain',
        body: [
          'Mã băm, địa chỉ ví và giao dịch đã ghi lên blockchain là công khai và không thể xoá. Prova không ghi họ tên, email hay nội dung tin nhắn lên blockchain.',
        ],
      },
      {
        heading: 'Quyền của bạn',
        items: [
          'Xem và sửa thông tin hồ sơ trong phần Cài đặt',
          'Tắt thông báo trên thiết bị',
          'Xoá tài khoản ngay trong ứng dụng hoặc trên website',
          'Liên hệ Prova để hỏi về dữ liệu của bạn hoặc rút lại sự đồng ý',
        ],
      },
    ],
  },
  {
    slug: 'terms',
    title: 'Điều khoản sử dụng',
    description: 'Quy định khi dùng Prova: nội dung bị cấm, cách báo cáo và cách Prova xử lý vi phạm.',
    sections: [
      {
        heading: 'Tài khoản',
        body: [
          'Bạn chịu trách nhiệm về hoạt động trên tài khoản của mình và phải cung cấp thông tin đúng sự thật. Khi có thay đổi quan trọng, Prova sẽ đề nghị bạn đồng ý lại.',
        ],
      },
      {
        heading: 'Nội dung bị cấm',
        body: ['Prova không dung thứ nội dung hoặc hành vi sau, trong tài sản số, job, hồ sơ và tin nhắn:'],
        items: [
          'Xâm hại hoặc bóc lột trẻ em dưới mọi hình thức',
          'Nội dung khiêu dâm',
          'Quấy rối, đe doạ, kích động thù ghét hoặc bạo lực',
          'Nội dung bị pháp luật cấm',
          'Lừa đảo hoặc mô tả gian dối',
          'Mã độc',
          'Sao chép tác phẩm hoặc dùng nhãn hiệu của người khác khi không có quyền',
          'Spam',
        ],
      },
      {
        heading: 'Báo cáo và chặn',
        body: [
          'Bạn có thể báo cáo người dùng, tin nhắn, job hoặc tài sản số ngay trong ứng dụng, và chặn người dùng để hai bên không nhắn tin hoặc gọi cho nhau được.',
        ],
      },
      {
        heading: 'Cách Prova xử lý',
        body: [
          'Báo cáo được người phụ trách xem xét. Tuỳ mức độ, Prova có thể gỡ nội dung, tạm ngừng bán tài sản, hạn chế hoặc khoá tài khoản, và chuyển thông tin cho cơ quan có thẩm quyền. AI chỉ đưa khuyến nghị, không tự quyết định một vụ việc.',
          'Bên bị xử lý được biết lý do và có thể kháng cáo theo quy trình trên Prova.',
        ],
      },
      {
        heading: 'Giao dịch và quyền sử dụng',
        body: [
          'Quyền của người mua đối với tài sản số theo giấy phép của từng đơn hàng. NFT trên Prova là bằng chứng kỹ thuật về việc đăng ký, không phải giấy chứng nhận bản quyền.',
        ],
      },
    ],
  },
  {
    slug: 'delete-account',
    title: 'Xoá tài khoản Prova',
    description: 'Cách xoá tài khoản Prova, dữ liệu nào bị xoá, dữ liệu nào được giữ và trong bao lâu.',
    sections: [
      {
        heading: 'Xoá trong ứng dụng Prova',
        items: ['Mở Cài đặt', 'Chọn Xoá tài khoản', 'Nhập email của tài khoản', 'Xác nhận Xoá tài khoản'],
      },
      {
        heading: 'Xoá trên website',
        body: ['Đăng nhập Prova trên website, mở Cài đặt và làm theo các bước tương tự.'],
      },
      {
        heading: 'Không đăng nhập được',
        body: ['Gửi yêu cầu từ email của tài khoản đến địa chỉ liên hệ cuối trang.'],
      },
      {
        heading: 'Sau khi yêu cầu',
        body: [
          'Tài khoản bị đăng xuất và không đăng nhập được nữa. Tài sản đang bán được tạm ngừng và job đang mở được đóng. Dữ liệu cá nhân được xoá sau 30 ngày.',
        ],
      },
      { heading: 'Dữ liệu bị xoá', items: DELETED_DATA },
      { heading: 'Dữ liệu được giữ lại', items: RETAINED_DATA },
    ],
  },
  {
    slug: 'child-safety',
    title: 'Tiêu chuẩn an toàn trẻ em',
    description: 'Prova cấm mọi hình thức xâm hại và bóc lột tình dục trẻ em.',
    sections: [
      {
        heading: 'Không dung thứ',
        body: [
          'Prova cấm tuyệt đối nội dung và hành vi xâm hại hoặc bóc lột tình dục trẻ em, gồm tài liệu xâm hại, dụ dỗ trẻ em và mọi hành vi tình dục hoá trẻ em. Prova dành cho người đã đủ tuổi trưởng thành.',
        ],
      },
      {
        heading: 'Cách báo cáo',
        items: [
          'Trong ứng dụng: mở menu của hội thoại, hồ sơ hoặc job rồi chọn Báo cáo; nhấn giữ một tin nhắn để báo cáo tin nhắn đó',
          'Qua email: gửi đến địa chỉ liên hệ cuối trang',
        ],
      },
      {
        heading: 'Prova xử lý thế nào',
        body: [
          'Báo cáo loại này được ưu tiên xem xét. Prova gỡ nội dung, khoá tài khoản liên quan, lưu lại thông tin cần thiết và thông báo cho cơ quan có thẩm quyền theo quy định pháp luật.',
        ],
      },
    ],
  },
];

export const legalPage = (slug: LegalPageContent['slug']) =>
  LEGAL_PAGES.find((page) => page.slug === slug)!;
