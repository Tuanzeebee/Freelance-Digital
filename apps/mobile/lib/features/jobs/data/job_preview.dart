import 'package:flutter/material.dart';

/// Reference fixtures for the UI preview; replace with gateway data when wired.
class JobPreview {
  const JobPreview({
    required this.title,
    required this.company,
    required this.budget,
    required this.duration,
    required this.skills,
    required this.description,
    this.category = 'Web3',
    this.icon = Icons.view_in_ar_outlined,
    this.color = const Color(0xFF0065FF),
    this.matched = false,
    this.minimumVnd,
  });

  final String title;
  final String company;
  final String budget;
  final String duration;
  final List<String> skills;
  final String description;
  final String category;
  final IconData icon;
  final Color color;
  final bool matched;
  final int? minimumVnd;

  static const samples = <JobPreview>[
    JobPreview(
      title: 'Xây dựng dApp staking\ntrên Ethereum',
      company: 'BlockWave Labs',
      budget: '50–120 triệu ₫',
      minimumVnd: 50000000,
      duration: '1 – 2 tháng',
      skills: ['React', 'Smart Contract', 'Next.js', 'UI/UX', '+1'],
      description:
          'Cần xây dựng dApp staking với giao diện hiện đại, bảo mật cao và tích hợp ví Web3...',
      matched: true,
    ),
    JobPreview(
      title: 'NFT Marketplace\n(Frontend + Smart Contract)',
      company: 'MetaPlay',
      budget: '35–70 triệu ₫',
      minimumVnd: 35000000,
      duration: '1 – 2 tháng',
      skills: ['React', 'Solidity', 'TypeScript', 'Tailwind CSS'],
      description:
          'Xây dựng NFT marketplace với tính năng mint, trading và tích hợp ví đa chuỗi...',
      icon: Icons.sports_esports_rounded,
      color: Color(0xFF742EFF),
    ),
    JobPreview(
      title: 'Web3 Mobile App',
      company: 'ChainTech',
      budget: '70–140 triệu ₫',
      minimumVnd: 70000000,
      duration: '2 – 3 tháng',
      skills: ['React Native', 'Web3', 'Firebase', 'UI/UX'],
      description:
          'Phát triển ứng dụng mobile kết nối ví Web3, quản lý tài sản và staking...',
      icon: Icons.phone_android_rounded,
      color: Color(0xFF08A957),
    ),
    JobPreview(
      title: 'Thiết kế UI/UX cho DeFi Dashboard',
      company: 'DeFiHub',
      budget: '20–35 triệu ₫',
      minimumVnd: 20000000,
      duration: '2 – 4 tuần',
      skills: ['Figma', 'UI/UX', 'DeFi', 'Design System'],
      description:
          'Thiết kế dashboard quản lý tài sản DeFi rõ ràng, trực quan và dễ sử dụng.',
      category: 'UI/UX',
      icon: Icons.palette_rounded,
      color: Color(0xFFFF850A),
    ),
  ];
}
