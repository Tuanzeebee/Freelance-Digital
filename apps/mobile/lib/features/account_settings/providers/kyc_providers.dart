import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../../core/providers/core_providers.dart';
import '../data/kyc_repository.dart';

part 'kyc_providers.g.dart';

@Riverpod(keepAlive: true)
KycRepository kycRepository(Ref ref) =>
    ref.watch(appConfigProvider).apiConfigured
    ? ApiKycRepository(ref.watch(apiClientProvider))
    : PreviewKycRepository();

/// The latest submission; null when there is none.
@riverpod
Future<KycSubmission?> kycStatus(Ref ref) {
  watchAccount(ref);
  return ref.watch(kycRepositoryProvider).own();
}
