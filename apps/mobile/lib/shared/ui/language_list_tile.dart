import 'package:flutter/material.dart';

import '../../core/theme/app_tokens.dart';
import 'channel_selection_indicator.dart';
import 'language_meta.dart';

/// One selectable language row inside a language picker: badge, names, native
/// script, item count, and a multi-select checkbox.
class LanguageListTile extends StatelessWidget {
  final String code;
  final bool isSelected;
  final int itemCount;
  final String itemNoun;
  final VoidCallback onTap;

  const LanguageListTile({
    super.key,
    required this.code,
    required this.isSelected,
    required this.itemCount,
    required this.itemNoun,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final meta = LanguageMeta.fromCode(code);

    return Material(
      color: isSelected
          ? tokens.accent.withValues(alpha: 0.08)
          : Colors.transparent,
      borderRadius: BorderRadius.circular(12),
      child: MergeSemantics(
        child: Semantics(
          checked: isSelected,
          child: InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.symmetric(
                horizontal: 12,
                vertical: 10,
              ),
              child: Row(
                children: [
                  Container(
                    width: 38,
                    height: 38,
                    decoration: BoxDecoration(
                      color: isSelected
                          ? tokens.accentText
                          : tokens.surfaceVariant,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(
                        color: isSelected
                            ? tokens.accentText
                            : tokens.surfaceBorder,
                      ),
                    ),
                    alignment: Alignment.center,
                    child: code == 'All'
                        ? Icon(
                            Icons.all_inclusive_rounded,
                            size: 18,
                            color: isSelected
                                ? tokens.onAccent
                                : tokens.onSurface,
                          )
                        : Text(
                            meta.code.toUpperCase(),
                            style: TextStyle(
                              color: isSelected
                                  ? tokens.onAccent
                                  : tokens.onSurface,
                              fontSize: 12,
                              fontWeight: FontWeight.bold,
                              letterSpacing: 0.5,
                            ),
                          ),
                  ),
                  const SizedBox(width: 14),

                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          meta.englishName,
                          style: TextStyle(
                            color: isSelected
                                ? tokens.accentText
                                : tokens.onSurface,
                            fontWeight: isSelected
                                ? FontWeight.bold
                                : FontWeight.w600,
                            fontSize: 14.5,
                          ),
                        ),
                        if (code != 'All' &&
                            meta.nativeName.isNotEmpty &&
                            meta.nativeName != meta.englishName)
                          Padding(
                            padding: const EdgeInsets.only(top: 2),
                            child: Text(
                              meta.nativeName,
                              style: TextStyle(
                                color: tokens.onSurfaceMuted,
                                fontSize: 12,
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),

                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: isSelected
                          ? tokens.accent.withValues(alpha: 0.15)
                          : tokens.surfaceVariant,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: isSelected
                            ? tokens.accent.withValues(alpha: 0.3)
                            : tokens.surfaceBorder,
                      ),
                    ),
                    child: Text(
                      '$itemCount ${countNoun(itemNoun, itemCount)}',
                      style: TextStyle(
                        color: isSelected
                            ? tokens.accentText
                            : tokens.onSurfaceMuted,
                        fontSize: 11,
                        fontWeight: isSelected
                            ? FontWeight.bold
                            : FontWeight.w500,
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),

                  ChannelSelectionIndicator(selected: isSelected),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
