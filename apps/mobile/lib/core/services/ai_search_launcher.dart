import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_custom_tabs/flutter_custom_tabs.dart' as custom_tabs;
import 'package:url_launcher/url_launcher.dart' as url_launcher;

import 'ai_search_options.dart';

/// Builds Google AI Mode URLs and opens them in an in-app Custom Tab / Safari
/// sheet, falling back to the external browser if Custom Tabs are unavailable.
class AiSearchLauncher {
  static Future<void> launchArticles(
    BuildContext context, {
    required String query,
    required List<Uri> articleUrls,
    bool explain = false,
  }) async {
    final options = await AskAiOptions.choose(context, AskAiTarget.moments);
    if (options == null || !context.mounted) return;
    final uri = buildArticlesUrl(
        query: query,
        articleUrls: articleUrls,
        explain: explain,
        responseLanguage: options.responseLanguage,
        detail: options.detail);
    await _launchUri(context, uri);
  }

  static Uri buildArticlesUrl({
    required String query,
    required List<Uri> articleUrls,
    required bool explain,
    String? responseLanguage,
    AskAiDetail detail = AskAiDetail.detailed,
  }) {
    var cleanQuery = query.trim().runes.toList();
    String header() => '${_responseLanguagePrefix(responseLanguage)}'
        'Explain in simple language. '
        '${detail == AskAiDetail.quickSummary ? "Use 3–5 short points." : "Explain the main ideas with practical examples."}\n'
        '${explain ? "Explain this article." : "Answer the search question: ${String.fromCharCodes(cleanQuery)}."} '
        'Read the articles at these public GitHub links. Cite the links and say if a source is inaccessible.\n';
    final first = articleUrls.firstOrNull?.toString() ?? '';
    while (cleanQuery.isNotEmpty &&
        _googleAiUri(header() + first).toString().length >
            maxEncodedUrlLength) {
      cleanQuery = cleanQuery.take((cleanQuery.length * .85).floor()).toList();
    }
    var prompt = header();
    for (final url in articleUrls) {
      final candidate = '$prompt$url\n';
      if (_googleAiUri(candidate).toString().length > maxEncodedUrlLength)
        break;
      prompt = candidate;
    }
    return _buildGoogleAiUri(prompt.trimRight());
  }

  AiSearchLauncher._();

  static const int maxEncodedUrlLength = 1900;
  static const _sermonOnly =
      'Focus only on the sermon; skip singing, announcements, and filler. '
      'Exclude skits and other non-sermon content. '
      'If no sermon is identifiable or accessible, say so.\n';
  static const _sourceGrounding =
      'Use verifiable books, articles, or other sources relevant to the material. Cite them; do not invent claims, quotes, or citations. Say when sources do not support an answer.\n';
  static const MethodChannel _customTabsChannel =
      MethodChannel('org.rozario.christiantube/custom_tabs');

  static Uri buildReadVideoUrl({
    required String videoId,
    required String? responseLanguage,
  }) =>
      _buildGoogleAiUri(
        '${_responseLanguagePrefix(responseLanguage)}'
        'Video: https://youtu.be/$videoId\n'
        'Use only this video’s transcript. Rewrite the sermon as a readable article with short paragraphs and helpful headings. '
        'Remove filler and repetition, but keep the speaker’s meaning, details, and examples. '
        'Do not add outside information or turn it into a summary. '
        'If the transcript is unavailable or contains no sermon, say so.',
      );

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
    final langLine =
        '${_responseLanguagePrefix(responseLanguage)}$_sourceGrounding';

    String buildPrompt(String? maybeTitle) {
      final header = (maybeTitle != null && maybeTitle.isNotEmpty)
          ? 'Analyze this Christian video "$maybeTitle": $videoUrl'
          : 'Analyze this Christian video: $videoUrl';
      if (detail == AskAiDetail.quickSummary) {
        return '$langLine$header\n$_sermonOnly'
            'Summarize the main teaching in 3–5 concise bullet points.';
      }
      return '$langLine$header\n$_sermonOnly'
          'Break down the sermon using these sections:\n'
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
    bool matchedExcerptsOnly = false,
  }) {
    final langLine =
        '${_responseLanguagePrefix(responseLanguage)}$_sourceGrounding';
    String headerFor(String query) => matchedExcerptsOnly
        ? '${_responseLanguagePrefix(responseLanguage)}Question: "$query"\n\n'
            'Answer using only the matched sermon excerpts at the timestamps below. '
            'Cite the timestamps you use. If the excerpts do not answer the question, say so. '
            '${detail == AskAiDetail.quickSummary ? 'Use 3–5 concise bullet points.' : 'Explain the main points and practical takeaways.'}\n\nMoments:\n'
        : detail == AskAiDetail.quickSummary
        ? '${langLine}Question: "$query"\n\n'
            'Answer briefly in 3–5 bullet points using the timestamped excerpts. Cite the relevant moments.\n\nMoments:\n'
        : '${langLine}Question: "$query"\n\n'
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

    var question = userQuery.trim();
    var header = headerFor(question);
    if (moments.isNotEmpty) {
      final first = moments.first;
      final firstLink = '1. https://youtu.be/${first.videoId}?t=${first.startSeconds}';
      while (question.isNotEmpty &&
          _googleAiUri('$header$firstLink').toString().length > maxEncodedUrlLength) {
        final chars = question.runes.toList();
        question = String.fromCharCodes(chars.take(chars.length ~/ 2));
        header = headerFor(question);
      }
    }
    final buffer = StringBuffer(header);
    var count = 0;
    for (final m in moments) {
      final line =
          '${count + 1}. https://youtu.be/${m.videoId}?t=${m.startSeconds}\n';
      final candidate = Uri.https('www.google.com', '/search', {
        'udm': '50',
        'q': '$buffer$line'.trimRight(),
      });
      if (candidate.toString().length > maxEncodedUrlLength && count > 0) {
        break;
      }
      buffer.write(line);
      count++;
    }

    return _buildGoogleAiUri(buffer.toString().trimRight());
  }

  static String _responseLanguagePrefix(String? responseLanguage) {
    final language = responseLanguage?.trim() ?? '';
    return language.isEmpty
        ? 'Respond in the language of the question or source material.\n'
        : 'Respond in $language.\n';
  }

  static Uri _googleAiUri(String prompt) =>
      Uri.https('www.google.com', '/search', {'udm': '50', 'q': prompt});

  static Uri _buildGoogleAiUri(String prompt) {
    final base = _googleAiUri(prompt);
    if (base.toString().length <= maxEncodedUrlLength) {
      return base;
    }

    // Binary-search / trim prompt length so the final encoded URL stays safe.
    var trimmed = prompt;
    while (trimmed.isNotEmpty) {
      trimmed = trimmed.substring(0, (trimmed.length * 0.85).floor());
      final candidate = Uri.https('www.google.com', '/search', {
        'udm': '50',
        'q': trimmed,
      });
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
    final options = await AskAiOptions.chooseVideo(context);
    if (options == null || !context.mounted) return;
    if (options.article) {
      await _launchUri(context, buildReadVideoUrl(
        videoId: videoId,
        responseLanguage: options.language,
      ));
      return;
    }
    await _launchUri(
      context,
      buildVideoSummaryUrl(
        videoId: videoId,
        title: title,
        responseLanguage: options.language,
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

  /// Search's shared action is about the matched timestamped excerpts,
  /// not an analysis of every full sermon returned by the search engine.
  static Future<void> launchMatchedMomentsSummary(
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
        matchedExcerptsOnly: true,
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
    final langLine =
        '${_responseLanguagePrefix(responseLanguage)}$_sourceGrounding';

    final prompt = detail == AskAiDetail.quickSummary
        ? '${langLine}Summarize $cleanRef in 3–5 concise bullet points. '
            'Include the main meaning and one practical takeaway.'
        : '${langLine}Explain $cleanRef as a Bible study guide:\n'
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

  static Uri buildBibleSearchUrl({
    required String userQuery,
    required List<String> references,
    String? responseLanguage,
    AskAiDetail detail = AskAiDetail.detailed,
  }) {
    var question = userQuery.trim().runes.take(300).toList();
    final instruction = detail == AskAiDetail.quickSummary
        ? 'Answer briefly with the main meaning and one practical takeaway.'
        : 'Explain how the passages answer the question, including their biblical context, key distinctions, and practical application.';
    String header() =>
        '${_responseLanguagePrefix(responseLanguage)}$_sourceGrounding'
        'Question: "${String.fromCharCodes(question)}"\n$instruction\n'
        'Cite the relevant passages. If they do not answer the question, say so.\nPassages:';
    final unique = references.map((ref) => ref.trim()).where((ref) => ref.isNotEmpty).toSet();
    final firstLine = unique.isEmpty ? '' : '\n- ${unique.first}';
    while (question.isNotEmpty &&
        _googleAiUri(header() + firstLine).toString().length > maxEncodedUrlLength) {
      question = question.take(question.length ~/ 2).toList();
    }
    var prompt = header();
    for (final ref in unique.take(10)) {
      final candidate = '$prompt\n- $ref';
      if (_googleAiUri(candidate).toString().length > maxEncodedUrlLength) break;
      prompt = candidate;
    }
    return _buildGoogleAiUri(prompt);
  }

  static Future<void> launchBibleSearch(
    BuildContext context, {
    required String userQuery,
    required List<String> references,
  }) async {
    final options = await AskAiOptions.choose(context, AskAiTarget.bible);
    if (options == null || !context.mounted) return;
    await _launchUri(context, buildBibleSearchUrl(
      userQuery: userQuery,
      references: references,
      responseLanguage: options.responseLanguage,
      detail: options.detail,
    ));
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
