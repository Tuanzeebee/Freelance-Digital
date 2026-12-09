import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/config/app_prefs.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/router/route_names.dart';
import '../../../../shared/widgets/prova_logo.dart';
import '../../../../core/utils/formatters.dart';
import '../../data/job_models.dart';
import '../../../../core/config/theme/app_colors.dart';

class JobsStyle {
  static Color get ink =>
      AppPrefs.dark ? const Color(0xFFF1F5F9) : const Color(0xFF0C1047);
  static Color get muted =>
      AppPrefs.dark ? const Color(0xFF94A3B8) : const Color(0xFF53658C);
  static const blue = Color(0xFF005BFF);
  static Color get line =>
      AppPrefs.dark ? const Color(0xFF1E293B) : const Color(0xFFDFE6F2);
  static Color get tint =>
      AppPrefs.dark ? const Color(0xFF10204A) : const Color(0xFFE7F2FF);
  static double scale(BuildContext context) =>
      MediaQuery.sizeOf(context).width.clamp(320, 480) / 384;
  static TextStyle text(
    double size, {
    Color? color,
    FontWeight weight = FontWeight.w400,
  }) => AppTypography.sized(
    size,
  ).copyWith(color: color ?? ink, fontWeight: weight, height: 1.35);
  static InputDecoration input(
    BuildContext context, {
    String? hint,
    Widget? prefix,
    Widget? suffix,
  }) => InputDecoration(
    isDense: true,
    filled: true,
    fillColor: AppColors.surface.withValues(alpha: 0.7),
    hintText: hint,
    hintStyle: text(12.5, color: muted.withValues(alpha: 0.7)),
    contentPadding: EdgeInsets.symmetric(
      horizontal: 12 * scale(context),
      vertical: 10 * scale(context),
    ),
    prefixIcon: prefix,
    suffixIcon: suffix,
    prefixIconConstraints: const BoxConstraints(minWidth: 34, minHeight: 32),
    suffixIconConstraints: const BoxConstraints(minWidth: 34, minHeight: 32),
    border: OutlineInputBorder(
      borderRadius: BorderRadius.circular(10),
      borderSide: BorderSide(color: line),
    ),
    enabledBorder: OutlineInputBorder(
      borderRadius: BorderRadius.circular(10),
      borderSide: BorderSide(color: line),
    ),
    focusedBorder: OutlineInputBorder(
      borderRadius: BorderRadius.circular(10),
      borderSide: const BorderSide(color: blue),
    ),
  );
}

class JobsPage extends StatelessWidget {
  const JobsPage({
    super.key,
    required this.title,
    required this.subtitle,
    required this.children,
    this.action,
    this.headingArt,
    this.appBar,
    this.showBack = true,
    this.backFallback = RouteNames.home,
    this.menu,
  });
  final String title;
  final String subtitle;
  final List<Widget> children;
  final Widget? action;

  /// Sits at the end of the top bar, opposite the back button.
  final Widget? menu;
  final Widget? headingArt;
  final bool showBack;

  /// Where Back goes when there is nothing to pop (opened by a link).
  final String backFallback;
  final PreferredSizeWidget? appBar;

  @override
  Widget build(BuildContext context) {
    final s = JobsStyle.scale(context);
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: AppColors.statusBarStyle.copyWith(
        statusBarColor: Colors.transparent,
        systemNavigationBarColor: AppColors.surface,
      ),
      child: Scaffold(
        appBar: appBar,
        backgroundColor: AppColors.backgroundLight,
        body: Container(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [
                AppColors.backgroundLight,
                AppColors.tone(
                  const Color(0xFFF5F9FF),
                  const Color(0xFF07113A),
                ),
                AppColors.backgroundLight,
              ],
            ),
          ),
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: SingleChildScrollView(
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              padding: EdgeInsets.only(
                top: appBar == null
                    ? math.max(48 * s, MediaQuery.paddingOf(context).top)
                    : 0,
                bottom: action == null
                    ? MediaQuery.paddingOf(context).bottom + 18 * s
                    : 16 * s,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (appBar == null)
                    SizedBox(
                      height: 48 * s,
                      child: Stack(
                        clipBehavior: Clip.none,
                        alignment: Alignment.center,
                        children: [
                          if (headingArt != null)
                            Positioned(
                              right: 0,
                              top: 6 * s,
                              child: headingArt!,
                            ),
                          if (showBack)
                            Positioned(
                              left: 10 * s,
                              child: IconButton(
                                tooltip: tr('Quay lại', 'Back'),
                                icon: Icon(
                                  Icons.arrow_back_rounded,
                                  size: 20 * s,
                                  color: JobsStyle.ink,
                                ),
                                onPressed: () {
                                  if (context.canPop()) {
                                    context.pop();
                                  } else {
                                    context.go(backFallback);
                                  }
                                },
                              ),
                            ),
                          ProvaWordmark(
                            markSize: 32 * s,
                            textStyle: JobsStyle.text(24),
                            proColor: JobsStyle.ink,
                            vaColor: JobsStyle.blue,
                          ),
                          if (menu case final menu?)
                            Positioned(right: 10 * s, child: menu),
                        ],
                      ),
                    ),
                  Stack(
                    children: [
                      Padding(
                        padding: EdgeInsets.fromLTRB(
                          24 * s,
                          7 * s,
                          headingArt == null ? 20 * s : 108 * s,
                          12 * s,
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              title,
                              style: JobsStyle.text(
                                22,
                                weight: FontWeight.w800,
                              ),
                            ),
                            SizedBox(height: 3 * s),
                            Text(
                              subtitle,
                              style: JobsStyle.text(
                                headingArt == null ? 13.5 : 12.5,
                                color: JobsStyle.muted,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  ...children,
                ],
              ),
            ),
          ),
        ),
        bottomNavigationBar: action == null
            ? null
            : SafeArea(
                top: false,
                child: Padding(
                  padding: EdgeInsets.fromLTRB(18 * s, 0, 18 * s, 12 * s),
                  child: Align(
                    heightFactor: 1,
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 444),
                      child: action,
                    ),
                  ),
                ),
              ),
      ),
    );
  }
}

class ReferenceArtwork extends StatelessWidget {
  const ReferenceArtwork({
    super.key,
    required this.region,
    required this.width,
    required this.height,
  });
  final Rect region;
  final double width;
  final double height;
  @override
  Widget build(BuildContext context) => SizedBox(
    width: width,
    height: height,
    child: ClipRect(
      child: Stack(
        children: [
          Positioned(
            left: -region.left * width / region.width,
            top: -region.top * height / region.height,
            width: 1698 * width / region.width,
            height: 926 * height / region.height,
            child: Image.asset(
              'assets/images/jobs_reference.png',
              fit: BoxFit.fill,
              excludeFromSemantics: true,
            ),
          ),
        ],
      ),
    ),
  );
}

class JobPanel extends StatelessWidget {
  const JobPanel({
    super.key,
    required this.child,
    this.highlighted = false,
    this.color,
    this.padding = 12,
  });
  final Widget child;
  final bool highlighted;
  final Color? color;
  final double padding;
  @override
  Widget build(BuildContext context) {
    final s = JobsStyle.scale(context);
    return Container(
      padding: EdgeInsets.all(padding * s),
      decoration: BoxDecoration(
        color: color ?? AppColors.surface.withValues(alpha: 0.88),
        borderRadius: BorderRadius.circular(15 * s),
        border: Border.all(
          color: highlighted
              ? JobsStyle.blue
              : AppColors.tone(
                  const Color(0xFFEDF2FA),
                  const Color(0xFF1E293B),
                ),
          width: highlighted ? 1.3 : 1,
        ),
        boxShadow: [
          BoxShadow(
            color: JobsStyle.blue.withValues(alpha: 0.025),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: child,
    );
  }
}

class JobAction extends StatelessWidget {
  const JobAction({
    super.key,
    required this.label,
    required this.onPressed,
    this.outlined = false,
    this.compact = false,
    this.icon,
  });
  final String label;

  /// Null disables the button (a request in flight, a closed job).
  final VoidCallback? onPressed;
  final bool outlined;
  final bool compact;
  final IconData? icon;
  @override
  Widget build(BuildContext context) {
    final s = JobsStyle.scale(context);
    final style = TextButton.styleFrom(
      minimumSize: Size(0, compact ? 30 * s : math.max(44, 40 * s)),
      padding: EdgeInsets.symmetric(
        horizontal: (compact ? 5 : 10) * s,
        vertical: (compact ? 4 : 8) * s,
      ),
      backgroundColor: outlined ? AppColors.surface : JobsStyle.blue,
      foregroundColor: outlined ? JobsStyle.blue : Colors.white,
      disabledBackgroundColor: outlined
          ? AppColors.surface
          : JobsStyle.blue.withValues(alpha: 0.45),
      disabledForegroundColor: outlined
          ? JobsStyle.muted
          : Colors.white.withValues(alpha: 0.9),
      side: outlined ? const BorderSide(color: JobsStyle.blue) : null,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12 * s),
      ),
      textStyle: JobsStyle.text(compact ? 11.5 : 13.5, weight: FontWeight.w600),
    );
    return TextButton(
      onPressed: onPressed,
      style: style,
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        mainAxisSize: MainAxisSize.max,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 19 * s),
            SizedBox(width: 8 * s),
          ],
          Flexible(child: Text(label)),
        ],
      ),
    );
  }
}

class JobTags extends StatelessWidget {
  const JobTags({
    super.key,
    required this.labels,
    this.onRemove,
    this.dense = false,
  });
  final List<String> labels;
  final ValueChanged<String>? onRemove;
  final bool dense;
  @override
  Widget build(BuildContext context) {
    final s = JobsStyle.scale(context);
    return Wrap(
      spacing: (dense ? 4 : 6) * s,
      runSpacing: (dense ? 4 : 6) * s,
      children: labels
          .map(
            (label) => Container(
              decoration: BoxDecoration(
                color: JobsStyle.tint,
                borderRadius: BorderRadius.circular(30),
              ),
              padding: EdgeInsets.symmetric(
                horizontal:
                    (dense
                        ? 8
                        : onRemove == null
                        ? 12
                        : 10) *
                    s,
                vertical: (dense ? 3 : 5) * s,
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Flexible(
                    child: Text(
                      label,
                      style: JobsStyle.text(
                        dense ? 10.5 : 11.5,
                        color: AppColors.tone(
                          JobsStyle.blue,
                          AppColors.brandCobaltVibrant,
                        ),
                      ),
                    ),
                  ),
                  if (onRemove != null) ...[
                    SizedBox(width: 5 * s),
                    InkWell(
                      onTap: () => onRemove!(label),
                      borderRadius: BorderRadius.circular(20),
                      child: Tooltip(
                        message: tr('Xóa $label', 'Remove $label'),
                        child: Icon(
                          Icons.close_rounded,
                          color: JobsStyle.blue,
                          size: 12 * s,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          )
          .toList(),
    );
  }
}

class JobSummary extends StatelessWidget {
  const JobSummary({
    super.key,
    required this.job,
    this.company = true,
    this.trailing,
  });
  final Job job;
  final bool company;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) {
    final s = JobsStyle.scale(context);
    final (icon, color) = jobVisual(job.category);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 48 * s,
              height: 48 * s,
              decoration: BoxDecoration(
                color: color.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(15 * s),
              ),
              alignment: Alignment.center,
              child: job.category == JobCategory.blockchain
                  ? ProvaLogoMark(size: 30 * s)
                  : Icon(icon, size: 30 * s, color: color),
            ),
            SizedBox(width: 13 * s),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    job.title,
                    style: JobsStyle.text(13.5, weight: FontWeight.w700),
                  ),
                  if (company) ...[
                    SizedBox(height: 4 * s),
                    Text(jobKind(job), style: JobsStyle.text(12.5)),
                  ],
                ],
              ),
            ),
            if (trailing != null) ...[SizedBox(width: 5 * s), trailing!],
          ],
        ),
        SizedBox(height: 11 * s),
        Wrap(
          spacing: 19 * s,
          runSpacing: 6 * s,
          children: [
            _metadata(context, Icons.token_outlined, jobBudget(job)),
            _metadata(context, Icons.calendar_month_outlined, jobDuration(job)),
          ],
        ),
      ],
    );
  }

  Widget _metadata(BuildContext context, IconData icon, String label) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Icon(icon, color: JobsStyle.muted, size: 14 * JobsStyle.scale(context)),
      const SizedBox(width: 5),
      Flexible(
        child: Text(label, style: JobsStyle.text(11.5, color: JobsStyle.muted)),
      ),
    ],
  );
}

class JobFieldLabel extends StatelessWidget {
  const JobFieldLabel(
    this.label, {
    super.key,
    this.required = false,
    this.counter,
  });
  final String label;
  final bool required;
  final String? counter;
  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.only(bottom: 6 * JobsStyle.scale(context)),
    child: Row(
      children: [
        Expanded(
          child: Text.rich(
            TextSpan(
              text: label,
              children: [
                if (required)
                  const TextSpan(
                    text: ' *',
                    style: TextStyle(color: Color(0xFFEF4444)),
                  ),
              ],
            ),
            style: JobsStyle.text(12.5, weight: FontWeight.w600),
          ),
        ),
        if (counter != null)
          Text(counter!, style: JobsStyle.text(11, color: JobsStyle.muted)),
      ],
    ),
  );
}

/// Icon and tint per backend category (X7).
(IconData, Color) jobVisual(JobCategory? category) => switch (category) {
  JobCategory.design => (Icons.palette_rounded, const Color(0xFFFF850A)),
  JobCategory.programming => (Icons.code_rounded, const Color(0xFF08A957)),
  JobCategory.blockchain => (
    Icons.view_in_ar_outlined,
    const Color(0xFF0065FF),
  ),
  JobCategory.writing => (Icons.edit_note_rounded, const Color(0xFF742EFF)),
  JobCategory.marketing => (Icons.campaign_rounded, const Color(0xFFE5486B)),
  JobCategory.music => (Icons.music_note_rounded, const Color(0xFF0E9BB5)),
  null => (Icons.work_outline_rounded, JobsStyle.muted),
};

/// Category and visibility in place of a client name (job-service has no
/// client projection for readers).
String jobKind(Job job) => [
  job.category?.label ?? tr('Chưa chọn danh mục', 'No category'),
  if (job.visibility != JobVisibility.public) job.visibility.label,
].join(' · ');

String _millions(int vnd) => '${vnd ~/ 1000000}';

/// `50–120 triệu ₫` when whole millions, otherwise exact VND.
String jobBudget(Job job) {
  final lo = job.budgetMinVnd, hi = job.budgetMaxVnd;
  if (lo == 0 && hi == 0) return tr('Chưa có ngân sách', 'No budget');
  final fixed = job.budgetType == 'fixed' || lo == hi;
  final whole = lo % 1000000 == 0 && hi % 1000000 == 0;
  if (whole) {
    return fixed
        ? tr('${_millions(lo)} triệu ₫', '${_millions(lo)} million ₫')
        : tr(
            '${_millions(lo)}–${_millions(hi)} triệu ₫',
            '${_millions(lo)}–${_millions(hi)} million ₫',
          );
  }
  return fixed ? formatVnd(lo) : '${formatVnd(lo)} – ${formatVnd(hi)}';
}

String jobDuration(Job job) => job.durationDays > 0
    ? tr('${job.durationDays} ngày', '${job.durationDays} days')
    : tr('Chưa có thời gian', 'No duration');

/// What a reader may see: the public summary of an unsigned NDA job.
String jobBlurb(JobView view) =>
    view.summaryOnly || view.job.description.isEmpty
    ? view.job.summary
    : view.job.description;
