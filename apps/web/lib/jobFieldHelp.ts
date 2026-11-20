// What each job wizard field means, why it matters, how to fill it, with an example (ADR-059 §4.1).
// Free and static: the "?" next to a label shows it. Fields in AI_SUGGESTABLE also offer Smart Assist.

export type HelpField =
  | 'title' | 'category' | 'description' | 'level' | 'projectType' | 'skills' | 'nda'
  | 'deliverables' | 'targetAudience' | 'effortDays' | 'durationDays' | 'deadline' | 'budget';

export interface Help {
  what: string;
  why: string;
  how: string;
  example: string;
}

export const AI_SUGGESTABLE: ReadonlySet<HelpField> = new Set<HelpField>([
  'deliverables', 'targetAudience', 'effortDays', 'durationDays', 'deadline', 'skills', 'level',
]);

export const JOB_FIELD_HELP: Record<HelpField, Record<'VN' | 'EN', Help>> = {
  title: {
    VN: {
      what: 'Một câu ngắn nói bạn cần làm gì.',
      why: 'Freelancer lướt danh sách job bằng tiêu đề. Tiêu đề rõ giúp đúng người bấm vào.',
      how: 'Bắt đầu bằng việc cần làm, thêm sản phẩm và lĩnh vực. Tránh chữ chung chung như "Cần gấp" hay "Job hay".',
      example: 'Thiết kế logo và bộ nhận diện cho quán cà phê',
    },
    EN: {
      what: 'One short line saying what you need done.',
      why: 'Freelancers scan job lists by title. A clear one brings the right people in.',
      how: 'Start with the work, then the product and the field. Avoid vague words like "Urgent" or "Great job".',
      example: 'Design a logo and brand kit for a coffee shop',
    },
  },
  category: {
    VN: {
      what: 'Nhóm chuyên môn của công việc.',
      why: 'Job được hiện cho freelancer đúng lĩnh vực, và AI ghép cặp dùng danh mục để tìm người phù hợp.',
      how: 'Chọn nhóm gần nhất với phần việc chính. Việc nhiều mảng thì chọn mảng chiếm nhiều công nhất.',
      example: 'Logo, banner, giao diện app → Thiết kế & UI/UX',
    },
    EN: {
      what: 'The field of expertise the work belongs to.',
      why: 'The job is shown to freelancers in that field, and AI Matching uses it to find people.',
      how: 'Pick the group closest to the main part of the work. For mixed work, pick the part that takes the most effort.',
      example: 'Logo, banners, app screens → UI/UX & Design',
    },
  },
  description: {
    VN: {
      what: 'Mô tả đầy đủ việc cần làm.',
      why: 'Freelancer dựa vào đây để biết mình làm được không và báo giá. Thiếu thông tin thì báo giá lệch.',
      how: 'Viết: mục tiêu dự án, việc cần làm, yêu cầu bắt buộc, bạn sẽ cung cấp gì (tài liệu, tài khoản, nội dung), cách nghiệm thu.',
      example: 'Quán mới mở ở Đà Nẵng, cần logo hiện đại tông nâu. Tôi gửi ảnh quán và menu. Cần 3 phương án, chỉnh tối đa 2 lần.',
    },
    EN: {
      what: 'The full description of the work.',
      why: 'Freelancers use it to decide whether they can do it and to quote. Missing details mean wrong quotes.',
      how: 'Write the goal, the tasks, hard requirements, what you will provide (files, accounts, content) and how you will accept the work.',
      example: 'New coffee shop in Da Nang, needs a modern brown-toned logo. I will send photos and the menu. 3 concepts, up to 2 revisions.',
    },
  },
  level: {
    VN: {
      what: 'Mức kinh nghiệm bạn mong muốn ở freelancer.',
      why: 'Ảnh hưởng tới người ứng tuyển và mức giá: người nhiều kinh nghiệm thường báo giá cao hơn.',
      how: 'Việc đơn giản, có mẫu sẵn → Mới bắt đầu. Việc thông thường → Trung cấp. Việc khó, rủi ro cao, cần tự quyết → Chuyên gia.',
      example: 'Chỉnh sửa banner theo mẫu có sẵn → Mới bắt đầu; smart contract quản lý tiền → Chuyên gia',
    },
    EN: {
      what: 'The experience you expect from the freelancer.',
      why: 'It shapes who applies and the price: experienced people usually quote more.',
      how: 'Simple work with a template → Beginner. Regular work → Intermediate. Hard, risky work that needs own judgement → Expert.',
      example: 'Edit a banner from a template → Beginner; a smart contract that holds funds → Expert',
    },
  },
  projectType: {
    VN: {
      what: 'Hình thức hợp tác: làm một lần hay hợp tác dài hạn.',
      why: 'Freelancer cân nhắc thời gian và cam kết. Dài hạn thường cần người ổn định hơn.',
      how: 'Có sản phẩm cụ thể rồi kết thúc → Một lần. Cần làm đều đặn nhiều tháng → Dài hạn.',
      example: 'Làm một bộ logo → Một lần; viết 8 bài blog mỗi tháng → Dài hạn',
    },
    EN: {
      what: 'How you work together: a one-off project or a long-term engagement.',
      why: 'Freelancers weigh the time and commitment. Long-term work needs someone steadier.',
      how: 'A specific product, then done → One-time. Recurring work over months → Long-term.',
      example: 'One logo set → One-time; 8 blog posts a month → Long-term',
    },
  },
  skills: {
    VN: {
      what: 'Kỹ năng hoặc công cụ freelancer cần thành thạo.',
      why: 'AI ghép cặp và bộ lọc dùng kỹ năng để tìm người. Quá nhiều kỹ năng làm job khó tìm người.',
      how: 'Chọn 3–6 kỹ năng quan trọng nhất, gồm công cụ bắt buộc dùng. Tối đa 15.',
      example: 'Adobe Illustrator, Branding, Typography',
    },
    EN: {
      what: 'Skills or tools the freelancer must be good at.',
      why: 'AI Matching and filters use skills to find people. Too many skills make the job hard to fill.',
      how: 'Pick the 3–6 that matter most, including tools you require. At most 15.',
      example: 'Adobe Illustrator, Branding, Typography',
    },
  },
  nda: {
    VN: {
      what: 'Mức hiển thị job và thoả thuận bảo mật (NDA).',
      why: 'Nếu dự án có thông tin mật (ý tưởng chưa ra mắt, dữ liệu khách hàng), NDA bảo vệ bạn trước khi freelancer xem chi tiết.',
      how: 'Công khai: ai cũng xem. Ẩn danh: ẩn tên bạn. NDA: người lạ chỉ thấy phần tóm tắt, phải ký NDA mới xem chi tiết. Đừng ghi thông tin mật vào phần tóm tắt.',
      example: 'App ngân hàng chưa công bố → NDA, tóm tắt: "Thiết kế UI app tài chính, 20 màn hình"',
    },
    EN: {
      what: 'Who can see the job, and a confidentiality agreement (NDA).',
      why: 'If the project has secrets (an unreleased idea, customer data), an NDA protects you before freelancers see the details.',
      how: 'Public: everyone sees it. Anonymous: your name is hidden. NDA: others see only the summary and must sign to see details. Keep secrets out of the summary.',
      example: 'An unreleased banking app → NDA, summary: "UI design for a finance app, 20 screens"',
    },
  },
  deliverables: {
    VN: {
      what: 'Những sản phẩm cụ thể freelancer phải giao khi xong việc.',
      why: 'Đây là căn cứ để nghiệm thu và giải ngân escrow. Ghi rõ thì tránh tranh chấp "giao thiếu".',
      how: 'Mỗi mục là một thứ đếm được, kèm định dạng nếu cần. 1–10 mục.',
      example: 'Logo (AI, SVG, PNG) · Bảng màu và font · Mockup biển hiệu',
    },
    EN: {
      what: 'The concrete things the freelancer hands over at the end.',
      why: 'They are what you accept the work and release escrow against. Clear items avoid "something is missing" disputes.',
      how: 'Each item is one countable thing, with its format if it matters. 1–10 items.',
      example: 'Logo (AI, SVG, PNG) · Colour palette and fonts · Shop sign mockup',
    },
  },
  targetAudience: {
    VN: {
      what: 'Ai sẽ dùng sản phẩm sau khi hoàn thành.',
      why: 'Freelancer chọn phong cách, ngôn ngữ và tính năng theo người dùng cuối.',
      how: 'Ghi độ tuổi, nghề nghiệp, nơi sống hoặc nhu cầu của họ. Một hai câu là đủ.',
      example: 'Sinh viên và nhân viên văn phòng 18–30 tuổi ở Đà Nẵng, thích không gian yên tĩnh để làm việc',
    },
    EN: {
      what: 'Who will use the finished product.',
      why: 'Freelancers choose style, wording and features for the end users.',
      how: 'Give their age, job, location or needs. One or two sentences is enough.',
      example: 'Students and office workers aged 18–30 in Da Nang who want a quiet place to work',
    },
  },
  effortDays: {
    VN: {
      what: 'Khối lượng công việc tính bằng ngày công: 1 ngày công = 8 giờ làm việc thực tế của một người.',
      why: 'Ngân sách AI gợi ý tính bằng giá một ngày công × số ngày công. Đây là khối lượng, không phải thời gian chờ.',
      how: 'Ước lượng tổng số giờ làm thật rồi chia 8. Khác với "Thời gian hoàn thành": việc 5 ngày công có thể giao sau 14 ngày lịch.',
      example: 'Logo + bộ nhận diện ≈ 5 ngày công',
    },
    EN: {
      what: 'The amount of work in work days: 1 work day = 8 hours of one person actually working.',
      why: 'The AI budget is the day rate × these work days. It is effort, not waiting time.',
      how: 'Estimate the real working hours and divide by 8. Not the same as "Expected duration": 5 work days can be delivered after 14 calendar days.',
      example: 'Logo + brand kit ≈ 5 work days',
    },
  },
  durationDays: {
    VN: {
      what: 'Tổng số ngày lịch từ lúc bắt đầu tới lúc bàn giao.',
      why: 'Freelancer xếp lịch theo con số này. Nó gồm cả thời gian bạn duyệt và phản hồi.',
      how: 'Lấy số ngày công, cộng thời gian chờ bạn góp ý và các ngày nghỉ. Không nên ngắn hơn số ngày công.',
      example: '5 ngày công + 2 lần duyệt → khoảng 14 ngày',
    },
    EN: {
      what: 'Total calendar days from the start to the handover.',
      why: 'Freelancers plan their schedule on it. It includes the time you need to review and reply.',
      how: 'Take the work days, add your review time and days off. Never shorter than the work days.',
      example: '5 work days + 2 review rounds → about 14 days',
    },
  },
  deadline: {
    VN: {
      what: 'Ngày cuối cùng freelancer phải hoàn thành và bàn giao sản phẩm.',
      why: 'Là mốc trong hợp đồng: quá hạn có thể dẫn tới tranh chấp. Phải sau hôm nay và trong vòng 365 ngày.',
      how: 'Mặc định là hôm nay + thời gian hoàn thành. Chỉ chọn sớm hơn nếu bạn có mốc cứng (khai trương, ra mắt).',
      example: 'Khai trương 20/12 → hạn chót 15/12 để kịp in biển hiệu',
    },
    EN: {
      what: 'The last day the freelancer must finish and hand over the work.',
      why: 'It is the contract milestone: missing it can lead to a dispute. It must be after today and within 365 days.',
      how: 'By default it is today + the duration. Pick an earlier date only for a hard date (an opening, a launch).',
      example: 'Opening on 20 Dec → deadline 15 Dec so the sign can be printed',
    },
  },
  budget: {
    VN: {
      what: 'Số tiền bạn sẵn sàng trả, theo khoảng hoặc cố định, bằng VND.',
      why: 'Freelancer lọc job theo ngân sách. Tiền được giữ trong escrow và chỉ giải ngân khi bạn nghiệm thu.',
      how: 'Chưa chắc giá → dùng khoảng. Xem gợi ý ngân sách AI (tính từ số ngày công) để tham khảo.',
      example: '5 ngày công thiết kế → khoảng 3.000.000 – 5.000.000 VND',
    },
    EN: {
      what: 'What you are ready to pay, as a range or a fixed amount, in VND.',
      why: 'Freelancers filter jobs by budget. The money is held in escrow and released only when you accept the work.',
      how: 'Not sure of the price → use a range. Use the AI budget suggestion (from the work days) as a reference.',
      example: '5 work days of design → about 3,000,000 – 5,000,000 VND',
    },
  },
};
