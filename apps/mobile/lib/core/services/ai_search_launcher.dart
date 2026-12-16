import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_custom_tabs/flutter_custom_tabs.dart' as custom_tabs;
import 'package:url_launcher/url_launcher.dart' as url_launcher;

import 'ai_search_options.dart';

/// Builds Google AI Mode URLs and opens them in an in-app Custom Tab / Safari
/// sheet, falling back to the external browser if Custom Tabs are unavailable.
class AiSearchLauncher {
  AiSearchLauncher._();

  static const int maxEncodedUrlLength = 1900;
  static const _sourceGrounding =
      'Answer from the supplied sources and identifiable books, articles, or other material. '
      'Cite a title/link, Bible passage, or timestamp. Distinguish evidence from '
      'interpretation. Say if a source is inaccessible or a claim unsupported. '
      'Never invent facts, quotes, or citations.\n';
  static const MethodChannel _customTabsChannel =
      MethodChannel('org.rozario.christiantube/custom_tabs');

  /// Builds a Google AI Mode (`udm=50`) URL preloaded with a comprehensive
  /// study-guide prompt for the given YouTube [videoId] and optional [title].
  static Uri buildVideoSummaryUrl({
    required String videoId,
    String? title,
    String? responseLanguage,
    AskAiDetail detail = AskAiDetail.detailed,
  }) {
    final videoUrl = 'https://youtu.be/$videoId';
    final cleanTitle = title?.trim();
    final prefix = _responseLanguagePrefix(responseLanguage) + _sourceGrounding;

    String buildPrompt(String? maybeTitle) {
      final header = (maybeTitle != null && maybeTitle.isNotEmpty)
          ? 'Analyze this Christian video "$maybeTitle": $videoUrl'
          : 'Analyze this Christian video: $videoUrl';
      if (detail == AskAiDetail.quickSummary) {
        return '$prefix$header\n'
            'Summarize the main teaching in 3–5 concise bullet points. '
            'Skip announcements, singing and filler.';
      }
      return '$prefix$header\n'
          'If it\'s a full meeting/service recording, skip singing, '
          'announcements, and filler—focus only on the core teaching/message '
          '(sermon, Q&A, family session, or skit lesson) meant for spiritual '
          'learning. Provide a complete study guide so a reader gets the full '
          'substance without watching:\n'
          '1. Short Summary (2-3 sentences capturing the core message)\n'
          '2. Detailed Breakdown (main points in order, key illustrations, and '
          'Q&A/lessons)\n'
          '3. Scripture References (Bible verses cited or alluded to, with '
          'brief context)\n'
          '4. Spiritual Revelations (deeper spiritual meanings or fresh '
          'insights on verses shared by the preacher)\n'
          '5. Deep Analysis (New Covenant truths, theological insights, and '
          'warnings/misconceptions)\n'
          '6. Memorable Quotes & Counsel (impactful spiritual quotes and '
          'practical advice actually spoken in the message)\n'
          '7. Key Takeaways & Reflection (actionable daily application and a '
          'one-line prayer/meditation)\n'
          '8. Recall Q&A (3-5 quick questions with brief answers to help '
          'retain the key points)';
    }

    final promptWithTitle = buildPrompt(cleanTitle);
    final fullUri = _buildGoogleAiUri(promptWithTitle);
    if (fullUri.queryParameters['q'] == promptWithTitle) {
      return fullUri;
    }
    // If the title was too long and got truncated, omit it so the video URL
    // and full breakdown instructions always stay intact.
    return _buildGoogleAiUri(buildPrompt(null));
  }

  /// Builds a Google AI Mode (`udm=50`) URL for sermon moment search results,
  /// instructing AI to analyze the entire matched videos (especially around
  /// each timestamped moment) and build an incremental mental model for
  /// [userQuery]. Respects [maxEncodedUrlLength].
  static Uri buildMomentsSummaryUrl({
    required String userQuery,
    required List<({String videoId, int startSeconds})> moments,
    String? responseLanguage,
    AskAiDetail detail = AskAiDetail.detailed,
  }) {
    final prefix = _responseLanguagePrefix(responseLanguage) + _sourceGrounding;
    String headerFor(String query) => detail == AskAiDetail.quickSummary
        ? '${prefix}Question: "$query"\n\n'
            'Answer briefly in 3–5 bullet points using the timestamped excerpts. Cite the relevant moments.\n\nMoments:\n'
        : '${prefix}Question: "$query"\n\n'
        'Analyze the entire matched sermon videos below—especially focusing '
        'on the timestamped moments—for this question (skip any unrelated '
        'filler) and answer thoroughly using this structure:\n'
        '1. Short Summary (a clear, direct overview of the answer)\n'
        '2. Step-by-Step Mental Model (build an incremental, organized '
        'framework—moving logically from foundation, to core principles/'
        'stages, to how they connect)\n'
        '3. Deep Analysis & Scriptural Synthesis (thoroughly unpack the '
        'teaching across the videos and moments, citing Bible references and '
        'key distinctions)\n'
        '4. Practical Application (concrete takeaways to live out this truth)\n'
        '\n'
        'Moments:\n';

    String sourceLine(({String videoId, int startSeconds}) m, int i) =>
        '$i. https://youtu.be/${m.videoId}?t=${m.startSeconds}\n';
    // Fit the question around at least the first ranked source, rather than
    // trimming a timestamp off the end when the question itself is too long.
    final question = userQuery.trim().runes.toList();
    final firstSource = moments.isEmpty ? '' : sourceLine(moments.first, 1);
    var prompt = headerFor(String.fromCharCodes(question));
    while (question.isNotEmpty &&
        !_fitsGoogleAiUrl('$prompt$firstSource'.trimRight())) {
      question.length = (question.length * 0.85).floor();
      prompt = headerFor(String.fromCharCodes(question));
    }
    var count = 0;
    for (final moment in moments) {
      final candidate = '$prompt${sourceLine(moment, count + 1)}';
      if (!_fitsGoogleAiUrl(candidate.trimRight())) break;
      prompt = candidate;
      count++;
    }
    return _buildGoogleAiUri(prompt.trimRight());
  }

  static String _responseLanguagePrefix(String? responseLanguage) {
    final language = responseLanguage?.trim() ?? '';
    return language.isEmpty
        ? 'Respond in the language of the question or source material.\n'
        : 'Respond in $language.\n';
  }

  static Uri _encodeGoogleAiUri(String prompt) =>
      Uri.https('www.google.com', '/search', {'udm': '50', 'q': prompt});

  static bool _fitsGoogleAiUrl(String prompt) =>
      _encodeGoogleAiUri(prompt).toString().length <= maxEncodedUrlLength;

  static Uri _buildGoogleAiUri(String prompt) {
    final base = _encodeGoogleAiUri(prompt);
    if (base.toString().length <= maxEncodedUrlLength) {
      return base;
    }

    // Binary-search / trim prompt length so the final encoded URL stays safe.
    var trimmed = prompt;
    while (trimmed.isNotEmpty) {
      trimmed = trimmed.substring(0, (trimmed.length * 0.85).floor());
      final candidate = _encodeGoogleAiUri(trimmed);
      if (candidate.toString().length <= maxEncodedUrlLength) {
        return candidate;
      }
    }
    return Uri.https('www.google.com', '/search', {'udm': '50', 'q': ''});
  }

  /// Launches Google AI Mode in a full-height Custom Tab (Android) / pageSheet
  /// SafariViewController (iOS), falling back to external browser on failure.
  static Future<void> launchVideoSummary(
    BuildContext context, {
    required String videoId,
    String? title,
  }) async {
    final options = await AskAiOptions.choose(context, AskAiTarget.video);
    if (options == null || !context.mounted) return;
    await _launchUri(
      context,
      buildVideoSummaryUrl(
        videoId: videoId,
        title: title,
        responseLanguage: options.responseLanguage,
        detail: options.detail,
      ),
    );
  }

  /// Launches Google AI Mode for the given best/strong sermon [moments].
  static Future<void> launchMomentsSummary(
    BuildContext context, {
    required String userQuery,
    required List<({String videoId, int startSeconds})> moments,
  }) async {
    final options = await AskAiOptions.choose(context, AskAiTarget.moments);
    if (options == null || !context.mounted) return;
    await _launchUri(
      context,
      buildMomentsSummaryUrl(
        userQuery: userQuery,
        moments: moments,
        responseLanguage: options.responseLanguage,
        detail: options.detail,
      ),
    );
  }

  /// Builds a Google AI Mode URL for a Bible study guide on [reference].
  static Uri buildBibleStudyUrl({
    required String reference,
    String? responseLanguage,
    AskAiDetail detail = AskAiDetail.detailed,
  }) {
    final cleanRef = reference.trim();
    final prefix = _responseLanguagePrefix(responseLanguage) + _sourceGrounding;

    final prompt = detail == AskAiDetail.quickSummary
        ? '${prefix}Summarize $cleanRef in 3–5 concise bullet points. '
            'Include the main meaning and one practical takeaway.'
        : '${prefix}Explain $cleanRef as a Bible study guide:\n'
        '1. Zac Poonen\'s commentaries and teachings on this passage\n'
        '2. Chapter & surrounding-verses context, historical setting, and '
        'speaker/audience\n'
        '3. Key words glossary (important words & Greek/Hebrew lexical '
        'meanings) and OT/NT connections\n'
        '4. Related Scripture cross-references and common misunderstandings\n'
        '5. How The Living Bible (TLB), The Message (MSG), and other major '
        'translations render and clarify it\n'
        '6. Practical New Covenant application and a one-line '
        'meditation/prayer takeaway';

    return _buildGoogleAiUri(prompt);
  }

  /// Launches Google AI Mode as a Bible study guide for [reference].
  static Future<void> launchBibleStudy(
    BuildContext context, {
    required String reference,
  }) async {
    final options = await AskAiOptions.choose(context, AskAiTarget.bible);
    if (options == null || !context.mounted) return;
    await _launchUri(
      context,
      buildBibleStudyUrl(
        reference: reference,
        responseLanguage: options.responseLanguage,
        detail: options.detail,
      ),
    );
  }

  static Future<void> _launchUri(BuildContext context, Uri uri) async {
    final colorScheme = Theme.of(context).colorScheme;

    try {
      if (defaultTargetPlatform == TargetPlatform.android) {
        final launched = await _customTabsChannel.invokeMethod<bool>(
          'launchFreshCustomTab',
          {
            'url': uri.toString(),
            'toolbarColor': colorScheme.surface.toARGB32(),
          },
        );
        if (launched == true) return;
      }

      await custom_tabs.closeCustomTabs();
      await custom_tabs.launchUrl(
        uri,
        customTabsOptions: custom_tabs.CustomTabsOptions(
          colorSchemes: custom_tabs.CustomTabsColorSchemes.defaults(
            toolbarColor: colorScheme.surface,
          ),
          urlBarHidingEnabled: true,
          showTitle: true,
          shareState: custom_tabs.CustomTabsShareState.on,
        ),
        safariVCOptions: custom_tabs.SafariViewControllerOptions(
          preferredBarTintColor: colorScheme.surface,
          preferredControlTintColor: colorScheme.primary,
          barCollapsingEnabled: true,
          modalPresentationStyle:
              custom_tabs.ViewControllerModalPresentationStyle.pageSheet,
        ),
      );
    } catch (_) {
      await url_launcher.launchUrl(
        uri,
        mode: url_launcher.LaunchMode.externalApplication,
      );
    }
  }
}
