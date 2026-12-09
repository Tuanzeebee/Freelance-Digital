import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../shared/media/open_file.dart';
import '../../../../shared/widgets/async_view.dart';
import '../../data/job_models.dart';
import '../../providers/jobs_providers.dart';
import 'jobs_ui.dart';
import '../../../../core/config/app_prefs.dart';

String fileSize(int bytes) => bytes >= 1 << 20
    ? '${(bytes / (1 << 20)).toStringAsFixed(1)} MB'
    : '${(bytes / 1024).ceil()} KB';

Map<String, String> get _scanLabels => {
  'pending': tr('Đang quét', 'Scanning'),
  'clean': tr('Đã quét', 'Scanned'),
  'rejected': tr('Bị từ chối', 'Rejected'),
};

/// A job's brief files. A clean one downloads (logged for NDA jobs) and
/// opens with the phone's default app.
class JobAttachments extends ConsumerStatefulWidget {
  const JobAttachments({
    super.key,
    required this.jobId,
    required this.attachments,
    this.onDelete,
  });
  final String jobId;
  final List<Attachment> attachments;

  /// The owner's editor removes files; readers only open them.
  final ValueChanged<Attachment>? onDelete;

  @override
  ConsumerState<JobAttachments> createState() => _JobAttachmentsState();
}

class _JobAttachmentsState extends ConsumerState<JobAttachments> {
  String? _opening;

  Future<void> _open(Attachment a) async {
    setState(() => _opening = a.id);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final bytes = await ref
          .read(jobsRepositoryProvider)
          .attachmentBytes(widget.jobId, a.id);
      final opened = await ref.read(openBytesProvider)(a.filename, bytes);
      if (!opened) {
        messenger.showSnackBar(
          SnackBar(
            content: Text(
              tr(
                'Không có ứng dụng mở được tệp này.',
                'No app can open this file.',
              ),
            ),
          ),
        );
      }
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(e))));
    } finally {
      if (mounted) setState(() => _opening = null);
    }
  }

  @override
  Widget build(BuildContext context) => Column(
    children: [
      for (final a in widget.attachments.where((a) => a.purpose == 'brief'))
        ListTile(
          key: Key('attachment-${a.id}'),
          contentPadding: EdgeInsets.zero,
          dense: true,
          leading: Icon(
            a.mimeType.startsWith('image/')
                ? Icons.image_outlined
                : Icons.description_outlined,
            color: JobsStyle.blue,
          ),
          title: Text(
            a.filename,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: JobsStyle.text(12.5),
          ),
          subtitle: Text(
            [
              if (a.sizeBytes > 0) fileSize(a.sizeBytes),
              _scanLabels[a.scanStatus] ?? a.scanStatus,
            ].join(' · '),
            style: JobsStyle.text(11, color: JobsStyle.muted),
          ),
          trailing: widget.onDelete != null
              ? IconButton(
                  tooltip: tr('Xóa tệp', 'Remove file'),
                  icon: const Icon(Icons.delete_outline_rounded),
                  onPressed: () => widget.onDelete!(a),
                )
              : _opening == a.id
              ? const SizedBox.square(
                  dimension: 20,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : a.scanStatus == 'clean'
              ? const Icon(Icons.open_in_new_rounded, size: 18)
              : null,
          onTap: a.scanStatus == 'clean' && widget.onDelete == null
              ? () => _open(a)
              : null,
        ),
    ],
  );
}
