# Mobile App

Flutter mobile app for Freelance Digital.

## Setup

```bash
flutter pub get
flutter run
```

Use `flutter create .` once if platform folders (android/ios) are missing.

## Android

- Minimum supported version: Android 12 (API 31), as configured in `android/app/build.gradle`.
- No `maxSdkVersion` is set.

### Install a test build on an ARM64 phone

Run from `apps/mobile`:

```bash
flutter build apk --debug --target-platform android-arm64
adb devices -l
adb -s <device-id> install -r build/app/outputs/flutter-apk/app-debug.apk
adb -s <device-id> shell am start -W -n com.freelancedigital.mobile/.MainActivity
```

The APK must contain `lib/arm64-v8a/libflutter.so`. An APK built while running an
x86_64 emulator can contain only the x86_64 Flutter engine; copying that APK to an
ARM64 phone causes `MissingLibraryException: Could not find 'libflutter.so'` at
startup, even when installation succeeds because another plugin includes ARM64
libraries.

For one debug APK covering ARM32, ARM64 and x86_64, build explicitly with:

```bash
flutter build apk --debug --target-platform android-arm,android-arm64,android-x64
```

Keep every image declared under `flutter.assets` in `pubspec.yaml` in the project.
Missing declared assets stop APK packaging.
