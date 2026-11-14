import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/contracts/data/contract_models.dart';
import 'package:freelance_digital_mobile/features/contracts/data/preview_contracts_repository.dart';
import 'package:freelance_digital_mobile/features/contracts/providers/contracts_providers.dart';
import 'package:freelance_digital_mobile/features/jobs/presentation/widgets/jobs_ui.dart';
import 'package:freelance_digital_mobile/shared/media/open_file.dart';

import 'support/jobs_scope.dart';

/// The demo contracts, recording each write.
class RecordingContracts extends PreviewContractsRepository {
  final calls = <String>[];

  @override
  Future<ContractView> send(String id) {
    calls.add('send $id');
    return super.send(id);
  }

  @override
  Future<ContractView> sign(String id, int version, String hash) {
    calls.add('sign $id $version $hash');
    return super.sign(id, version, hash);
  }

  @override
  Future<ContractView> decline(String id, String reason) {
    calls.add('decline $id $reason');
    return super.decline(id, reason);
  }

  @override
  Future<ContractView> terminate(String id, String code, String explanation) {
    calls.add('terminate $id $code');
    return super.terminate(id, code, explanation);
  }

  @override
  Future<ContractView> update(String id, ContractTermsInput t) {
    calls.add('update $id ${t.territory} ${t.milestones.first.amountVnd}');
    return super.update(id, t);
  }

  @override
  Future<ContractView> deliver(
    String id,
    int seq,
    String note,
    List<String> links,
    List<String> fileIds,
  ) {
    calls.add('deliver $id $seq ${fileIds.length}');
    return super.deliver(id, seq, note, links, fileIds);
  }
}

/// The client's side of a milestone waiting for review.
class ReviewContracts extends RecordingContracts {
  @override
  Future<ContractView> get(String id) async => id != 'c-review'
      ? super.get(id)
      : const ContractView(
          contract: Contract(
            id: 'c-review',
            status: ContractStatus.signed,
            territory: 'Việt Nam',
          ),
          milestones: [
            Milestone(
              seq: 1,
              title: 'Logo',
              amountVnd: 3000000,
              dueDate: '2030-01-10',
            ),
          ],
          jobTitle: 'Logo quán cà phê',
          myRole: PartyRole.client,
          deliveries: DeliveriesView(
            milestones: [
              MilestoneDelivery(
                seq: 1,
                title: 'Logo',
                state: MilestoneState.inReview,
                maxRevisions: 2,
                reviewOpen: true,
                deliveries: [Delivery(id: 'd1', version: 1, note: 'Bản 1')],
              ),
            ],
          ),
        );

  @override
  Future<ContractView> accept(String id, String deliveryId) async {
    calls.add('accept $id $deliveryId');
    return get(id);
  }
}

Future<RecordingContracts> _open(
  WidgetTester tester,
  String location, {
  RecordingContracts? repo,
}) async {
  final contracts = repo ?? RecordingContracts();
  await openJobsApp(
    tester,
    location,
    jobs: RecordingJobs(),
    overrides: [
      contractsRepositoryProvider.overrideWithValue(contracts),
      pickFilesProvider.overrideWithValue(
        ({extensions}) async => [
          (name: 'logo.pdf', bytes: Uint8List.fromList([1, 2, 3])),
        ],
      ),
    ],
  );
  return contracts;
}

Finder _action(String label) => find.widgetWithText(JobAction, label);

VoidCallback? _onPressed(WidgetTester tester, String label) =>
    tester.widget<JobAction>(_action(label).first).onPressed;

void main() {
  testWidgets('lists_contracts_by_role_and_opens_one', (tester) async {
    await _open(tester, RouteNames.jobContracts);
    expect(find.text('Xây dựng marketplace NFT'), findsOneWidget);
    expect(find.text('Nháp'), findsOneWidget);
    await tapOn(tester, find.text('Tôi là freelancer'));
    // A freelancer never sees a draft.
    expect(find.text('Xây dựng marketplace NFT'), findsNothing);
    expect(find.text('Ứng dụng ví Web3 cho mobile'), findsOneWidget);
    await tapOn(tester, find.text('Dashboard staking'));
    expect(find.text('Chi tiết hợp đồng'), findsOneWidget);
    expect(find.text(contractNotices.first), findsOneWidget);
  });

  testWidgets('client_sends_a_draft', (tester) async {
    final repo = await _open(tester, RouteNames.contractPath('c-draft'));
    await tapOn(tester, _action('Gửi cho freelancer'));
    await tapOn(tester, find.widgetWithText(FilledButton, 'Gửi'));
    expect(repo.calls, ['send c-draft']);
    expect(find.text('Chờ ký'), findsOneWidget);
    expect(find.text('Đã gửi hợp đồng.'), findsOneWidget);
  });

  testWidgets('freelancer_signs_after_saving_legal_details', (tester) async {
    final repo = await _open(tester, RouteNames.contractPath('c-sent'));
    expect(_onPressed(tester, 'Ký hợp đồng'), isNull);
    expect(find.text('Lưu thông tin pháp lý trước khi ký.'), findsOneWidget);
    await tapOn(tester, _action('Nhập thông tin pháp lý'));
    await tester.enterText(find.byKey(const Key('party-name')), 'Nguyễn A');
    await tester.enterText(find.byKey(const Key('party-address')), 'Hà Nội');
    await tapOn(tester, _action('Lưu thông tin'));
    expect(find.text('Đã lưu thông tin pháp lý.'), findsOneWidget);
    await tapOn(tester, _action('Ký hợp đồng'));
    await tapOn(tester, find.widgetWithText(FilledButton, 'Ký'));
    // Saving the details made version 3; the signature names it.
    expect(repo.calls.single, 'sign c-sent 3 h-c-sent-3');
    expect(find.text('Đã ký hợp đồng.'), findsOneWidget);
  });

  testWidgets('freelancer_declines_with_a_reason', (tester) async {
    final repo = await _open(tester, RouteNames.contractPath('c-sent'));
    await tapOn(tester, _action('Từ chối hợp đồng'));
    await tapOn(tester, _action('Từ chối'));
    expect(find.text('Bắt buộc'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('reason-text')), 'Giá thấp');
    await tapOn(tester, _action('Từ chối'));
    expect(repo.calls, ['decline c-sent Giá thấp']);
    expect(find.text('Bị từ chối'), findsOneWidget);
  });

  testWidgets('freelancer_reports_progress_and_delivers', (tester) async {
    final repo = await _open(tester, RouteNames.contractPath('c-signed'));
    expect(find.text('Chưa xác nhận ngày bắt đầu (cấp 1)'), findsOneWidget);
    await tapOn(tester, _action('Cập nhật tiến độ'));
    await tapOn(tester, find.text('Đúng tiến độ'));
    await tapOn(tester, _action('Gửi cập nhật'));
    expect(find.textContaining('Công việc đang đúng tiến độ.'), findsOneWidget);
    await tapOn(tester, _action('Nộp bàn giao'));
    await tapOn(tester, find.byKey(const Key('delivery-add-files')));
    expect(find.text('logo.pdf'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('delivery-note')), 'Bản 1');
    await tapOn(tester, _action('Nộp bàn giao').last);
    expect(repo.calls, ['deliver c-signed 1 1']);
    expect(find.text('Chờ nghiệm thu'), findsOneWidget);
  });

  testWidgets('client_accepts_a_delivery', (tester) async {
    final repo = await _open(
      tester,
      RouteNames.contractPath('c-review'),
      repo: ReviewContracts(),
    );
    await tapOn(tester, _action('Nghiệm thu'));
    await tapOn(tester, find.widgetWithText(FilledButton, 'Nghiệm thu'));
    expect(repo.calls, ['accept c-review d1']);
  });

  testWidgets('freelancer_terminates_with_own_reasons', (tester) async {
    final repo = await _open(tester, RouteNames.contractPath('c-signed'));
    await tapOn(tester, _action('Chấm dứt hợp đồng'));
    // Late and quality are the client's reasons.
    expect(find.text('Freelancer không bắt đầu hoặc trễ hạn'), findsNothing);
    await tapOn(tester, find.text('Lý do cá nhân / quá tải'));
    expect(
      find.widgetWithText(
        TextField,
        'Vì lý do cá nhân, tôi không thể tiếp tục thực hiện hợp đồng này.',
      ),
      findsOneWidget,
    );
    await tapOn(tester, _action('Chấm dứt hợp đồng').last);
    expect(repo.calls, ['terminate c-signed personal']);
    expect(find.text('Đã chấm dứt'), findsOneWidget);
  });

  testWidgets('freelancer_builds_the_task_board', (tester) async {
    await _open(tester, RouteNames.contractPath('c-signed'));
    await tapOn(tester, _action('Bảng task'));
    await tapOn(tester, find.text('Thiết kế UI/UX'));
    await tapOn(tester, _action('Tạo bảng'));
    expect(find.text('Cần làm (0)'), findsOneWidget);
    await tapOn(tester, find.byTooltip('Thêm thẻ vào Cần làm'));
    await tester.enterText(find.byKey(const Key('reason-text')), 'Viết test');
    await tapOn(tester, _action('Thêm thẻ'));
    expect(find.text('Cần làm (1)'), findsOneWidget);
    await tapOn(tester, find.byTooltip('Thao tác với Viết test'));
    await tapOn(tester, find.text('Chuyển sang Xong'));
    expect(find.text('Xong (1)'), findsOneWidget);
    expect(find.text('Hoàn thành 100%'), findsOneWidget);
  });

  testWidgets('client_reads_the_board_only', (tester) async {
    final repo = RecordingContracts();
    await repo.createBoard('c-draft', 'code');
    await _open(tester, RouteNames.contractBoardPath('c-draft'), repo: repo);
    expect(find.text('Chỉ freelancer cập nhật bảng.'), findsOneWidget);
    expect(find.byTooltip('Thêm thẻ vào Cần làm'), findsNothing);
  });

  testWidgets('client_edits_terms_checked_like_web', (tester) async {
    final repo = await _open(tester, RouteNames.contractPath('c-draft'));
    await tapOn(tester, _action('Sửa điều khoản'));
    expect(find.text('Sửa điều khoản'), findsWidgets);
    await tester.enterText(
      find.byKey(const Key('milestone-0-amount')),
      '50.000',
    );
    await tapOn(tester, find.byKey(const Key('terms-save')));
    expect(find.text('Từ 100.000 đến 2.000.000.000'), findsOneWidget);
    expect(repo.calls, isEmpty);
    await tester.enterText(
      find.byKey(const Key('milestone-0-amount')),
      '40.000.000',
    );
    await tapOn(tester, find.byKey(const Key('terms-save')));
    expect(repo.calls, ['update c-draft Việt Nam 40000000']);
    expect(find.text('Chi tiết hợp đồng'), findsOneWidget);
  });
}
