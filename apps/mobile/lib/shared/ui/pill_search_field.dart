import 'package:flutter/material.dart';

import '../../core/theme/app_tokens.dart';

/// Rounded input for live filters and explicitly submitted searches.
class PillSearchField extends StatefulWidget {
  const PillSearchField({
    super.key,
    this.controller,
    this.textFieldKey,
    this.focusNode,
    this.onSubmitted,
    this.onClear,
    required this.hintText,
    this.label,
    this.onChanged,
    this.autofocus = false,
    this.inlineSubmit = false,
    this.enabled = true,
    this.maxLength,
  });

  final TextEditingController? controller;
  final Key? textFieldKey;
  final FocusNode? focusNode;
  final ValueChanged<String>? onSubmitted;
  final VoidCallback? onClear;
  final String hintText;
  final String? label;
  final ValueChanged<String>? onChanged;
  final bool autofocus;

  /// Identifies standalone search presentation; live filters use a muted icon.
  final bool inlineSubmit;
  final bool enabled;
  final int? maxLength;

  @override
  State<PillSearchField> createState() => _PillSearchFieldState();
}

class _PillSearchFieldState extends State<PillSearchField> {
  TextEditingController? _ownedController;
  FocusNode? _ownedFocus;
  TextEditingController get _controller =>
      widget.controller ?? (_ownedController ??= TextEditingController());
  FocusNode get _focus => widget.focusNode ?? (_ownedFocus ??= FocusNode());

  @override
  void dispose() {
    _ownedController?.dispose();
    _ownedFocus?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final strings = MaterialLocalizations.of(context);
    final focus = _focus;
    final controller = _controller;
    final field = TextField(
      key: widget.textFieldKey,
      controller: controller,
      focusNode: focus,
      autofocus: widget.autofocus,
      enabled: widget.enabled,
      maxLength: widget.maxLength,
      textInputAction: TextInputAction.search,
      style: theme.textTheme.bodyMedium?.copyWith(color: tokens.onSurface),
      decoration: InputDecoration(
        isDense: true,
        contentPadding: EdgeInsets.symmetric(
          vertical: widget.inlineSubmit ? 4 : 10,
        ),
        border: InputBorder.none,
        hintText: widget.hintText,
        hintStyle: theme.textTheme.bodyMedium?.copyWith(
          color: tokens.onSurfaceMuted,
        ),
        counterText: '',
      ),
      onSubmitted: widget.onSubmitted,
      onChanged: widget.onChanged,
    );
    return ListenableBuilder(
      listenable: focus,
      builder: (context, _) => Container(
        constraints: const BoxConstraints(minHeight: kMinInteractiveDimension),
        decoration: BoxDecoration(
          color: widget.inlineSubmit ? tokens.surface : tokens.surfaceVariant,
          borderRadius: BorderRadius.circular(widget.inlineSubmit ? 999 : 24),
          border: Border.all(
            color: focus.hasFocus ? tokens.accent : tokens.surfaceBorder,
            width: focus.hasFocus ? 2 : 1,
          ),
        ),
        child: Padding(
          padding: EdgeInsetsDirectional.only(
            start: 16,
            top: widget.inlineSubmit ? 4 : 0,
            end: widget.inlineSubmit ? 4 : 0,
            bottom: widget.inlineSubmit ? 4 : 0,
          ),
          child: Row(
            children: [
              Expanded(
                child: widget.label == null
                    ? field
                    : Semantics(label: widget.label, child: field),
              ),
              ValueListenableBuilder<TextEditingValue>(
                valueListenable: controller,
                builder: (context, value, _) {
                  if (!widget.enabled || value.text.isEmpty) {
                    return const SizedBox.shrink();
                  }
                  return _iconAction(
                    tooltip: strings.clearButtonTooltip,
                    icon: Icons.close_rounded,
                    color: tokens.onSurfaceMuted,
                    onPressed: () {
                      controller.clear();
                      if (widget.onClear case final onClear?) {
                        onClear();
                      } else {
                        widget.onChanged?.call('');
                      }
                    },
                  );
                },
              ),
              _iconAction(
                key: widget.inlineSubmit
                    ? const ValueKey('inline-search-submit')
                    : null,
                tooltip: strings.searchFieldLabel,
                icon: Icons.search_rounded,
                color: tokens.onSurfaceMuted,
                filled: widget.inlineSubmit,
                onPressed: !widget.enabled
                    ? null
                    : () {
                        final submitted = widget.onSubmitted;
                        if (submitted != null &&
                            controller.text.trim().isNotEmpty) {
                          submitted(controller.text);
                        } else {
                          focus.requestFocus();
                        }
                      },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _iconAction({
    Key? key,
    required String tooltip,
    required IconData icon,
    required Color color,
    bool filled = false,
    required VoidCallback? onPressed,
  }) => SizedBox.square(
    dimension: kMinInteractiveDimension,
    child: filled
        ? IconButton.filled(
            key: key,
            tooltip: tooltip,
            onPressed: onPressed,
            visualDensity: VisualDensity.standard,
            icon: Icon(icon, size: 20),
          )
        : IconButton(
            key: key,
            constraints: const BoxConstraints.tightFor(
              width: kMinInteractiveDimension,
              height: kMinInteractiveDimension,
            ),
            visualDensity: VisualDensity.standard,
            tooltip: tooltip,
            onPressed: onPressed,
            icon: Icon(icon, size: 20, color: onPressed == null ? null : color),
          ),
  );
}
