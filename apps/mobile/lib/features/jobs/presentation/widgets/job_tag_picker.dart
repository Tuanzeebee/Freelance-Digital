import 'package:flutter/material.dart';

import 'jobs_ui.dart';

/// A list typed in or picked from [catalog] (web's skills / deliverables
/// combobox): typing filters the suggestions, + adds the text as typed.
class JobTagPicker extends StatefulWidget {
  const JobTagPicker({
    super.key,
    required this.fieldKey,
    required this.values,
    required this.catalog,
    required this.onChanged,
    required this.hint,
    required this.addTooltip,
    required this.max,
    required this.maxLength,
    this.errorText,
  });

  final Key fieldKey;
  final List<String> values, catalog;
  final ValueChanged<List<String>> onChanged;
  final String hint, addTooltip;

  /// Most items, and most characters in one.
  final int max, maxLength;
  final String? errorText;

  @override
  State<JobTagPicker> createState() => _JobTagPickerState();
}

class _JobTagPickerState extends State<JobTagPicker> {
  final _field = TextEditingController();
  final _focus = FocusNode();

  @override
  void dispose() {
    _field.dispose();
    _focus.dispose();
    super.dispose();
  }

  List<String> get values => widget.values;

  bool _has(String v) => values.any((x) => x.toLowerCase() == v.toLowerCase());

  void _add(String raw) {
    final v = raw.trim();
    if (v.isEmpty ||
        v.runes.length > widget.maxLength ||
        values.length >= widget.max ||
        _has(v)) {
      return;
    }
    widget.onChanged([...values, v]);
    _field.clear();
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Autocomplete<String>(
        textEditingController: _field,
        focusNode: _focus,
        optionsBuilder: (value) {
          if (values.length >= widget.max) return const [];
          final q = value.text.trim().toLowerCase();
          return widget.catalog.where(
            (c) => !_has(c) && c.toLowerCase().contains(q),
          );
        },
        onSelected: _add,
        fieldViewBuilder: (context, field, focus, _) => TextField(
          key: widget.fieldKey,
          controller: field,
          focusNode: focus,
          maxLength: widget.maxLength,
          style: JobsStyle.text(12.5),
          decoration:
              JobsStyle.input(
                context,
                hint: widget.hint,
                prefix: const Icon(
                  Icons.search_rounded,
                  size: 18,
                  color: JobsStyle.muted,
                ),
                suffix: IconButton(
                  tooltip: widget.addTooltip,
                  icon: const Icon(Icons.add_rounded, size: 18),
                  onPressed: () => _add(field.text),
                ),
              ).copyWith(
                counterText: '',
                errorText: widget.errorText,
                errorMaxLines: 3,
              ),
          onSubmitted: _add,
        ),
        optionsViewBuilder: (context, select, options) => Align(
          alignment: Alignment.topLeft,
          child: Material(
            elevation: 4,
            borderRadius: BorderRadius.circular(10),
            child: ConstrainedBox(
              constraints: BoxConstraints(
                maxHeight: 220,
                maxWidth: MediaQuery.sizeOf(context).width - 40,
              ),
              child: ListView(
                padding: EdgeInsets.zero,
                shrinkWrap: true,
                children: [
                  for (final o in options)
                    ListTile(
                      dense: true,
                      title: Text(o, style: JobsStyle.text(12.5)),
                      onTap: () => select(o),
                    ),
                ],
              ),
            ),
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
