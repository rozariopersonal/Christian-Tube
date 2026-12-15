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
  });
}
