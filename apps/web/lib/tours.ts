// Product tours of the web workspace (ADR-052). Pure data + helpers: the
// overlay finds each step's element by [data-tour="<target>"]. Ids match
// user-service entity.TourIDs, which is the list PUT /me/tours/:id accepts.

export type TourId = 'main' | 'manage-jobs' | 'post-job'
  | 'post-job-scope' | 'post-job-budget' | 'post-job-pricing' | 'post-job-review' | 'ai-matching' | 'job-list' | 'my-proposals'
  | 'contracts' | 'messages' | 'wallet' | 'asset-marketplace' | 'asset-upload';
export type TourRole = 'client' | 'freelancer';
/** [VN, EN] */
export type Copy = [string, string];
export interface TourStep { target: string; title: Copy; body: Copy }
export interface Tour {
  id: TourId;
  roles: TourRole[];
  /** activeSidebar ids the tour belongs to; [] = the main tour. */
  screens: string[];
  /** Target that must be on screen for the tour to apply: one tour per step of the post-job wizard. */
  scope?: string;
  /** false: replayed only with ? on its wizard step, since Settings cannot open that step. */
  inSettings?: false;
  title: Copy;
  steps: TourStep[];
}

export const TOUR_IDS: readonly TourId[] = [
  'main', 'manage-jobs', 'post-job', 'post-job-scope', 'post-job-budget', 'post-job-pricing', 'post-job-review',
  'ai-matching', 'job-list', 'my-proposals',
  'contracts', 'messages', 'wallet', 'asset-marketplace', 'asset-upload',
];

const BOTH: TourRole[] = ['client', 'freelancer'];

export const TOURS: Tour[] = [
  {
    id: 'main', roles: BOTH, screens: [],
    title: ['Làm quen với workspace', 'Workspace basics'],
    steps: [
      { target: 'sidebar',
        title: ['Menu chức năng', 'Your menu'],
        body: ['Mọi chức năng theo vai trò của bạn nằm ở đây: job, hợp đồng, tin nhắn, ví và thanh toán.',
          'Everything for your role lives here: jobs, contracts, messages, wallet and payments.'] },
      { target: 'sidebar-assets',
        title: ['Chợ tài sản số', 'Digital asset marketplace'],
        body: ['Mua tài sản số có giấy phép, hoặc đăng bán tài sản của bạn kèm chứng nhận sở hữu.',
          'Buy licensed digital assets, or list your own with an on-chain ownership record.'] },
      { target: 'search',
        title: ['Tìm kiếm', 'Search'],
        body: ['Tìm nhanh job, tài sản và người dùng từ bất kỳ màn nào.',
          'Find jobs, assets and people from any screen.'] },
      { target: 'notifications',
        title: ['Thông báo', 'Notifications'],
        body: ['Đề xuất mới, lời mời, thanh toán và tin nhắn đều báo ở đây theo thời gian thực.',
          'New proposals, invitations, payments and messages show up here in real time.'] },
      { target: 'account-menu',
        title: ['Tài khoản và vai trò', 'Account and role'],
        body: ['Mở hồ sơ, đổi giữa vai trò khách hàng và freelancer, hoặc đăng xuất.',
          'Open your profile, switch between client and freelancer, or sign out.'] },
      { target: 'help',
        title: ['Xem lại hướng dẫn', 'Replay a guide'],
        body: ['Bấm dấu ? để xem hướng dẫn của trang đang mở. Mọi hướng dẫn cũng có trong Cài đặt.',
          'Press ? for a guide to the page you are on. Every guide is also in Settings.'] },
    ],
  },
  {
    id: 'manage-jobs', roles: ['client'], screens: ['manage-jobs'],
    title: ['Quản lý job', 'Managing jobs'],
    steps: [
      { target: 'jobs-post',
        title: ['Đăng job mới', 'Post a job'],
        body: ['Mô tả việc cần làm, ngân sách và kỹ năng. Job có thể lưu nháp trước khi đăng.',
          'Describe the work, budget and skills. You can keep a job as a draft before posting it.'] },
      { target: 'jobs-stats',
        title: ['Tình hình tuyển', 'Hiring at a glance'],
        body: ['Số job đang tuyển, ứng viên mới chưa xem, lời mời chờ trả lời và job cần ký NDA.',
          'Jobs taking proposals, applicants you have not opened, pending invitations and NDA jobs.'] },
      { target: 'jobs-status',
        title: ['Lọc theo trạng thái', 'Filter by status'],
        body: ['Chuyển giữa nháp, đang tuyển, đang thực hiện và đã đóng.',
          'Switch between drafts, recruiting, in progress and closed jobs.'] },
      { target: 'jobs-filters',
        title: ['Tìm job của bạn', 'Find a job'],
        body: ['Tìm theo tiêu đề hoặc kỹ năng, lọc theo danh mục. Mở một job để xem người ứng tuyển.',
          'Search by title or skill and filter by category. Open a job to see its applicants.'] },
      { target: 'jobs-match',
        title: ['Xem lại AI Matching', 'Review AI Matching'],
        body: ['Mỗi job lưu danh sách freelancer AI đã gợi ý. Bấm vào dòng AI Matching để xem lại bất cứ lúc nào, kể cả job đã đóng.',
          'Each job keeps the freelancers AI suggested. Use its AI Matching line to see them again at any time, closed jobs included.'] },
    ],
  },
  {
    id: 'post-job', roles: ['client'], screens: ['post-job'], scope: 'postjob-step-1',
    title: ['Đăng job', 'Posting a job'],
    steps: [
      { target: 'postjob-steps',
        title: ['Năm bước đăng job', 'Five steps to post'],
        body: ['Thông tin cơ bản, yêu cầu và bàn giao, ngân sách, giá AI gợi ý, rồi xem lại trước khi đăng. Bấm vào bước đã qua để quay lại sửa.',
          'Basics, scope and deliverables, budget, AI price suggestions, then a final review. Select a finished step to go back to it.'] },
      { target: 'postjob-skills',
        title: ['Kỹ năng cần tuyển', 'Skills you need'],
        body: ['Chọn ít nhất một kỹ năng. AI Matching dùng danh sách này để tìm freelancer phù hợp.',
          'Pick at least one skill. AI Matching uses this list to find freelancers who fit.'] },
      { target: 'postjob-visibility',
        title: ['Ai được đọc job', 'Who can read the job'],
        body: ['Công khai: ai cũng đọc được. Ẩn danh: không hiện tên bạn. Bảo mật (NDA): chỉ phần tóm tắt là công khai, freelancer phải ký NDA mới đọc được chi tiết.',
          'Public: anyone can read it. Anonymous: your name is hidden. NDA: only the summary is public and freelancers sign the NDA to read the rest.'] },
      { target: 'postjob-ai',
        title: ['Trợ lý AI', 'AI assistant'],
        body: ['Ở bước 3, AI điền sẵn ngân sách tham khảo theo danh mục. Ở bước 4, AI gợi ý ba mức giá để bạn chỉnh.',
          'In step 3, AI prefills a reference budget for the category. In step 4, it suggests three price levels you can adjust.'] },
      { target: 'postjob-actions',
        title: ['Lưu nháp hoặc đi tiếp', 'Save a draft or continue'],
        body: ['Lưu nháp để làm tiếp sau, job chưa hiện cho freelancer. Tiếp tục để sang bước sau; ô nào còn thiếu sẽ được báo ngay.',
          'Save a draft to finish later; freelancers do not see it yet. Continue moves to the next step and points out anything missing.'] },
    ],
  },
  {
    id: 'post-job-scope', roles: ['client'], screens: ['post-job'], scope: 'postjob-step-2', inSettings: false,
    title: ['Đăng job: yêu cầu và bàn giao', 'Posting a job: scope'],
    steps: [
      { target: 'postjob-description',
        title: ['Mô tả công việc', 'Describe the work'],
        body: ['Viết mục tiêu, phạm vi và tiêu chí nghiệm thu. Nút AI bên cạnh giúp viết lại mô tả cho rõ hơn.',
          'Write the goal, scope and how you will accept the work. The AI button next to it can rewrite it more clearly.'] },
      { target: 'postjob-deliverables',
        title: ['Sản phẩm bàn giao', 'Deliverables'],
        body: ['Chọn những gì freelancer phải giao, ví dụ file Figma hay mã nguồn. Không có trong danh sách thì tự thêm.',
          'Pick what the freelancer must hand over, such as Figma files or source code. Add your own if it is not listed.'] },
      { target: 'postjob-files',
        title: ['Tài liệu đính kèm', 'Attachments'],
        body: ['Kéo thả tài liệu tham khảo. Mỗi tệp được quét trước, freelancer chỉ thấy tệp sạch.',
          'Drop in reference files. Each file is scanned first and freelancers only see clean files.'] },
      { target: 'postjob-figma',
        title: ['Link thiết kế', 'Design link'],
        body: ['Có bản Figma thì dán link vào đây, không bắt buộc.',
          'If you have a Figma file, paste its link here. It is optional.'] },
    ],
  },
  {
    id: 'post-job-budget', roles: ['client'], screens: ['post-job'], scope: 'postjob-step-3', inSettings: false,
    title: ['Đăng job: ngân sách và thời hạn', 'Posting a job: budget'],
    steps: [
      { target: 'postjob-budget',
        title: ['Ngân sách', 'Budget'],
        body: ['Chọn khoảng giá hoặc giá cố định, tính bằng VND. Ngân sách tham khảo bằng đơn giá ngày nhân với số ngày công bạn ước tính.',
          'Choose a range or a fixed price in VND. The reference budget is a day rate times the work days you estimate.'] },
      { target: 'postjob-timeline',
        title: ['Thời hạn', 'Timeline'],
        body: ['Đặt thời gian làm và hạn chót để freelancer biết có nhận kịp không.',
          'Set the duration and deadline so freelancers know whether they can take it on.'] },
      { target: 'postjob-escrow',
        title: ['Tiền được giữ trung gian', 'Funds held in escrow'],
        body: ['Đăng job chưa phải trả tiền. Khi bạn thuê, tiền được giữ trung gian và chỉ giải ngân khi bạn nghiệm thu.',
          'Posting costs nothing yet. When you hire, the money is held in escrow and released only after you accept the work.'] },
      { target: 'postjob-summary',
        title: ['Tóm tắt ký quỹ', 'Escrow summary'],
        body: ['Ngân sách dự kiến của job. Khi bạn chấp nhận một ứng viên, số tiền giữ trung gian đúng bằng giá bạn đã chấp nhận.',
          'The expected budget. When you accept a freelancer, the amount held in escrow is the price you accepted.'] },
    ],
  },
  {
    id: 'post-job-pricing', roles: ['client'], screens: ['post-job'], scope: 'postjob-step-4', inSettings: false,
    title: ['Đăng job: giá AI gợi ý', 'Posting a job: AI pricing'],
    steps: [
      { target: 'postjob-tiers',
        title: ['Ba mức giá', 'Three price levels'],
        body: ['Phổ thông, khuyên dùng và chuyên gia cao cấp, tính từ ngân sách và số ngày công ở bước 3. Chọn một mức làm giá đăng.',
          'Economy, recommended and premium, worked out from the budget and work days in step 3. Pick one as the posted price.'] },
      { target: 'postjob-tune',
        title: ['Chỉnh giá', 'Fine-tune'],
        body: ['Kéo thanh trượt để chỉnh giá trong mức đã chọn.',
          'Drag the slider to adjust the price within the level you picked.'] },
      { target: 'postjob-factors',
        title: ['Giá được tính thế nào', 'How the price is worked out'],
        body: ['Phần này ghi rõ ước lượng dựa vào đâu. Đây là gợi ý, bạn vẫn quyết định giá.',
          'This explains what the estimate is based on. It is a suggestion; the price is your call.'] },
    ],
  },
  {
    id: 'post-job-review', roles: ['client'], screens: ['post-job'], scope: 'postjob-step-5', inSettings: false,
    title: ['Đăng job: xem lại và đăng', 'Posting a job: review'],
    steps: [
      { target: 'postjob-preview',
        title: ['Job sẽ hiện như thế này', 'How your job will look'],
        body: ['Đây là bản freelancer sẽ thấy. Còn sai chỗ nào thì quay lại bước đó sửa.',
          'This is what freelancers will see. Go back to any step to fix something.'] },
      { target: 'postjob-terms',
        title: ['Xác nhận', 'Confirm'],
        body: ['Đánh dấu ô này để cam kết thông tin job là đúng. Chưa đánh dấu thì chưa đăng được.',
          'Tick this to confirm the job details are accurate. You cannot publish until you do.'] },
      { target: 'postjob-publish',
        title: ['Đăng job', 'Publish'],
        body: ['Đăng ngay để freelancer gửi đề xuất, hoặc lưu nháp để đăng sau.',
          'Publish now to start receiving proposals, or save a draft for later.'] },
    ],
  },
  {
    id: 'ai-matching', roles: ['client'], screens: ['ai-matching'],
    title: ['AI Matching', 'AI Matching'],
    steps: [
      { target: 'match-header',
        title: ['Ghép freelancer bằng AI', 'Match freelancers with AI'],
        body: ['AI so khớp yêu cầu của job với kỹ năng và hồ sơ freelancer để gợi ý người phù hợp.',
          'AI compares what the job needs with freelancer skills and profiles to suggest a good fit.'] },
      { target: 'match-brief',
        title: ['Job đang ghép', 'The job being matched'],
        body: ['Thông tin job dùng để ghép. Sửa job thì kết quả ghép cũng thay đổi theo.',
          'The job details used for matching. Edit the job and the matches change with it.'] },
      { target: 'match-results',
        title: ['Kết quả và lời mời', 'Matches and invitations'],
        body: ['Chọn freelancer trong danh sách để mời họ ứng tuyển. Job phải đang mở mới gửi lời mời được.',
          'Pick freelancers from the list to invite them to apply. The job has to be open to send invitations.'] },
    ],
  },
  {
    id: 'job-list', roles: ['freelancer'], screens: ['job-list', 'job-recommendations'],
    title: ['Tìm job', 'Finding work'],
    steps: [
      { target: 'joblist-filters',
        title: ['Tìm và lọc', 'Search and filter'],
        body: ['Tìm theo từ khoá, lọc theo danh mục và kỹ năng.',
          'Search by keyword and filter by category and skill.'] },
      { target: 'joblist-results',
        title: ['Danh sách job', 'Job list'],
        body: ['Mở một job để đọc chi tiết và gửi đề xuất. Job có NDA cần ký trước khi xem đầy đủ.',
          'Open a job to read it and send a proposal. NDA jobs need a signature before you see everything.'] },
      { target: 'joblist-side',
        title: ['Gợi ý cho bạn', 'Suggested for you'],
        body: ['Job có kỹ năng trùng với hồ sơ của bạn. Hồ sơ càng đủ, gợi ý càng sát.',
          'Jobs that share skills with your profile. The fuller your profile, the closer the suggestions.'] },
      { target: 'recs-grid',
        title: ['Job gợi ý', 'Recommended jobs'],
        body: ['Các job đang mở khớp kỹ năng của bạn. Bấm vào một job để xem và ứng tuyển.',
          'Open jobs that match your skills. Select one to read it and apply.'] },
    ],
  },
  {
    id: 'my-proposals', roles: ['freelancer'], screens: ['my-proposals'],
    title: ['Đề xuất của tôi', 'My proposals'],
    steps: [
      { target: 'proposals-header',
        title: ['Đề xuất đã gửi', 'Proposals you sent'],
        body: ['Mọi đề xuất bạn gửi cho khách hàng đều nằm ở đây.',
          'Every proposal you sent to a client is listed here.'] },
      { target: 'proposals-status',
        title: ['Theo dõi trạng thái', 'Track where they stand'],
        body: ['Lọc đề xuất đang chờ, cần xác nhận lại, bị loại hoặc đã rút. Đề xuất đang chờ có thể rút lại.',
          'Filter pending, to-reconfirm, not selected or withdrawn proposals. A pending proposal can be withdrawn.'] },
    ],
  },
  {
    id: 'contracts', roles: BOTH, screens: ['contracts', 'in-progress'],
    title: ['Hợp đồng', 'Contracts'],
    steps: [
      { target: 'contracts-filters',
        title: ['Hai phía của hợp đồng', 'Both sides of a contract'],
        body: ['Xem hợp đồng bạn thuê người hoặc được thuê, lọc theo đang soạn, đã ký, đã đóng.',
          'See contracts where you hired or were hired, and filter by draft, signed or closed.'] },
      { target: 'contracts-list',
        title: ['Mở một hợp đồng', 'Open a contract'],
        body: ['Trong hợp đồng: điều khoản, NDA, bảng task và bàn giao sản phẩm. Hai bên cùng ký mới bắt đầu làm.',
          'Inside a contract: terms, NDA, task board and deliveries. Work starts once both sides sign.'] },
      { target: 'inprogress-list',
        title: ['Việc đang làm', 'Work in progress'],
        body: ['Hợp đồng đã ký và tiến độ bảng task. Mở một hợp đồng để cập nhật task hoặc giao bài.',
          'Signed contracts and their task board progress. Open one to update tasks or deliver work.'] },
    ],
  },
  {
    id: 'messages', roles: BOTH, screens: ['messages'],
    title: ['Tin nhắn', 'Messages'],
    steps: [
      { target: 'chat-list',
        title: ['Cuộc trò chuyện', 'Conversations'],
        body: ['Tìm người theo tên, @username hoặc địa chỉ ví để bắt đầu trò chuyện.',
          'Find people by name, @username or wallet address to start a chat.'] },
      { target: 'chat-call',
        title: ['Gọi thoại và video', 'Voice and video calls'],
        body: ['Gọi trực tiếp người đang trò chuyện với bạn ngay trong trình duyệt.',
          'Call the person you are chatting with right in the browser.'] },
      { target: 'chat-compose',
        title: ['Gửi tin và tệp', 'Send messages and files'],
        body: ['Gõ tin nhắn, đính kèm tệp hoặc chèn emoji.',
          'Type a message, attach a file or add an emoji.'] },
    ],
  },
  {
    id: 'wallet', roles: BOTH, screens: ['wallet'],
    title: ['Ví', 'Wallet'],
    steps: [
      { target: 'wallet-header',
        title: ['Ví của bạn', 'Your wallet'],
        body: ['Ví gắn với tài khoản của bạn. Thanh toán thật cho đơn hàng và hợp đồng đi qua VietQR bằng VND.',
          'The wallet linked to your account. Real payments for orders and contracts go through VietQR in VND.'] },
      { target: 'wallet-overview',
        title: ['Số dư', 'Balance'],
        body: ['Số dư ví crypto chạy trên mạng thử Avalanche Fuji, chỉ để demo, không quy đổi ra tiền thật.',
          'The crypto balance runs on the Avalanche Fuji testnet as a demo only, with no real-money value.'] },
      { target: 'wallet-assets',
        title: ['Tài sản trong ví', 'Assets in the wallet'],
        body: ['Từng loại tài sản trong ví demo cùng nút nạp, rút.',
          'Each asset in the demo wallet with its deposit and withdraw actions.'] },
    ],
  },
  {
    id: 'asset-marketplace', roles: BOTH, screens: ['asset-marketplace'],
    title: ['Chợ tài sản số', 'Asset marketplace'],
    steps: [
      { target: 'market-search',
        title: ['Tìm tài sản', 'Find assets'],
        body: ['Tìm template, mã nguồn, thiết kế và workflow do người bán trên Prova đăng.',
          'Search templates, source code, designs and workflows listed by sellers on Prova.'] },
      { target: 'market-filters',
        title: ['Lọc theo loại', 'Filter by type'],
        body: ['Thu hẹp theo loại tài sản. Mở một tài sản để xem trước và chọn gói giấy phép.',
          'Narrow down by asset type. Open an asset to preview it and pick a license.'] },
      { target: 'cart',
        title: ['Giỏ hàng', 'Cart'],
        body: ['Thêm nhiều tài sản rồi thanh toán lần lượt từng món.',
          'Add several assets, then pay for them one by one.'] },
      { target: 'market-sell',
        title: ['Đăng bán', 'Sell an asset'],
        body: ['Tải gói tài sản lên để bán, đặt giá và tối đa ba gói giấy phép.',
          'Upload a package to sell, set its price and up to three licenses.'] },
    ],
  },
  {
    id: 'asset-upload', roles: BOTH, screens: ['asset-upload'],
    title: ['Đăng bán tài sản số', 'Selling a digital asset'],
    steps: [
      { target: 'upload-steps',
        title: ['Bốn chặng', 'Four stages'],
        body: ['Thông tin, tải lên, kiểm định, đăng ký on-chain. Bạn chỉ điền ở trang này, hai chặng giữa chạy tự động. Tải lại trang thì bản nháp vẫn còn trong trình duyệt này, chỉ cần chọn lại file .zip.',
          'Details, upload, verification, on-chain registration. You only fill in this page; the middle two run on their own. If you reload, the draft stays in this browser and you pick the .zip again.'] },
      { target: 'upload-ai-fill',
        title: ['AI điền giúp từ gói', 'AI fills it in from your bundle'],
        body: ['Chọn file .zip ở đây: trình duyệt đọc cây thư mục, README và file cấu hình, AI đề xuất tiêu đề, mô tả, danh mục, loại và tag. Bạn xác nhận số Credit trước, xem lại từng mục rồi mới điền. File này cũng là gói bạn tải lên.',
          'Pick your .zip here: the browser reads the file tree, README and config files, and the AI suggests the title, description, category, type and tags. You confirm the Credits first and review each item before anything is filled in. The same file becomes your bundle.'] },
      { target: 'upload-details',
        title: ['Thông tin tài sản', 'Asset details'],
        body: ['Tiêu đề, danh mục, loại tài sản, mô tả và tag giúp người mua tìm thấy bạn. AI gợi ý mô tả và tag. Loại tài sản không đổi được sau khi tải lên.',
          'Title, category, asset type, description and tags help buyers find you. AI can suggest the description and tags. The asset type cannot change after upload.'] },
      { target: 'upload-licenses',
        title: ['Giấy phép và giá', 'Licenses and prices'],
        body: ['Bật ít nhất một gói: cá nhân, thương mại hoặc mở rộng, mỗi gói một giá bằng VND. Người mua chọn đúng một gói. Mỗi gói có nút AI gợi ý giá.',
          'Offer at least one license: personal, commercial or extended, each with its own price in VND. Buyers pick exactly one. Each license has an AI price suggestion.'] },
      { target: 'upload-previews',
        title: ['Bản xem trước có đóng dấu', 'Watermarked previews'],
        body: ['Bật lên và xác nhận để Prova dựng bản xem trước ngay khi gói qua kiểm định rồi tự công khai khi dựng xong: trang tài liệu, PDF, bản chạy thử trang web hoặc sơ đồ workflow. Bạn ẩn hoặc xoá chúng ở trang sửa.',
          'Turn it on and confirm: Prova builds previews as soon as the bundle passes its checks and publishes them once built: document pages, PDF, a live website or a workflow diagram. Hide or delete them from the edit page.'] },
      { target: 'upload-bundle',
        title: ['Gói mã nguồn', 'Source bundle'],
        body: ['Một tệp .zip tối đa 500 MB gồm mã nguồn, tài liệu và tài nguyên. Trước khi mua, người mua chỉ xem được cây thư mục và README.',
          'One .zip of up to 500 MB with source, docs and assets. Before buying, buyers only see the folder tree and README.'] },
      { target: 'upload-images',
        title: ['Ảnh xem trước', 'Preview images'],
        body: ['Không bắt buộc, nhưng ảnh chụp màn hình giúp tài sản nổi bật trên chợ.',
          'Optional, but screenshots make your asset stand out in the marketplace.'] },
      { target: 'upload-after',
        title: ['Tải lên và kiểm định', 'Upload and verify'],
        body: ['Gói được quét virus, đối chiếu mã với kho tham chiếu (khớp nhiều thì kiểm duyệt viên xem) rồi được mã hoá. Báo cáo ghi rõ phần chưa kiểm. Cuối cùng bạn ký một giao dịch trên mạng thử Fuji để ghi quyền sở hữu.',
          'The bundle is virus-scanned, its code is compared with a reference (close matches go to a moderator) and it is encrypted. The report says what was not checked. Last, you sign one transaction on the Fuji test network to record ownership.'] },
    ],
  },
];

export function tourById(id: TourId): Tour {
  const t = TOURS.find((x) => x.id === id);
  if (!t) throw new Error(`unknown tour ${id}`);
  return t;
}

/** The screen's tour for the role; on a screen with one tour per wizard step, the step on screen. */
export function tourForScreen(screen: string, role: TourRole, isVisible: (target: string) => boolean = () => true): Tour | undefined {
  return TOURS.find((t) => t.roles.includes(role) && t.screens.includes(screen) && (!t.scope || isVisible(t.scope)));
}

/** Tours Settings lists for the role, the main tour first. */
export function toursForRole(role: TourRole): Tour[] {
  return TOURS.filter((t) => t.roles.includes(role) && t.inSettings !== false);
}

/** First step index from `from` walking by `dir` whose target is visible; -1 if none. */
export function nextVisibleStep(steps: TourStep[], from: number, dir: 1 | -1, isVisible: (target: string) => boolean): number {
  for (let i = from; i >= 0 && i < steps.length; i += dir) {
    if (isVisible(steps[i].target)) return i;
  }
  return -1;
}

/** The tour to offer on its own: the main tour until seen, then the screen's tour until seen. */
export function pickAutoTour(a: {
  screen: string; role: TourRole; seen: readonly string[]; isVisible?: (target: string) => boolean;
}): TourId | null {
  if (!a.seen.includes('main')) return 'main';
  const t = tourForScreen(a.screen, a.role, a.isVisible);
  return t && !a.seen.includes(t.id) ? t.id : null;
}
