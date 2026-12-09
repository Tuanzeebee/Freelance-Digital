import 'dart:async';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/async_view.dart';
import '../data/billing_repository.dart';
import '../providers/billing_providers.dart';
import '../../../core/config/app_prefs.dart';

/// A random v4 UUID: one per confirmed run, so a retry cannot pay twice.
String newIdempotencyKey([Random? random]) {
  final r = random ?? Random.secure();
  final b = [for (var i = 0; i < 16; i++) r.nextInt(256)];
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  final h = [for (final x in b) x.toRadixString(16).padLeft(2, '0')].join();
  return '${h.substring(0, 8)}-${h.substring(8, 12)}-${h.substring(12, 16)}-${h.substring(16, 20)}-${h.substring(20)}';
}

enum AiStep { idle, confirm, short, running, result, failed }

/// One AI run, from the price to the result. It outlives the sheet: the sheet
/// can close while the run goes on.
@visibleForTesting
class AiRun extends ChangeNotifier {
  AiRun(this._repo, this.action);

  final BillingRepository _repo;
  final String action;

  static const pollEvery = Duration(milliseconds: 1500);
  static const _maxPolls = 120;

  AiStep step = AiStep.idle;
  int cost = 0;
  int? balance;
  bool costChanged = false;
  bool sending = false;
  bool timedOut = false;
  Object? error;
  String output = '';

  String _input = '';
  String? _key;
  String? _keyFor;
  Timer? _timer;
  int _polls = 0;
  bool _gone = false;

  bool get running => step == AiStep.running;

  void _set(AiStep next) {
    step = next;
    if (!_gone) notifyListeners();
  }

  Future<void> open(String input, int firstCost) async {
    _input = input;
    cost = firstCost;
    balance = null;
    costChanged = false;
    error = null;
    timedOut = false;
    _set(AiStep.confirm);
    await loadQuote();
  }

  Future<void> loadQuote() async {
    error = null;
    if (!_gone) notifyListeners();
    try {
      final q = await _repo.quote(action, _input.runes.length);
      if (_gone || step != AiStep.confirm) return;
      cost = q.cost;
      balance = q.balance;
      _set(q.balance < q.cost ? AiStep.short : AiStep.confirm);
    } on Object catch (e) {
      if (_gone || step != AiStep.confirm) return;
      error = e;
      _set(AiStep.confirm);
    }
  }

  Future<void> confirm() async {
    if (sending) return;
    // The same run keeps its key, also after the sheet was closed: a request
    // whose answer got lost may already have held the Credits.
    final run = '$cost\n$_input';
    if (run != _keyFor) {
      _keyFor = run;
      _key = newIdempotencyKey();
    }
    sending = true;
    error = null;
    if (!_gone) notifyListeners();
    try {
      final g = await _repo.generate(action, _input, cost, _key!);
      sending = false;
      if (_gone) return;
      _keyFor = _key = null;
      cost = g.cost;
      _polls = 0;
      _set(AiStep.running);
      _schedule(g.id);
    } on ApiException catch (e) {
      sending = false;
      if (_gone) return;
      final price = e.details['cost'];
      final left = e.details['balance'];
      if (e.code == 'COST_CHANGED' && price is num) {
        cost = price.toInt();
        balance = left is num ? left.toInt() : null;
        costChanged = true;
        _set(AiStep.confirm);
      } else if (e.code == 'INSUFFICIENT_CREDITS' && price is num) {
        cost = price.toInt();
        balance = left is num ? left.toInt() : 0;
        _set(AiStep.short);
      } else {
        error = e;
        _set(AiStep.confirm);
      }
    } on Object catch (e) {
      sending = false;
      if (_gone) return;
      error = e;
      _set(AiStep.confirm);
    }
  }

  void _schedule(String id) => _timer = Timer(pollEvery, () => _poll(id));

  Future<void> _poll(String id) async {
    AiGeneration? g;
    try {
      g = await _repo.generation(id);
    } on Object {
      // A lost poll says nothing about the run: ask again.
    }
    if (_gone) return;
    if (g != null && g.status == 'succeeded' && g.output.isNotEmpty) {
      output = g.output;
      _set(AiStep.result);
    } else if (g != null && g.status != 'pending') {
      cost = g.cost;
      _set(AiStep.failed);
    } else if (++_polls >= _maxPolls) {
      timedOut = true;
      _set(AiStep.failed);
    } else {
      _schedule(id);
    }
  }

  /// The sheet closed: an unconfirmed run ends here, a started one goes on.
  void sheetClosed() {
    if (step == AiStep.confirm || step == AiStep.short) _set(AiStep.idle);
  }

  void reset() {
    output = '';
    _set(AiStep.idle);
  }

  @override
  void dispose() {
    _gone = true;
    _timer?.cancel();
    super.dispose();
  }
}

/// `Tối ưu bằng AI, N Credit` beside a text field. Nothing runs and nothing
/// is spent before the sheet is confirmed, and the field changes only on
/// `Dùng kết quả`.
class AiOptimizeButton extends ConsumerStatefulWidget {
  const AiOptimizeButton({
    super.key,
    required this.action,
    required this.controller,
    required this.onBusy,
    required this.onApplied,
  });

  final String action;
  final TextEditingController controller;

  /// True while a run is going: the field must stay as it was sent.
  final ValueChanged<bool> onBusy;
  final VoidCallback onApplied;

  @override
  ConsumerState<AiOptimizeButton> createState() => _AiOptimizeButtonState();
}

class _AiOptimizeButtonState extends ConsumerState<AiOptimizeButton> {
  late final _run = AiRun(ref.read(billingRepositoryProvider), widget.action)
    ..addListener(_changed);
  bool _busy = false;

  void _changed() {
    if (_run.step == AiStep.failed || _run.step == AiStep.result) {
      ref.invalidate(billingMeProvider);
    }
    if (_run.running != _busy) {
      _busy = _run.running;
      widget.onBusy(_busy);
    }
  }

  @override
  void dispose() {
    _run.dispose();
    super.dispose();
  }

  Future<void> _open(int? cost) async {
    final text = widget.controller.text;
    if (cost != null &&
        (_run.step == AiStep.idle || _run.step == AiStep.failed)) {
      unawaited(_run.open(text, cost));
    }
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _AiSheet(
        run: _run,
        chars: text.runes.length,
        onUse: (output) {
          widget.controller.text = output;
          widget.onApplied();
        },
      ),
    );
    if (mounted) _run.sheetClosed();
  }

  @override
  Widget build(BuildContext context) {
    final price = [
      ...?ref.watch(aiPricesProvider).value,
    ].where((p) => p.action == widget.action).firstOrNull;
    return ListenableBuilder(
      listenable: Listenable.merge([_run, widget.controller]),
      builder: (context, _) {
        final text = widget.controller.text;
        final chars = text.runes.length;
        final cost = price?.costFor(chars);
        final tooLong = price != null && chars > price.maxChars;
        final inFlight =
            _run.step == AiStep.running || _run.step == AiStep.result;
        final canStart = cost != null && text.trim().isNotEmpty && !tooLong;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            TextButton.icon(
              onPressed: inFlight || canStart ? () => _open(cost) : null,
              icon: const Icon(Icons.auto_awesome_outlined, size: 16),
              label: Text(switch (_run.step) {
                AiStep.running => tr('AI đang tối ưu…', 'AI is improving…'),
                AiStep.result => tr('Xem kết quả AI', 'View AI result'),
                _ when cost == null => tr('Tối ưu bằng AI', 'Improve with AI'),
                _ => tr(
                  'Tối ưu bằng AI, $cost Credit',
                  'Improve with AI, $cost Credit',
                ),
              }),
            ),
            if (tooLong)
              Text(
                tr(
                  'Dài hơn ${price.maxChars} ký tự, hãy rút gọn trước.',
                  'Longer than ${price.maxChars} characters, please shorten it first.',
                ),
                style: AppTypography.bodySM,
              ),
            if (_run.step == AiStep.failed)
              Text(
                _failure(_run),
                textAlign: TextAlign.end,
                style: AppTypography.bodySM.copyWith(color: AppColors.error),
              ),
          ],
        );
      },
    );
  }
}

String _failure(AiRun run) => run.timedOut
    ? tr(
        'AI chưa trả kết quả. Credit sẽ được hoàn nếu lần này không thành công.',
        'AI has not returned a result yet. Credit is refunded if this run fails.',
      )
    : tr(
        'Chưa tối ưu được. Đã hoàn ${run.cost} Credit.',
        'Could not improve it. ${run.cost} Credit refunded.',
      );

class _AiSheet extends ConsumerWidget {
  const _AiSheet({required this.run, required this.chars, required this.onUse});

  final AiRun run;
  final int chars;
  final ValueChanged<String> onUse;

  @override
  Widget build(BuildContext context, WidgetRef ref) => ListenableBuilder(
    listenable: run,
    builder: (context, _) => SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.xl,
        0,
        AppSpacing.xl,
        AppSpacing.xl,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: switch (run.step) {
          AiStep.confirm => _confirm(context),
          AiStep.short => _short(context, ref),
          AiStep.running => _running(context),
          AiStep.result => _result(context),
          AiStep.failed => [
            Text(
              tr('Chưa có kết quả', 'No result yet'),
              style: AppTypography.headingLG,
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(_failure(run), style: AppTypography.bodyMD),
            const SizedBox(height: AppSpacing.lg),
            _close(context),
          ],
          AiStep.idle => const [SizedBox.shrink()],
        },
      ),
    ),
  );

  Widget _close(BuildContext context) => OutlinedButton(
    onPressed: () => Navigator.pop(context),
    child: Text(tr('Đóng', 'Close')),
  );

  Widget _row(String label, String value) => Padding(
    padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(child: Text(label, style: AppTypography.bodyMD)),
        const SizedBox(width: AppSpacing.md),
        Flexible(
          child: Text(
            value,
            textAlign: TextAlign.end,
            style: AppTypography.labelLG,
          ),
        ),
      ],
    ),
  );

  List<Widget> _confirm(BuildContext context) {
    final balance = run.balance;
    return [
      Text(
        tr('Tối ưu bằng AI?', 'Improve with AI?'),
        style: AppTypography.headingLG,
      ),
      const SizedBox(height: AppSpacing.sm),
      if (run.costChanged)
        Padding(
          padding: const EdgeInsets.only(bottom: AppSpacing.sm),
          child: Text(
            tr(
              'Số Credit cần dùng đã thay đổi. Hãy xem lại trước khi tiếp tục.',
              'The Credit cost changed. Please review it before continuing.',
            ),
            style: AppTypography.labelMD.copyWith(color: AppColors.warning),
          ),
        ),
      _row(
        tr('Độ dài nội dung', 'Content length'),
        tr('$chars ký tự', '$chars characters'),
      ),
      _row(tr('Chi phí', 'Cost'), '${run.cost} Credit'),
      _row(
        tr('Số dư hiện tại', 'Current balance'),
        balance == null ? '…' : '$balance Credit',
      ),
      _row(
        tr('Số dư sau khi dùng', 'Balance after'),
        balance == null ? '…' : '${balance - run.cost} Credit',
      ),
      const SizedBox(height: AppSpacing.sm),
      Text(
        tr(
          'Chỉ trừ Credit khi AI trả kết quả. Nội dung được gửi tới OpenAI để viết lại, không kèm tên hay thông tin liên hệ của bạn.',
          'Credit is only deducted when AI returns a result. The content is sent to OpenAI to rewrite, without your name or contact details.',
        ),
        style: AppTypography.bodySM,
      ),
      if (run.error case final error?) ...[
        const SizedBox(height: AppSpacing.sm),
        Text(
          errorText(error),
          style: AppTypography.bodySM.copyWith(color: AppColors.error),
        ),
        if (balance == null)
          TextButton(
            onPressed: run.loadQuote,
            child: Text(tr('Thử lại', 'Try again')),
          ),
      ],
      const SizedBox(height: AppSpacing.lg),
      FilledButton(
        onPressed: balance == null || run.sending ? null : run.confirm,
        child: Text(tr('Dùng ${run.cost} Credit', 'Use ${run.cost} Credit')),
      ),
      TextButton(
        onPressed: () => Navigator.pop(context),
        child: Text(tr('Huỷ', 'Cancel')),
      ),
    ];
  }

  List<Widget> _short(BuildContext context, WidgetRef ref) {
    final renews = ref.watch(billingMeProvider).value?.wallet.periodEnd;
    return [
      Text(
        tr('Không đủ AI Credit', 'Not enough AI Credit'),
        style: AppTypography.headingLG,
      ),
      const SizedBox(height: AppSpacing.sm),
      Text(
        '${tr('Lần này cần ${run.cost} Credit, bạn còn ${run.balance ?? 0}.', 'This run needs ${run.cost} Credit, you have ${run.balance ?? 0}.')}${renews == null ? '' : tr(' Credit được cấp lại ngày ${formatDate(renews)}.', ' Credit renews on ${formatDate(renews)}.')}',
        style: AppTypography.bodyMD,
      ),
      const SizedBox(height: AppSpacing.lg),
      _close(context),
    ];
  }

  List<Widget> _running(BuildContext context) => [
    Text(
      tr('AI đang viết lại', 'AI is rewriting'),
      style: AppTypography.headingLG,
    ),
    const SizedBox(height: AppSpacing.md),
    const LinearProgressIndicator(),
    const SizedBox(height: AppSpacing.md),
    Text(
      tr(
        'Bạn có thể đóng bảng này. Ô nội dung được khoá đến khi có kết quả.',
        'You can close this sheet. The text field stays locked until the result arrives.',
      ),
      style: AppTypography.bodyMD,
    ),
    const SizedBox(height: AppSpacing.lg),
    _close(context),
  ];

  List<Widget> _result(BuildContext context) => [
    Text(tr('Bản AI đề xuất', 'AI suggestion'), style: AppTypography.headingLG),
    const SizedBox(height: AppSpacing.sm),
    DecoratedBox(
      decoration: BoxDecoration(
        color: AppColors.surfaceSecondary,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.md),
        child: SelectableText(run.output, style: AppTypography.bodyMD),
      ),
    ),
    const SizedBox(height: AppSpacing.lg),
    FilledButton(
      onPressed: () {
        onUse(run.output);
        run.reset();
        Navigator.pop(context);
      },
      child: Text(tr('Dùng kết quả', 'Use result')),
    ),
    TextButton(
      onPressed: () {
        run.reset();
        Navigator.pop(context);
      },
      child: Text(tr('Giữ bản cũ', 'Keep original')),
    ),
  ];
}
