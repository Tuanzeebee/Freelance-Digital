import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/features/contracts/data/contract_models.dart';
import 'package:freelance_digital_mobile/features/contracts/data/contract_rules.dart';
import 'package:freelance_digital_mobile/features/contracts/data/contracts_repository.dart';
import 'package:freelance_digital_mobile/features/contracts/data/preview_contracts_repository.dart';

import 'support/api_fakes.dart';
import 'support/contract_fakes.dart';

void main() {
  test('view_parses_current_signatures_progress_and_deliveries', () async {
    final (api, _) = client(
      (_) => json(
        200,
        ok(
          contractViewJson(
            contract: contractJson(status: 'signed', version: 2),
            signatures: [
              {'version': 1, 'role': 'freelancer'},
              {'version': 2, 'role': 'client'},
            ],
            progress: {
              'plans': [],
              'updates': [
                {
                  'note': 'Đúng tiến độ',
                  'expected_date': null,
                  'links': ['https://figma.com/x'],
                  'at': '2026-11-12T00:00:00Z',
                },
              ],
              'reminders': [
                {'kind': 'milestone_overdue', 'level': 2, 'milestone_seq': 1},
              ],
              'level': 2,
              'start_min': '2026-11-13',
              'start_max': '2030-01-10',
            },
            deliveries: {
              'auto_accept': false,
              'milestones': [
                {
                  'seq': 1,
                  'title': 'Bàn giao logo',
                  'state': 'in_review',
                  'revisions_used': 1,
                  'max_revisions': 2,
                  'review_due_at': '2026-11-20T17:00:00Z',
                  'review_open': true,
                  'review_overdue': false,
                  'late': false,
                  'contract_ended': false,
                  'deliveries': [
                    {
                      'id': 'd1',
                      'version': 2,
                      'note': 'Bản 2',
                      'links': [],
                      'at': '2026-11-12T00:00:00Z',
                      'manifest_hash': 'x',
                      'files': [
                        {
                          'id': 'f1',
                          'filename': 'logo.png',
                          'scan_status': 'clean',
                          'moderation': 'approved',
                          'milestone_seq': 1,
                        },
                      ],
                      'review': null,
                    },
                  ],
                },
              ],
              'pending_files': [],
            },
          ),
        ),
      ),
      FakeTokens('t'),
    );
    final v = await ApiContractsRepository(api).get('c1');
    expect(v.contract.status, ContractStatus.signed);
    // A signature on an older version no longer counts.
    expect(v.signedBy, {PartyRole.client});
    expect(v.myRole, PartyRole.freelancer);
    expect(v.progress!.level, 2);
    expect(v.progress!.updates.single.links, ['https://figma.com/x']);
    expect(
      reminderText(v.progress!.reminders.single),
      'Milestone 1 đã quá hạn (cấp 2)',
    );
    final m = v.deliveries!.milestones.single;
    expect(m.state, MilestoneState.inReview);
    expect(m.reviewOpen, isTrue);
    expect(m.deliveries.single.files.single.ready, isTrue);
    expect(v.totalVnd, 3000000);
  });

  test('mine_lists_by_role', () async {
    final (api, adapter) = client(
      (_) => json(
        200,
        ok({
          'items': [
            {
              'contract': contractJson(status: 'signed'),
              'job_title': 'Logo',
              'my_role': 'client',
              'board': {'percent': 40, 'overdue': 0},
              'progress_level': 3,
            },
          ],
        }),
      ),
      FakeTokens('t'),
    );
    final items = await ApiContractsRepository(api).mine(PartyRole.client);
    expect(adapter.requests.single.path, '/me/contracts');
    expect(adapter.requests.single.queryParameters, {'role': 'client'});
    expect(items.single.boardPercent, 40);
    expect(items.single.progressLevel, 3);
  });

  test('writes_send_the_web_bodies', () async {
    final (api, adapter) = client(
      (_) => json(200, ok(contractViewJson())),
      FakeTokens('t'),
    );
    final repo = ApiContractsRepository(api);
    await repo.sign('c1', 2, 'hash-2');
    await repo.terminate('c1', 'late', ' Trễ hạn ');
    await repo.progress('c1', 'Đúng tiến độ');
    await repo.progress(
      'c1',
      'Chậm',
      expectedDate: '2026-11-20',
      links: ['https://a.io'],
    );
    await repo.deliver('c1', 1, 'Bản 1', [' https://a.io '], ['f1']);
    await repo.setParty('c1', ' Nguyễn A ', ' Hà Nội ');
    final r = adapter.requests;
    expect(r[0].path, '/contracts/c1/sign');
    expect(r[0].data, {'version': 2, 'contract_hash': 'hash-2'});
    expect(r[1].data, {'reason_code': 'late', 'explanation': 'Trễ hạn'});
    expect(r[2].data, {'note': 'Đúng tiến độ'});
    expect(r[3].data, {
      'note': 'Chậm',
      'expected_date': '2026-11-20',
      'links': ['https://a.io'],
    });
    expect(r[4].path, '/contracts/c1/milestones/1/deliveries');
    expect(r[4].data, {
      'note': 'Bản 1',
      'links': ['https://a.io'],
      'file_ids': ['f1'],
    });
    expect(r[5].method, 'PUT');
    expect(r[5].data, {'legal_name': 'Nguyễn A', 'address': 'Hà Nội'});
  });

  test('create_returns_the_draft_id', () async {
    final (api, adapter) = client(
      (_) => json(201, ok(contractViewJson(contract: contractJson(id: 'c9')))),
      FakeTokens('t'),
    );
    expect(await ApiContractsRepository(api).create('j1', 'p1'), 'c9');
    expect(adapter.requests.single.data, {'proposal_id': 'p1'});
  });

  test('board_reads_summary_and_moves_to_column_end', () async {
    final (api, adapter) = client(
      (_) => json(
        200,
        ok({
          'board': {'template': 'code'},
          'columns': [
            {
              'id': 'col1',
              'name': 'Cần làm',
              'is_done': false,
              'cards': [
                {
                  'id': 'k1',
                  'column_id': 'col1',
                  'title': 'API',
                  'due_date': '2026-11-20',
                  'labels': ['red'],
                  'checklist': [
                    {'done': true},
                    {'done': false},
                  ],
                },
              ],
            },
          ],
          'archived': [],
          'summary': {
            'percent': 25,
            'overdue': [
              {'card_id': 'k1'},
            ],
          },
          'locked': false,
          'my_role': 'freelancer',
          'suggested_template': 'code',
        }),
      ),
      FakeTokens('t'),
    );
    final repo = ApiContractsRepository(api);
    final b = await repo.board('c1');
    expect(b.exists, isTrue);
    expect(b.canWrite, isTrue);
    expect(b.percent, 25);
    expect(b.overdue, 1);
    expect(b.columns.single.cards.single.checklistDone, 1);
    await repo.moveCard('c1', 'k1', 'col2');
    expect(adapter.requests.last.path, '/contracts/c1/board/cards/k1/move');
    expect(adapter.requests.last.data, {
      'column_id': 'col2',
      'position': 1 << 20,
    });
  });

  test('terms_validate_like_web', () {
    final now = DateTime.utc(2026, 11, 13, 3);
    ContractTermsInput t({
      String rights = 'assignment',
      int months = 0,
      List<Milestone>? ms,
    }) => ContractTermsInput(
      rightsKind: rights,
      licenseTermMonths: months,
      territory: 'Việt Nam',
      field: '',
      portfolio: 'allowed',
      portfolioDays: 0,
      milestones:
          ms ??
          const [
            Milestone(title: 'A', amountVnd: 500000, dueDate: '2026-12-01'),
          ],
    );
    expect(validateTerms(t(), now), isEmpty);
    expect(
      validateTerms(t(rights: 'exclusive_license'), now)['license_term_months'],
      'Từ 1 đến 120',
    );
    final e = validateTerms(
      t(
        ms: const [
          Milestone(title: 'A', amountVnd: 50000, dueDate: '2026-12-10'),
          Milestone(title: '', amountVnd: 500000, dueDate: '2026-12-01'),
        ],
      ),
      now,
    );
    expect(e['milestones.0.amount_vnd'], 'Từ 100.000 đến 2.000.000.000');
    expect(e['milestones.1.title'], 'Bắt buộc');
    expect(e['milestones.1.due_date'], 'Không được sớm hơn milestone trước');
    expect(validateTerms(t(ms: const []), now)['milestones'], isNotNull);
  });

  test('delivery_and_progress_rules', () {
    expect(
      validateDelivery('Bản 1', const [], 0)['file_ids'],
      'Thêm ít nhất một file hoặc một link',
    );
    expect(
      validateDelivery('Bản 1', const ['http://a.io'], 0)['links'],
      isNotNull,
    );
    expect(validateDelivery('Bản 1', const ['https://a.io'], 0), isEmpty);
    expect(httpsLinkOk('https://u:p@a.io'), isFalse);
    final now = DateTime.utc(2026, 11, 13, 3);
    expect(validateProgress('', null, const [], now)['note'], 'Bắt buộc');
    expect(
      validateProgress('Chậm', '2026-11-12', const [], now)['expected_date'],
      isNotNull,
    );
    expect(
      validateTermination(PartyRole.freelancer, 'late', 'x')['reason_code'],
      'Chọn một lý do',
    );
    expect(validateTermination(PartyRole.client, 'late', 'x'), isEmpty);
  });

  test('preview_contract_flows_to_completed', () async {
    final repo = PreviewContractsRepository();
    // The freelancer signs a sent contract after saving their legal details.
    var v = await repo.get('c-sent');
    await expectLater(
      repo.sign('c-sent', v.contract.version, v.hash),
      throwsA(isA<Object>()),
    );
    v = await repo.setParty('c-sent', 'Nguyễn A', 'Hà Nội');
    v = await repo.sign('c-sent', v.contract.version, v.hash);
    // Saving the details made a new version the client had not signed yet.
    expect(v.contract.status, ContractStatus.sent);
    v = await repo.get('c-signed');
    final f = await repo.uploadDeliveryFile(
      'c-signed',
      1,
      'a.pdf',
      Uint8List(3),
    );
    v = await repo.deliver('c-signed', 1, 'Bản 1', const [], [f.file.id]);
    final d = v.deliveries!.milestones.single.deliveries.single;
    expect(d.files.single.file.filename, 'a.pdf');
    v = await repo.accept('c-signed', d.id);
    expect(v.contract.status, ContractStatus.completed);
  });
}
