import 'dart:convert';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/features/jobs/data/job_models.dart';
import 'package:freelance_digital_mobile/features/jobs/data/jobs_repository.dart';
import 'package:freelance_digital_mobile/features/jobs/data/preview_jobs_repository.dart';

import 'support/api_fakes.dart';
import 'support/job_fakes.dart';

void main() {
  test('job_view_parses_summary_access', () async {
    final (api, _) = client(
      (_) => json(
        200,
        ok({
          'job': jobJson(
            id: 'j1',
            visibility: 'nda',
            summary: 'Tóm tắt',
            description: '',
          ),
          'attachments': [],
          'applicants_count': 3,
          'access': 'summary',
        }),
      ),
      FakeTokens('t'),
    );
    final v = await ApiJobsRepository(api).job('j1');
    expect(v.summaryOnly, isTrue);
    expect(v.job.isNda, isTrue);
    expect(v.job.summary, 'Tóm tắt');
    expect(v.applicantsCount, 3);
    expect(v.job.category, JobCategory.design);
    expect(v.job.budgetMinVnd, 1000000);
  });

  test('open_jobs_query_and_cursor', () async {
    final (api, adapter) = client(
      (_) => json(
        200,
        ok({
          'items': [
            {'job': jobJson(id: 'a'), 'attachments': [], 'access': 'full'},
          ],
          'next_cursor': 'c2',
        }),
      ),
      FakeTokens('t'),
    );
    final page = await ApiJobsRepository(api).openJobs(
      category: JobCategory.programming,
      q: ' flutter ',
      skills: ['dart', 'go'],
      cursor: 'c1',
    );
    expect(page.items.single.job.id, 'a');
    expect(page.nextCursor, 'c2');
    expect(adapter.requests.single.queryParameters, {
      'category': 'programming',
      'q': 'flutter',
      'skills': 'dart,go',
      'cursor': 'c1',
    });
  });

  test('my_proposal_state_maps_x9', () async {
    final (api, _) = client(
      (r) => r.path == '/me/contracts'
          ? json(
              200,
              ok({
                'items': [
                  {
                    'contract': {'proposal_id': 'p-signed', 'status': 'signed'},
                  },
                  {
                    'contract': {
                      'proposal_id': 'p-sent',
                      'status': 'cancelled',
                    },
                  },
                  {
                    'contract': {'proposal_id': 'p-offered', 'status': 'sent'},
                  },
                ],
              }),
            )
          : json(
              200,
              ok({
                'items': [
                  myProposalJson('p-sent'),
                  myProposalJson('p-reconfirm', reconfirm: 2),
                  myProposalJson('p-rejected', rejected: true),
                  myProposalJson('p-withdrawn', status: 'withdrawn'),
                  myProposalJson('p-signed', jobStatus: 'closed'),
                  myProposalJson('p-offered'),
                  myProposalJson(
                    'p-ended',
                    status: 'withdrawn',
                    terminated: true,
                  ),
                ],
              }),
            ),
      FakeTokens('t'),
    );
    final states = [
      for (final m in await ApiJobsRepository(api).myProposals()) m.state,
    ];
    expect(states, [
      ProposalState.sent,
      ProposalState.reconfirm,
      ProposalState.rejected,
      ProposalState.withdrawn,
      ProposalState.contract,
      ProposalState.contract,
      ProposalState.contract,
    ]);
  });

  test('proposals_load_when_contracts_fail', () async {
    final (api, _) = client(
      (r) => r.path == '/me/contracts'
          ? json(500, failure('INTERNAL'))
          : json(
              200,
              ok({
                'items': [myProposalJson('p1')],
              }),
            ),
      FakeTokens('t'),
    );
    final mine = await ApiJobsRepository(api).myProposals();
    expect(mine.single.state, ProposalState.sent);
  });

  test('job_keeps_its_nda_terms', () {
    final j = Job.fromApi({
      ...jobJson(visibility: 'nda'),
      'nda_mode': 'file',
      'nda_file_id': 'f-1',
      'nda_articles': [
        {'title': 'Điều 1', 'body': 'Riêng', 'locked': false},
      ],
    });
    expect(j.ndaMode, 'file');
    expect(j.ndaFileId, 'f-1');
    expect(j.ndaArticles.single.body, 'Riêng');
  });

  test('apply_posts_terms', () async {
    final (api, adapter) = client(
      (_) => json(201, ok(proposalJson('p1'))),
      FakeTokens('t'),
    );
    final p = await ApiJobsRepository(
      api,
    ).apply('j1', 5000000, 14, 'Thư giới thiệu');
    expect(p.id, 'p1');
    expect(adapter.requests.single.path, '/jobs/j1/proposals');
    expect(adapter.requests.single.data, {
      'price_vnd': 5000000,
      'days': 14,
      'cover_letter': 'Thư giới thiệu',
    });
  });

  test('create_contract_posts_proposal', () async {
    final (api, adapter) = client(
      (_) => json(
        201,
        ok({
          'contract': {'id': 'c1'},
        }),
      ),
      FakeTokens('t'),
    );
    expect(await ApiJobsRepository(api).createContract('j1', 'p1'), 'c1');
    expect(adapter.requests.single.path, '/jobs/j1/contracts');
    expect(adapter.requests.single.data, {'proposal_id': 'p1'});
  });

  test('delete_job_reads_no_content', () async {
    final (api, adapter) = client(
      (_) => ResponseBody.fromString('', 204),
      FakeTokens('t'),
    );
    await ApiJobsRepository(api).delete('j1');
    expect(adapter.requests.single.method, 'DELETE');
  });

  test('upload_declares_puts_completes_with_retry', () async {
    var completes = 0;
    final (api, adapter) = client((r) {
      if (r.path.startsWith('https://')) {
        return ResponseBody.fromString('', 200);
      }
      if (r.path.endsWith('/complete')) {
        return ++completes == 1
            ? json(503, failure('SCAN_UNAVAILABLE'))
            : json(200, ok(attachmentJson('a1', scan: 'clean')));
      }
      return json(
        201,
        ok({
          'attachment': attachmentJson('a1'),
          'upload_url': 'https://storage.example/k?sig=1',
        }),
      );
    }, FakeTokens('t'));
    final waits = <Duration>[];
    final bytes = Uint8List.fromList(utf8.encode('brief'));
    final a = await ApiJobsRepository(
      api,
      sleep: (d) async => waits.add(d),
    ).uploadAttachment('j1', 'brief.pdf', bytes);
    expect(a.scanStatus, 'clean');
    expect(adapter.requests.first.data, {
      'filename': 'brief.pdf',
      'size': 5,
      'sha256': sha256.convert(bytes).toString(),
    });
    expect(adapter.requests[1].method, 'PUT');
    expect(adapter.requests[1].headers.containsKey('Authorization'), isFalse);
    expect(waits, [const Duration(seconds: 2)]);
    expect(completes, 2);
  });

  test('match_and_budget_read_raw_json', () async {
    final (api, adapter) = client(
      (r) => r.path == '/matching/match'
          ? json(200, {
              'retrieval_method': 'sbert',
              'matches': [
                {
                  'id': 'f1',
                  'username': 'an',
                  'display_name': 'An',
                  'avatar_url': '',
                  'title': 'Dev',
                  'skills': ['Go'],
                  'rating': 4.5,
                  'final_score': 0.81,
                },
              ],
            })
          : json(200, {
              'p25': 8000000,
              'p50': 12000000,
              'p75': 18000000,
              'used_effort_days': 10,
              'day_rate': {'lo': 800000, 'mid': 1200000, 'hi': 1800000},
              'confidence': 'medium',
            }),
      FakeTokens('t'),
    );
    final repo = ApiJobsRepository(api);
    final m = await repo.match(
      Job.fromApi(jobJson(id: 'j1', description: 'Mô tả')),
    );
    expect(m.single.score, 0.81);
    expect(m.single.avatarUrl, isNull);
    final b = await repo.budget(
      category: JobCategory.design,
      title: 'Logo',
      skills: ['Figma'],
    );
    expect(b.p50, 12000000);
    expect(b.effortDays, 10);
    // Only public fields: no description, no unset level or work days.
    expect(adapter.requests.last.data, {
      'category': 'design',
      'title': 'Logo',
      'skills': ['Figma'],
    });
  });

  test('profile_cards_batch_50', () async {
    final (api, adapter) = client((r) {
      final ids = (r.queryParameters['ids'] as String).split(',');
      return json(
        200,
        ok({
          'cards': [
            for (final id in ids)
              {'account_id': id, 'username': id, 'rating_avg': '4.50'},
          ],
        }),
      );
    }, FakeTokens('t'));
    final ids = [
      for (var i = 0; i < 60; i++) 'id${i.toString().padLeft(2, '0')}',
    ];
    final cards = await ApiJobsRepository(api).profileCards([...ids, 'id00']);
    expect(cards.length, 60);
    expect(cards['id05']!.ratingAvg, 4.5);
    expect(adapter.requests.length, 2);
  });

  test('job_error_codes_have_vietnamese_copy', () {
    for (final (status, code, text) in [
      (403, 'OWN_JOB', 'Bạn không thể ứng tuyển job của chính mình.'),
      (409, 'ALREADY_APPLIED', 'Bạn đã ứng tuyển job này.'),
      (403, 'NDA_REQUIRED', 'Hãy ký NDA của job trước.'),
      (409, 'CONTRACT_EXISTS', 'Đề xuất này đã có hợp đồng.'),
    ]) {
      expect(ApiException.fromResponse(status, failure(code)).message, text);
    }
    final e = ApiException.fromResponse(400, {
      'error': {
        'code': 'VALIDATION_ERROR',
        'details': {
          'fields': {'title': 'too short'},
        },
      },
    });
    expect(e.fields, {'title': 'too short'});
  });

  test('preview_repository_serves_sample_jobs', () async {
    final repo = PreviewJobsRepository();
    final open = await repo.openJobs();
    expect(open.items, isNotEmpty);
    final nda = open.items.firstWhere((v) => v.job.isNda);
    expect(nda.summaryOnly, isTrue);
    await repo.acceptNda(nda.job.id, 'h');
    expect((await repo.job(nda.job.id)).summaryOnly, isFalse);
    await repo.apply(nda.job.id, 40000000, 30, 'x' * 60);
    await expectLater(
      repo.apply(nda.job.id, 40000000, 30, 'x' * 60),
      throwsA(isA<ApiException>()),
    );
    expect((await repo.myProposals()).first.jobTitle, nda.job.title);
    final draft = await repo.create({'title': 'Job mới', 'category': 'music'});
    expect(
      (await repo.myJobs(status: JobStatus.draft)).items.first.job.id,
      draft.id,
    );
  });
}
