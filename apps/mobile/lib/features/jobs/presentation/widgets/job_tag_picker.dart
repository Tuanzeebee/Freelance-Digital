import 'package:flutter/material.dart';

import 'jobs_ui.dart';
import '../../../../core/config/theme/app_colors.dart';

/// A list the client types into (Enter adds the text) or ticks from
/// [catalog]: + drops the list down to scroll through, without the
/// keyboard (owner 13/11, web's skills / deliverables combobox).
class JobTagPicker extends StatefulWidget {
  const JobTagPicker({
    super.key,
    required this.fieldKey,
    required this.values,
    required this.catalog,
    required this.onChanged,
    required this.hint,
    required this.pickTooltip,
    required this.max,
    required this.maxLength,
    this.errorText,
  });

  final Key fieldKey;
  final List<String> values, catalog;
  final ValueChanged<List<String>> onChanged;
  final String hint, pickTooltip;

  /// Most items, and most characters in one.
  final int max, maxLength;
  final String? errorText;

  @override
  State<JobTagPicker> createState() => _JobTagPickerState();
}

class _JobTagPickerState extends State<JobTagPicker> {
  final _field = TextEditingController();

  @override
  void dispose() {
    _field.dispose();
    super.dispose();
  }

  List<String> get values => widget.values;
  bool get _full => values.length >= widget.max;

  bool _has(String v) => values.any((x) => x.toLowerCase() == v.toLowerCase());

  void _add(String raw) {
    final v = raw.trim();
    if (v.isNotEmpty && v.runes.length <= widget.maxLength && !_full) {
      if (!_has(v)) widget.onChanged([...values, v]);
      _field.clear();
    }
  }

  void _toggle(String v) => widget.onChanged(
    _has(v)
        ? values.where((x) => x.toLowerCase() != v.toLowerCase()).toList()
        : [...values, v],
  );

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      LayoutBuilder(
        builder: (context, box) => MenuAnchor(
          style: MenuStyle(
            minimumSize: WidgetStatePropertyAll(Size(box.maxWidth, 0)),
            maximumSize: WidgetStatePropertyAll(Size(box.maxWidth, 300)),
            backgroundColor: WidgetStatePropertyAll(AppColors.surface),
            elevation: const WidgetStatePropertyAll(4),
            shape: WidgetStatePropertyAll(
              RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
                side: BorderSide(color: JobsStyle.line),
              ),
            ),
          ),
          menuChildren: [
            for (final c in widget.catalog)
              CheckboxMenuButton(
                value: _has(c),
                closeOnActivate: false,
                onChanged: _full && !_has(c) ? null : (_) => _toggle(c),
                child: SizedBox(
                  width: box.maxWidth - 72,
                  child: Text(c, style: JobsStyle.text(12.5)),
                ),
              ),
          ],
          builder: (context, menu, _) => TextField(
            key: widget.fieldKey,
            controller: _field,
            maxLength: widget.maxLength,
            style: JobsStyle.text(12.5),
            textInputAction: TextInputAction.done,
            decoration:
                JobsStyle.input(
                  context,
                  hint: widget.hint,
                  suffix: IconButton(
                    tooltip: widget.pickTooltip,
                    icon: Icon(
                      menu.isOpen
                          ? Icons.expand_less_rounded
                          : Icons.add_rounded,
                      size: 18,
                    ),
                    onPressed: () {
                      FocusManager.instance.primaryFocus?.unfocus();
                      menu.isOpen ? menu.close() : menu.open();
                    },
                  ),
                ).copyWith(
                  counterText: '',
                  errorText: widget.errorText,
                  errorMaxLines: 3,
                ),
            // Enter adds and keeps the keyboard up for the next one.
            onEditingComplete: () => _add(_field.text),
          ),
        ),
      ),
      if (values.isNotEmpty) ...[
        const SizedBox(height: 7),
        JobTags(
          labels: values,
          onRemove: (v) => widget.onChanged([...values]..remove(v)),
        ),
      ],
    ],
  );
}
