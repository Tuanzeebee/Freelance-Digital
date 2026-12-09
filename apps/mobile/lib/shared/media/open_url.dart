import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/providers/core_providers.dart';
import '../../core/config/app_prefs.dart';

/// The only web pages the app opens (ADR-055): none of them leads to a
/// purchase.
enum LegalPage {
  privacy('/privacy'),
  terms('/terms'),
  deleteAccount('/delete-account');

  const LegalPage(this.path);
  final String path;
}

/// Returns false when the page could not be opened.
typedef OpenLegalPage = Future<bool> Function(LegalPage page);

final openUrlProvider = Provider<OpenLegalPage>((ref) {
  final origin = ref.watch(appConfigProvider).apiOrigin;
  return (page) async {
    if (origin.isEmpty) return false;
    return launchUrl(
      Uri.parse('$origin${page.path}'),
      mode: LaunchMode.externalApplication,
    );
  };
});

Future<void> openLegalPage(BuildContext context, LegalPage page) async {
  final messenger = ScaffoldMessenger.of(context);
  final open = ProviderScope.containerOf(
    context,
    listen: false,
  ).read(openUrlProvider);
  var opened = false;
  try {
    opened = await open(page);
  } on Object {
    // Reported below, like a page that did not open.
  }
  if (opened) return;
  messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        content: Text(
          tr(
            'Không mở được trang. Hãy xem trên website Prova.',
            'Could not open the page. Please view it on the Prova website.',
          ),
        ),
      ),
    );
}

/// A tappable page name inside a sentence.
InlineSpan legalLinkSpan(
  BuildContext context,
  String label,
  LegalPage page,
  TextStyle style,
) => WidgetSpan(
  alignment: PlaceholderAlignment.baseline,
  baseline: TextBaseline.alphabetic,
  child: Semantics(
    link: true,
    child: InkWell(
      onTap: () => openLegalPage(context, page),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Text(label, style: style),
      ),
    ),
  ),
);
