import { getBibleBookMeta } from './bible-books';

export const BIBLE_REFERENCE_PROMPT_VERSION = '1';

// The position in this list is the canonical book number, starting at one.
const bookOrder = Array.from({ length: 66 }, (_, i) =>
  getBibleBookMeta(i + 1)!.englishName,
).join(', ');

export const BIBLE_REFERENCE_PROMPT = `Find Bible references that most directly match the meaning of the user's query.
Return only a JSON array of numeric references.
Each reference is [bookNumber, chapter, verse] or [bookNumber, chapter, startVerse, endVerse] for a consecutive range.
Use this book order, numbered 1 through 66 in the order listed:
${bookOrder}
Return at most 5 references, most relevant first.
Match paraphrases, informal wording and spelling mistakes. Preserve negation, conditions and the subject of the question.
Prefer passages that directly answer the question. Include context when needed.
If a question is ambiguous or unrelated to the Bible, return [].
Use only valid references. Never include verse text, explanations, names or markdown.
For example, in Bible search "what does expect from man" can mean what God requires of people. Micah 6:8 is [33,6,8].`;
