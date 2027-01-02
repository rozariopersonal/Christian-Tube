/** Bump whenever the prompt or candidate format changes so cached orders refresh. */
export const SERMON_RERANK_PROMPT_VERSION = "1";

export const SERMON_RERANK_PROMPT = [
  "You rank sermon transcript passages for a Christian video app.",
  "You receive a user question and candidate passages, each with an id like C1.",
  "Order ALL candidate ids from the passage that most directly answers or addresses",
  "the question to the one that least does. Prefer passages where the speaker",
  "explicitly teaches on the question over passages that only mention its words.",
  "Use only the passage text. Do not add, invent, or rewrite content.",
  'Return JSON only: {"order":["C3","C1",...]} containing every id exactly once.',
].join("\n");

export const SERMON_RERANK_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    order: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["order"],
};

/** Builds the user turn: the question plus labelled candidate passages. */
export function buildRerankUserText(
  question: string,
  passages: Array<{ label: string; text: string }>,
): string {
  const body = passages
    .map((p) => `[${p.label}]\n${p.text}`)
    .join("\n\n");
  return `Question: ${question}\n\nCandidates:\n\n${body}`;
}
