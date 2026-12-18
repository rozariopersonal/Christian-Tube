import 'package:flutter/widgets.dart';

import '../../../core/services/user_preference_service.dart';
import 'help_strings.dart';
import 'help_strings_en.dart';
import 'help_strings_hi.dart';
import 'help_strings_kn.dart';
import 'help_strings_ml.dart';
import 'help_strings_ta.dart';
import 'help_strings_te.dart';

/// Resolves the appropriate [HelpStrings] bundle based on explicit user
/// override, device locale, and preferred content languages.
class HelpStringsResolver {
  const HelpStringsResolver._();

  static const Set<String> supportedCodes = {
    'en',
    'hi',
    'ta',
    'te',
    'kn',
    'ml',
  };

  static const Set<String> _nonEnglishSupportedCodes = {
    'hi',
    'ta',
    'te',
    'kn',
    'ml',
  };

  /// Help follows the first saved Profile language, including English.
  static HelpStrings forProfileLanguages(List<String> languages) =>
      forCode(languages.isEmpty ? 'en' : languages.first);

  /// Returns the [HelpStrings] implementation for [code].
  ///
  /// Supports `en`, `hi`, `ta`, `te`, `kn`, and `ml`, falling back to
  /// [HelpStringsEn] for any unrecognized language code.
  static HelpStrings forCode(String code) {
    switch (_normalizeCode(code)) {
      case 'hi':
        return const HelpStringsHi();
      case 'ta':
        return const HelpStringsTa();
      case 'te':
        return const HelpStringsTe();
      case 'kn':
        return const HelpStringsKn();
      case 'ml':
        return const HelpStringsMl();
      case 'en':
      default:
        return const HelpStringsEn();
    }
  }

  /// Resolves the best supported language code using the priority order:
  /// 1. Explicit [overrideLangCode] if supported.
  /// 2. Non-English [deviceLocale] if supported.
  /// 3. First non-English supported language in [preferredContentLanguages].
  /// 4. Fallback to `'en'`.
  static String resolveLanguageCode({
    String? overrideLangCode,
    Locale? deviceLocale,
    List<String>? preferredContentLanguages,
  }) {
    if (overrideLangCode != null) {
      final normalizedOverride = _normalizeCode(overrideLangCode);
      if (supportedCodes.contains(normalizedOverride)) {
        return normalizedOverride;
      }
    }

    if (deviceLocale != null) {
      final deviceCode = _normalizeCode(deviceLocale.languageCode);
      if (supportedCodes.contains(deviceCode) && deviceCode != 'en') {
        return deviceCode;
      }
    }

    if (preferredContentLanguages != null) {
      for (final raw in preferredContentLanguages) {
        final code = _normalizeCode(raw);
        if (_nonEnglishSupportedCodes.contains(code)) {
          return code;
        }
      }
    }

    return 'en';
  }

  /// Resolves [HelpStrings] for the given [context], safely reading
  /// `UserPreferenceService.instance.preferences.languages` when
  /// [preferredContentLanguages] is omitted.
  static HelpStrings of(
    BuildContext context, {
    String? overrideLangCode,
    List<String>? preferredContentLanguages,
  }) {
    final deviceLocale = Localizations.maybeLocaleOf(context);
    final languages = preferredContentLanguages ?? _safePreferredLanguages();
    final code = resolveLanguageCode(
      overrideLangCode: overrideLangCode,
      deviceLocale: deviceLocale,
      preferredContentLanguages: languages,
    );
    return forCode(code);
  }

  static String _normalizeCode(String raw) {
    final trimmed = raw.trim().toLowerCase();
    if (trimmed.isEmpty) return '';
    final separatorIndex = trimmed.indexOf(RegExp(r'[-_]'));
    return separatorIndex == -1
        ? trimmed
        : trimmed.substring(0, separatorIndex);
  }

  static List<String>? _safePreferredLanguages() {
    try {
      return UserPreferenceService.instance.preferences.languages;
    } catch (_) {
      return null;
    }
  }
}
