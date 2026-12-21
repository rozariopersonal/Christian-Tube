import { canonicalLanguageCode } from '../../../shared/ui/language-meta';

export interface BibleVersionInfo {
  id: string;
  label: string;
  fullName: string;
  language: string;
  description?: string;
  license?: string;
  licenseUrl?: string;
  copyrightHolder?: string;
  attributionText?: string;
  sourceUrl?: string;
}

export function getVersionAttributionNotice(version: BibleVersionInfo): string {
  const attribution = version.attributionText?.trim();
  if (attribution) return attribution;
  const license = version.license?.trim();
  if (license) return `${version.fullName} (${license})`;
  return version.fullName;
}

/**
 * Canonical language code -> ordered Bible version IDs.
 * Used to list and prioritize Bible versions matching the user's language preferences.
 */
export const LANGUAGE_TO_BIBLE_VERSIONS: Readonly<Record<string, readonly string[]>> = {
  en: ['nasb', 'nlt', 'niv', 'amp', 'msg', 'kjv', 'asv', 'web', 'bbe', 'ylt', 'wb'],
  ta: ['taobvsi', 'tam_tcv'],
  hi: ['hin_irv', 'hin_hcv'],
  te: ['tel_irv', 'tel_tcv'],
  ml: ['mal_irv', 'mal_mcv'],
  kn: ['kan_irv', 'kan_kcv'],
  bn: ['ben_bcv'],
  mr: ['mar_mcv'],
  pa: ['pan_pcv'],
  ur: ['urd_ucv'],
  gu: ['guj_irv'],
  as: ['asm_irv'],
  it: ['diodati', 'riveduta'],
  de: ['elberfelder', 'elberfelder1905', 'luther1545'],
  fr: ['martin'],
  pl: ['polgdanska'],
  es: ['sse'],
  nl: ['statenvertaling'],
};

export const BIBLE_VERSION_TO_LANGUAGE: Readonly<Record<string, string>> = Object.entries(
  LANGUAGE_TO_BIBLE_VERSIONS,
).reduce<Record<string, string>>((acc, [lang, ids]) => {
  for (const id of ids) acc[id] = lang;
  return acc;
}, {});

export function getVersionsForLanguages(preferredLanguageCodes: readonly string[]): {
  preferred: BibleVersionInfo[];
  others: BibleVersionInfo[];
} {
  const normalized = preferredLanguageCodes.map((c) => canonicalLanguageCode(c));
  if (normalized.length === 0 || normalized.includes('All')) {
    return { preferred: [...BIBLE_VERSIONS], others: [] };
  }

  const byId = new Map(BIBLE_VERSIONS.map((v) => [v.id, v]));
  const preferred: BibleVersionInfo[] = [];
  const seen = new Set<string>();

  for (const code of normalized) {
    const mappedIds = LANGUAGE_TO_BIBLE_VERSIONS[code] ?? [];
    for (const id of mappedIds) {
      const info = byId.get(id);
      if (info && !seen.has(id)) {
        preferred.push(info);
        seen.add(id);
      }
    }
    // Also include any version whose English language name resolves to this code
    for (const v of BIBLE_VERSIONS) {
      if (!seen.has(v.id) && canonicalLanguageCode(v.language) === code) {
        preferred.push(v);
        seen.add(v.id);
      }
    }
  }

  const others = BIBLE_VERSIONS.filter((v) => !seen.has(v.id));
  return { preferred, others };
}

export const BIBLE_VERSIONS: readonly BibleVersionInfo[] = [
  {
    id: 'nasb',
    label: 'NASB',
    fullName: 'New American Standard Bible',
    language: 'English',
    description: 'Highly accurate and literal modern English translation.',
    license: 'The Lockman Foundation License',
    licenseUrl: 'https://www.lockman.org',
    copyrightHolder: 'The Lockman Foundation',
    attributionText:
      'Scripture taken from the NEW AMERICAN STANDARD BIBLE®, Copyright © 1960, 1971, 1977, 1995 by The Lockman Foundation. Used by permission.',
    sourceUrl: 'https://www.lockman.org',
  },
  {
    id: 'nlt',
    label: 'NLT',
    fullName: 'New Living Translation',
    language: 'English',
    description: 'Clear, contemporary English translation rendered faithfully from ancient texts.',
    license: 'Tyndale House Publishers License',
    licenseUrl: 'https://www.tyndale.com',
    copyrightHolder: 'Tyndale House Foundation',
    attributionText:
      'Scripture quotations marked NLT are taken from the Holy Bible, New Living Translation, copyright © 1996, 2004, 2015 by Tyndale House Foundation. Used by permission of Tyndale House Publishers, Carol Stream, Illinois 60188. All rights reserved.',
    sourceUrl: 'https://www.tyndale.com',
  },
  {
    id: 'niv',
    label: 'NIV',
    fullName: 'New International Version (2011)',
    language: 'English',
    description: "The world's most popular modern English Bible translation.",
    license: 'Biblica License',
    licenseUrl: 'https://www.biblica.com',
    copyrightHolder: 'Biblica, Inc.',
    attributionText:
      'Scripture quotations taken from The Holy Bible, New International Version® (NIV®), Copyright © 1973, 1978, 1984, 2011 by Biblica, Inc.® Used by permission. All rights reserved worldwide.',
    sourceUrl: 'https://www.biblica.com',
  },
  {
    id: 'amp',
    label: 'AMP',
    fullName: 'Amplified Bible',
    language: 'English',
    description: 'Amplified translation revealing nuances and shades of meaning.',
    license: 'The Lockman Foundation License',
    licenseUrl: 'https://www.lockman.org',
    copyrightHolder: 'The Lockman Foundation',
    attributionText:
      'Scripture quotations taken from the Amplified® Bible (AMP), Copyright © 2015 by The Lockman Foundation. Used by permission. www.lockman.org',
    sourceUrl: 'https://www.lockman.org',
  },
  {
    id: 'msg',
    label: 'MSG',
    fullName: 'The Message',
    language: 'English',
    description: 'Vibrant, contemporary idiom translation by Eugene H. Peterson.',
    license: 'NavPress / Tyndale License',
    licenseUrl: 'https://navpress.com',
    copyrightHolder: 'Eugene H. Peterson / NavPress',
    attributionText:
      'The Message: The Bible in Contemporary Language copyright © 1993, 2002, 2018 by Eugene H. Peterson. All rights reserved. Used by permission of NavPress.',
    sourceUrl: 'https://navpress.com',
  },
  {
    id: 'kjv',
    label: 'KJV',
    fullName: 'King James Version',
    language: 'English',
    description: 'The historic and revered 1611 English Bible.',
    license: 'Public Domain',
    copyrightHolder: 'Public Domain (Crown rights in UK only)',
    attributionText: 'King James Version 1611 Authorized Version. In the Public Domain.',
    sourceUrl: 'https://ebible.org/kjv/',
  },
  {
    id: 'asv',
    label: 'ASV',
    fullName: 'American Standard Version',
    language: 'English',
    description: 'Accurate literal standard American translation.',
    license: 'Public Domain',
    copyrightHolder: 'Thomas Nelson & Sons (1901)',
    attributionText: 'American Standard Version (1901). In the Public Domain.',
    sourceUrl: 'https://ebible.org/asv/',
  },
  {
    id: 'web',
    label: 'WEB',
    fullName: 'World English Bible',
    language: 'English',
    description: 'Modern, accurate, and easy to read English translation.',
    license: 'Public Domain',
    licenseUrl: 'https://ebible.org/web/',
    copyrightHolder: 'Rainbow Missions, Inc.',
    attributionText:
      'The World English Bible is in the Public Domain (not copyrighted). Dedicated to God.',
    sourceUrl: 'https://ebible.org/web/',
  },
  {
    id: 'bbe',
    label: 'BBE',
    fullName: 'Bible in Basic English',
    language: 'English',
    description: 'Simplified 850-word standard English vocabulary.',
    license: 'Public Domain',
    copyrightHolder: 'S. H. Hooke / Cambridge University Press',
    attributionText: 'Bible in Basic English (1949/1964). In the Public Domain.',
    sourceUrl: 'https://ebible.org/bbe/',
  },
  {
    id: 'ylt',
    label: 'YLT',
    fullName: "Young's Literal Translation",
    language: 'English',
    description: 'Ultra-literal 1898 translation that preserves the word order of the originals.',
    license: 'Public Domain',
    copyrightHolder: 'Robert Young (1898)',
    attributionText: "Young's Literal Translation (1898 revision). Public Domain.",
    sourceUrl: 'https://api.getbible.net/v2/ylt.json',
  },
  {
    id: 'wb',
    label: 'WB',
    fullName: "Webster's Bible (1833)",
    language: 'English',
    description: "Noah Webster's 1833 revision of the King James with modernized grammar.",
    license: 'Public Domain',
    copyrightHolder: 'Noah Webster (1833)',
    attributionText: "Webster's Bible (1833). Public Domain.",
    sourceUrl: 'https://api.getbible.net/v2/wb.json',
  },
  {
    id: 'taobvsi',
    label: 'தமிழ் (BSI)',
    fullName: 'Tamil Old Version (BSI)',
    language: 'Tamil',
    description: 'The classic Bower revision standard Tamil Bible used across Tamil churches.',
    license: 'Public Domain (India)',
    attributionText:
      'Tamil Old Version Bible (Bower-Balfour Revision). In the Public Domain in India.',
    sourceUrl: 'https://github.com/berinaniesh/bible-tamil',
  },
  {
    id: 'tam_tcv',
    label: 'தமிழ் (TCV)',
    fullName: 'Tamil Contemporary Version (TCV)',
    language: 'Tamil',
    description: 'Modern, natural Tamil translation by Biblica.',
    license: 'Biblica License',
    sourceUrl: 'https://www.biblica.com',
  },
  {
    id: 'hin_irv',
    label: 'हिन्दी (IRV)',
    fullName: 'Hindi Indian Revised Version',
    language: 'Hindi',
    description: 'Clear modern Hindi translation for everyday devotions.',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    copyrightHolder: 'Bridge Connectivity Solutions Pvt. Ltd.',
    attributionText:
      'Indian Revised Version (IRV) Hindi © 2017 by Bridge Connectivity Solutions Pvt. Ltd. is licensed under a Creative Commons Attribution-ShareAlike 4.0 International License.',
    sourceUrl: 'https://ebible.org/hin2017/',
  },
  {
    id: 'hin_hcv',
    label: 'हिन्दी (HCV)',
    fullName: 'Hindi Contemporary Version (HCV)',
    language: 'Hindi',
    description: 'Modern, clear Hindi translation by Biblica.',
    license: 'Biblica License',
    sourceUrl: 'https://www.biblica.com',
  },
  {
    id: 'tel_irv',
    label: 'తెలుగు (IRV)',
    fullName: 'Telugu Indian Revised Version',
    language: 'Telugu',
    description: 'Indian Revised Version in Telugu with clear devotional phrasing.',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    copyrightHolder: 'Bridge Connectivity Solutions Pvt. Ltd.',
    attributionText:
      'Indian Revised Version (IRV) Telugu © 2019 by Bridge Connectivity Solutions Pvt. Ltd. is licensed under a Creative Commons Attribution-ShareAlike 4.0 International License.',
    sourceUrl: 'https://ebible.org/tel2017/',
  },
  {
    id: 'tel_tcv',
    label: 'తెలుగు (TCV)',
    fullName: 'Telugu Contemporary Version (TCV)',
    language: 'Telugu',
    description: 'Modern Telugu translation by Biblica.',
    license: 'Biblica License',
    sourceUrl: 'https://www.biblica.com',
  },
  {
    id: 'mal_irv',
    label: 'മലയാളം (IRV)',
    fullName: 'Malayalam Indian Revised Version',
    language: 'Malayalam',
    description: 'Indian Revised Version in Malayalam, faithful to original texts.',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    copyrightHolder: 'Bridge Connectivity Solutions Pvt. Ltd.',
    attributionText:
      'Indian Revised Version (IRV) Malayalam © 2017 by Bridge Connectivity Solutions Pvt. Ltd. is licensed under a Creative Commons Attribution-ShareAlike 4.0 International License.',
    sourceUrl: 'https://ebible.org/mal/',
  },
  {
    id: 'mal_mcv',
    label: 'മലയാളം (MCV)',
    fullName: 'Malayalam Contemporary Version (MCV)',
    language: 'Malayalam',
    description: 'Contemporary Malayalam translation by Biblica.',
    license: 'Biblica License',
    sourceUrl: 'https://www.biblica.com',
  },
  {
    id: 'kan_irv',
    label: 'ಕನ್ನಡ (IRV)',
    fullName: 'Kannada Indian Revised Version',
    language: 'Kannada',
    description: 'Indian Revised Version in Kannada language.',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    copyrightHolder: 'Bridge Connectivity Solutions Pvt. Ltd.',
    attributionText:
      'Indian Revised Version (IRV) Kannada © 2017 by Bridge Connectivity Solutions Pvt. Ltd. is licensed under a Creative Commons Attribution-ShareAlike 4.0 International License.',
    sourceUrl: 'https://ebible.org/kanirv/',
  },
  {
    id: 'kan_kcv',
    label: 'ಕನ್ನಡ (KCV)',
    fullName: 'Kannada Contemporary Version (KCV)',
    language: 'Kannada',
    description: 'Contemporary Kannada translation by Biblica.',
    license: 'Biblica License',
    sourceUrl: 'https://www.biblica.com',
  },
  {
    id: 'ben_bcv',
    label: 'বাংলা (BCV)',
    fullName: 'Bengali Contemporary Version (BCV)',
    language: 'Bengali',
    description: 'Contemporary Bengali translation by Biblica.',
    license: 'Biblica License',
    sourceUrl: 'https://www.biblica.com',
  },
  {
    id: 'mar_mcv',
    label: 'मराठी (MCV)',
    fullName: 'Marathi Contemporary Version (MCV)',
    language: 'Marathi',
    description: 'Contemporary Marathi translation by Biblica.',
    license: 'Biblica License',
    sourceUrl: 'https://www.biblica.com',
  },
  {
    id: 'pan_pcv',
    label: 'ਪੰਜਾਬੀ (PCV)',
    fullName: 'Punjabi Contemporary Version (PCV)',
    language: 'Punjabi',
    description: 'Contemporary Punjabi translation by Biblica.',
    license: 'Biblica License',
    sourceUrl: 'https://www.biblica.com',
  },
  {
    id: 'urd_ucv',
    label: 'اردو (UCV)',
    fullName: 'Urdu Contemporary Version (UCV)',
    language: 'Urdu',
    description: 'Contemporary Urdu translation by Biblica.',
    license: 'Biblica License',
    sourceUrl: 'https://www.biblica.com',
  },
  {
    id: 'guj_irv',
    label: 'ગુજરાતી (IRV)',
    fullName: 'Gujarati Indian Revised Version',
    language: 'Gujarati',
    description: 'Indian Revised Version in Gujarati.',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    sourceUrl: 'https://ebible.org',
  },
  {
    id: 'asm_irv',
    label: 'অসমীয়া (IRV)',
    fullName: 'Assamese Indian Revised Version',
    language: 'Assamese',
    description: 'Indian Revised Version in Assamese.',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    sourceUrl: 'https://ebible.org',
  },
  {
    id: 'diodati',
    label: 'Diodati',
    fullName: 'Giovanni Diodati Bibbia (1649)',
    language: 'Italian',
    description: "Giovanni Diodati's classic Italian translation.",
    license: 'Public Domain',
    sourceUrl: 'https://api.getbible.net/v2/diodati.json',
  },
  {
    id: 'riveduta',
    label: 'Riveduta',
    fullName: 'La Sacra Bibbia Riveduta (1927)',
    language: 'Italian',
    description: 'The 1927 revised Italian Bible.',
    license: 'Public Domain',
    sourceUrl: 'https://api.getbible.net/v2/riveduta.json',
  },
  {
    id: 'elberfelder',
    label: 'Elberfelder',
    fullName: 'Elberfelder Bibel (1871)',
    language: 'German',
    description: 'The original 1871 Elberfelder translation.',
    license: 'Public Domain',
    sourceUrl: 'https://api.getbible.net/v2/elberfelder.json',
  },
  {
    id: 'elberfelder1905',
    label: 'Elberfelder 1905',
    fullName: 'Elberfelder Bibel (1905)',
    language: 'German',
    description: 'Highly literal German translation from 1905.',
    license: 'Public Domain',
    sourceUrl: 'https://api.getbible.net/v2/elberfelder1905.json',
  },
  {
    id: 'luther1545',
    label: 'Luther 1545',
    fullName: 'Luther Bibel (1545)',
    language: 'German',
    description: "Martin Luther's classic 1545 German Bible.",
    license: 'Public Domain',
    sourceUrl: 'https://api.getbible.net/v2/luther1545.json',
  },
  {
    id: 'martin',
    label: 'Martin',
    fullName: 'Bible David Martin (1744)',
    language: 'French',
    description: "David Martin's faithful 1744 French translation.",
    license: 'Public Domain',
    sourceUrl: 'https://api.getbible.net/v2/martin.json',
  },
  {
    id: 'polgdanska',
    label: 'Gdańska',
    fullName: 'Biblia Gdańska (1632)',
    language: 'Polish',
    description: 'The beloved Polish Gdańsk Bible.',
    license: 'Public Domain',
    sourceUrl: 'https://api.getbible.net/v2/polgdanska.json',
  },
  {
    id: 'sse',
    label: 'SSE',
    fullName: 'Spanish Sagradas Escrituras (1569)',
    language: 'Spanish',
    description: 'The classic 1569 Spanish Bible of Casiodoro de Reina.',
    license: 'Public Domain',
    sourceUrl: 'https://api.getbible.net/v2/sse.json',
  },
  {
    id: 'statenvertaling',
    label: 'Staten',
    fullName: 'Statenvertaling (1637)',
    language: 'Dutch',
    description: 'The authorized Dutch State Translation of 1637.',
    license: 'Public Domain',
    sourceUrl: 'https://api.getbible.net/v2/statenvertaling.json',
  },
];

export const BOOK_ABBREVS: readonly string[] = [
  '',
  'GEN', 'EXO', 'LEV', 'NUM', 'DEU', 'JOS', 'JDG', 'RUT', '1SA', '2SA',
  '1KI', '2KI', '1CH', '2CH', 'EZR', 'NEH', 'EST', 'JOB', 'PSA', 'PRO',
  'ECC', 'SNG', 'ISA', 'JER', 'LAM', 'EZK', 'DAN', 'HOS', 'JOL', 'AMO',
  'OBA', 'JON', 'MIC', 'NAM', 'HAB', 'ZEP', 'HAG', 'ZEC', 'MAL',
  'MAT', 'MRK', 'LUK', 'JHN', 'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH',
  'PHP', 'COL', '1TH', '2TH', '1TI', '2TI', 'TIT', 'PHM', 'HEB', 'JAS',
  '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'REV',
];

export interface BibleBook {
  bookNumber: number;
  name: string;
  chapters: number;
}

export interface BibleVerse {
  verse: number;
  text: string;
}

export interface CrossRefTarget {
  b?: number;
  bt: string;
  c: number;
  v: number;
  e?: number;
  s?: number;
}

export interface VerseCrossRefs {
  v: number;
  refs: CrossRefTarget[];
}

export interface StudyOriginalLanguage {
  lemma?: string;
  transliteration?: string;
  strongs?: string;
  lexical_meaning?: string;
}

export interface StudyTerm {
  reference?: { book: number; chapter: number; verse: number };
  surface_forms?: string[];
  lemma?: string;
  concept_id?: string;
  concept_name?: string;
  english_name?: string;
  definition?: string;
  biblical_meaning?: string;
  historical_context?: string;
  cultural_context?: string;
  citations?: string[];
  original_language?: StudyOriginalLanguage | null;
}

export interface ChapterStudy {
  chapter_summary?: string;
  terms?: StudyTerm[];
}

export interface BibleBookmark {
  key: string; // e.g. "1:1:1"
  bookNumber: number;
  bookName: string;
  chapter: number;
  verse: number;
  text: string;
  createdAt: string;
}

export interface BibleSemanticHit {
  id: string;
  score: number;
  kind?: 'verse' | 'passage';
  bookNumber: number | null;
  bookName: string | null;
  chapter: number | null;
  verse: number | null;
  endVerse?: number | null;
  reference: string;
  text: string;
}

export interface BibleSemanticSearchResponse {
  query: string;
  count: number;
  results: BibleSemanticHit[];
}
