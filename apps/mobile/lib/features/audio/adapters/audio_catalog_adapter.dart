import '../models/audio_catalog_models.dart';
import '../models/audio_series.dart';

/// Contract for audio catalog data sources (remote backend, SQLite offline
/// mirror). Follows the books feature's adapter pattern so the catalog service
/// stays a thin facade.
abstract class AudioCatalogAdapter {
  Future<AudioCatalog> fetchCatalog({bool forceRefresh = false});

  Future<AudioSeries?> fetchSeries(String seriesId, {bool forceRefresh = false});

  Future<AudioSearchResult> search(
    String query, {
    AudioFilterDraft? filter,
    int limit = 20,
  });

  /// Whether this adapter holds real, usable data. Remote is always ready;
  /// a SQLite mirror is ready only after it has been synced. Offline fallbacks
  /// check this before reading so an empty mirror is never created or served.
  Future<bool> get isReady async => true;
}
