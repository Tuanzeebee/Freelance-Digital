import 'package:flutter/foundation.dart';

import 'job_preview.dart';

enum JobApplicationStatus {
  review('Đang xem xét'),
  interview('Phỏng vấn'),
  offer('Đề nghị'),
  rejected('Đã từ chối');

  const JobApplicationStatus(this.label);
  final String label;

  bool get canWithdraw => this == review || this == interview;
}

class PreviewJobApplication {
  const PreviewJobApplication(this.job, this.status, this.appliedAt);

  final JobPreview job;
  final JobApplicationStatus status;
  final DateTime appliedAt;
}

/// Freelancer applications for the lifetime of the mobile preview router.
class JobApplicationsPreview extends ChangeNotifier {
  JobApplicationsPreview() {
    final now = DateTime.now();
    _entries.addAll([
      PreviewJobApplication(
        JobPreview.samples[0],
        JobApplicationStatus.review,
        now.subtract(const Duration(days: 2)),
      ),
      PreviewJobApplication(
        JobPreview.samples[1],
        JobApplicationStatus.interview,
        now.subtract(const Duration(days: 4)),
      ),
      PreviewJobApplication(
        JobPreview.samples[3],
        JobApplicationStatus.rejected,
        now.subtract(const Duration(days: 7)),
      ),
    ]);
  }

  final _entries = <PreviewJobApplication>[];

  List<PreviewJobApplication> get entries => List.unmodifiable(_entries);

  bool submit(JobPreview job) {
    if (_entries.any((entry) => entry.job == job)) return false;
    _entries.insert(
      0,
      PreviewJobApplication(job, JobApplicationStatus.review, DateTime.now()),
    );
    notifyListeners();
    return true;
  }

  void withdraw(PreviewJobApplication application) {
    if (application.status.canWithdraw && _entries.remove(application)) {
      notifyListeners();
    }
  }
}
