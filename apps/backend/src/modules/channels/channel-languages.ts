import { BadRequestException } from '@nestjs/common';

const aliases = new Map<string, string>([
  ["english","en"],
  ["tamil","ta"],
  ["தமிழ்","ta"],
  ["hindi","hi"],
  ["हिन्दी","hi"],
  ["telugu","te"],
  ["తెలుగు","te"],
  ["kannada","kn"],
  ["ಕನ್ನಡ","kn"],
  ["malayalam","ml"],
  ["മലയാളം","ml"],
  ["gujarati","gu"],
  ["ગુજરાતી","gu"],
  ["marathi","mr"],
  ["मराठी","mr"],
  ["bengali","bn"],
  ["বাংলা","bn"],
  ["punjabi","pa"],
  ["ਪੰਜਾਬੀ","pa"],
  ["nepali","ne"],
  ["नेपाली","ne"],
  ["german","de"],
  ["deutsch","de"],
  ["romanian","ro"],
  ["română","ro"],
  ["portuguese","pt"],
  ["português","pt"],
  ["sinhala","si"],
  ["සිංහල","si"],
  ["spanish","es"],
  ["español","es"],
  ["french","fr"],
  ["français","fr"],
  ["italian","it"],
  ["italiano","it"],
  ["polish","pl"],
  ["polski","pl"],
  ["russian","ru"],
  ["русский","ru"],
  ["hungarian","hu"],
  ["magyar","hu"],
  ["malagasy","mg"],
  ["japanese","ja"],
  ["日本語","ja"],
  ["korean","ko"],
  ["한국어","ko"],
]);

const englishNames = new Intl.DisplayNames('en', { type: 'language', fallback: 'none' });

function channelLanguageCode(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 64) return undefined;
  const key = value.trim().toLowerCase();
  const tag = aliases.get(key) ?? key.replace(/_/g, '-');
  if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(tag)) return undefined;
  try {
    const code = new Intl.Locale(tag).language;
    return ['all', 'mis', 'mul', 'und', 'zxx'].includes(code) || !englishNames.of(code)
      ? undefined
      : code;
  } catch {
    return undefined;
  }
}

export function explicitChannelLanguages(value: unknown): { language: string | null; languages: string[] } {
  if (!Array.isArray(value) || value.length > 30) {
    throw new BadRequestException('languages must be an array of up to 30 language names or codes');
  }
  const codes = value.map(channelLanguageCode);
  if (codes.some((code) => code === undefined)) {
    throw new BadRequestException('languages contains an unsupported language name or code');
  }
  const languages = [...new Set(codes.filter((code): code is string => code !== undefined))];
  return { language: languages.length ? englishNames.of(languages[0]) ?? languages[0] : null, languages };
}

export function legacyChannelLanguage(value: string): { language: string | null; languages: string[] } {
  const code = channelLanguageCode(value);
  return { language: value.trim() || null, languages: code ? [code] : [] };
}

export function channelWithLanguages<T extends { language?: string | null; languages?: string[] }>(
  channel: T,
): T & { languages: string[] } {
  const candidates = channel.languages?.length ? channel.languages : [channel.language];
  const codes = candidates.map(channelLanguageCode);
  return { ...channel, languages: [...new Set(codes.filter((code): code is string => code !== undefined))] };
}
