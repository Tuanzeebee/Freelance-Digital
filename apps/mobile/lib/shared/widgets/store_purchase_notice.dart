import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/config/app_config.dart';
import '../../core/config/theme/app_colors.dart';
import '../../core/providers/core_providers.dart';
import 'app_text.dart';
import '../../core/config/app_prefs.dart';

/// The only sentence about buying the Play build may show (ADR-055).
/// It must stay plain text: no link, no button around it.
String get storePurchaseNotice => tr(
  'Giao dịch mua được thực hiện trên website Prova.',
  'Purchases are made on the Prova website.',
);

/// Whether this is the Play build, for widgets outside `ConsumerWidget`.
bool storeBuildOf(BuildContext context) {
  try {
    return ProviderScope.containerOf(
      context,
      listen: false,
    ).read(appConfigProvider).storeBuild;
  } on StateError {
    return AppConfig.storeBuildDefine;
  }
}

class StorePurchaseNotice extends StatelessWidget {
  const StorePurchaseNotice({super.key, this.align});

  final TextAlign? align;

  @override
  Widget build(BuildContext context) => AppText.bodySM(
    storePurchaseNotice,
    color: AppColors.textSecondary,
    align: align,
  );
}
