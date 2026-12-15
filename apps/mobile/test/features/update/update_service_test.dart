import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/update/update_service.dart';

void main() {
  final sampleReleases = [
    {
      'tag_name': 'alpha-latest',
      'prerelease': true,
      'draft': false,
      'body': 'Rolling alpha',
      'assets': [
        {
          'name': 'christian-app-alpha.apk',
          'browser_download_url': 'https://example.com/alpha-latest.apk',
          'size': 100,
        },
      ],
    },
    {
      'tag_name': 'alpha-420',
      'prerelease': true,
      'draft': false,
      'body': 'Alpha build 420',
      'assets': [
        {
          'name': 'christian-app-alpha.apk',
          'browser_download_url': 'https://example.com/alpha-420.apk',
          'size': 101,
        },
      ],
    },
    {
      'tag_name': 'v2.0.0-beta.1',
      'prerelease': true,
      'draft': false,
      'body': 'Beta RC1',
      'assets': [
        {
          'name': 'christian-app-beta.apk',
          'browser_download_url': 'https://example.com/beta-1.apk',
          'size': 200,
        },
      ],
    },
    {
      'tag_name': 'v2.0.0',
      'prerelease': false,
      'draft': false,
      'body': 'Production 2.0.0',
      'assets': [
        {
          'name': 'christian-app.apk',
          'browser_download_url': 'https://example.com/prod-2.0.0.apk',
          'size': 300,
        },
      ],
    },
  ];

  group('UpdateService.selectUpdateRelease', () {
    test('alpha channel selects newer alpha-<build> and ignores beta/prod', () {
      final result = UpdateService.selectUpdateRelease(
        sampleReleases,
        '0.0.0-alpha.410+410',
        channel: 'alpha',
        isBeta: true,
        apkFileName: 'christian-app-alpha.apk',
      );
      expect(result, isNotNull);
      expect(result!['latestVersion'], 'alpha-420');
      expect(result['downloadUrl'], 'https://example.com/alpha-420.apk');

      final upToDate = UpdateService.selectUpdateRelease(
        sampleReleases,
        '0.0.0-alpha.420+420',
        channel: 'alpha',
        isBeta: true,
        apkFileName: 'christian-app-alpha.apk',
      );
      expect(upToDate, isNull);
    });

    test('beta channel selects newer beta prerelease and ignores alpha/prod', () {
      final result = UpdateService.selectUpdateRelease(
        sampleReleases,
        '2.0.0-beta.0+52',
        channel: 'beta',
        isBeta: true,
        apkFileName: 'christian-app-beta.apk',
      );
      expect(result, isNotNull);
      expect(result!['latestVersion'], 'v2.0.0-beta.1');
      expect(result['downloadUrl'], 'https://example.com/beta-1.apk');
    });

    test('prod channel selects stable release and skips prereleases', () {
      final result = UpdateService.selectUpdateRelease(
        sampleReleases,
        '1.9.0+50',
        channel: 'prod',
        isBeta: false,
        apkFileName: 'christian-app.apk',
      );
      expect(result, isNotNull);
      expect(result!['latestVersion'], 'v2.0.0');
      expect(result['downloadUrl'], 'https://example.com/prod-2.0.0.apk');
    });

    test('alpha channel selects versioned vX.Y.Z-alpha-N and upgrades legacy 0.0.0-alpha', () {
      final versionedReleases = [
        {
          'tag_name': 'v2.1.0-alpha-10',
          'prerelease': true,
          'draft': false,
          'body': 'Alpha 2.1.0 #10',
          'assets': [
            {
              'name': 'christian-app-alpha.apk',
              'browser_download_url': 'https://example.com/alpha-2.1.0-10.apk',
              'size': 120,
            },
          ],
        },
        ...sampleReleases,
      ];

      final fromLegacy = UpdateService.selectUpdateRelease(
        versionedReleases,
        '0.0.0-alpha.853+853',
        channel: 'alpha',
        isBeta: true,
        apkFileName: 'christian-app-alpha.apk',
      );
      expect(fromLegacy, isNotNull);
      expect(fromLegacy!['latestVersion'], 'v2.1.0-alpha-10');

      final fromOlderAlpha = UpdateService.selectUpdateRelease(
        versionedReleases,
        '2.1.0-alpha-2',
        channel: 'alpha',
        isBeta: true,
        apkFileName: 'christian-app-alpha.apk',
      );
      expect(fromOlderAlpha, isNotNull);
      expect(fromOlderAlpha!['latestVersion'], 'v2.1.0-alpha-10');

      final upToDate = UpdateService.selectUpdateRelease(
        versionedReleases,
        '2.1.0-alpha-10',
        channel: 'alpha',
        isBeta: true,
        apkFileName: 'christian-app-alpha.apk',
      );
      expect(upToDate, isNull);

      final betaIgnoresVersionedAlpha = UpdateService.selectUpdateRelease(
        versionedReleases,
        '2.0.0-beta.1',
        channel: 'beta',
        isBeta: true,
        apkFileName: 'christian-app-beta.apk',
      );
      expect(betaIgnoresVersionedAlpha, isNull);
    });
  });

  group('UpdateService.isNewerVersion', () {
    test('compares hyphen-separated and dot-separated alpha prereleases numerically', () {
      expect(UpdateService.isNewerVersion('v2.0.0-alpha-10', '2.0.0-alpha-2'), isTrue);
      expect(UpdateService.isNewerVersion('v2.0.0-alpha-2', '2.0.0-alpha-10'), isFalse);
      expect(UpdateService.isNewerVersion('v2.2.1-alpha-0', '2.0.0-alpha-9'), isTrue);
      expect(UpdateService.isNewerVersion('v2.0.0-beta.0', '2.0.0-alpha-3'), isTrue);
      expect(UpdateService.isNewerVersion('v2.0.0', '2.0.0-alpha-3'), isTrue);
    });
  });
}
