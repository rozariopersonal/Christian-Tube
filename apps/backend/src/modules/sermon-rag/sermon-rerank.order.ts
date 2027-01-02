/**
 * Pure helpers that turn a model's label list into a safe final id order.
 * Invalid, unknown, or duplicate labels are ignored; anything the model left
 * out keeps its original vector-search position after the reranked ones.
 */
export function mergeRerankedOrder(
  candidateIds: string[],
  labels: unknown,
  tailIds: string[] = [],
): { order: string[]; validCount: number } {
  const byLabel = new Map(candidateIds.map((id, i) => [`C${i + 1}`, id]));
  const seen = new Set<string>();
  const ranked: string[] = [];
  if (Array.isArray(labels)) {
    for (const raw of labels) {
      const label = typeof raw === "string" ? raw.trim().toUpperCase() : "";
      const id = byLabel.get(label);
      if (id && !seen.has(id)) {
        seen.add(id);
        ranked.push(id);
      }
    }
  }
  const validCount = ranked.length;
  for (const id of candidateIds) {
    if (!seen.has(id)) {
      seen.add(id);
      ranked.push(id);
    }
  }
  for (const id of tailIds) {
    if (!seen.has(id)) {
      seen.add(id);
      ranked.push(id);
    }
  }
  return { order: ranked, validCount };
}

/** Parses `{"order":[...]}` from the model text; returns null when malformed. */
export function parseRerankLabels(raw: unknown): string[] | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw) as { order?: unknown };
    return Array.isArray(parsed?.order)
      ? parsed.order.filter((x): x is string => typeof x === "string")
      : null;
  } catch {
    return null;
  }
}
