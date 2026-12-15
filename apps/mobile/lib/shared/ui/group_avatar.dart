import 'package:flutter/material.dart';
import '../../core/theme/app_tokens.dart';

const Map<String, IconData> kGroupIcons = {
  'folder': Icons.folder_rounded,
  'church': Icons.church_rounded,
  'music_note': Icons.music_note_rounded,
  'bolt': Icons.bolt_rounded,
  'menu_book': Icons.menu_book_rounded,
  'favorite': Icons.favorite_rounded,
  'podcasts': Icons.podcasts_rounded,
  'auto_awesome': Icons.auto_awesome_rounded,
  'groups': Icons.groups_rounded,
  'mic': Icons.mic_rounded,
  'headphones': Icons.headphones_rounded,
  'star': Icons.star_rounded,
};

const List<String> kGroupColorKeys = [
  'accent',
  'primary',
  'favourite',
  'watchLater',
  'secondary',
  'tertiary',
];

IconData resolveGroupIcon(String? iconName, {String? fallbackMediaKind}) {
  if (iconName != null && kGroupIcons.containsKey(iconName)) {
    return kGroupIcons[iconName]!;
  }
  switch (fallbackMediaKind?.toUpperCase()) {
    case 'SONG':
      return Icons.music_note_rounded;
    case 'SHORT':
      return Icons.bolt_rounded;
    default:
      return Icons.folder_rounded;
  }
}

Color resolveGroupColor(BuildContext context, String? colorKey) {
  final tokens = context.tokens;
  final cs = Theme.of(context).colorScheme;
  switch (colorKey) {
    case 'primary':
      return cs.primary;
    case 'favourite':
      return tokens.favourite;
    case 'watchLater':
      return tokens.watchLater;
    case 'secondary':
      return cs.secondary;
    case 'tertiary':
      return cs.tertiary;
    case 'accent':
    default:
      return tokens.accent;
  }
}

class GroupAvatar extends StatelessWidget {
  final String? iconName;
  final String? iconColor;
  final String? label;
  final double size;
  final String? fallbackMediaKind;

  const GroupAvatar({
    super.key,
    this.iconName,
    this.iconColor,
    this.label,
    this.size = 32,
    this.fallbackMediaKind,
  });

  @override
  Widget build(BuildContext context) {
    final tint = resolveGroupColor(context, iconColor);
    final icon = resolveGroupIcon(iconName, fallbackMediaKind: fallbackMediaKind);

    return Semantics(
      label: label ?? 'Group',
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          color: tint.withValues(alpha: 0.14),
          borderRadius: BorderRadius.circular(size * 0.3),
          border: Border.all(
            color: tint.withValues(alpha: 0.32),
            width: 1,
          ),
        ),
        alignment: Alignment.center,
        child: Icon(
          icon,
          size: size * 0.56,
          color: tint,
        ),
      ),
    );
  }
}
