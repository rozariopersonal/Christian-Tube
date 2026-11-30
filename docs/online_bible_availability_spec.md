# Online Bible Availability and Selection Spec

## Goal

Prevent users from selecting an online Bible translation when the configured provider chain has recently shown that translation is unavailable or has reached a request limit. Show the reason in the picker and allow selection again after the status expires or a successful retry confirms availability.

## Scope

- Mobile translation picker (`BibleVersionPickerSheet`), including quick/recent chips, primary selection, and comparison selection.
- Web translation picker (`BibleVersionPickerComponent`), including primary and comparison selection.
- Online provider requests from API.Bible and YouVersion, including NASB's API.Bible → YouVersion fallback.
- Online translation availability only. Locally available translations remain selectable when an online provider is unavailable.

## API evidence and current behavior

### Repository evidence

- `apps/mobile/test/online_bible_service_test.dart` contains live chapter-fetch tests for API.Bible and a test note that the live providers currently return HTTP 403 and 429. Those live tests are skipped; this is a recorded observation in the repository, not a newly captured response fixture.
- The mobile service currently treats HTTP 403 and 429 as rate limits, remembers the condition in memory for 15 minutes, and the mobile picker disables rate-limited rows/chips with the label “API limit reached.”
- The API request path tries a configured fallback before returning an empty chapter. On the fallback failure path, the current implementation replaces the primary failure's rate-limit classification with the fallback's classification.
- The web online Bible service falls back for NASB but does not retain provider failure status. The web version picker has no unavailable/limit disabled state.

### Live probe in this analysis

A fresh mobile request to API.Bible for MSG (`GEN.1`) returned HTTP 403 during the focused service test on 2026-11-30. The status was observed in the Dio response error; the response body was not logged or inspected, so this confirms a provider access failure but not its more specific cause. Per API.Bible's error documentation, 403 means the key is not authorized for the requested resource; it should not be labeled as a quota limit without a provider body explicitly saying so. The service now classifies this as access unavailable and disables MSG selection.

Separate shell probes to API.Bible (`JHN.3`, NASB) and YouVersion (`JHN.3`, NIV) could not resolve their hostnames (`No such host is known`). No current YouVersion response or quota state was captured. Do not treat the older skipped-test note as proof that every provider/translation is currently returning 403/429.

### Status interpretation

Use the final HTTP response after the configured fallback chain. Preserve structured provider error code/message where the response includes them. Do not infer “limit reached” from HTTP 403 alone. API.Bible documents 401 as missing/invalid key, 403 as a key not authorized for the requested resource, and 404 as resource not found ([error codes](https://docs.api.bible/getting-started/errors/)); its account documentation describes request limits separately ([rate limits](https://docs.api.bible/getting-started/rate-limiting/)). YouVersion documents 401 as missing/invalid App Key, 403 as valid key without permission, and 429 as rate limit exceeded; the documented 429 body is plain text (`Rate limit exceeded.`) and includes `Retry-After` ([error codes and response examples](https://developers.youversion.com/error-codes)). A provider's structured response and `Retry-After` take precedence for the displayed reason and cooldown. Treat 5xx, timeouts, and transport failures as temporary unavailability, not quota exhaustion.

**Web constraint:** YouVersion documents its edge-generated 429 as lacking CORS headers, so a browser request rejects before JavaScript can read the status or `Retry-After`. Browser code therefore cannot reliably classify this response through the current direct HTTP call. To deliver identical mobile/web status behavior, the web client needs a same-origin/server-side provider relay that returns sanitized availability metadata, or YouVersion must expose the response to the configured web origin. Do not claim that browser-side `HttpClient` alone can distinguish this 429 from a generic transport failure.

## Required behavior

1. Each configured online translation has a status of `unknown`, `available`, `rateLimited`, or `temporarilyUnavailable`. Status is keyed by normalized translation ID and is set only after an attempted request; opening a picker must not fan out requests to every provider/version.
2. A successful response containing usable verses marks the translation `available` and clears its prior unavailable status. For a translation with a fallback provider, success from either provider means available.
3. A final 429 marks the translation `rateLimited`. Use the provider's retry information if valid; otherwise use a bounded 15-minute cooldown.
4. A final 401 marks the translation unavailable with a configuration/authentication reason. A final 403 marks the translation unavailable with an access/permission reason. Neither is “API limit reached” unless the provider response explicitly identifies quota exhaustion.
5. Empty or malformed successful responses, 404/410, 5xx, timeouts, and transport errors after fallback exhaustion mark the translation `temporarilyUnavailable`, with a bounded retry window. Do not classify these as API limits.
6. Preserve any relevant failure from the primary provider while attempting fallback. A fallback failure must not erase a primary 429/permission response; determine the final status from the provider chain and its most actionable response.
7. While status is unavailable, all picker entry points prevent choosing that version as a new primary or comparison, including quick chips, recent/frequent lists, filtered results, and any keyboard/accessibility activation. Provide disabled semantics to assistive technology.
8. Keep unavailable versions visible so users can see why they cannot choose them. Show a concise reason: “API limit reached,” “Access unavailable,” or “Temporarily unavailable.” Do not expose raw provider response text or credentials.
9. If a translation is already active or already in the comparison set when it becomes unavailable, do not silently replace or remove it. Keep the current reading stable, show its unavailable state, and prevent adding it again after removal until recovery.
10. Expire the unavailable state automatically and re-enable selection. A successful provider response clears it immediately. Expiry should cause the picker to refresh its row/chip state while open.
11. Apply the same status and selection rules in mobile and web so a translation cannot be blocked in one client and freely reselected in the other based on equivalent observed provider failures.
12. An installed/local copy is independent of remote provider status and remains selectable/readable offline.

## State lifecycle

- Keep transient status in a shared online Bible availability service, not in individual picker widgets.
- Share state between fetch consumers and the picker so a failed read updates selection availability without another request.
- Store `observedAt`, `retryAt`, provider, response status, and classified reason. Do not persist provider response bodies or keys.
- Use an injectable clock for deterministic expiry tests.
- Avoid repeated retries while a status is active; after expiry, permit the next user-initiated fetch. A picker opening alone should not cause a retry storm.

## Acceptance criteria

- A version whose provider chain finishes with HTTP 429 is visibly disabled in every picker entry point and cannot be selected or added as a comparison.
- A 429 response with a valid `Retry-After` re-enables exactly at expiry; without one, the fallback cooldown applies.
- A permission-related 403 is disabled with an access message and is not mislabeled as a limit.
- A response explicitly identifying quota exhaustion is classified as a limit even when the provider uses a status other than 429.
- A primary 429 followed by a fallback 5xx remains unavailable with the correct reason; a successful fallback clears the failure.
- 5xx, timeout, empty payload, and transport failure disable selection temporarily without displaying “API limit reached.”
- A successful retry clears the disabled state and restores selection without restarting the app.
- Active/current selections are not changed behind the user's back; installed local versions remain usable.
- Mobile and web picker tests cover every entry point and status transition. Service tests use representative HTTP response fixtures, and a separate opt-in live probe records sanitized status/code/retry metadata without logging credentials or verse text.

## Test response fixtures to add

Use sanitized provider-shaped fixtures for:

- API.Bible 429 quota/rate-limit response with optional retry metadata, if observed for the configured key.
- API.Bible 401 authentication and 403 access-denied response, plus a 404 not-found response.
- YouVersion 429 plain-text rate-limit response with `Retry-After`, 401 gateway `fault` envelope, and 403 permission response with a `message` field.
- 5xx and malformed/empty success responses for both providers.
- Primary-provider rate limit followed by fallback success, and by fallback failure.

Provider error shapes above come from the linked official documentation. Exact responses for the configured credentials and translation IDs still require a fresh authorized live capture. The current runner could not capture live response bodies because provider hostnames did not resolve.
