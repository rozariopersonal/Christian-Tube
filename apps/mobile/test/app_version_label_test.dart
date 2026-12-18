import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/utils/formatters.dart';

void main() {
  test('app version labels use one prefix and keep prerelease/build details', () {
    for (final raw in ['2.4.0-alpha-21', 'v2.4.0-alpha-21', '  vv2.4.0-alpha-21 ']) {
      expect(Formatters.formatAppVersion(raw), 'v2.4.0-alpha-21');
    }
    expect(Formatters.formatAppVersion('VV2.4.0+310'), 'v2.4.0+310');
    expect(Formatters.formatAppVersion('  '), isEmpty);
    expect(Formatters.formatAppVersion('alpha-3'), 'alpha-3');
    expect(Formatters.formatAppVersion('unknown'), 'unknown');
  });
}
