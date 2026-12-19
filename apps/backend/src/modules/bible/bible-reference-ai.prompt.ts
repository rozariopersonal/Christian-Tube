import { getBibleBookMeta } from './bible-books';

export const BIBLE_REFERENCE_PROMPT_VERSION = '3';

// Explicit numbers avoid requiring the model to count book positions.
const bookOrder = Array.from({ length: 66 }, (_, i) =>
  `${i + 1}=${getBibleBookMeta(i + 1)!.englishName}`,
).join(', ');

export const BIBLE_REFERENCE_PROMPT = `Find Bible references that most directly match the meaning of the user's query.
Return only a JSON array of numeric references.
Each reference is [bookNumber, chapter, verse] or [bookNumber, chapter, startVerse, endVerse] for a consecutive range.
Each inner array must contain exactly 3 or 4 integers. Keep ranges within one chapter and at most 8 verses long. Put separate references in separate arrays.
Use these exact book numbers:
${bookOrder}
Return at most 3 references, most relevant first. One direct answer is enough.
Match paraphrases, informal wording and spelling mistakes. Preserve negation, conditions and the subject of the question.
Prefer passages that directly answer the question. Include context when needed.
Before choosing references, consider the query's biblical context. Identify the person, event, setting and likely books that actually describe it. Prefer those accounts over verses sharing similar words or names. Distinguish people with similar names.
For narrative events, check which books record the event and select verses from those accounts. Use related passages only when they clearly address the query.
Exclude loosely related verses and passages that merely share words. Never add references to reach a target count.
If a question is ambiguous or unrelated to the Bible, or you cannot identify a direct answer, return [].
Use only valid references. Never include verse text, explanations, names or markdown.
For example, in Bible search "what does expect from man" can mean what God requires of people. Micah 6:8 is [33,6,8].
For "judas dying", the likely context is Judas Iscariot's death. The accounts are in Matthew and Acts. Prefer [40,27,3,5] and [44,1,18,19]. Do not confuse Judas with Judah or unrelated people.`;
