import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../shared/widgets/async_view.dart';
import '../../data/job_models.dart';
import '../../providers/jobs_providers.dart';
import '../job_application_screen.dart'
    show daysError, groupVnd, parseVnd, priceError;
import 'jobs_ui.dart';
import '../../../../core/config/app_prefs.dart';

/// The fields the client changed after [since], oldest edit first, by label
/// (budget fields share one).
List<String> changedSince(List<JobRevision> revisions, DateTime since) {
  final after = [
    for (final r in revisions)
      if (r.createdAt != null && r.createdAt!.isAfter(since)) r,
  ]..sort((a, b) => a.revision.compareTo(b.revision));
  return {
    for (final r in after)
      for (final f in r.changed.keys) jobFieldLabels[f] ?? f,
  }.toList();
}

/// Reconfirms a proposal the client's edit put on hold (D13): the changes,
/// then the price and days again.
class ReconfirmSheet extends ConsumerStatefulWidget {
  const ReconfirmSheet({super.key, required this.application});
  final MyProposal application;

  @override
  ConsumerState<ReconfirmSheet> createState() => _ReconfirmSheetState();
}

class _ReconfirmSheetState extends ConsumerState<ReconfirmSheet> {
  final _form = GlobalKey<FormState>();
  late final Proposal _p = widget.application.proposal;
  late final _price = TextEditingController(text: groupVnd(_p.priceVnd));
  late final _days = TextEditingController(text: '${_p.days}');
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _price.dispose();
    _days.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(jobsRepositoryProvider)
          .reconfirm(
            _p.id,
            _p.reconfirmRevision!,
            parseVnd(_price.text)!,
            int.parse(_days.text.trim()),
          );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final revisions = ref.watch(jobRevisionsProvider(_p.jobId));
    final since = _p.reconfirmedAt ?? _p.createdAt ?? DateTime(2000);
    return SafeArea(
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(
          20,
          0,
          20,
          16 + MediaQuery.viewInsetsOf(context).bottom,
        ),
        child: Form(
          key: _form,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                tr('Xác nhận lại đề xuất', 'Reconfirm proposal'),
                style: JobsStyle.text(16, weight: FontWeight.w700),
              ),
              const SizedBox(height: 4),
              Text(
                widget.application.jobTitle,
                style: JobsStyle.text(12.5, color: JobsStyle.muted),
              ),
              const SizedBox(height: 10),
              AsyncView(
                value: revisions,
                onRetry: () => ref.invalidate(jobRevisionsProvider(_p.jobId)),
                data: (r) {
                  final fields = changedSince(r, since);
                  return Text(
                    fields.isEmpty
                        ? tr(
                            'Client đã sửa job sau khi bạn gửi đề xuất.',
                            'The client edited the job after you sent your proposal.',
                          )
                        : '${tr('Client đã sửa', 'The client changed')}: ${fields.join(', ')}.',
                    style: JobsStyle.text(12.5),
                  );
                },
              ),
              const SizedBox(height: 12),
              JobFieldLabel(
                tr('Mức phí đề xuất (VND)', 'Proposed fee (VND)'),
                required: true,
              ),
              TextFormField(
                key: const Key('reconfirm-price'),
                controller: _price,
                keyboardType: TextInputType.number,
                inputFormatters: [
                  FilteringTextInputFormatter.allow(RegExp(r'[0-9.]')),
                ],
                decoration: JobsStyle.input(context),
                validator: (v) => priceError(v ?? ''),
              ),
              const SizedBox(height: 10),
              JobFieldLabel(
                tr('Số ngày hoàn thành', 'Days to finish'),
                required: true,
              ),
              TextFormField(
                key: const Key('reconfirm-days'),
                controller: _days,
                keyboardType: TextInputType.number,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                decoration: JobsStyle.input(context),
                validator: (v) => daysError(v ?? ''),
              ),
              if (_error != null) ...[
                const SizedBox(height: 8),
                Text(
                  _error!,
                  style: JobsStyle.text(12, color: Colors.red.shade700),
                ),
              ],
              const SizedBox(height: 14),
              FilledButton(
                onPressed: _busy ? null : _send,
                child: Text(tr('Gửi xác nhận', 'Send confirmation')),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
