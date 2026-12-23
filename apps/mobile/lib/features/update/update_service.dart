import 'dart:convert';
import 'dart:io';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:open_filex/open_filex.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:path_provider/path_provider.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:android_package_installer/android_package_installer.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/config/app_config.dart';
import 'widgets/update_dialog.dart';
import 'services/required_update_policy.dart';
import '../whats_new/models/whats_new_models.dart';
import '../whats_new/services/whats_new_range.dart';

class UpdateService {
  static String get releasesApiUrl => AppConfig.isBeta
      ? 'https://api.github.com/repos/${AppConfig.releasesRepo}/releases?per_page=25'
      : 'https://api.github.com/repos/${AppConfig.releasesRepo}/releases/latest';

  static final FlutterLocalNotificationsPlugin _notifications =
      FlutterLocalNotificationsPlugin();

  static bool _notificationsInitialized = false;

  static Future<void> _initNotifications() async {
    if (_notificationsInitialized) return;
    try {
      final androidSettings =
          AndroidInitializationSettings(AppConfig.androidNotificationIcon);
      final initSettings = InitializationSettings(android: androidSettings);
      await _notifications.initialize(
        initSettings,
        onDidReceiveNotificationResponse: (response) async {
          final apkPath = response.payload;
          if (apkPath != null && apkPath.isNotEmpty) {
            await launchApkInstaller(apkPath, '');
          }
        },
      );
      _notificationsInitialized = true;
    } catch (e) {
      debugPrint('Notifications init failed: $e');
    }
  }

  static Future<void> _showInstallReadyNotification(String apkPath) async {
    try {
      await _initNotifications();
      const androidDetails = AndroidNotificationDetails(
        'update_channel',
        'App Updates',
        channelDescription: 'Notifies when an update is ready to install',
        importance: Importance.high,
        priority: Priority.high,
        ongoing: false,
        autoCancel: true,
        icon: '@mipmap/ic_launcher',
      );
      const details = NotificationDetails(android: androidDetails);
      await _notifications.show(
        42,
        '${AppConfig.appName} update ready to install',
        'Tap to install the downloaded update.',
        details,
        payload: apkPath,
      );
    } catch (e) {
      debugPrint('Notification display failed: $e');
    }
  }

  /// Compares two semver strings (e.g. 'v1.28.1-beta.2' vs 'v1.28.1-beta.1' or '1.29.0' vs '1.29.0-beta.5').
  /// Complies with SemVer 2.0.0 precedence rules including pre-releases.
  /// Returns true if [latestVersion] is strictly newer than [currentVersion].
  static bool isNewerVersion(String latestVersion, String currentVersion) {
    try {
      final cleanLatest = latestVersion.trim().replaceAll(RegExp(r'^[vV]'), '');
      final cleanCurrent = currentVersion.trim().replaceAll(RegExp(r'^[vV]'), '');

      if (cleanLatest.isEmpty || cleanCurrent.isEmpty) return false;

      // Strip build metadata (+...)
      final latestNoBuild = cleanLatest.split('+').first.trim();
      final currentNoBuild = cleanCurrent.split('+').first.trim();

      // Split base (MAJOR.MINOR.PATCH) from prerelease (-beta.1)
      final latestDash = latestNoBuild.indexOf('-');
      final currentDash = currentNoBuild.indexOf('-');

      final latestBase = latestDash != -1 ? latestNoBuild.substring(0, latestDash) : latestNoBuild;
      final latestPre = latestDash != -1 ? latestNoBuild.substring(latestDash + 1) : null;

      final currentBase = currentDash != -1 ? currentNoBuild.substring(0, currentDash) : currentNoBuild;
      final currentPre = currentDash != -1 ? currentNoBuild.substring(currentDash + 1) : null;

      final latestParts = latestBase.split('.').map((e) => int.tryParse(e) ?? 0).toList();
      final currentParts = currentBase.split('.').map((e) => int.tryParse(e) ?? 0).toList();

      final maxLen = latestParts.length > currentParts.length ? latestParts.length : currentParts.length;

      for (int i = 0; i < maxLen; i++) {
        final l = i < latestParts.length ? latestParts[i] : 0;
        final c = i < currentParts.length ? currentParts[i] : 0;
        if (l > c) return true;
        if (l < c) return false;
      }

      // Base versions are equal.
      // SemVer Rule: A normal version has higher precedence than a pre-release version.
      if (latestPre == null && currentPre != null) {
        // e.g. latest is 1.29.0 (stable), current is 1.29.0-beta.2 -> latest is newer!
        return true;
      }
      if (latestPre != null && currentPre == null) {
        // e.g. latest is 1.29.0-beta.2, current is 1.29.0 (stable) -> latest is older.
        return false;
      }
      if (latestPre != null && currentPre != null) {
        // Both are prereleases. Compare prerelease dot/hyphen-separated identifiers.
        final lSegments = latestPre.split(RegExp(r'[.-]'));
        final cSegments = currentPre.split(RegExp(r'[.-]'));
        final minLen = lSegments.length < cSegments.length ? lSegments.length : cSegments.length;

        for (int i = 0; i < minLen; i++) {
          final lSeg = lSegments[i];
          final cSeg = cSegments[i];
          if (lSeg == cSeg) continue;

          final lNum = int.tryParse(lSeg);
          final cNum = int.tryParse(cSeg);

          if (lNum != null && cNum != null) {
            return lNum > cNum;
          }
          if (lNum != null && cNum == null) {
            return false;
          }
          if (lNum == null && cNum != null) {
            return true;
          }
          return lSeg.compareTo(cSeg) > 0;
        }

        if (lSegments.length != cSegments.length) {
          return lSegments.length > cSegments.length;
        }
      }

      // If both base and prerelease are identical, check build numbers
      final latestBuild = _extractBuildNumber(latestVersion);
      final currentBuild = _extractBuildNumber(currentVersion);
      if (latestBuild != null && currentBuild != null) {
        return latestBuild > currentBuild;
      }

      return false;
    } catch (_) {
      return latestVersion.trim() != currentVersion.trim();
    }
  }

  static int? _extractBuildNumber(String version) {
    if (version.contains('+')) {
      final part = version.split('+').last.trim();
      return int.tryParse(part);
    }
    return null;
  }

  static Future<Map<String, dynamic>?>? _checking;
  static DateTime? _checkedAt;
  static Map<String, dynamic>? _lastResult;

  static Future<Map<String, dynamic>?> checkForUpdate() {
    final now = DateTime.now();
    if (_checkedAt != null && now.difference(_checkedAt!) < const Duration(minutes: 5)) {
      return Future.value(_lastResult);
    }
    return _checking ??= _checkForUpdate().then((result) {
      _lastResult = result;
      _checkedAt = DateTime.now();
      return result;
    }).whenComplete(() => _checking = null);
  }

  static Future<Map<String, dynamic>?> _checkForUpdate() async {
    if (kIsWeb) return null;
    try {
      String currentVersion = AppConfig.version;
      try {
        final packageInfo = await PackageInfo.fromPlatform();
        if (packageInfo.version.isNotEmpty) {
          currentVersion = packageInfo.version;
        }
      } catch (e) {
        debugPrint('PackageInfo error: $e');
      }

      final dio = Dio(
        BaseOptions(
          connectTimeout: const Duration(seconds: 10),
          receiveTimeout: const Duration(seconds: 15),
          headers: {
            'Accept': 'application/vnd.github.v3+json',
            'User-Agent': '${AppConfig.appName}/$currentVersion (Android)',
          },
        ),
      );

      return await checkReleaseWithClient(
        dio,
        currentVersion,
        releasesUrl: releasesApiUrl,
        channel: AppConfig.channel,
        isBeta: AppConfig.isBeta,
        apkFileName: AppConfig.apkFileName,
        appName: AppConfig.appName,
      );
    } catch (e) {
      debugPrint('Update check failed: $e');
      rethrow;
    }
  }

  @visibleForTesting
  static Future<Map<String, dynamic>?> checkReleaseWithClient(
    Dio dio,
    String currentVersion, {
    required String releasesUrl,
    required String channel,
    required bool isBeta,
    required String apkFileName,
    required String appName,
  }) async {
    final response = await dio.get(releasesUrl);

    if (response.statusCode == 200 && response.data != null) {
      final rawData = response.data is String
          ? jsonDecode(response.data as String)
          : response.data;

      final List<dynamic> releaseCandidates = rawData is List
          ? rawData
          : (rawData is Map ? [rawData] : []);

      final selected = selectUpdateRelease(
        releaseCandidates,
        currentVersion,
        channel: channel,
        isBeta: isBeta,
        apkFileName: apkFileName,
        appName: appName,
      );
      if (selected != null &&
          selected['mandatory'] != true &&
          selected['historyUrl'] is String) {
        await _loadVersionHighlights(dio, selected, currentVersion);
      }
      return selected;
    }
    return null;
  }

  static Future<void> _loadVersionHighlights(
    Dio client,
    Map<String, dynamic> update,
    String currentVersion,
  ) async {
    try {
      final response = await client.get<dynamic>(
        update['historyUrl'] as String,
        options: Options(
          responseType: ResponseType.json,
          receiveTimeout: const Duration(seconds: 4),
        ),
      ).timeout(const Duration(seconds: 5));
      final raw = response.data is String ? jsonDecode(response.data as String) : response.data;
      if (raw is! Map || raw['releases'] is! List) return;
      final releases = (raw['releases'] as List)
          .whereType<Map<String, dynamic>>()
          .map(WhatsNewRelease.fromJson)
          .toList();
      final range = whatsNewRange(
        releases,
        previousVersion: currentVersion,
        currentVersion: update['latestVersion'] as String,
      );
      if (range == null) return;
      final items = [...range.items]
        ..sort((a, b) => a.important == b.important
            ? a.badge.priority.compareTo(b.badge.priority)
            : a.important ? -1 : 1);
      update['highlights'] = items
          .take(3)
          .map((item) => item.summary.isEmpty ? item.title : '${item.title} — ${item.summary}')
          .toList();
    } catch (_) {
      // The release body remains available when the history asset cannot load.
    }
  }

  /// Selects the newest compatible release for [channel] (`alpha`, `beta`, `prod`).
  @visibleForTesting
  static Map<String, dynamic>? selectUpdateRelease(
    List<dynamic> releaseCandidates,
    String currentVersion, {
    required String channel,
    required bool isBeta,
    required String apkFileName,
    String appName = 'ChristianApp',
  }) {
    final normalizedChannel = channel.toLowerCase();
    final isAlphaChannel = normalizedChannel == 'alpha' || normalizedChannel == 'dev';
    final isBetaChannel =
        normalizedChannel == 'beta' || normalizedChannel == 'staging' || (!isAlphaChannel && isBeta);

    for (final item in releaseCandidates) {
      if (item is! Map) continue;
      if (item['draft'] == true) continue;

      // In production mode, skip pre-releases
      if (!isAlphaChannel && !isBetaChannel && item['prerelease'] == true) {
        continue;
      }

      final latestTag = item['tag_name'] as String?;
      if (latestTag == null) continue;

      final lowerTag = latestTag.trim().toLowerCase();
      if (lowerTag == 'alpha-latest' || lowerTag == 'beta-latest') continue;

      if (isAlphaChannel) {
        final isVersionedAlpha = RegExp(
          r'^v?\d+\.\d+\.\d+-(?:alpha|dev)[.-]\d+(?:\+\d+)?$',
        ).hasMatch(lowerTag);
        if (isVersionedAlpha) {
          if (!isNewerVersion(latestTag, currentVersion)) continue;
        } else {
          final legacyMatch = RegExp(r'^(?:alpha|dev)-(\d+)$').firstMatch(lowerTag);
          if (legacyMatch == null) continue;
          final cleanCur = currentVersion.trim().toLowerCase();
          final isLegacyCurrent =
              cleanCur.startsWith('0.0.0-') || cleanCur.startsWith('alpha-') || cleanCur.startsWith('dev-');
          if (!isLegacyCurrent) continue;
          final latestBuild = int.tryParse(legacyMatch.group(1) ?? '') ?? 0;
          final currentBuildStr = currentVersion.contains('+') ? currentVersion.split('+').last : '';
          final currentBuild = int.tryParse(currentBuildStr) ?? 0;
          if (latestBuild <= currentBuild) continue;
        }
      } else {
        if (lowerTag.startsWith('alpha-') ||
            lowerTag.startsWith('dev-') ||
            RegExp(r'-(?:alpha|dev)(?:[.-]|$)').hasMatch(lowerTag)) {
          continue;
        }
        if (!isNewerVersion(latestTag, currentVersion)) continue;
      }

      final assets = item['assets'] as List<dynamic>? ?? [];
      dynamic apkAsset;

      // 1. Look for instance-configured APK name (e.g. christian-app-alpha.apk, christian-app-beta.apk, christian-app.apk)
      for (final a in assets) {
        if (a is Map) {
          final name = a['name']?.toString().toLowerCase() ?? '';
          if (name == apkFileName.toLowerCase()) {
            apkAsset = a;
            break;
          }
        }
      }

      // 2. Fallback matching channel
      if (apkAsset == null) {
        for (final a in assets) {
          if (a is Map) {
            final name = a['name']?.toString().toLowerCase() ?? '';
            if (name.endsWith('.apk')) {
              if (isAlphaChannel && (name.contains('alpha') || name.contains('dev'))) {
                apkAsset = a;
                break;
              } else if (isBetaChannel && (name.contains('beta') || name.contains('staging'))) {
                apkAsset = a;
                break;
              } else if (!isAlphaChannel &&
                  !isBetaChannel &&
                  !name.contains('alpha') &&
                  !name.contains('dev') &&
                  !name.contains('beta') &&
                  !name.contains('staging')) {
                apkAsset = a;
                break;
              }
            }
          }
        }
      }

      if (apkAsset != null && apkAsset is Map) {
        final notes = item['body'] as String? ?? '';
        final minimum = RequiredUpdatePolicy.minimumFromNotes(notes);
        String? historyUrl;
        for (final asset in assets) {
          if (asset is Map && asset['name'] == 'whats_new_history.json') {
            historyUrl = asset['browser_download_url'] as String?;
          }
        }
        return {
          'hasUpdate': true,
          'currentVersion': currentVersion.startsWith('v') ? currentVersion : 'v$currentVersion',
          'latestVersion': latestTag.startsWith('v') ||
                  (isAlphaChannel && RegExp(r'^(?:alpha|dev)-\d+$', caseSensitive: false).hasMatch(latestTag.trim()))
              ? latestTag
              : 'v$latestTag',
          'title': item['name'] ?? '$appName $latestTag',
          'downloadUrl': apkAsset['browser_download_url'] ?? '',
          'sizeBytes': apkAsset['size'] ?? 0,
          'releaseNotes': notes,
          'historyUrl': historyUrl,
          'minimumSupportedVersion': minimum,
          'mandatory': RequiredUpdatePolicy.requiresUpdate(
            current: currentVersion,
            available: latestTag,
            minimum: minimum,
          ),
          'releaseUrl': item['html_url'] ?? '',
        };
      }
    }
    return null;
  }

  static Future<void> showUpdatePopup(BuildContext context, Map<String, dynamic> updateData) async {
    if (kIsWeb) return;
    return UpdateDialog.show(context, updateData);
  }

  static Future<void> openInBrowser(String url) async {
    if (url.isEmpty) return;
    try {
      final uri = Uri.parse(url);
      if (await canLaunchUrl(uri)) {
        await launchUrl(uri, mode: LaunchMode.externalApplication);
      }
    } catch (e) {
      debugPrint('Failed to open browser URL: $e');
    }
  }

  static Future<String> getApkSavePath() async {
    Directory? dir;
    try {
      dir = await getTemporaryDirectory();
    } catch (_) {}

    try {
      dir ??= await getApplicationDocumentsDirectory();
    } catch (_) {}

    try {
      dir ??= await getExternalStorageDirectory();
    } catch (_) {}

    final safeDir = dir?.path ?? '/sdcard/Download';
    return '$safeDir/${AppConfig.appName.toLowerCase().replaceAll(' ', '_')}_update.apk';
  }

  static Future<void> launchApkInstaller(String savePath, String downloadUrl) async {
    try {
      final file = File(savePath);
      if (!await file.exists() || await file.length() == 0) {
        debugPrint('Downloaded APK file not found at $savePath');
        if (downloadUrl.isNotEmpty) {
          await openInBrowser(downloadUrl);
        }
        return;
      }

      if (Platform.isAndroid) {
        // 1. Check and request install unknown apps permission
        try {
          final status = await Permission.requestInstallPackages.status;
          if (!status.isGranted) {
            final res = await Permission.requestInstallPackages.request();
            debugPrint('Install packages permission requested: $res');
            if (res.isPermanentlyDenied) {
              await openAppSettings();
            }
          }
        } catch (e) {
          debugPrint('Permission.requestInstallPackages check error: $e');
        }

        // 2. Primary method: OpenFilex intent with FileProvider (invokes system package installer UI immediately)
        try {
          debugPrint('Launching system installer via OpenFilex for $savePath');
          final result = await OpenFilex.open(
            savePath,
            type: 'application/vnd.android.package-archive',
          );
          debugPrint('OpenFilex result type: ${result.type}, message: ${result.message}');
          if (result.type == ResultType.done) {
            return;
          }
        } catch (e) {
          debugPrint('OpenFilex error: $e, trying AndroidPackageInstaller fallback...');
        }

        // 3. Secondary method: AndroidPackageInstaller native session
        try {
          debugPrint('Attempting installation with AndroidPackageInstaller...');
          final code = await AndroidPackageInstaller.installApk(apkFilePath: savePath);
          debugPrint('AndroidPackageInstaller response code: $code');
          if (code == 0 || code == 1) {
            return;
          }
        } catch (e) {
          debugPrint('AndroidPackageInstaller failed: $e');
        }
      }

      // 4. Fallback method: Open in browser
      if (downloadUrl.isNotEmpty) {
        debugPrint('Direct installer failed, opening browser fallback: $downloadUrl');
        await openInBrowser(downloadUrl);
      }
    } catch (e) {
      debugPrint('Direct installer error: $e, opening browser fallback...');
      if (downloadUrl.isNotEmpty) {
        await openInBrowser(downloadUrl);
      }
    }
  }

  static Future<void> downloadAndInstallApkWithProgress({
    required String downloadUrl,
    CancelToken? cancelToken,
    required Function(int received, int total) onProgress,
    required Function(String savePath) onComplete,
    required Function(String error) onError,
    void Function(bool isRetrying)? onRetryStateChange,
    Duration maxRetryDuration = const Duration(seconds: 60),
    Duration retryDelay = const Duration(seconds: 3),
    Dio? dioOverride,
  }) async {
    final stopwatch = Stopwatch()..start();
    final savePath = await getApkSavePath();
    int attempt = 0;
    dynamic lastError;

    while (true) {
      if (cancelToken?.isCancelled ?? false) {
        return;
      }

      attempt++;
      try {
        final file = File(savePath);
        if (await file.exists()) {
          try {
            await file.delete();
          } catch (_) {}
        }

        final dio = dioOverride ??
            Dio(
              BaseOptions(
                connectTimeout: const Duration(seconds: 15),
                receiveTimeout: const Duration(minutes: 5),
                headers: {
                  'User-Agent': '${AppConfig.appName}/${AppConfig.version} (Android)',
                },
              ),
            );

        await dio.download(
          downloadUrl,
          savePath,
          cancelToken: cancelToken,
          deleteOnError: true,
          onReceiveProgress: (received, total) {
            onProgress(received, total);
          },
        );

        onRetryStateChange?.call(false);
        onComplete(savePath);

        // Safe notification show (never crashes or aborts installer)
        try {
          await _showInstallReadyNotification(savePath);
        } catch (notifErr) {
          debugPrint('Could not post notification: $notifErr');
        }

        // Launch installer immediately
        await launchApkInstaller(savePath, downloadUrl);
        return;
      } catch (e) {
        if ((e is DioException && CancelToken.isCancel(e)) ||
            (cancelToken?.isCancelled ?? false)) {
          return;
        }

        lastError = e;
        debugPrint('Direct install download attempt $attempt failed: $e');

        // Check if error is non-retryable (e.g. 404, 403, 401)
        if (e is DioException) {
          final statusCode = e.response?.statusCode;
          if (statusCode != null &&
              statusCode >= 400 &&
              statusCode < 500 &&
              statusCode != 408 &&
              statusCode != 429) {
            debugPrint('Non-retryable HTTP error $statusCode encountered, aborting retry loop.');
            onRetryStateChange?.call(false);
            onError('The update file is currently unavailable. You can download the update directly via browser.');
            return;
          }
        }

        // Retry silently for about 1 minute
        final elapsed = stopwatch.elapsed;
        if (elapsed < maxRetryDuration) {
          onRetryStateChange?.call(true);
          final remaining = maxRetryDuration - elapsed;
          final waitDuration = remaining < retryDelay ? remaining : retryDelay;

          debugPrint(
            'Retrying silently in ${waitDuration.inSeconds}s '
            '(attempt $attempt, ${elapsed.inSeconds}s elapsed)...',
          );

          if (cancelToken != null) {
            await Future.any([
              Future.delayed(waitDuration),
              cancelToken.whenCancel,
            ]);
            if (cancelToken.isCancelled) return;
          } else {
            await Future.delayed(waitDuration);
          }
          continue;
        }

        // Silent retry window exhausted
        debugPrint('Silent retry window ($maxRetryDuration) exhausted after $attempt attempts. Last error: $lastError');
        onRetryStateChange?.call(false);
        onError('Download could not be completed. Please check your internet connection and try again.');
        return;
      }
    }
  }

  static Future<void> downloadAndInstallApk({
    required String downloadUrl,
    required Function(double progress) onProgress,
    required Function(String savePath) onComplete,
    required Function(String error) onError,
  }) async {
    return downloadAndInstallApkWithProgress(
      downloadUrl: downloadUrl,
      onProgress: (received, total) {
        if (total > 0) {
          onProgress(received / total);
        }
      },
      onComplete: onComplete,
      onError: onError,
    );
  }
}
