import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/features/jobs/data/job_models.dart';
import 'package:freelance_digital_mobile/features/jobs/data/preview_jobs_repository.dart';
import 'package:freelance_digital_mobile/features/jobs/providers/jobs_providers.dart';
import 'package:freelance_digital_mobile/features/profile/providers/profile_providers.dart';
import 'package:freelance_digital_mobile/shared/media/open_file.dart';

import 'profile_fakes.dart';

/// The demo repository with [calls] recorded and [pages] served for open
/// jobs (by cursor; null = first page) when set.
class RecordingJobs extends PreviewJobsRepository {
  final calls = <String>[];
  Map<String?, JobPage>? pages;
  final views = <String, JobView>{};

  @override
  Future<JobPage> openJobs({
    JobCategory? category,
    String? q,
    List<String>? skills,
    String? cursor,
  }) async {
    calls.add(
      'open category=${category?.name} q=${q ?? ''} skills=${skills?.join(',') ?? ''} cursor=$cursor',
    );
    return pages?[cursor] ??
        super.openJobs(category: category, q: q, skills: skills);
  }

  @override
  Future<JobView> job(String id) async {
    calls.add('job $id');
    return views[id] ?? super.job(id);
  }

  @override
  Future<void> acceptNda(String id, String ndaHash) async {
    calls.add('accept $id $ndaHash');
    if (views[id] case final v?) {
      views[id] = v.copyWith(access: 'full');
    }
    await super.acceptNda(id, ndaHash);
  }

  final _applied = <String>{};

  @override
  Future<NdaTerms> nda(String id) async => (
    version: 1,
    text: 'Bên nhận không tiết lộ thông tin của job $id.',
    penaltyVnd: 50000000,
    ndaHash: 'hash-$id',
    accepted: false,
  );

  @override
  Future<Proposal> apply(
    String jobId,
    int priceVnd,
    int days,
    String letter,
  ) async {
    calls.add('apply $jobId $priceVnd $days');
    if (!_applied.add(jobId)) {
      throw ApiException.fromResponse(409, {
        'error': {'code': 'ALREADY_APPLIED'},
      });
    }
    return Proposal(
      id: 'p-$jobId',
      jobId: jobId,
      freelancerId: 'me',
      priceVnd: priceVnd,
      days: days,
    );
  }

  @override
  Future<Uint8List> attachmentBytes(String jobId, String attachmentId) async {
    calls.add('download $jobId $attachmentId');
    return Uint8List.fromList([1, 2]);
  }
}

JobView viewOf(Job job, {String access = 'full', int applicants = 0}) =>
    JobView(job: job, access: access, applicantsCount: applicants);

/// Pumps the app router at [location] with [jobs] and a profile fake.
Future<GoRouter> openJobsApp(
  WidgetTester tester,
  String location, {
  required RecordingJobs jobs,
  FakeProfileRepository? profiles,
  OpenBytes? open,
  List<Override> overrides = const [],
}) async {
  tester.view.physicalSize = const Size(393, 852);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final router = createAppRouter(initialLocation: location);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        jobsRepositoryProvider.overrideWithValue(jobs),
        profileRepositoryProvider.overrideWithValue(
          profiles ?? FakeProfileRepository(),
        ),
        openBytesProvider.overrideWithValue(open ?? (_, _) async => true),
        ...overrides,
      ],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return router;
}

Future<void> tapOn(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}
