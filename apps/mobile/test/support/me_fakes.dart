import 'package:freelance_digital_mobile/features/auth/data/me.dart';
import 'package:freelance_digital_mobile/features/auth/data/me_repository.dart';

Me fakeMe({
  DateTime? onboardedAt,
  List<LinkedWallet> wallets = const [],
  String? terms,
}) => Me(
  accountId: 'account-one',
  email: 'vy@example.com',
  displayName: 'Trọng Vỹ',
  roles: const ['FREELANCER'],
  wallets: wallets,
  onboardingCompletedAt: onboardedAt,
  termsAcceptedVersion: terms,
);

/// In-memory `/me`: records onboarding submits and wallet calls.
class FakeMeRepository implements MeRepository {
  FakeMeRepository([Me? me]) : me = me ?? fakeMe();
  Me me;
  final submitted = <Map<String, Object>>[];
  final calls = <String>[];
  Object? fetchError;
  Object? termsError;
  Object? deletionError;
  Object? tourError;

  @override
  Future<void> markTourSeen(String id) async {
    if (tourError != null) throw tourError!;
    calls.add('tour:$id');
    me = me.copyWith(toursSeen: [...me.toursSeen, id]);
  }

  @override
  Future<DateTime> requestDeletion(String email) async {
    if (deletionError != null) throw deletionError!;
    calls.add('deletion:$email');
    return DateTime.utc(2026, 12, 19, 12);
  }

  @override
  Future<void> acceptTerms(String version) async {
    if (termsError != null) throw termsError!;
    calls.add('terms:$version');
    me = me.copyWith(termsAcceptedVersion: version);
  }

  @override
  Future<Me> fetch() async {
    calls.add('fetch');
    if (fetchError != null) throw fetchError!;
    return me;
  }

  @override
  Future<void> completeOnboarding(Map<String, Object> body) async {
    submitted.add(body);
    me = me.copyWith(onboardingCompletedAt: DateTime.utc(2026, 11, 12));
  }

  @override
  Future<String> walletLinkNonce(String address, int chainId) async {
    calls.add('nonce:$address:$chainId');
    return 'link me';
  }

  @override
  Future<void> linkWallet(
    String message,
    String signature,
    String walletType,
  ) async => calls.add('link:$signature:$walletType');

  @override
  Future<void> unlinkWallet(String id) async {
    calls.add('unlink:$id');
    me = me.copyWith(wallets: [...me.wallets.where((w) => w.id != id)]);
  }
}
