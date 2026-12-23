import 'package:shared_preferences/shared_preferences.dart';
import 'package:package_info_plus/package_info_plus.dart';

import '../models/whats_new_models.dart';
import '../services/whats_new_service.dart';

/// Loads release highlights for the profile entry.
class WhatsNewController {
  Future<WhatsNewRelease?> loadLatest() async {
    final prefs = await SharedPreferences.getInstance();
    final info = await PackageInfo.fromPlatform();
    return WhatsNewService(prefs).fetchRelease(version: info.version);
  }
}
