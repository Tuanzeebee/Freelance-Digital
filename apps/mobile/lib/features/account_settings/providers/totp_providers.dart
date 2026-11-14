import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../../core/providers/core_providers.dart';
import '../data/totp_repository.dart';

part 'totp_providers.g.dart';

@Riverpod(keepAlive: true)
TotpRepository totpRepository(Ref ref) =>
    ref.watch(appConfigProvider).apiConfigured
    ? ApiTotpRepository(ref.watch(apiClientProvider))
    : PreviewTotpRepository();

@riverpod
Future<TotpStatus> totpStatus(Ref ref) {
  watchAccount(ref);
  return ref.watch(totpRepositoryProvider).status();
}

/// One enrolment secret per visit of the 2FA screen: asking again would
/// replace the secret the user may already have scanned.
@riverpod
Future<TotpSetup> totpSetup(Ref ref) =>
    ref.watch(totpRepositoryProvider).setup();
