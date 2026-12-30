import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/group_avatar.dart';
import '../models/audio_series.dart';

import '../../../shared/ui/pill_search_field.dart';

/// Fullscreen audio catalog search. Choosing a series returns it to the caller.
class AudioSearchScreen extends StatefulWidget {
  const AudioSearchScreen({super.key, required this.allSeries});

  final List<AudioSeries> allSeries;

  static Future<AudioSeries?> show(
    BuildContext context,
    List<AudioSeries> allSeries,
  ) => Navigator.of(context).push<AudioSeries>(
    MaterialPageRoute(builder: (_) => AudioSearchScreen(allSeries: allSeries)),
  );

  @override
  State<AudioSearchScreen> createState() => _AudioSearchScreenState();
}

class _AudioSearchScreenState extends State<AudioSearchScreen> {
  String query = '';

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return Scaffold(
      backgroundColor: tokens.background,
      appBar: AppBar(
        automaticallyImplyLeading: false,
        backgroundColor: tokens.background,
        toolbarHeight: 64,
        titleSpacing: 0,
        title: MaxWidthBox(
          child: Padding(
            padding: const EdgeInsetsDirectional.only(end: 16),
            child: PillSearchField(
              autofocus: true,
              hintText: 'Search sermons, series, topics...',
              onChanged: (value) => setState(() => query = value),
            ),
          ),
        ),
      ),
      body: _buildList(context),
    );
  }

  Widget _buildList(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final allSeries = widget.allSeries;
    final clean = query.trim().toLowerCase();
    final results = clean.isEmpty
        ? allSeries.take(15).toList()
        : allSeries.where((s) {
            return s.title.toLowerCase().contains(clean) ||
                s.category.toLowerCase().contains(clean) ||
                s.speaker.toLowerCase().contains(clean) ||
                s.description.toLowerCase().contains(clean);
          }).toList();

    if (results.isEmpty) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.search_off, size: 48, color: tokens.onSurfaceMuted),
            const SizedBox(height: 12),
            Text(
              'No audio series found for "$query"',
              style: theme.textTheme.bodyMedium?.copyWith(
                color: tokens.onSurfaceMuted,
              ),
            ),
          ],
        ),
      );
    }

    return Material(
      color: tokens.background,
      child: MaxWidthBox(
        child: ListView.separated(
          padding: const EdgeInsets.symmetric(vertical: 8),
          itemCount: results.length,
          separatorBuilder: (_, __) =>
              Divider(color: tokens.surfaceBorder, height: 1),
          itemBuilder: (context, index) {
            final s = results[index];
            return ListTile(
              leading:
                  (s.coverUrl == null || s.coverUrl!.isEmpty) &&
                      s.groupIconName != null
                  ? GroupAvatar(
                      iconName: s.groupIconName,
                      iconColor: s.groupIconColor,
                      label: s.title,
                      size: 48,
                    )
                  : ClipRRect(
                      borderRadius: BorderRadius.circular(8),
                      child: Container(
                        width: 48,
                        height: 48,
                        color: tokens.surfaceVariant,
                        child: s.coverUrl != null && s.coverUrl!.isNotEmpty
                            ? CachedNetworkImage(
                                imageUrl: s.coverUrl!,
                                fit: BoxFit.cover,
                                errorWidget: (_, __, ___) => Icon(
                                  Icons.headphones,
                                  color: theme.colorScheme.primary,
                                ),
                              )
                            : Icon(
                                Icons.headphones,
                                color: theme.colorScheme.primary,
                              ),
                      ),
                    ),
              title: Text(
                s.title,
                maxLines: 2,
                softWrap: true,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodyMedium?.copyWith(
                  fontWeight: FontWeight.bold,
                  color: tokens.onSurface,
                ),
              ),
              subtitle: Text(
                [
                  s.category,
                  '${s.trackCount} Tracks',
                  if (s.speaker.isNotEmpty) s.speaker,
                ].join(' • '),
                style: theme.textTheme.bodySmall?.copyWith(
                  color: tokens.onSurfaceMuted,
                ),
              ),
              onTap: () => Navigator.of(context).pop(s),
            );
          },
        ),
      ),
    );
  }
}
