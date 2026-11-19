import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/profile/providers/profile_providers.dart';
import 'package:freelance_digital_mobile/shared/media/pick_image.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';

import 'support/profile_fakes.dart';

class Picker {
  final sources = <ImageSource>[];
  PickedImage? next = (bytes: [1, 2, 3], name: 'avatar.jpg');

  Future<PickedImage?> call(
    ImageSource source, {
    CameraDevice camera = CameraDevice.rear,
  }) async {
    sources.add(source);
    return next;
  }
}

Future<(FakeProfileRepository, GoRouter, Picker)> openEdit(
  WidgetTester tester,
) async {
  tester.view.physicalSize = const Size(393, 852);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final fake = FakeProfileRepository();
  final picker = Picker();
  final router = createAppRouter(initialLocation: RouteNames.profile);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        profileRepositoryProvider.overrideWithValue(fake),
        pickImageProvider.overrideWithValue(picker.call),
      ],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  router.push(RouteNames.profileEdit);
  await tester.pumpAndSettle();
  return (fake, router, picker);
}

Future<void> tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

Finder field(String key) => find.byKey(Key('profile-$key'));

String textOf(WidgetTester tester, String key) => tester
    .widget<TextField>(
      find.descendant(of: field(key), matching: find.byType(TextField)),
    )
    .controller!
    .text;

void main() {
  testWidgets('edit_prefills_from_profile', (tester) async {
    await openEdit(tester);
    expect(textOf(tester, 'display_name'), 'Trọng Vỹ');
    expect(textOf(tester, 'headline'), 'Flutter developer');
    expect(textOf(tester, 'username'), 'vy');
    expect(textOf(tester, 'bio'), 'Xây ứng dụng di động.');
    expect(textOf(tester, 'location'), 'Đà Nẵng');
    expect(textOf(tester, 'country'), 'VN');
    expect(find.text('Flutter'), findsOneWidget);
  });

  testWidgets('save_patches_changed_fields_then_reloads', (tester) async {
    final (fake, router, _) = await openEdit(tester);
    await tester.enterText(field('headline'), 'Mobile lead');
    await tester.enterText(field('github'), 'vy-dev');
    await tap(tester, find.text('Lưu cập nhật'));
    expect(fake.calls, contains('update:headline,github'));
    expect(fake.calls.where((c) => c.startsWith('skills:')), isEmpty);
    expect(find.text('Mobile lead'), findsOneWidget);
    expect(find.text('Đã lưu hồ sơ.'), findsOneWidget);
  });

  testWidgets('username_taken_is_reported', (tester) async {
    final (fake, _, _) = await openEdit(tester);
    fake.failures['update'] = const ApiException(
      status: 409,
      code: 'USERNAME_TAKEN',
      message: 'Username đã có người dùng.',
    );
    await tester.enterText(field('username'), 'taken');
    await tap(tester, find.text('Lưu cập nhật'));
    expect(find.text('Username đã có người dùng.'), findsOneWidget);
    expect(find.text('Chỉnh sửa hồ sơ'), findsOneWidget);
  });

  testWidgets('invalid_country_and_email_are_caught_before_saving', (
    tester,
  ) async {
    final (fake, _, _) = await openEdit(tester);
    await tester.enterText(field('country'), 'V1');
    await tester.enterText(field('contact_email'), 'not-an-email');
    await tap(tester, find.text('Lưu cập nhật'));
    expect(find.text('Mã quốc gia gồm 2 chữ cái, ví dụ VN.'), findsOneWidget);
    expect(find.text('Email chưa hợp lệ.'), findsOneWidget);
    expect(fake.calls.where((c) => c.startsWith('update')), isEmpty);
  });

  testWidgets('plus_opens_skill_tags_and_returns_to_the_editor', (
    tester,
  ) async {
    final (fake, _, _) = await openEdit(tester);
    expect(find.byKey(const Key('profile-skill')), findsNothing);
    await tester.enterText(field('display_name'), 'Vy mới');
    final add = find.byKey(const Key('profile-skill-add'));
    await tester.ensureVisible(add);
    await tap(tester, add);
    expect(find.text('Thiết lập skill tags'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('account-skill-search')), 'go');
    await tester.pumpAndSettle();
    await tap(tester, find.text('Go'));
    await tap(tester, find.text('Lưu kỹ năng'));
    expect(fake.calls, contains('skills:s-flutter,s-dart,s-go'));
    expect(find.text('Chỉnh sửa hồ sơ'), findsOneWidget);
    expect(find.text('Go'), findsOneWidget);
    expect(find.text('Vy mới'), findsOneWidget, reason: 'edits are kept');
  });

  testWidgets('avatar_upload_reloads_profile', (tester) async {
    final (fake, _, picker) = await openEdit(tester);
    await tap(tester, find.text('Thay đổi ảnh'));
    await tap(tester, find.text('Chọn từ thư viện'));
    expect(picker.sources, [ImageSource.gallery]);
    expect(fake.calls, contains('avatar:avatar.jpg'));
    expect(find.text('Đã cập nhật ảnh đại diện.'), findsOneWidget);
  });

  testWidgets('no_rate_field', (tester) async {
    await openEdit(tester);
    expect(find.text('Mức giá dịch vụ'), findsNothing);
    expect(find.textContaining('₫/giờ'), findsNothing);
  });
}
