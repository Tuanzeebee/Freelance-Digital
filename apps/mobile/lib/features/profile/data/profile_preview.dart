import 'package:flutter/foundation.dart';

const profileMedia = 'assets/images/profiles/';

class ProfileDetails {
  const ProfileDetails({
    required this.avatar,
    required this.bio,
    required this.skills,
    required this.hourlyRate,
  });

  final String avatar;
  final String bio;
  final List<String> skills;
  final int hourlyRate;
}

typedef ProfileAsset = ({
  String image,
  String title,
  String caption,
  String price,
});
typedef ProfileNft = ({String image, String title, String token});

class ProfileSample {
  const ProfileSample({
    required this.username,
    required this.role,
    required this.location,
    required this.details,
    required this.sold,
    required this.rating,
    required this.reviews,
    required this.minted,
    required this.revenue,
    required this.wallet,
    required this.transactions,
    required this.joined,
    required this.assets,
    required this.nfts,
  });

  final String username, role, location;
  final ProfileDetails details;
  final String sold, rating, reviews, minted, revenue;
  final String wallet, transactions, joined;
  final List<ProfileAsset> assets;
  final List<ProfileNft> nfts;

  static const minh = ProfileSample(
    username: 'minhnguyen',
    role: 'Freelancer  •  Nhà phát triển',
    location: 'Hà Nội, Việt Nam',
    details: ProfileDetails(
      avatar: 'minh',
      bio:
          'Xây dựng sản phẩm số chất lượng, mã nguồn sạch và trải nghiệm tuyệt vời. Đam mê Web3, AI và các giải pháp giúp doanh nghiệp phát triển.',
      skills: [
        'React',
        'Next.js',
        'Solidity',
        'UI/UX',
        'Node.js',
        'TypeScript',
        'Web3',
        'Git',
        'Flutter',
        'PostgreSQL',
      ],
      hourlyRate: 1250000,
    ),
    sold: '24',
    rating: '4.9',
    reviews: '128',
    minted: '17',
    revenue: '312,5 tr ₫',
    wallet: '0x3a7e...8f2c',
    transactions: '156',
    joined: '03/2023',
    assets: [
      (
        image: 'saas',
        title: 'SaaS Dashboard Template',
        caption: 'Mã nguồn  •  Next.js  •  TypeScript',
        price: '1.250.000 ₫',
      ),
      (
        image: 'commerce',
        title: 'E-commerce Fullstack',
        caption: 'Mã nguồn  •  React  •  Node.js',
        price: '1.750.000 ₫',
      ),
    ],
    nfts: [
      (image: 'mint-dashboard', title: 'Prova Dashboard UI', token: '#1024'),
      (image: 'mint-mobile', title: 'AI Mobile App Template', token: '#0876'),
      (image: 'mint-character', title: '3D Character Pack', token: '#0561'),
    ],
  );

  static const linh = ProfileSample(
    username: 'linhdao',
    role: 'UI/UX Designer  •  Nhà sáng tạo template',
    location: 'Đà Nẵng, Việt Nam',
    details: ProfileDetails(
      avatar: 'linh',
      bio:
          'Thiết kế giao diện hiện đại, tinh tế và tập trung vào trải nghiệm người dùng. Chuyên cung cấp website template, UI kit và tài nguyên thiết kế chất lượng cao.',
      skills: ['Figma', 'UI/UX', 'Webflow', 'React', 'HTML/CSS'],
      hourlyRate: 0,
    ),
    sold: '32',
    rating: '4.9',
    reviews: '98',
    minted: '21',
    revenue: '469 tr ₫',
    wallet: '0xb2d4...92ab',
    transactions: '204',
    joined: '08/2023',
    assets: [
      (
        image: 'landing',
        title: 'Landing Page Template',
        caption: '♡ 128',
        price: '750.000 ₫',
      ),
      (
        image: 'ui-kit',
        title: 'Mobile App UI Kit',
        caption: '♡ 96',
        price: '990.000 ₫',
      ),
      (
        image: 'portfolio',
        title: 'Portfolio Website',
        caption: '♡ 73',
        price: '1.250.000 ₫',
      ),
    ],
    nfts: [
      (image: 'landing', title: 'Landing Page Template', token: '#2032'),
      (image: 'ui-kit', title: 'Mobile App UI Kit', token: '#2096'),
      (image: 'portfolio', title: 'Portfolio Website', token: '#2073'),
    ],
  );
}

class ProfilePreview extends ChangeNotifier {
  ProfileDetails _details = ProfileSample.minh.details;
  bool _followingLinh = false;

  ProfileDetails get details => _details;
  bool get followingLinh => _followingLinh;

  void save(ProfileDetails details) {
    _details = details;
    notifyListeners();
  }

  void toggleFollowingLinh() {
    _followingLinh = !_followingLinh;
    notifyListeners();
  }
}
