import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/config/app_prefs.dart';

/// One accessible autofill/paste target, with six visual digit cells.
class OtpCodeInput extends StatefulWidget {
  const OtpCodeInput({
    super.key,
    required this.controller,
    this.enabled = true,
    this.onSubmitted,
    this.onChanged,
    this.label,
  });
  final TextEditingController controller;
  final bool enabled;
  final VoidCallback? onSubmitted;
  final ValueChanged<String>? onChanged;
  final String? label; // null: the generic 6-digit label
  @override
  State<OtpCodeInput> createState() => _OtpCodeInputState();
}

class _OtpCodeInputState extends State<OtpCodeInput> {
  final _focus = FocusNode();
  @override
  void dispose() {
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: Listenable.merge([widget.controller, _focus]),
    builder: (context, _) => SizedBox(
      height: 52,
      child: Stack(
        children: [
          Positioned.fill(
            child: ExcludeSemantics(
              child: Row(
                children: [
                  for (var i = 0; i < 6; i++) ...[
                    if (i > 0) const SizedBox(width: AppSpacing.sm),
                    Expanded(
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          color: AppColors.surface.withValues(alpha: 0.5),
                          borderRadius: AppRadius.cardSM,
                          border: Border.all(
                            color:
                                _focus.hasFocus &&
                                    widget.controller.text.length.clamp(0, 5) ==
                                        i
                                ? AppColors.primary
                                : AppColors.primary.withValues(alpha: 0.15),
                          ),
                        ),
                        child: Center(
                          child: Text(
                            i < widget.controller.text.length
                                ? widget.controller.text[i]
                                : '',
                            style: AppTypography.headingLG.copyWith(
                              color: AppColors.textPrimary,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
          Positioned.fill(
            child: Semantics(
              label: widget.label ?? tr('Mã xác thực 6 số', '6-digit code'),
              child: TextField(
                controller: widget.controller,
                focusNode: _focus,
                enabled: widget.enabled,
                keyboardType: TextInputType.number,
                textInputAction: TextInputAction.done,
                autofillHints: const [AutofillHints.oneTimeCode],
                autocorrect: false,
                enableSuggestions: false,
                enableInteractiveSelection: false,
                showCursor: false,
                style: AppTypography.headingLG.copyWith(
                  color: Colors.transparent,
                ),
                inputFormatters: [
                  FilteringTextInputFormatter.digitsOnly,
                  LengthLimitingTextInputFormatter(6),
                ],
                onSubmitted: (_) => widget.onSubmitted?.call(),
                onChanged: widget.onChanged,
                decoration: const InputDecoration(
                  filled: false,
                  border: InputBorder.none,
                  enabledBorder: InputBorder.none,
                  focusedBorder: InputBorder.none,
                  disabledBorder: InputBorder.none,
                  contentPadding: EdgeInsets.zero,
                ),
              ),
            ),
          ),
        ],
      ),
    ),
  );
}
