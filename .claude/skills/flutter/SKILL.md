# SKILL: Flutter Mobile App — Freelance Digital Assets Platform

## Khi nào dùng skill này?
- Viết hoặc sửa code trong `apps/mobile/`
- Tạo screen, widget, feature mới cho iOS/Android
- Tích hợp Web3 wallet trên mobile
- Xử lý state, navigation, API calls, notifications

---

## Stack & Versions

| Package | Version | Dùng để |
|---------|---------|---------|
| Flutter | 3.x (stable) | Framework |
| Dart | 3.x | Language |
| flutter_riverpod | 2.x | State management |
| go_router | 13.x | Navigation / Deep link |
| dio | 5.x | HTTP client |
| wallet_connect_flutter | 2.x | WalletConnect v2 |
| web3dart | 2.x | Blockchain interaction |
| firebase_messaging | 14.x | Push notification FCM |
| flutter_secure_storage | 9.x | Lưu JWT/secrets an toàn |
| flutter_local_notifications | 17.x | Local notifications |
| image_picker | 1.x | Chọn file/ảnh upload |
| file_picker | 8.x | Chọn file zip/pdf |
| cached_network_image | 3.x | Image cache |
| shimmer | 3.x | Loading skeleton |
| fl_chart | 0.68.x | Charts/graphs |
| intl | 0.19.x | i18n, number/date format |
| freezed | 2.x | Immutable data classes |
| json_annotation | 4.x | JSON serialization |
| hive | 2.x | Local database |
| connectivity_plus | 6.x | Network status |
| url_launcher | 6.x | Mở Snowtrace link |
| share_plus | 9.x | Share NFT/transaction |
| crypto | 3.x | SHA-256 hash file |

---

## Project Structure (Feature-first — CHUẨN, không thay đổi)

```
apps/mobile/
├── lib/
│   ├── main.dart                      ← Entry point
│   ├── app.dart                       ← MaterialApp + GoRouter setup
│   │
│   ├── core/                          ← Shared infrastructure
│   │   ├── config/
│   │   │   ├── app_config.dart        ← Env config (dev/staging/prod)
│   │   │   ├── theme/
│   │   │   │   ├── app_theme.dart     ← Light/Dark theme
│   │   │   │   ├── app_colors.dart    ← Color palette
│   │   │   │   └── app_typography.dart← TextStyles
│   │   │   └── constants.dart         ← API URLs, contract address
│   │   │
│   │   ├── network/
│   │   │   ├── dio_client.dart        ← Dio instance + interceptors
│   │   │   ├── api_endpoints.dart     ← Tập trung tất cả API paths
│   │   │   └── network_exception.dart ← Error types
│   │   │
│   │   ├── storage/
│   │   │   ├── secure_storage.dart    ← JWT, private keys
│   │   │   └── hive_storage.dart      ← Cache data offline
│   │   │
│   │   ├── blockchain/
│   │   │   ├── wallet_service.dart    ← WalletConnect, signing
│   │   │   ├── contract_service.dart  ← Gọi smart contract functions
│   │   │   └── contract_abi.dart      ← AssetRegistry ABI
│   │   │
│   │   ├── router/
│   │   │   ├── app_router.dart        ← GoRouter config + routes
│   │   │   └── route_names.dart       ← Route constants
│   │   │
│   │   ├── providers/
│   │   │   └── core_providers.dart    ← Riverpod global providers
│   │   │
│   │   └── utils/
│   │       ├── formatters.dart        ← formatPrice(), formatAddress()
│   │       ├── validators.dart        ← Form validators
│   │       └── extensions.dart        ← String, DateTime extensions
│   │
│   ├── shared/                        ← Reusable widgets
│   │   ├── widgets/
│   │   │   ├── app_button.dart        ← Primary, Secondary, Outline buttons
│   │   │   ├── app_text_field.dart    ← Styled text input
│   │   │   ├── app_loading.dart       ← Loading states
│   │   │   ├── app_error.dart         ← Error states
│   │   │   ├── app_snackbar.dart      ← Toast messages
│   │   │   ├── skeleton_loader.dart   ← Shimmer loading
│   │   │   ├── empty_state.dart       ← Empty list state
│   │   │   ├── network_image.dart     ← Cached image với fallback
│   │   │   ├── transaction_status.dart← Blockchain tx pending/done
│   │   │   └── wallet_badge.dart      ← Show wallet address
│   │   └── models/
│   │       └── api_response.dart      ← Generic API response wrapper
│   │
│   └── features/                      ← Feature modules
│       ├── auth/
│       │   ├── data/
│       │   │   ├── auth_repository.dart
│       │   │   └── models/
│       │   │       ├── login_request.dart
│       │   │       └── auth_response.dart
│       │   ├── providers/
│       │   │   └── auth_provider.dart
│       │   └── presentation/
│       │       ├── login_screen.dart
│       │       ├── register_screen.dart
│       │       ├── wallet_login_screen.dart
│       │       └── widgets/
│       │           └── wallet_connect_button.dart
│       │
│       ├── home/
│       │   └── presentation/
│       │       ├── home_screen.dart
│       │       └── widgets/
│       │           ├── featured_assets.dart
│       │           └── quick_stats.dart
│       │
│       ├── marketplace/
│       │   ├── data/
│       │   │   ├── asset_repository.dart
│       │   │   └── models/
│       │   │       ├── asset.dart
│       │   │       └── asset.freezed.dart  ← Auto-generated
│       │   ├── providers/
│       │   │   └── asset_provider.dart
│       │   └── presentation/
│       │       ├── marketplace_screen.dart
│       │       ├── asset_detail_screen.dart
│       │       ├── upload_asset_screen.dart
│       │       └── widgets/
│       │           ├── asset_card.dart
│       │           ├── asset_grid.dart
│       │           ├── price_badge.dart
│       │           └── nft_info_card.dart
│       │
│       ├── jobs/
│       │   ├── data/
│       │   │   ├── job_repository.dart
│       │   │   └── models/
│       │   │       └── job.dart
│       │   ├── providers/
│       │   │   └── job_provider.dart
│       │   └── presentation/
│       │       ├── jobs_screen.dart
│       │       ├── post_job_screen.dart
│       │       ├── job_detail_screen.dart
│       │       └── widgets/
│       │           ├── job_card.dart
│       │           └── ai_match_result.dart    ← AI matching results
│       │
│       ├── escrow/
│       │   ├── data/
│       │   │   └── escrow_repository.dart
│       │   ├── providers/
│       │   │   └── escrow_provider.dart
│       │   └── presentation/
│       │       ├── escrow_screen.dart
│       │       ├── escrow_detail_screen.dart
│       │       └── widgets/
│       │           ├── escrow_card.dart
│       │           ├── escrow_timeline.dart
│       │           └── dispute_bottom_sheet.dart
│       │
│       ├── wallet/
│       │   ├── data/
│       │   │   └── wallet_repository.dart
│       │   ├── providers/
│       │   │   └── wallet_provider.dart
│       │   └── presentation/
│       │       ├── wallet_screen.dart
│       │       ├── earnings_screen.dart
│       │       └── widgets/
│       │           ├── balance_card.dart
│       │           └── transaction_item.dart
│       │
│       ├── notification/
│       │   ├── data/
│       │   │   └── notification_repository.dart
│       │   ├── providers/
│       │   │   └── notification_provider.dart
│       │   └── presentation/
│       │       ├── notification_screen.dart
│       │       └── widgets/
│       │           └── notification_item.dart
│       │
│       ├── profile/
│       │   ├── data/
│       │   │   └── profile_repository.dart
│       │   ├── providers/
│       │   │   └── profile_provider.dart
│       │   └── presentation/
│       │       ├── profile_screen.dart
│       │       ├── edit_profile_screen.dart
│       │       └── widgets/
│       │           ├── portfolio_section.dart
│       │           └── stats_row.dart
│       │
│       └── dashboard/
│           └── presentation/
│               ├── dashboard_screen.dart  ← Bottom nav container
│               └── widgets/
│                   └── bottom_nav_bar.dart
│
├── test/
│   ├── unit/
│   ├── widget/
│   └── integration/
│
├── android/
├── ios/
├── pubspec.yaml
├── pubspec.lock
├── analysis_options.yaml          ← Lint rules
└── Dockerfile                     ← Build APK/IPA in CI
```

---

## Architecture Pattern: Feature-first + Riverpod

```
Presentation (Widget)
      ↕  watch/read provider
Provider (Riverpod StateNotifier)
      ↕  call methods
Repository (Data layer)
      ↕  HTTP / Blockchain / Storage
External (Dio API / web3dart / Hive)
```

**Rule:** Widget KHÔNG gọi API trực tiếp. LUÔN qua Provider → Repository.

---

## Coding Standards

### Data Models với Freezed (LUÔN dùng)

```dart
// features/marketplace/data/models/asset.dart

import 'package:freezed_annotation/freezed_annotation.dart';

part 'asset.freezed.dart';
part 'asset.g.dart';

@freezed
class Asset with _$Asset {
  const factory Asset({
    required String id,
    required String tokenId,
    required String fileHash,
    required String sellerId,
    required String title,
    required String description,
    required String price,          // Wei as string
    required AssetType assetType,
    required String previewUrl,
    required String ipfsUri,
    required bool isActive,
    required bool isViolation,
    required DateTime createdAt,
    String? sellerName,
    String? sellerAvatar,
    double? sellerRating,
  }) = _Asset;

  factory Asset.fromJson(Map<String, dynamic> json) => _$AssetFromJson(json);
}

enum AssetType {
  @JsonValue('SOURCE_CODE') sourceCode,
  @JsonValue('DESIGN') design,
  @JsonValue('MUSIC') music,
  @JsonValue('DOCUMENT') document,
  @JsonValue('OTHER') other,
}

// Chạy: flutter pub run build_runner build --delete-conflicting-outputs
```

### Repository Pattern

```dart
// features/marketplace/data/asset_repository.dart

import 'package:dio/dio.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';
import '../../../../core/network/dio_client.dart';
import 'models/asset.dart';

part 'asset_repository.g.dart';

@riverpod
AssetRepository assetRepository(AssetRepositoryRef ref) {
  return AssetRepository(ref.watch(dioClientProvider));
}

class AssetRepository {
  final Dio _dio;
  AssetRepository(this._dio);

  Future<List<Asset>> getAssets({
    String? category,
    String? search,
    int page = 1,
    int limit = 20,
  }) async {
    try {
      final response = await _dio.get(
        '/api/v1/assets',
        queryParameters: {
          if (category != null) 'category': category,
          if (search != null) 'search': search,
          'page': page,
          'limit': limit,
        },
      );
      final list = response.data['data'] as List;
      return list.map((e) => Asset.fromJson(e)).toList();
    } on DioException catch (e) {
      throw _handleError(e);
    }
  }

  Future<Asset> getAssetById(String id) async {
    try {
      final response = await _dio.get('/api/v1/assets/$id');
      return Asset.fromJson(response.data['data']);
    } on DioException catch (e) {
      throw _handleError(e);
    }
  }

  Future<Asset> createAsset(CreateAssetRequest request) async {
    try {
      final response = await _dio.post('/api/v1/assets', data: request.toJson());
      return Asset.fromJson(response.data['data']);
    } on DioException catch (e) {
      throw _handleError(e);
    }
  }

  Exception _handleError(DioException e) {
    switch (e.response?.statusCode) {
      case 400: return ValidationException(e.response?.data['error']['message'] ?? 'Invalid request');
      case 401: return UnauthorizedException();
      case 409: return ConflictException('Asset với hash này đã tồn tại');
      case 429: return RateLimitException();
      default:  return NetworkException('Lỗi kết nối. Vui lòng thử lại.');
    }
  }
}
```

### Provider với Riverpod (AsyncNotifier)

```dart
// features/marketplace/providers/asset_provider.dart

import 'package:riverpod_annotation/riverpod_annotation.dart';
import '../data/asset_repository.dart';
import '../data/models/asset.dart';

part 'asset_provider.g.dart';

// Provider đơn giản — list assets
@riverpod
Future<List<Asset>> assets(AssetsRef ref, {String? category}) async {
  final repo = ref.watch(assetRepositoryProvider);
  return repo.getAssets(category: category);
}

// Provider với state phức tạp hơn
@riverpod
class AssetUpload extends _$AssetUpload {
  @override
  AsyncValue<void> build() => const AsyncData(null);

  Future<void> uploadAsset({
    required String filePath,
    required String title,
    required String description,
    required String price,
    required AssetType assetType,
  }) async {
    state = const AsyncLoading();

    try {
      final repo = ref.read(assetRepositoryProvider);
      final blockchain = ref.read(contractServiceProvider);

      // 1. Tính SHA-256 hash
      final fileHash = await _computeFileHash(filePath);

      // 2. Check hash trùng lặp on-chain
      final exists = await blockchain.isHashRegistered(fileHash);
      if (exists) {
        state = AsyncError(
          ConflictException('File này đã được đăng ký trên blockchain'),
          StackTrace.current,
        );
        return;
      }

      // 3. AI Similarity check
      final similarity = await repo.checkSimilarity(filePath, assetType);
      if (similarity.isViolation) {
        state = AsyncError(
          SimilarityException('File giống ${similarity.score}% với asset khác'),
          StackTrace.current,
        );
        return;
      }

      // 4. Upload IPFS + tạo asset record
      final asset = await repo.createAsset(CreateAssetRequest(
        fileHash: fileHash,
        title: title,
        description: description,
        price: price,
        assetType: assetType,
      ));

      // 5. Gọi smart contract (registerAsset)
      final txHash = await blockchain.registerAsset(
        fileHash: fileHash,
        price: BigInt.parse(price),
        metadataUri: asset.ipfsUri,
        assetType: assetType,
      );

      // 6. Invalidate cache
      ref.invalidate(assetsProvider);

      state = AsyncData(null);
    } catch (e, st) {
      state = AsyncError(e, st);
    }
  }

  Future<String> _computeFileHash(String filePath) async {
    // Đọc file → SHA-256
    final file = File(filePath);
    final bytes = await file.readAsBytes();
    final digest = sha256.convert(bytes);
    return '0x${digest.toString()}';
  }
}
```

### Screen Pattern (CHUẨN)

```dart
// features/marketplace/presentation/marketplace_screen.dart

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../providers/asset_provider.dart';
import '../../../shared/widgets/skeleton_loader.dart';
import 'widgets/asset_grid.dart';

class MarketplaceScreen extends ConsumerStatefulWidget {
  const MarketplaceScreen({super.key});

  @override
  ConsumerState<MarketplaceScreen> createState() => _MarketplaceScreenState();
}

class _MarketplaceScreenState extends ConsumerState<MarketplaceScreen> {
  String? _selectedCategory;
  final _searchController = TextEditingController();

  @override
  Widget build(BuildContext context) {
    // Watch provider — tự rebuild khi data thay đổi
    final assetsAsync = ref.watch(assetsProvider(category: _selectedCategory));

    return Scaffold(
      appBar: AppBar(
        title: const Text('Marketplace'),
        actions: [
          IconButton(
            icon: const Icon(Icons.search),
            onPressed: _showSearch,
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          // Invalidate để refetch
          ref.invalidate(assetsProvider);
        },
        child: assetsAsync.when(
          // Loading state
          loading: () => const AssetGridSkeleton(),

          // Error state
          error: (err, _) => AppError(
            message: err.toString(),
            onRetry: () => ref.invalidate(assetsProvider),
          ),

          // Data state
          data: (assets) => assets.isEmpty
              ? const EmptyState(message: 'Chưa có asset nào')
              : AssetGrid(assets: assets),
        ),
      ),
    );
  }
}
```

### Widget nhỏ — Stateless khi không cần state

```dart
// features/marketplace/presentation/widgets/asset_card.dart

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../data/models/asset.dart';
import '../../../../core/utils/formatters.dart';
import '../../../../core/router/route_names.dart';

class AssetCard extends StatelessWidget {
  final Asset asset;

  const AssetCard({super.key, required this.asset});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return GestureDetector(
      onTap: () => context.push(
        RouteNames.assetDetail,
        extra: asset.id,
      ),
      child: Container(
        decoration: BoxDecoration(
          color: theme.cardColor,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: theme.dividerColor),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Preview image
            ClipRRect(
              borderRadius: const BorderRadius.vertical(top: Radius.circular(12)),
              child: CachedNetworkImage(
                imageUrl: asset.previewUrl,
                height: 140,
                width: double.infinity,
                fit: BoxFit.cover,
                placeholder: (_, __) => const ShimmerBox(height: 140),
                errorWidget: (_, __, ___) => const AssetTypePlaceholder(),
              ),
            ),

            Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Title
                  Text(
                    asset.title,
                    style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),

                  const SizedBox(height: 8),

                  // Price + Asset type
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        formatMatic(asset.price),
                        style: theme.textTheme.titleMedium?.copyWith(
                          color: theme.colorScheme.primary,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      AssetTypeBadge(type: asset.assetType),
                    ],
                  ),

                  const SizedBox(height: 8),

                  // NFT badge — QUAN TRỌNG: Chứng tỏ on-chain
                  if (asset.tokenId.isNotEmpty)
                    Row(
                      children: [
                        const Icon(Icons.verified, size: 14, color: Colors.green),
                        const SizedBox(width: 4),
                        Text(
                          'NFT #${asset.tokenId}',
                          style: theme.textTheme.bodySmall?.copyWith(color: Colors.green),
                        ),
                      ],
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
```

---

## Blockchain Integration trên Mobile

### WalletConnect v2 Setup

```dart
// core/blockchain/wallet_service.dart

import 'package:wallet_connect_flutter_v2/wallet_connect_flutter_v2.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../storage/secure_storage.dart';

final walletServiceProvider = Provider<WalletService>((ref) {
  return WalletService(ref.watch(secureStorageProvider));
});

class WalletService {
  final SecureStorage _storage;
  Web3App? _web3App;
  String? _connectedAddress;

  WalletService(this._storage);

  Future<void> initialize() async {
    _web3App = await Web3App.createInstance(
      projectId: AppConfig.walletConnectProjectId,
      metadata: const PairingMetadata(
        name: 'Freelance Platform',
        description: 'Nền tảng giao dịch tài sản số',
        url: 'https://freelance-platform.app',
        icons: ['https://freelance-platform.app/icon.png'],
      ),
    );
  }

  Future<String?> connectWallet() async {
    if (_web3App == null) await initialize();

    // Tạo session với Avalanche chain
    final connectResponse = await _web3App!.connect(
      requiredNamespaces: {
        'eip155': const RequiredNamespace(
          chains: ['eip155:43113'], // Avalanche Fuji testnet
          methods: [
            'eth_sendTransaction',
            'eth_signTransaction',
            'personal_sign',
            'eth_sign',
          ],
          events: ['chainChanged', 'accountsChanged'],
        ),
      },
    );

    // Mở WalletConnect modal để user chọn ví
    await launchUrl(Uri.parse(connectResponse.uri.toString()));

    // Chờ approve
    final session = await connectResponse.session.future;
    final accounts = session.namespaces['eip155']?.accounts ?? [];

    if (accounts.isEmpty) return null;

    // Extract địa chỉ ví: "eip155:43113:0x..." → "0x..."
    _connectedAddress = accounts.first.split(':').last;

    // Lưu session an toàn
    await _storage.write('wallet_address', _connectedAddress!);

    return _connectedAddress;
  }

  /// Sign message để xác thực login (không tốn gas)
  Future<String> signMessage(String message) async {
    if (_web3App == null || _connectedAddress == null) {
      throw Exception('Wallet chưa được kết nối');
    }

    final signature = await _web3App!.request(
      topic: _getCurrentTopic(),
      chainId: 'eip155:43113',
      request: SessionRequestParams(
        method: 'personal_sign',
        params: [message, _connectedAddress],
      ),
    );

    return signature as String;
  }

  Future<void> disconnect() async {
    if (_web3App != null) {
      await _web3App!.disconnectSession(
        topic: _getCurrentTopic(),
        reason: const WalletConnectError(code: 0, message: 'User disconnected'),
      );
    }
    _connectedAddress = null;
    await _storage.delete('wallet_address');
  }

  String? get connectedAddress => _connectedAddress;
  bool get isConnected => _connectedAddress != null;

  String _getCurrentTopic() {
    return _web3App!.sessions.getAll().first.topic;
  }
}
```

### Contract Service (Gọi Smart Contract)

```dart
// core/blockchain/contract_service.dart

import 'package:web3dart/web3dart.dart';
import 'package:http/http.dart' as http;
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'contract_service.g.dart';

@riverpod
ContractService contractService(ContractServiceRef ref) {
  return ContractService(ref.watch(walletServiceProvider));
}

class ContractService {
  final WalletService _walletService;
  late final Web3Client _client;
  late final DeployedContract _contract;

  ContractService(this._walletService) {
    _client = Web3Client(AppConfig.avalancheRpcUrl, http.Client());
    _contract = DeployedContract(
      ContractAbi.fromJson(contractAbiJson, 'AssetRegistry'),
      EthereumAddress.fromHex(AppConfig.contractAddress),
    );
  }

  /// Check hash đã đăng ký chưa (READ — không tốn gas)
  Future<bool> isHashRegistered(String fileHash) async {
    final function = _contract.function('isHashRegistered');
    final result = await _client.call(
      contract: _contract,
      function: function,
      params: [hexToBytes(fileHash)],
    );
    return result.first as bool;
  }

  /// Lấy thông tin asset (READ)
  Future<Map<String, dynamic>> getAsset(BigInt tokenId) async {
    final function = _contract.function('getAsset');
    final result = await _client.call(
      contract: _contract,
      function: function,
      params: [tokenId],
    );
    // Parse struct response
    return {
      'fileHash': result[0],
      'seller': (result[1] as EthereumAddress).hex,
      'price': result[2] as BigInt,
      'stakedAmount': result[3] as BigInt,
      'isActive': result[4] as bool,
      'isViolation': result[5] as bool,
    };
  }

  /// Lấy owner của NFT
  Future<String> getOwnerOf(BigInt tokenId) async {
    final function = _contract.function('ownerOf');
    final result = await _client.call(
      contract: _contract,
      function: function,
      params: [tokenId],
    );
    return (result.first as EthereumAddress).hex;
  }

  /// WRITE functions — Gọi qua WalletConnect (user approve trên ví)
  /// Mobile KHÔNG giữ private key

  Future<String> registerAsset({
    required String fileHash,
    required BigInt price,
    required String metadataUri,
    required AssetType assetType,
  }) async {
    return await _sendTransaction(
      functionName: 'registerAsset',
      params: [hexToBytes(fileHash), price, metadataUri, BigInt.from(assetType.index)],
      value: EtherAmount.fromInt(EtherUnit.ether, 10), // 10 AVAX stake
    );
  }

  Future<String> createEscrow({
    required BigInt tokenId,
    required BigInt price,
    required int deliveryDays,
  }) async {
    return await _sendTransaction(
      functionName: 'createEscrow',
      params: [tokenId, BigInt.from(deliveryDays)],
      value: EtherAmount.fromBigInt(EtherUnit.wei, price),
    );
  }

  Future<String> confirmDelivery(BigInt escrowId) async {
    return await _sendTransaction(
      functionName: 'confirmDelivery',
      params: [escrowId],
    );
  }

  Future<String> reportViolation(BigInt tokenId, String evidenceUri) async {
    return await _sendTransaction(
      functionName: 'reportViolation',
      params: [tokenId, evidenceUri],
    );
  }

  Future<String> _sendTransaction({
    required String functionName,
    required List<dynamic> params,
    EtherAmount? value,
  }) async {
    if (!_walletService.isConnected) {
      throw Exception('Vui lòng kết nối ví trước');
    }

    final function = _contract.function(functionName);
    final data = function.encodeCall(params);

    // Build transaction
    final tx = {
      'from': _walletService.connectedAddress,
      'to': AppConfig.contractAddress,
      'data': '0x${bytesToHex(data)}',
      if (value != null) 'value': '0x${value.getInWei.toRadixString(16)}',
    };

    // Gửi qua WalletConnect → User approve trên ví của họ
    final txHash = await _walletService.sendTransaction(tx);
    return txHash;
  }

  /// Lắng nghe event từ blockchain
  Stream<FilterEvent> listenToEscrowEvents(String buyerAddress) {
    final event = _contract.event('EscrowCreated');
    return _client.events(FilterOptions.events(
      contract: _contract,
      event: event,
    ));
  }
}
```

---

## Navigation với GoRouter

```dart
// core/router/app_router.dart

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

final appRouterProvider = Provider<GoRouter>((ref) {
  final authState = ref.watch(authStateProvider);

  return GoRouter(
    initialLocation: '/home',
    redirect: (context, state) {
      final isLoggedIn = authState.value?.isLoggedIn ?? false;
      final isAuthRoute = state.matchedLocation.startsWith('/auth');

      if (!isLoggedIn && !isAuthRoute) return '/auth/login';
      if (isLoggedIn && isAuthRoute) return '/home';
      return null;
    },
    routes: [
      // Auth routes
      GoRoute(path: '/auth/login', builder: (_, __) => const LoginScreen()),
      GoRoute(path: '/auth/register', builder: (_, __) => const RegisterScreen()),
      GoRoute(path: '/auth/wallet', builder: (_, __) => const WalletLoginScreen()),

      // Main shell với bottom nav
      ShellRoute(
        builder: (_, __, child) => DashboardScreen(child: child),
        routes: [
          GoRoute(path: '/home', builder: (_, __) => const HomeScreen()),
          GoRoute(path: '/marketplace', builder: (_, __) => const MarketplaceScreen()),
          GoRoute(path: '/jobs', builder: (_, __) => const JobsScreen()),
          GoRoute(path: '/escrow', builder: (_, __) => const EscrowScreen()),
          GoRoute(path: '/profile', builder: (_, __) => const ProfileScreen()),
        ],
      ),

      // Detail routes (không có bottom nav)
      GoRoute(
        path: '/asset/:id',
        builder: (_, state) => AssetDetailScreen(assetId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: '/job/:id',
        builder: (_, state) => JobDetailScreen(jobId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: '/escrow/:id',
        builder: (_, state) => EscrowDetailScreen(escrowId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: '/asset/upload',
        builder: (_, __) => const UploadAssetScreen(),
      ),
      GoRoute(
        path: '/job/post',
        builder: (_, __) => const PostJobScreen(),
      ),
    ],
  );
});
```

---

## Push Notifications (FCM + Blockchain Events)

```dart
// features/notification/data/notification_repository.dart

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

class NotificationRepository {
  final FirebaseMessaging _fcm = FirebaseMessaging.instance;
  final FlutterLocalNotificationsPlugin _localNotif =
      FlutterLocalNotificationsPlugin();

  Future<void> initialize() async {
    // Request permission
    await _fcm.requestPermission(alert: true, badge: true, sound: true);

    // Get FCM token → gửi lên backend để bind với account
    final token = await _fcm.getToken();
    if (token != null) await _registerToken(token);

    // Setup local notifications
    await _localNotif.initialize(
      const InitializationSettings(
        android: AndroidInitializationSettings('@mipmap/ic_launcher'),
        iOS: DarwinInitializationSettings(),
      ),
    );

    // Foreground messages
    FirebaseMessaging.onMessage.listen(_handleForegroundMessage);

    // Background tap
    FirebaseMessaging.onMessageOpenedApp.listen(_handleNotificationTap);
  }

  void _handleForegroundMessage(RemoteMessage message) {
    final data = message.data;
    final type = data['type'];

    // Show local notification khi app đang mở
    _localNotif.show(
      DateTime.now().millisecondsSinceEpoch ~/ 1000,
      _getTitleForType(type),
      message.notification?.body ?? '',
      NotificationDetails(
        android: AndroidNotificationDetails(
          'blockchain_events', 'Blockchain Events',
          importance: Importance.high,
          priority: Priority.high,
          color: const Color(0xFF0EA5E9),
        ),
        iOS: const DarwinNotificationDetails(),
      ),
      payload: jsonEncode(data),
    );
  }

  void _handleNotificationTap(RemoteMessage message) {
    final data = message.data;
    final type = data['type'];
    final resourceId = data['resource_id'];

    // Navigate đến đúng screen
    switch (type) {
      case 'escrow_created':
        appRouter.push('/escrow/$resourceId');
      case 'escrow_completed':
        appRouter.push('/escrow/$resourceId');
      case 'violation_reported':
        appRouter.push('/asset/${data['asset_id']}');
      case 'dispute_resolved':
        appRouter.push('/escrow/$resourceId');
    }
  }

  String _getTitleForType(String? type) {
    return switch (type) {
      'escrow_created' => '🔐 Escrow mới được tạo',
      'escrow_completed' => '✅ Giao dịch hoàn thành',
      'violation_reported' => '⚠️ Asset bị report',
      'dispute_resolved' => '⚖️ Tranh chấp đã xử lý',
      _ => '🔔 Thông báo mới',
    };
  }
}
```

---

## Transaction Status Widget (BẮT BUỘC cho mọi blockchain action)

```dart
// shared/widgets/transaction_status.dart

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

enum TxStatus { pending, confirmed, failed }

class TransactionStatusWidget extends StatelessWidget {
  final String txHash;
  final TxStatus status;
  final String? message;

  const TransactionStatusWidget({
    super.key,
    required this.txHash,
    required this.status,
    this.message,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: _getBgColor(),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: _getColor().withOpacity(0.3)),
      ),
      child: Row(
        children: [
          _buildIcon(),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(_getTitle(), style: TextStyle(fontWeight: FontWeight.w700, color: _getColor())),
                if (message != null)
                  Text(message!, style: const TextStyle(fontSize: 12, color: Colors.grey)),
                Text(
                  '${txHash.substring(0, 10)}...${txHash.substring(txHash.length - 6)}',
                  style: const TextStyle(fontSize: 11, fontFamily: 'monospace'),
                ),
              ],
            ),
          ),
          // Link Snowtrace
          IconButton(
            icon: const Icon(Icons.open_in_new, size: 16),
            onPressed: () => launchUrl(
              Uri.parse('https://testnet.snowtrace.io/tx/$txHash'),
            ),
            tooltip: 'Xem trên Snowtrace',
          ),
        ],
      ),
    );
  }

  Widget _buildIcon() {
    return switch (status) {
      TxStatus.pending => SizedBox(
          width: 20, height: 20,
          child: CircularProgressIndicator(strokeWidth: 2, color: _getColor()),
        ),
      TxStatus.confirmed => Icon(Icons.check_circle, color: _getColor()),
      TxStatus.failed => Icon(Icons.error, color: _getColor()),
    };
  }

  Color _getColor() => switch (status) {
    TxStatus.pending => Colors.orange,
    TxStatus.confirmed => Colors.green,
    TxStatus.failed => Colors.red,
  };

  Color _getBgColor() => _getColor().withOpacity(0.08);

  String _getTitle() => switch (status) {
    TxStatus.pending => 'Đang xử lý trên blockchain...',
    TxStatus.confirmed => 'Giao dịch thành công!',
    TxStatus.failed => 'Giao dịch thất bại',
  };
}
```

---

## Theme (Dark/Light chuẩn)

```dart
// core/config/theme/app_theme.dart

import 'package:flutter/material.dart';
import 'app_colors.dart';
import 'app_typography.dart';

class AppTheme {
  static ThemeData dark() {
    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      colorScheme: ColorScheme.dark(
        primary: AppColors.primary,          // #0EA5E9 blue
        secondary: AppColors.secondary,      // #8B5CF6 purple
        surface: AppColors.surfaceDark,      // #1E293B
        background: AppColors.backgroundDark,// #0F172A
        error: AppColors.error,              // #EF4444
      ),
      textTheme: AppTypography.textTheme,
      cardTheme: CardTheme(
        color: AppColors.surfaceDark,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: AppColors.dividerDark),
        ),
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: AppColors.backgroundDark,
        elevation: 0,
        centerTitle: false,
        titleTextStyle: AppTypography.textTheme.titleLarge,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: AppColors.surfaceDark,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: AppColors.dividerDark),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: AppColors.dividerDark),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: AppColors.primary, width: 2),
        ),
      ),
    );
  }

  static ThemeData light() {
    // Light theme tương tự nhưng màu sáng
    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      colorScheme: ColorScheme.light(
        primary: AppColors.primary,
        secondary: AppColors.secondary,
        surface: Colors.white,
        background: const Color(0xFFF8FAFC),
      ),
      textTheme: AppTypography.textTheme,
    );
  }
}

class AppColors {
  static const primary = Color(0xFF0EA5E9);
  static const secondary = Color(0xFF8B5CF6);
  static const error = Color(0xFFEF4444);
  static const success = Color(0xFF10B981);
  static const warning = Color(0xFFF59E0B);
  static const backgroundDark = Color(0xFF0F172A);
  static const surfaceDark = Color(0xFF1E293B);
  static const dividerDark = Color(0xFF334155);
}
```

---

## Checklist trước khi commit

- [ ] Dùng `freezed` cho tất cả data models
- [ ] Widget KHÔNG gọi API trực tiếp (phải qua Provider)
- [ ] Mọi async operation có loading + error state
- [ ] Blockchain WRITE action có TransactionStatusWidget
- [ ] KHÔNG lưu private key trong app (dùng WalletConnect)
- [ ] Sensitive data (JWT) dùng `flutter_secure_storage`
- [ ] Tất cả hard-coded strings vào `constants.dart`
- [ ] Navigation dùng GoRouter (KHÔNG dùng Navigator trực tiếp)
- [ ] Image dùng `cached_network_image` (KHÔNG dùng Image.network)
- [ ] Test widget cho các shared widgets quan trọng
- [ ] Android minSdkVersion >= 21, iOS deployment target >= 12.0
- [ ] Snowtrace link dùng `url_launcher` để mở browser

---

## Environment Config

```dart
// core/config/app_config.dart

enum Environment { dev, staging, production }

class AppConfig {
  static const Environment env = Environment.dev; // Đổi khi build

  static String get apiBaseUrl => switch (env) {
    Environment.dev => 'http://localhost:8080',
    Environment.staging => 'https://api.staging.freelance-platform.app',
    Environment.production => 'https://api.freelance-platform.app',
  };

  static String get contractAddress => switch (env) {
    Environment.dev || Environment.staging =>
      '0x...', // Avalanche Fuji testnet
    Environment.production =>
      '0x...', // Avalanche Mainnet
  };

  static String get avalancheRpcUrl => switch (env) {
    Environment.dev || Environment.staging =>
      'https://api.avax-test.network/ext/bc/C/rpc',
    Environment.production =>
      'https://api.avax.network/ext/bc/C/rpc',
  };

  static const walletConnectProjectId = 'YOUR_PROJECT_ID';
}
```

---

## Dockerfile (Build APK trong CI)

```dockerfile
FROM ghcr.io/cirruslabs/flutter:3.19.0 AS builder
WORKDIR /app
COPY pubspec.yaml pubspec.lock ./
RUN flutter pub get
COPY . .
RUN flutter build apk --release --dart-define=ENV=production

FROM alpine:3.19
COPY --from=builder /app/build/app/outputs/flutter-apk/app-release.apk /output/
```

---

## References
- `apps/mobile/lib/` — Source code chính
- Flutter docs: https://docs.flutter.dev
- Riverpod docs: https://riverpod.dev
- GoRouter docs: https://pub.dev/packages/go_router
- WalletConnect Flutter: https://docs.walletconnect.com/advanced/multichain/rpc-reference/ethereum-rpc
- web3dart: https://pub.dev/packages/web3dart
- Avalanche Fuji Explorer: https://testnet.snowtrace.io
- Avalanche Mainnet Explorer: https://snowtrace.io
