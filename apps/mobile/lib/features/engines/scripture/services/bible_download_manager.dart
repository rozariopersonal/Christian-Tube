import 'dart:async';
import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:mobile/core/api/github_data_service.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/bible_version_meta.dart';
import 'local_bible_service.dart';

class BibleDownloadManager extends ChangeNotifier {
  static final BibleDownloadManager _instance = BibleDownloadManager._internal();
  factory BibleDownloadManager() => _instance;
  BibleDownloadManager._internal() : _newDio = _defaultDio;

  @visibleForTesting
  BibleDownloadManager.forTesting(this._newDio);

  final Dio Function() _newDio;

  static Dio _defaultDio() => Dio(BaseOptions(
    connectTimeout: const Duration(seconds: 10),
    receiveTimeout: const Duration(seconds: 30),
  ));

  static const String defaultVersionId = 'TAOBVSI';

  final LocalBibleService _localBible = LocalBibleService();

  final Map<String, double> _downloadProgress = {};
  // Versions whose download does not advertise a total byte count (so the bar
  // must render indeterminate instead of a frozen 0-progress bar).
  final Set<String> _indeterminateIds = {};
  final Map<String, Future<bool>> _downloads = {};
  final Set<String> _preparingIds = {};
  final Map<String, CancelToken> _downloadTokens = {};
  Future<void>? _signOutReset;

  // These legacy catalog entries have neither the expected monolith nor the
  // sampled chapter asset in Christian-Tube-Releases. Keep their metadata so
  // already installed copies still display correctly. Re-enable an entry
  // only after verifying the release paths used by GitHubDataService.
  static const _unpublishedIds = {
    'ALB', 'BKR', 'BSB', 'CROATIA', 'CUT', 'DANISH', 'ESPERANTO', 'JAPKOUGO',
    'KAROLI', 'KOREAN', 'MAL1910', 'PYHAAMATTU1933', 'SWEDISH', 'TAGALOG',
    'VIETNAMESE',
  };

  static bool hasPublishedSource(BibleVersionMeta version) =>
      !_unpublishedIds.contains(version.id.toUpperCase());

  static bool canDownload(BibleVersionMeta version) =>
      !kIsWeb && !version.isOnlineOnly && hasPublishedSource(version);

  static Iterable<BibleVersionMeta> availableVersions({
    Set<String> installedIds = const {},
  }) => catalog.where((version) =>
      hasPublishedSource(version) || installedIds.contains(version.id));

  static String _onlineKey(String id) => 'bible_read_online_${id.toUpperCase()}';

  Future<bool> prefersOnline(String id) async =>
      (await SharedPreferences.getInstance()).getBool(_onlineKey(id)) ?? false;

  Future<void> setReadOnline(String id, bool online) async {
    await (await SharedPreferences.getInstance()).setBool(_onlineKey(id), online);
  }

  bool isPreparing(String id) => _preparingIds.contains(id);
  // Bibles are downloaded on demand from the releases repo; nothing ships in
  // the app bundle.
  Set<String> _installedIds = {};

  static const List<BibleVersionMeta> catalog = [
    // English
    BibleVersionMeta(
      id: 'NASB',
      name: 'New American Standard Bible (1995)',
      language: 'English',
      languageCode: 'en',
      sizeDisplay: 'Online',
      description: 'Highly accurate and literal modern English translation.',
      license: 'The Lockman Foundation License',
      licenseUrl: 'https://www.lockman.org',
      copyrightHolder: 'The Lockman Foundation',
      attributionText:
          'Scripture taken from the NEW AMERICAN STANDARD BIBLE®, Copyright © 1960, 1971, 1977, 1995 by The Lockman Foundation. Used by permission.',
      sourceUrl: 'https://www.lockman.org',
    ),
    BibleVersionMeta(
      id: 'NLT',
      name: 'New Living Translation',
      language: 'English',
      languageCode: 'en',
      sizeDisplay: 'Online',
      description:
          'Clear, contemporary English translation rendered faithfully from ancient texts.',
      license: 'Tyndale House Publishers License',
      licenseUrl: 'https://www.tyndale.com',
      copyrightHolder: 'Tyndale House Foundation',
      attributionText:
          'Scripture quotations marked NLT are taken from the Holy Bible, New Living Translation, copyright © 1996, 2004, 2015 by Tyndale House Foundation. Used by permission of Tyndale House Publishers, Carol Stream, Illinois 60188. All rights reserved.',
      sourceUrl: 'https://www.tyndale.com',
    ),
    BibleVersionMeta(
      id: 'MSG',
      name: 'The Message',
      language: 'English',
      languageCode: 'en',
      sizeDisplay: 'Online',
      description:
          'Vibrant, contemporary idiom translation by Eugene H. Peterson.',
      license: 'NavPress / Tyndale License',
      licenseUrl: 'https://navpress.com',
      copyrightHolder: 'Eugene H. Peterson / NavPress',
      attributionText:
          'The Message: The Bible in Contemporary Language copyright © 1993, 2002, 2018 by Eugene H. Peterson. All rights reserved. Used by permission of NavPress.',
      sourceUrl: 'https://navpress.com',
    ),
    BibleVersionMeta(
      id: 'NIV',
      name: 'New International Version (2011)',
      language: 'English',
      languageCode: 'en',
      sizeDisplay: 'Online',
      description: 'The world\'s most popular modern English Bible translation.',
      license: 'Biblica License',
      licenseUrl: 'https://www.biblica.com',
      copyrightHolder: 'Biblica, Inc.',
      attributionText:
          'Scripture quotations taken from The Holy Bible, New International Version® (NIV®), Copyright © 1973, 1978, 1984, 2011 by Biblica, Inc.® Used by permission. All rights reserved worldwide.',
      sourceUrl: 'https://www.biblica.com',
    ),
    BibleVersionMeta(
      id: 'AMP',
      name: 'Amplified Bible',
      language: 'English',
      languageCode: 'en',
      sizeDisplay: 'Online',
      description: 'Amplified translation revealing nuances and shades of meaning.',
      license: 'The Lockman Foundation License',
      licenseUrl: 'https://www.lockman.org',
      copyrightHolder: 'The Lockman Foundation',
      attributionText:
          'Scripture quotations taken from the Amplified® Bible (AMP), Copyright © 2015 by The Lockman Foundation. Used by permission. www.lockman.org',
      sourceUrl: 'https://www.lockman.org',
    ),
    BibleVersionMeta(
      id: 'BSB',
      name: 'Berean Standard Bible',
      language: 'English',
      languageCode: 'en',
      sizeDisplay: '1.4 MB',
      description:
          'Modern, accurate English translation dedicated to the public domain by Bible Hub and Berean Bible Translation Committee.',
      license: 'Public Domain (CC0)',
      licenseUrl: 'https://berean.bible/licensing.htm',
      copyrightHolder: 'Bible Hub / Berean.Bible',
      attributionText:
          'The Holy Bible, Berean Standard Bible, BSB is produced in cooperation with Bible Hub, Discovery Bible, OpenBible.com, and the Berean Bible Translation Committee. Dedicated to the Public Domain.',
      sourceUrl: 'https://berean.bible',
    ),
    BibleVersionMeta(
      id: 'WEB',
      name: 'World English Bible',
      language: 'English',
      languageCode: 'en',
      sizeDisplay: '1.4 MB',
      description: 'Modern, accurate, and easy to read English translation.',
      license: 'Public Domain',
      licenseUrl: 'https://ebible.org/web/',
      copyrightHolder: 'Rainbow Missions, Inc.',
      attributionText:
          'The World English Bible is in the Public Domain (not copyrighted). Dedicated to God.',
      sourceUrl: 'https://ebible.org/web/',
    ),
    BibleVersionMeta(
      id: 'KJV',
      name: 'King James Version',
      language: 'English',
      languageCode: 'en',
      sizeDisplay: '1.3 MB',
      description: 'The historic and revered 1611 English Bible.',
      license: 'Public Domain',
      copyrightHolder: 'Public Domain (Crown rights in UK only)',
      attributionText: 'King James Version 1611 Authorized Version. In the Public Domain.',
      sourceUrl: 'https://ebible.org/kjv/',
    ),
    BibleVersionMeta(
      id: 'ASV',
      name: 'American Standard Version',
      language: 'English',
      languageCode: 'en',
      sizeDisplay: '1.4 MB',
      description: 'Accurate literal standard American translation.',
      license: 'Public Domain',
      copyrightHolder: 'Thomas Nelson & Sons (1901)',
      attributionText: 'American Standard Version (1901). In the Public Domain.',
      sourceUrl: 'https://ebible.org/asv/',
    ),
    BibleVersionMeta(
      id: 'BBE',
      name: 'Bible in Basic English',
      language: 'English',
      languageCode: 'en',
      sizeDisplay: '1.2 MB',
      description: 'Simplified 850-word standard English vocabulary.',
      license: 'Public Domain',
      copyrightHolder: 'S. H. Hooke / Cambridge University Press',
      attributionText: 'Bible in Basic English (1949/1964). In the Public Domain.',
      sourceUrl: 'https://ebible.org/bbe/',
    ),
    BibleVersionMeta(
      id: 'YLT',
      name: "Young's Literal Translation",
      language: 'English',
      languageCode: 'en',
      sizeDisplay: '4.1 MB',
      description:
          'Ultra-literal 1898 translation that preserves the word order of the originals.',
      license: 'Public Domain',
      copyrightHolder: 'Robert Young (1898)',
      attributionText: 'Young\'s Literal Translation (1898 revision). Public Domain.',
      sourceUrl: 'https://api.getbible.net/v2/ylt.json',
    ),
    BibleVersionMeta(
      id: 'WB',
      name: "Webster's Bible (1833)",
      language: 'English',
      languageCode: 'en',
      sizeDisplay: '4.0 MB',
      description:
          'Noah Webster\'s 1833 revision of the King James with modernized grammar.',
      license: 'Public Domain',
      copyrightHolder: 'Noah Webster (1833)',
      attributionText: 'Webster\'s Bible (1833). Public Domain.',
      sourceUrl: 'https://api.getbible.net/v2/wb.json',
    ),

    // German
    BibleVersionMeta(
      id: 'LUTHER1545',
      name: 'Lutherbibel (1545)',
      language: 'German',
      languageCode: 'de',
      sizeDisplay: '4.0 MB',
      description: 'Martin Luther\'s classic 1545 German Bible.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/luther1545.json',
    ),
    BibleVersionMeta(
      id: 'ELBERFELDER1905',
      name: 'Elberfelder Bibel (1905)',
      language: 'German',
      languageCode: 'de',
      sizeDisplay: '4.2 MB',
      description: 'Highly literal German translation from 1905.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/elberfelder1905.json',
    ),
    BibleVersionMeta(
      id: 'ELBERFELDER',
      name: 'Elberfelder Bibel (1871)',
      language: 'German',
      languageCode: 'de',
      sizeDisplay: '4.2 MB',
      description: 'The original 1871 Elberfelder translation.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/elberfelder.json',
    ),

    // Spanish
    BibleVersionMeta(
      id: 'SSE',
      name: 'Sagradas Escrituras (1569)',
      language: 'Spanish',
      languageCode: 'es',
      sizeDisplay: '3.8 MB',
      description: 'The classic 1569 Spanish Bible of Casiodoro de Reina.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/sse.json',
    ),

    // French
    BibleVersionMeta(
      id: 'MARTIN',
      name: 'Bible Martin (1744)',
      language: 'French',
      languageCode: 'fr',
      sizeDisplay: '4.4 MB',
      description: 'David Martin\'s faithful 1744 French translation.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/martin.json',
    ),

    // Italian
    BibleVersionMeta(
      id: 'RIVEDUTA',
      name: 'Riveduta (1927)',
      language: 'Italian',
      languageCode: 'it',
      sizeDisplay: '4.1 MB',
      description: 'The 1927 revised Italian Bible.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/riveduta.json',
    ),
    BibleVersionMeta(
      id: 'DIODATI',
      name: 'Bibbia Diodati',
      language: 'Italian',
      languageCode: 'it',
      sizeDisplay: '4.2 MB',
      description: 'Giovanni Diodati\'s 1607 classic Italian translation.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/diodati.json',
    ),

    // Dutch
    BibleVersionMeta(
      id: 'STATENVERTALING',
      name: 'Statenvertaling (1637)',
      language: 'Dutch',
      languageCode: 'nl',
      sizeDisplay: '4.2 MB',
      description: 'The authorized Dutch State Translation of 1637.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/statenvertaling.json',
    ),

    // Polish
    BibleVersionMeta(
      id: 'POLGDANSKA',
      name: 'Biblia Gdańska (1881)',
      language: 'Polish',
      languageCode: 'pl',
      sizeDisplay: '3.9 MB',
      description: 'The beloved Polish Gdańsk Bible.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/polgdanska.json',
    ),

    // Hungarian
    BibleVersionMeta(
      id: 'KAROLI',
      name: 'Károlyi Biblia',
      language: 'Hungarian',
      languageCode: 'hu',
      sizeDisplay: '4.1 MB',
      description: 'The classic Hungarian Bible of Gáspár Károlyi (1590).',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/karoli.json',
    ),

    // Nordic
    BibleVersionMeta(
      id: 'SWEDISH',
      name: 'Svenska Bibeln (1917)',
      language: 'Swedish',
      languageCode: 'sv',
      sizeDisplay: '4.2 MB',
      description: 'The official 1917 Swedish Bible.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/swedish.json',
    ),
    BibleVersionMeta(
      id: 'DANISH',
      name: 'Dansk Bibel',
      language: 'Danish',
      languageCode: 'da',
      sizeDisplay: '3.6 MB',
      description: 'The classic Danish Bible translation.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/danish.json',
    ),
    BibleVersionMeta(
      id: 'PYHAAMATTU1933',
      name: 'Pyhä Raamattu (1933/1938)',
      language: 'Finnish',
      languageCode: 'fi',
      sizeDisplay: '4.1 MB',
      description: 'The classical Finnish Bible translation.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/pyharaamattu1933.json',
    ),

    // Slavic
    BibleVersionMeta(
      id: 'BKR',
      name: 'Bible kralická',
      language: 'Czech',
      languageCode: 'cs',
      sizeDisplay: '3.8 MB',
      description: 'The historic Czech King James of 1613.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/bkr.json',
    ),
    BibleVersionMeta(
      id: 'CROATIA',
      name: 'Biblija (Croatian)',
      language: 'Croatian',
      languageCode: 'hr',
      sizeDisplay: '3.3 MB',
      description: 'A classic Croatian Bible translation.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/croatia.json',
    ),

    // Albanian
    BibleVersionMeta(
      id: 'ALB',
      name: 'Bibla Shqipe',
      language: 'Albanian',
      languageCode: 'sq',
      sizeDisplay: '4.2 MB',
      description: 'The 1827 Albanian Bible, the oldest Albanian translation.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/alb.json',
    ),

    // East Asian
    BibleVersionMeta(
      id: 'KOREAN',
      name: 'Korean Bible',
      language: 'Korean',
      languageCode: 'ko',
      sizeDisplay: '4.3 MB',
      description: 'Classic Korean Bible translation.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/korean.json',
    ),
    BibleVersionMeta(
      id: 'VIETNAMESE',
      name: 'Kinh Thánh (1934)',
      language: 'Vietnamese',
      languageCode: 'vi',
      sizeDisplay: '4.9 MB',
      description: 'The 1934 public domain Vietnamese Bible.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/vietnamese.json',
    ),
    BibleVersionMeta(
      id: 'CUT',
      name: 'Union Version (Traditional)',
      language: 'Chinese',
      languageCode: 'zh-Hant',
      sizeDisplay: '3.4 MB',
      description: 'The classic traditional Chinese Union Version.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/cut.json',
    ),
    BibleVersionMeta(
      id: 'JAPKOUGO',
      name: '口語訳聖書 (1954/1955)',
      language: 'Japanese',
      languageCode: 'ja',
      sizeDisplay: '5.1 MB',
      description: 'The Japanese colloquial translation of 1954/1955.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/japkougo.json',
    ),

    // Southeast Asian
    BibleVersionMeta(
      id: 'TAGALOG',
      name: 'Ang Dating Biblia (1905)',
      language: 'Tagalog',
      languageCode: 'tl',
      sizeDisplay: '4.7 MB',
      description: 'The classic public domain 1905 Tagalog Bible.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/tagalog.json',
    ),

    // Esperanto
    BibleVersionMeta(
      id: 'ESPERANTO',
      name: 'Esperanta Biblio',
      language: 'Esperanto',
      languageCode: 'eo',
      sizeDisplay: '3.8 MB',
      description: 'A complete Esperanto translation of the Bible.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/esperanto.json',
    ),

    // Tamil
    BibleVersionMeta(
      id: 'TAOBVSI',
      name: 'Tamil Old Version (பரிசுத்த வேதாகமம்)',
      language: 'Tamil',
      languageCode: 'tam',
      sizeDisplay: '1.5 MB',
      description:
          'The classic Bower revision standard Tamil Bible used across Tamil churches.',
      license: 'Public Domain (India)',
      sourceUrl: 'https://github.com/berinaniesh/bible-tamil',
      attributionText: 'Tamil Old Version Bible (Bower-Balfour Revision). In the Public Domain in India.',
    ),

    // Malayalam
    BibleVersionMeta(
      id: 'MAL_IRV',
      name: 'Malayalam IRV (മലയാളം IRV)',
      language: 'Malayalam',
      languageCode: 'mal',
      sizeDisplay: '1.5 MB',
      description:
          'Indian Revised Version in Malayalam, faithful to original texts.',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      copyrightHolder: 'Bridge Connectivity Solutions Pvt. Ltd.',
      attributionText:
          'Indian Revised Version (IRV) Malayalam © 2017 by Bridge Connectivity Solutions Pvt. Ltd. is licensed under a Creative Commons Attribution-ShareAlike 4.0 International License.',
      sourceUrl: 'https://ebible.org/mal/',
    ),

    // Telugu
    BibleVersionMeta(
      id: 'TEL_IRV',
      name: 'Telugu IRV (తెలుగు IRV)',
      language: 'Telugu',
      languageCode: 'tel',
      sizeDisplay: '1.5 MB',
      description:
          'Indian Revised Version in Telugu with clear devotional phrasing.',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      copyrightHolder: 'Bridge Connectivity Solutions Pvt. Ltd.',
      attributionText:
          'Indian Revised Version (IRV) Telugu © 2019 by Bridge Connectivity Solutions Pvt. Ltd. is licensed under a Creative Commons Attribution-ShareAlike 4.0 International License.',
      sourceUrl: 'https://ebible.org/tel2017/',
    ),

    // Kannada
    BibleVersionMeta(
      id: 'KAN_IRV',
      name: 'Kannada IRV (ಕನ್ನಡ IRV)',
      language: 'Kannada',
      languageCode: 'kan',
      sizeDisplay: '1.5 MB',
      description: 'Indian Revised Version in Kannada language.',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      copyrightHolder: 'Bridge Connectivity Solutions Pvt. Ltd.',
      attributionText:
          'Indian Revised Version (IRV) Kannada © 2017 by Bridge Connectivity Solutions Pvt. Ltd. is licensed under a Creative Commons Attribution-ShareAlike 4.0 International License.',
      sourceUrl: 'https://ebible.org/kanirv/',
    ),

    // Hindi
    BibleVersionMeta(
      id: 'HIN_IRV',
      name: 'Hindi IRV (हिन्दी IRV)',
      language: 'Hindi',
      languageCode: 'hin',
      sizeDisplay: '1.5 MB',
      description: 'Clear modern Hindi translation for everyday devotions.',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      copyrightHolder: 'Bridge Connectivity Solutions Pvt. Ltd.',
      attributionText:
          'Indian Revised Version (IRV) Hindi © 2017 by Bridge Connectivity Solutions Pvt. Ltd. is licensed under a Creative Commons Attribution-ShareAlike 4.0 International License.',
      sourceUrl: 'https://ebible.org/hin2017/',
    ),

    // Malayalam (1910)
    BibleVersionMeta(
      id: 'MAL1910',
      name: 'Sathyavedapusthakam (1910)',
      language: 'Malayalam',
      languageCode: 'ml',
      sizeDisplay: '10.5 MB',
      description: 'The historic 1910 Malayalam Bible, Sathyavedapusthakam.',
      license: 'Public Domain',
      sourceUrl: 'https://api.getbible.net/v2/mal1910.json',
      attributionText: 'Sathyavedapusthakam (1910). In the Public Domain.',
    ),

    // Indian Contemporary Translations
    BibleVersionMeta(
      id: 'HIN_HCV',
      name: 'Hindi Contemporary Version (HCV)',
      language: 'Hindi',
      languageCode: 'hi',
      sizeDisplay: 'Online',
      description: 'Modern, clear Hindi translation by Biblica.',
      license: 'Biblica License',
      sourceUrl: 'https://www.biblica.com',
    ),
    BibleVersionMeta(
      id: 'TAM_TCV',
      name: 'Tamil Contemporary Version (TCV)',
      language: 'Tamil',
      languageCode: 'ta',
      sizeDisplay: 'Online',
      description: 'Modern, natural Tamil translation by Biblica.',
      license: 'Biblica License',
      sourceUrl: 'https://www.biblica.com',
    ),
    BibleVersionMeta(
      id: 'TEL_TCV',
      name: 'Telugu Contemporary Version (TCV)',
      language: 'Telugu',
      languageCode: 'te',
      sizeDisplay: 'Online',
      description: 'Modern Telugu translation by Biblica.',
      license: 'Biblica License',
      sourceUrl: 'https://www.biblica.com',
    ),
    BibleVersionMeta(
      id: 'MAL_MCV',
      name: 'Malayalam Contemporary Version (MCV)',
      language: 'Malayalam',
      languageCode: 'ml',
      sizeDisplay: 'Online',
      description: 'Contemporary Malayalam translation by Biblica.',
      license: 'Biblica License',
      sourceUrl: 'https://www.biblica.com',
    ),
    BibleVersionMeta(
      id: 'KAN_KCV',
      name: 'Kannada Contemporary Version (KCV)',
      language: 'Kannada',
      languageCode: 'kn',
      sizeDisplay: 'Online',
      description: 'Contemporary Kannada translation by Biblica.',
      license: 'Biblica License',
      sourceUrl: 'https://www.biblica.com',
    ),
    BibleVersionMeta(
      id: 'BEN_BCV',
      name: 'Bengali Contemporary Version (BCV)',
      language: 'Bengali',
      languageCode: 'bn',
      sizeDisplay: 'Online',
      description: 'Contemporary Bengali translation by Biblica.',
      license: 'Biblica License',
      sourceUrl: 'https://www.biblica.com',
    ),
    BibleVersionMeta(
      id: 'MAR_MCV',
      name: 'Marathi Contemporary Version (MCV)',
      language: 'Marathi',
      languageCode: 'mr',
      sizeDisplay: 'Online',
      description: 'Contemporary Marathi translation by Biblica.',
      license: 'Biblica License',
      sourceUrl: 'https://www.biblica.com',
    ),
    BibleVersionMeta(
      id: 'PAN_PCV',
      name: 'Punjabi Contemporary Version (PCV)',
      language: 'Punjabi',
      languageCode: 'pa',
      sizeDisplay: 'Online',
      description: 'Contemporary Punjabi translation by Biblica.',
      license: 'Biblica License',
      sourceUrl: 'https://www.biblica.com',
    ),
    BibleVersionMeta(
      id: 'URD_UCV',
      name: 'Urdu Contemporary Version (UCV)',
      language: 'Urdu',
      languageCode: 'ur',
      sizeDisplay: 'Online',
      description: 'Contemporary Urdu translation by Biblica.',
      license: 'Biblica License',
      sourceUrl: 'https://www.biblica.com',
    ),
    BibleVersionMeta(
      id: 'GUJ_IRV',
      name: 'Gujarati IRV (ગુજરાતી IRV)',
      language: 'Gujarati',
      languageCode: 'gu',
      sizeDisplay: 'Online',
      description: 'Indian Revised Version in Gujarati.',
      license: 'CC BY-SA 4.0',
      sourceUrl: 'https://ebible.org',
    ),
    BibleVersionMeta(
      id: 'ASM_IRV',
      name: 'Assamese IRV (অসমীয়া IRV)',
      language: 'Assamese',
      languageCode: 'as',
      sizeDisplay: 'Online',
      description: 'Indian Revised Version in Assamese.',
      license: 'CC BY-SA 4.0',
      sourceUrl: 'https://ebible.org',
    ),
  ];

  Set<String> get installedIds => _installedIds;
  Set<String> get downloadingIds => Set.unmodifiable(_downloads.keys);

  bool isInstalled(String versionId) => _installedIds.contains(versionId);
  bool isDownloading(String versionId) => _downloads.containsKey(versionId);
  double getProgress(String versionId) => _downloadProgress[versionId] ?? 0.0;

  /// True when the running download for [versionId] has no known total byte
  /// count, so the UI must show an indeterminate progress bar.
  bool isIndeterminate(String versionId) =>
      _indeterminateIds.contains(versionId);

  Future<void> refreshInstalledList() async {
    final ids = await _localBible.getInstalledVersionIds();
    // Only count versions that actually contain verse text as installed.
    final usable = <String>[];
    for (final id in ids) {
      if (!getMeta(id).isOnlineOnly && await _localBible.hasVerses(id)) {
        usable.add(id);
      }
    }
    _installedIds = usable.toSet();
    notifyListeners();
  }

  /// Existing callers join the transfer, validation and local installation.
  Future<bool> downloadVersion(BibleVersionMeta meta, {bool repair = false}) {
    if (!canDownload(meta)) return Future.value(false);
    final reset = _signOutReset;
    if (reset != null) return reset.then((_) => downloadVersion(meta, repair: repair));
    final existing = _downloads[meta.id];
    if (existing != null) return existing;
    final completion = Completer<bool>();
    _downloads[meta.id] = completion.future;
    _downloadProgress[meta.id] = 0;
    _indeterminateIds.add(meta.id);
    notifyListeners();
    unawaited(_runDownload(meta, repair, completion));
    return completion.future;
  }

  Future<void> _runDownload(
    BibleVersionMeta meta,
    bool repair,
    Completer<bool> completion,
  ) async {
    var success = false;
    final cancel = CancelToken();
    _downloadTokens[meta.id] = cancel;
    try {
      await _localBible.initialize();
      if (cancel.isCancelled) return;
      if (!repair &&
          (await _localBible.getInstalledVersionIds()).contains(meta.id) &&
          await _localBible.hasVerses(meta.id)) {
        success = true;
      } else {
        final verses = await _fetchVerses(meta, cancel);
        if (cancel.isCancelled || verses == null) return;
        // This replaces the old verses in a transaction; a failed transfer
        // or failed write does not destroy a previously installed copy.
        await _localBible.insertVerses(meta.id, verses);
        if (!await _localBible.hasVerses(meta.id)) return;
        await _localBible.registerInstalledVersion(
          id: meta.id,
          name: meta.name,
          language: meta.language,
          languageCode: meta.languageCode,
          sizeDisplay: meta.sizeDisplay,
        );
        success = true;
      }
      _installedIds.add(meta.id);
    } catch (e) {
      debugPrint('Could not install ${meta.id}: $e');
    } finally {
      _downloads.remove(meta.id);
      _downloadTokens.remove(meta.id);
      _downloadProgress.remove(meta.id);
      _indeterminateIds.remove(meta.id);
      _preparingIds.remove(meta.id);
      completion.complete(success);
      notifyListeners();
    }
  }

  Future<List<Map<String, dynamic>>?> _fetchVerses(
    BibleVersionMeta meta,
    CancelToken transfer,
  ) async {
    final dio = _newDio();
    try {
      for (final url in GitHubDataService.bibleMonolithUrls(meta.id)) {
        if (transfer.isCancelled) return null;
        _downloadProgress[meta.id] = 0;
        _indeterminateIds.add(meta.id);
        _preparingIds.remove(meta.id);
        notifyListeners();
        final cancel = CancelToken();
        unawaited(transfer.whenCancel.then((_) => cancel.cancel('Signed out')));
        if (transfer.isCancelled) return null;
        try {
          final response = await dio.get<List<int>>(
            url,
            cancelToken: cancel,
            options: Options(responseType: ResponseType.bytes),
            onReceiveProgress: (received, total) {
              if (total > 0) {
                _indeterminateIds.remove(meta.id);
                _downloadProgress[meta.id] = (received / total).clamp(0.0, 1.0).toDouble();
              }
              notifyListeners();
            },
          ).timeout(const Duration(minutes: 2), onTimeout: () {
            cancel.cancel('Bible download timed out');
            throw TimeoutException('Bible download timed out');
          });
          _preparingIds.add(meta.id);
          notifyListeners();
          return await compute(decodeBibleDownload, response.data ?? const <int>[]);
        } catch (e) {
          if (transfer.isCancelled) return null;
          // An HTTP success with invalid data is still a failed mirror.
          debugPrint('Could not read ${meta.id} from a download mirror: $e');
        }
      }
      return null;
    } finally {
      dio.close(force: true);
    }
  }

  Future<void> clearForSignOut() {
    final pending = _signOutReset;
    if (pending != null) return pending;
    final reset = Completer<void>();
    _signOutReset = reset.future;
    unawaited(_resetAfterDownloads(reset));
    return reset.future;
  }

  Future<void> _resetAfterDownloads(Completer<void> reset) async {
    try {
      for (final token in _downloadTokens.values) {
        token.cancel('Signed out');
      }
      await Future.wait(_downloads.values.toList());
      await _localBible.clearForSignOut();
      reset.complete();
    } catch (error, stack) {
      reset.completeError(error, stack);
    } finally {
      _installedIds = <String>{};
      _signOutReset = null;
      notifyListeners();
    }
  }

  Future<void> removeVersion(String versionId) async {
    await _downloads[versionId];
    await _localBible.deleteVersion(versionId);
    _installedIds.remove(versionId);
    notifyListeners();
  }

  static BibleVersionMeta getMeta(String id) {
    return catalog.firstWhere(
      (v) => v.id.toUpperCase() == id.toUpperCase(),
      orElse: () => BibleVersionMeta(
        id: id,
        name: id,
        language: 'English',
        languageCode: 'en',
        sizeDisplay: 'Online',
        description: '',
      ),
    );
  }
}

/// Rejects empty or malformed mirror responses before they can replace local data.
@visibleForTesting
List<Map<String, dynamic>> decodeBibleDownload(List<int> bytes) {
  final payload = jsonDecode(utf8.decode(bytes)) as Map<String, dynamic>;
  final books = payload['books'] as List<dynamic>;
  final verses = <Map<String, dynamic>>[];
  final seen = <int>{};
  for (final rawBook in books) {
    final book = rawBook as Map<String, dynamic>;
    final bookNumber = book['b'] as int;
    final bookName = book['n'] as String;
    final chapters = book['ch'] as List<dynamic>;
    if (bookNumber < 1 || bookName.trim().isEmpty || !seen.add(bookNumber)) {
      throw const FormatException('Invalid Bible book');
    }
    for (var c = 0; c < chapters.length; c++) {
      final chapter = chapters[c] as List<dynamic>;
      for (var v = 0; v < chapter.length; v++) {
        // Empty placeholders preserve the original verse numbering.
        final verse = chapter[v] as String?;
        if (verse == null || verse.trim().isEmpty) continue;
        verses.add({
          'bookNumber': bookNumber,
          'bookName': bookName,
          'chapter': c + 1,
          'verse': v + 1,
          'text': verse,
        });
      }
    }
  }
  if (verses.isEmpty) throw const FormatException('Bible has no verses');
  return verses;
}
