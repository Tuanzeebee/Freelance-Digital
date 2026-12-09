import 'dart:async';

import 'package:flutter/material.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_typography.dart';
import '../data/call_controller.dart';
import '../../../core/config/app_prefs.dart';
import '../data/inbox_preview.dart' show initialsOf;

/// Puts the call screen over the whole app while a call rings, runs or has
/// just ended, so an incoming call shows on any screen. Sits in
/// `MaterialApp.builder`, above the navigator: no tooltips here.
class CallLayer extends StatelessWidget {
  const CallLayer({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => ValueListenableBuilder(
    valueListenable: CallController.current,
    builder: (context, calls, _) => calls == null
        ? child
        : ListenableBuilder(
            listenable: calls,
            builder: (context, _) => Stack(
              children: [
                child,
                if (calls.phase != CallPhase.idle)
                  Positioned.fill(child: CallScreen(calls: calls)),
              ],
            ),
          ),
  );
}

class CallScreen extends StatelessWidget {
  const CallScreen({super.key, required this.calls});

  final CallController calls;

  @override
  Widget build(BuildContext context) {
    final c = calls;
    final video = c.media == CallMedia.video && c.link != null;
    final name = c.peerName ?? tr('Người dùng Prova', 'Prova user');
    return Material(
      color: AppColors.darkBgStart,
      child: Stack(
        children: [
          if (video && c.phase == CallPhase.active)
            Positioned.fill(child: c.link!.view(local: false))
          else
            const Positioned.fill(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [
                      AppColors.darkBgMid,
                      AppColors.darkBgStart,
                      AppColors.darkBgEnd,
                    ],
                  ),
                ),
              ),
            ),
          if (video && !c.cameraOff)
            Positioned(
              top: MediaQuery.paddingOf(context).top + 16,
              right: 16,
              width: 104,
              height: 148,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: c.link!.view(local: true),
              ),
            ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(24, 48, 24, 32),
              child: Column(
                children: [
                  if (!(video && c.phase == CallPhase.active)) ...[
                    CircleAvatar(
                      radius: 52,
                      backgroundColor: AppColors.brandCobalt,
                      child: Text(
                        initialsOf(name),
                        style: AppTypography.headingXL.copyWith(
                          color: Colors.white,
                        ),
                      ),
                    ),
                    const SizedBox(height: 20),
                  ],
                  Text(
                    name,
                    textAlign: TextAlign.center,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: AppTypography.headingXL.copyWith(
                      color: Colors.white,
                    ),
                  ),
                  const SizedBox(height: 8),
                  if (c.phase == CallPhase.active && c.startedAt != null)
                    _Elapsed(since: c.startedAt!)
                  else
                    Text(
                      callStatus(c),
                      key: const Key('call-status'),
                      textAlign: TextAlign.center,
                      style: AppTypography.bodyMD.copyWith(
                        color: Colors.white70,
                      ),
                    ),
                  const Spacer(),
                  _Controls(calls: c),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Controls extends StatelessWidget {
  const _Controls({required this.calls});

  final CallController calls;

  @override
  Widget build(BuildContext context) {
    final c = calls;
    if (c.phase == CallPhase.ended) return const SizedBox(height: 72);
    if (c.phase == CallPhase.incoming) {
      return Row(
        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
        children: [
          _RoundButton(
            label: tr('Từ chối', 'Decline'),
            icon: Icons.call_end_rounded,
            color: AppColors.error,
            onTap: c.hangUp,
          ),
          _RoundButton(
            label: tr('Trả lời', 'Answer'),
            icon: c.media == CallMedia.video
                ? Icons.videocam_rounded
                : Icons.call_rounded,
            color: AppColors.success,
            onTap: c.accept,
          ),
        ],
      );
    }
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceEvenly,
      children: [
        _RoundButton(
          label: c.muted ? tr('Bật micro', 'Unmute') : tr('Tắt micro', 'Mute'),
          icon: c.muted ? Icons.mic_off_rounded : Icons.mic_rounded,
          active: c.muted,
          onTap: c.toggleMute,
        ),
        if (c.media == CallMedia.video)
          _RoundButton(
            label: c.cameraOff
                ? tr('Bật camera', 'Turn camera on')
                : tr('Tắt camera', 'Turn camera off'),
            icon: c.cameraOff
                ? Icons.videocam_off_rounded
                : Icons.videocam_rounded,
            active: c.cameraOff,
            onTap: c.toggleCamera,
          ),
        _RoundButton(
          label: tr('Loa ngoài', 'Speaker'),
          icon: Icons.volume_up_rounded,
          active: c.speaker,
          onTap: c.toggleSpeaker,
        ),
        _RoundButton(
          label: tr('Kết thúc', 'End'),
          icon: Icons.call_end_rounded,
          color: AppColors.error,
          onTap: c.hangUp,
        ),
      ],
    );
  }
}

class _RoundButton extends StatelessWidget {
  const _RoundButton({
    required this.label,
    required this.icon,
    required this.onTap,
    this.color,
    this.active = false,
  });

  final String label;
  final IconData icon;
  final VoidCallback onTap;
  final Color? color;
  final bool active;

  @override
  Widget build(BuildContext context) {
    final fill = color ?? (active ? Colors.white : Colors.white24);
    return Semantics(
      button: true,
      toggled: color == null ? active : null,
      label: label,
      excludeSemantics: true,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Material(
            color: fill,
            shape: const CircleBorder(),
            child: InkWell(
              customBorder: const CircleBorder(),
              onTap: onTap,
              child: SizedBox.square(
                dimension: 60,
                child: Icon(
                  icon,
                  color: color == null && active
                      ? AppColors.darkBgMid
                      : Colors.white,
                ),
              ),
            ),
          ),
          const SizedBox(height: 6),
          Text(
            label,
            style: AppTypography.labelSM.copyWith(color: Colors.white70),
          ),
        ],
      ),
    );
  }
}

class _Elapsed extends StatefulWidget {
  const _Elapsed({required this.since});

  final DateTime since;

  @override
  State<_Elapsed> createState() => _ElapsedState();
}

class _ElapsedState extends State<_Elapsed> {
  late final Timer _tick = Timer.periodic(
    const Duration(seconds: 1),
    (_) => setState(() {}),
  );

  @override
  void initState() {
    super.initState();
    _tick;
  }

  @override
  void dispose() {
    _tick.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = DateTime.now().difference(widget.since).inSeconds;
    String two(int n) => n.toString().padLeft(2, '0');
    return Text(
      '${two(s ~/ 60)}:${two(s % 60)}',
      style: AppTypography.bodyMD.copyWith(color: Colors.white70),
    );
  }
}
