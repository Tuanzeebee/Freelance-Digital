import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../features/auth/data/auth_controller.dart';
import '../config/app_config.dart';
import '../network/api_client.dart';

part 'core_providers.g.dart';

@Riverpod(keepAlive: true)
AppConfig appConfig(Ref ref) => AppConfig.fromEnvironment();

/// The app-wide session. P1 replaces the global singleton with a Notifier.
@Riverpod(keepAlive: true)
AuthController authController(Ref ref) => mobileAuth;

@Riverpod(keepAlive: true)
ApiClient apiClient(Ref ref) => ApiClient(
  origin: ref.watch(appConfigProvider).apiOrigin,
  tokens: ref.watch(authControllerProvider),
);
