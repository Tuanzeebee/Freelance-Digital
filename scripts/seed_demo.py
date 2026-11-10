"""Demo data for the dev stack (`make up-full`): 6 freelancers with profiles + skills,
2 clients with open jobs (one draft), and a few proposals, so Job list, Manage jobs,
the applicants panel and AI Matching have something real to show.

Goes through the api-gateway like a user (register -> Mailhog OTP -> login -> persona),
so freelancer profiles reach the matching index through the normal
profile.match_card events. Re-runnable: existing accounts log in again, a job whose
title the client already has is skipped, a repeated proposal is ignored (409).

    python scripts/seed_demo.py [gateway_url]     # default http://localhost:8080

Only for a LOCAL dev stack: it clears user-service's auth:rl:* limiter keys in the
dev Redis (register is 5/hour/IP). Stdlib only.

The password is internal to this script (the backend still has the password API for
scripts and E2E, ADR-005). Nobody signs in on the web with these accounts: the web
signs in with Privy and a real email. For your own account use `make seed-deliveries`."""
import datetime, json, re, subprocess, sys, time, urllib.error, urllib.request

GW = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8080").rstrip("/") + "/api/v1"
MAILHOG = "http://localhost:8025"
REDIS = "freelance-digital-redis-1"
PASSWORD = "Demo-Password-2026"
TODAY = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=7))).date()  # Asia/Ho_Chi_Minh

FREELANCERS = [
    ("demo.anh", "minh-anh-design", "Nguyễn Minh Anh", "UI/UX Designer · Figma · Mobile app design",
     "5 năm thiết kế UI/UX cho app thương mại điện tử và fintech. Làm wireframe, prototype Figma, design system và user research.",
     [("Figma", "expert", 5), ("UI/UX Design", "expert", 5), ("Graphic Design", "intermediate", 3)]),
    ("demo.bao", "quoc-bao-dev", "Trần Quốc Bảo", "Full-stack Developer · React · Next.js · Node.js",
     "Xây dựng web app và trang thương mại điện tử với React, Next.js, Node.js và PostgreSQL. Quen deploy Docker, tối ưu SEO kỹ thuật.",
     [("React", "expert", 6), ("Next.js", "expert", 4), ("Node.js", "expert", 6), ("PostgreSQL", "intermediate", 4), ("TailwindCSS", "intermediate", 3)]),
    ("demo.ha", "thu-ha-web3", "Lê Thu Hà", "Blockchain Developer · Solidity · Smart contract audit",
     "Viết và audit smart contract Solidity trên EVM/Avalanche, dùng Hardhat và Foundry, tích hợp Web3 cho dApp truy xuất nguồn gốc.",
     [("Solidity", "expert", 4), ("Hardhat", "expert", 4), ("Smart Contract Audit", "intermediate", 2), ("Web3 Integration", "intermediate", 3)]),
    ("demo.huy", "duc-huy-mobile", "Phạm Đức Huy", "Mobile Developer · Flutter · React Native",
     "Phát triển app di động đa nền tảng bằng Flutter và React Native: đặt lịch, giao hàng, thanh toán, push notification.",
     [("Flutter", "expert", 4), ("React Native", "intermediate", 3), ("Kotlin", "intermediate", 2)]),
    ("demo.lan", "ngoc-lan-content", "Võ Ngọc Lan", "Content Writer · SEO · Marketing content",
     "Viết blog chuẩn SEO, content website và kịch bản marketing ra mắt sản phẩm cho ngành nông nghiệp, làm đẹp và giáo dục.",
     [("Content Writing", "expert", 6), ("SEO", "expert", 5)]),
    ("demo.nam", "hoang-nam-data", "Đặng Hoàng Nam", "Data Scientist · Python · Machine Learning",
     "Xây mô hình dự đoán doanh thu, phân loại khách hàng và pipeline dữ liệu bằng Python, scikit-learn và Airflow.",
     [("Python", "expert", 5), ("Machine Learning", "expert", 4), ("Data Engineering", "intermediate", 3)]),
]

CLIENTS = [("demo.client1", "Nông Sản Xanh (demo)"), ("demo.client2", "Studio Mây Tre (demo)")]

# (client, title, category, level, project_type, skills, budget_type, min, max, days, deliverables, description, publish)
JOBS = [
    ("demo.client1", "Thiết kế UI/UX cho ứng dụng giao đồ ăn", "design", "intermediate", "one_time",
     ["Figma", "UI/UX Design"], "range", 15_000_000, 25_000_000, 30, ["File Figma", "Prototype", "Design system"],
     "Cần thiết kế UI/UX cho app giao đồ ăn trên iOS và Android: onboarding, tìm món, giỏ hàng, thanh toán và theo dõi đơn. "
     "Yêu cầu wireframe, prototype Figma bấm thử được và bộ component dùng lại.", True),
    ("demo.client1", "Xây dựng website thương mại điện tử bằng Next.js", "programming", "expert", "one_time",
     ["React", "Next.js", "Node.js", "PostgreSQL"], "fixed", 40_000_000, 40_000_000, 45, ["Mã nguồn", "Tài liệu triển khai"],
     "Website bán nông sản sạch: danh mục sản phẩm, giỏ hàng, đặt hàng, trang quản trị đơn và tồn kho. "
     "Frontend Next.js, backend Node.js + PostgreSQL, chạy được bằng Docker.", True),
    ("demo.client1", "Viết smart contract truy xuất nguồn gốc nông sản", "blockchain", "expert", "long_term",
     ["Solidity", "Hardhat", "Smart Contract Audit"], "range", 30_000_000, 50_000_000, 60, ["Smart contract", "Bộ test Hardhat", "Báo cáo audit"],
     "Smart contract ghi lại từng lô hàng nông sản (nông trại, ngày thu hoạch, vận chuyển) trên Avalanche Fuji. "
     "Cần bộ test Hardhat đầy đủ và báo cáo tự kiểm tra bảo mật trước khi lên mainnet.", True),
    ("demo.client1", "Viết 10 bài blog chuẩn SEO về nông nghiệp sạch", "writing", "beginner", "one_time",
     ["Content Writing", "SEO"], "fixed", 5_000_000, 5_000_000, 20, ["10 bài viết", "Bộ từ khóa SEO"],
     "10 bài blog 1.200–1.500 từ về rau sạch, VietGAP và mẹo bảo quản nông sản. "
     "Có nghiên cứu từ khóa, tiêu đề và mô tả meta cho từng bài.", True),
    ("demo.client2", "Phát triển app Flutter đặt lịch spa", "programming", "intermediate", "one_time",
     ["Flutter", "Kotlin"], "range", 25_000_000, 35_000_000, 40, ["Mã nguồn app", "Bản build Android"],
     "App đặt lịch cho chuỗi spa: chọn dịch vụ, chọn khung giờ, nhắc lịch bằng push notification và lịch sử đặt chỗ. "
     "Ưu tiên Flutter để ra cả Android và iOS.", True),
    ("demo.client2", "Thiết kế bộ nhận diện thương hiệu cho studio", "design", "intermediate", "one_time",
     ["Graphic Design", "Figma"], "fixed", 8_000_000, 8_000_000, 14, ["Logo", "Bảng màu", "Brand guideline PDF"],
     "Studio nội thất mây tre cần logo, bảng màu, font chữ và brand guideline dạng PDF. "
     "Phong cách tối giản, gần gũi thiên nhiên.", True),
    ("demo.client2", "Lên kế hoạch marketing ra mắt sản phẩm mới", "marketing", "intermediate", "one_time",
     ["SEO", "Content Writing"], "range", 6_000_000, 10_000_000, 21, ["Kế hoạch marketing", "Lịch nội dung 1 tháng"],
     "Lập kế hoạch ra mắt bộ sản phẩm decor mây tre: thông điệp, kênh truyền thông, lịch nội dung 1 tháng "
     "và gợi ý ngân sách quảng cáo.", True),
    ("demo.client2", "Mô hình dự đoán doanh thu bằng Machine Learning", "programming", "expert", "long_term",
     ["Python", "Machine Learning"], "range", 20_000_000, 30_000_000, 60, ["Notebook", "Mô hình đã huấn luyện"],
     "Dự đoán doanh thu theo tuần cho 3 cửa hàng từ dữ liệu bán hàng 2 năm. Bản nháp: còn chờ bổ sung dữ liệu mẫu.", False),
]

# (freelancer, job title, price_vnd, days, cover letter)
PROPOSALS = [
    ("demo.anh", "Thiết kế UI/UX cho ứng dụng giao đồ ăn", 20_000_000, 28,
     "Mình đã thiết kế 3 app giao đồ ăn và thương mại điện tử. Tuần đầu làm wireframe, tuần 2–3 lên UI và prototype Figma, tuần cuối chỉnh theo góp ý."),
    ("demo.bao", "Xây dựng website thương mại điện tử bằng Next.js", 40_000_000, 42,
     "Mình làm full-stack Next.js + Node.js + PostgreSQL, đã làm 2 trang bán hàng có trang quản trị. Sẽ bàn giao kèm Docker compose và tài liệu triển khai."),
    ("demo.ha", "Viết smart contract truy xuất nguồn gốc nông sản", 45_000_000, 55,
     "Mình viết smart contract Solidity trên Avalanche và từng audit contract truy xuất nguồn gốc. Bộ test Hardhat phủ đủ happy path, access control và reentrancy."),
    ("demo.huy", "Phát triển app Flutter đặt lịch spa", 30_000_000, 38,
     "Mình đã làm app đặt lịch cho phòng khám bằng Flutter, có push notification và đồng bộ lịch. Có thể demo bản build Android sau 2 tuần."),
    ("demo.lan", "Viết 10 bài blog chuẩn SEO về nông nghiệp sạch", 5_000_000, 18,
     "Mình viết content SEO cho 2 thương hiệu nông sản, có nghiên cứu từ khóa trước khi viết. Mỗi bài kèm tiêu đề, mô tả meta và gợi ý ảnh minh họa."),
    ("demo.lan", "Lên kế hoạch marketing ra mắt sản phẩm mới", 8_000_000, 20,
     "Mình từng lập kế hoạch ra mắt cho thương hiệu decor handmade: thông điệp, kênh, lịch nội dung và ngân sách quảng cáo theo từng tuần."),
]


def http(method, url, body=None, token=None, cookie=None):
    h = {"X-Client-Type": "web"}
    data = None
    if body is not None:
        data, h["Content-Type"] = json.dumps(body).encode(), "application/json"
    if token:
        h["Authorization"] = "Bearer " + token
    if cookie:
        h["Cookie"] = cookie
    req = urllib.request.Request(url, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req) as r:
            st, raw, hd = r.status, r.read(), r.headers
    except urllib.error.HTTPError as e:
        st, raw, hd = e.code, e.read(), e.headers
    try:
        return st, json.loads(raw), hd
    except ValueError:
        return st, {}, hd


def api(method, path, body=None, token=None):
    st, j, _ = http(method, GW + path, body, token)
    return st, j


def clear_auth_limits():
    """register is 5/hour/IP: drop user-service's limiter counters in the dev Redis."""
    keys = subprocess.run(["docker", "exec", REDIS, "redis-cli", "--scan", "--pattern", "auth:rl:*"],
                          capture_output=True, text=True).stdout.split()
    if keys:
        subprocess.run(["docker", "exec", REDIS, "redis-cli", "DEL", *keys], capture_output=True)


def otp_for(email):
    for _ in range(30):
        try:
            with urllib.request.urlopen(f"{MAILHOG}/api/v2/search?kind=to&query={email}") as r:
                items = json.loads(r.read()).get("items", [])
        except OSError:
            items = []
        m = items and re.search(r":\s*(\d{6})\b", items[0]["Content"]["Body"])
        if m:
            return m.group(1)
        time.sleep(1)
    return None


def login(email):
    st, j, hd = http("POST", GW + "/auth/login", {"email": email, "password": PASSWORD})
    return (j.get("data") or {}).get("access_token", ""), (hd.get("Set-Cookie") or "").split(";")[0]


def account(label, display_name, role=None):
    """-> access token for label@example.com, registering it on first run."""
    email = f"{label}@example.com"
    clear_auth_limits()
    tok, cookie = login(email)
    if not tok:
        st, j = api("POST", "/auth/register", {"email": email, "password": PASSWORD, "display_name": display_name})
        if st not in (200, 201, 202):
            sys.exit(f"register {email}: {st} {j.get('error')}")
        code = otp_for(email)
        if not code:
            sys.exit(f"no OTP mail for {email} in Mailhog ({MAILHOG})")
        st, j = api("POST", "/auth/verify-email", {"email": email, "otp": code})
        if st != 200:
            sys.exit(f"verify {email}: {st} {j.get('error')}")
        tok, cookie = login(email)
        if not tok:
            sys.exit(f"login {email} failed after verification")
    if role:
        st, j = api("GET", "/me", None, tok)
        roles = (j.get("data") or {}).get("roles") or []
        if role not in roles:
            st, j = api("PUT", "/me/role", {"role": role}, tok)
            if st != 200:
                sys.exit(f"switch {email} to {role}: {st} {j.get('error')}")
            st, j, _ = http("POST", GW + "/auth/refresh", cookie=cookie)
            tok = (j.get("data") or {}).get("access_token", "") or tok
    return tok


def must(what, st, j, ok=(200, 201)):
    if st not in ok:
        sys.exit(f"{what}: {st} {j.get('error')}")
    return j.get("data")


def main():
    st, j = api("GET", "/skills")
    catalog = {s["name"]: s["id"] for s in must("skill catalog", st, j)}

    for label, username, name, headline, bio, skills in FREELANCERS:
        tok = account(label, name, "FREELANCER")
        must(f"profile {label}", *api("PATCH", "/profiles/me", {
            "username": username, "display_name": name, "headline": headline, "bio": bio,
            "country": "VN", "languages": ["vi", "en"], "availability": "available", "visibility": "public"}, tok))
        must(f"skills {label}", *api("PUT", "/profiles/me/skills", {"skills": [
            {"skill_id": catalog[s], "level": lvl, "years": yrs} for s, lvl, yrs in skills]}, tok))
        print(f"freelancer {label}@example.com  ({name}, /profiles/{username})")

    tokens, job_ids = {}, {}
    for label, name in CLIENTS:
        tokens[label] = account(label, name)
        print(f"client     {label}@example.com  ({name})")

    deadline = (TODAY + datetime.timedelta(days=60)).isoformat()
    for client, title, cat, level, ptype, skills, btype, lo, hi, days, deliv, desc, publish in JOBS:
        tok = tokens[client]
        st, j = api("GET", "/me/jobs", None, tok)
        mine = {it["job"]["title"]: it["job"] for it in (must("my jobs", st, j) or {}).get("items", [])}
        if title in mine:
            job_ids[title] = mine[title]["id"]
            continue
        st, j = api("POST", "/jobs", {
            "title": title, "category": cat, "project_type": ptype, "level": level, "description": desc,
            "target_audience": "", "figma_url": "", "budget_type": btype, "skills": skills, "deliverables": deliv,
            "budget_min_vnd": lo, "budget_max_vnd": hi, "duration_days": days, "deadline": deadline}, tok)
        job = must(f"create job '{title}'", st, j)
        job_id = (job.get("job") or job)["id"]
        if publish:
            must(f"publish '{title}'", *api("POST", f"/jobs/{job_id}/publish", None, tok))
        job_ids[title] = job_id
        print(f"job        {'open ' if publish else 'draft'} {title}")

    for label, title, price, days, letter in PROPOSALS:
        tok = account(label, "", None)
        st, j = api("POST", f"/jobs/{job_ids[title]}/proposals", {"price_vnd": price, "days": days, "cover_letter": letter}, tok)
        if st not in (201, 409):  # 409 ALREADY_APPLIED on a re-run
            sys.exit(f"proposal {label} -> '{title}': {st} {j.get('error')}")
        print(f"proposal   {label} -> {title}" + (" (đã có)" if st == 409 else ""))

    print(f"\nMật khẩu mọi tài khoản demo: {PASSWORD}")
    print("Freelancer vào chỉ mục AI Matching qua sự kiện profile.match_card (vài giây sau khi chạy).")


if __name__ == "__main__":
    main()
