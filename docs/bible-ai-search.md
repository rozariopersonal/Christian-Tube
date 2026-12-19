# Bible reference search

The Bible search endpoint can use Gemini to suggest ranked numeric references alongside the existing vector search. The backend fetches the verse text from the Bible index and rejects references that cannot be resolved. Clients continue to receive the existing search response.

## Configuration

Set `GEMINI_API_KEY` on the backend and enable `BIBLE_AI_SEARCH_ENABLED=true` to use the feature. It is disabled by default. The existing Upstash Bible index must also be configured.

| Variable | Default | Purpose |
| --- | --- | --- |
| `BIBLE_AI_SEARCH_MODEL` | `gemini-2.5-flash-lite` | Gemini model |
| `BIBLE_AI_SEARCH_TIMEOUT_MS` | 2500 | Provider timeout in milliseconds |
| `BIBLE_AI_SEARCH_DATA_VERSION` | 1 | Change when the Bible index changes |

The prompt version is defined in `bible-reference-ai.prompt.ts`. Increment it when changing the prompt. Redis caches successful references and complete search results for 30 days when configured.

## Search behavior

- Direct references bypass Gemini.
- Conceptual queries run vector search and the reference lookup concurrently.
- A failed or empty lookup leaves the vector results available.
- References are fetched in one batch. Incomplete ranges are discarded.
- Results are merged by rank and overlapping passages are deduplicated.
- If vector queries fail, verified reference results can still be returned when the index fetch endpoint is available.

The model does not provide verse text. The existing clients localize results to the selected translation.

## Evaluation

Run two backend instances with the same index, one with the feature disabled and one enabled. Then run

```sh
node scripts/evaluate-bible-search.mjs http://localhost:3000 http://localhost:3001
```

The script uses `scripts/bible-search-evaluation.json` to report mean reciprocal rank, recall at five, unrelated query result rate and latency. Extend the cases with reviewed multilingual and theological questions before a broad rollout. Calls to the enabled instance incur provider costs.

Use server analytics for `bible_reference_lookup` to monitor provider status and token usage. Disable the feature with `BIBLE_AI_SEARCH_ENABLED=false` if needed.
