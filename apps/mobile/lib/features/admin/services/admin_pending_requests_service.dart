import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import '../../../../core/api/api_client.dart';

/// Tracks pending channel + video request counts for signed-in admins.
class AdminPendingRequestsService extends ChangeNotifier {
  static final AdminPendingRequestsService instance =
      AdminPendingRequestsService._();
  AdminPendingRequestsService._();

  int _channelRequests = 0;
  int _videoRequests = 0;
  bool _loading = false;

  int get channelRequests => _channelRequests;
  int get videoRequests => _videoRequests;
  int get total => _channelRequests + _videoRequests;

  Future<void> refresh({Dio? dio}) async {
    if (_loading) return;
    _loading = true;
    try {
      final client = dio ?? ApiClient().dio;
      final resp = await client.get('/channels/requests/summary');
      final data = resp.data;
      if (data is Map<String, dynamic>) {
        final nextChannels = (data['channelRequests'] as num?)?.toInt() ?? 0;
        final nextVideos = (data['videoRequests'] as num?)?.toInt() ?? 0;
        if (nextChannels != _channelRequests || nextVideos != _videoRequests) {
          _channelRequests = nextChannels;
          _videoRequests = nextVideos;
          notifyListeners();
        }
      }
    } catch (e) {
      debugPrint('AdminPendingRequestsService refresh failed: $e');
    } finally {
      _loading = false;
    }
  }

  void clear() {
    if (_channelRequests == 0 && _videoRequests == 0) return;
    _channelRequests = 0;
    _videoRequests = 0;
    notifyListeners();
  }

  @visibleForTesting
  void setCountsForTesting(int channelRequests, int videoRequests) {
    _channelRequests = channelRequests;
    _videoRequests = videoRequests;
    notifyListeners();
  }
}
