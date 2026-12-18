# Alcovia Assistant Tools

HTTP tool layer for the Alcovia AI assistant (Bun + TypeScript + Express + Zod). It exposes the eight tools over JSON, enforces role-based privacy, applies booking policy from the FAQs, and records real actions.

## Run

From the repository root (installs `api` dependencies automatically if missing):

```bash
bun run start        # http://localhost:8000 (PORT overrides)
bun run test         # full test suite
bun run typecheck
```

Alternatively: `cd api && bun install && bun run start`.

Endpoints: `POST /tools/:name`, `GET /tools`, `POST /reset`, `GET /health`. Tool requests are `{ caller_id, role, args }` and responses are `{ ok: true, data }` or `{ ok: false, error: { code, message } }`; codes are `forbidden`, `not_found`, `invalid_request`, `needs_clarification`.

## Data findings and decisions

- **Time is fixed, not the system clock.** `meta.json` sets `now` to `2026-12-21T10:00:00+05:30`. All session starts are normalized to canonical IST (`+05:30`): `S007` becomes 11:30 IST (upcoming), `S008` becomes 18:00 IST (past), `S006` is a stale `scheduled` session in the past, and `S009` is a future cancelled session. A seeded session inside the winter break (`S068`) remains visible; the rule only blocks new reschedules.
- **Normalization and dedupe.** IDs are trimmed and uppercased (including progress log `L010`'s lowercase `st003`), `ST011`'s messy name becomes `Aarav Khanna`, `DD/MM/YYYY` progress dates become `YYYY-MM-DD`, duplicate session `S057` is kept once, and duplicate FAQ questions keep the newest version (`F017` over `F002`; `F018` over `F003`). Blank `summary_for_family` values become `null`.
- **Private fields never leave the system.** Phone numbers, emails, `parent_ids`, `joined_on`, coach/parent names, session `internal_note`, `mentor_id`, progress `logged_by` and FAQ `category`/`audience` are dropped at load time or excluded by serializers. `internal` FAQs are visible only to coaches.
- **Identity and scope.** A caller id is resolved only against the claimed role; missing, unknown or mismatched identities are `forbidden`. Existing students or sessions outside the caller's scope are `forbidden`; unknown ids are `not_found`. A known student with no roadmap (`ST015`) returns `not_found` rather than an empty roadmap.
- **Reads.** `list_sessions` sorts earliest first; `upcoming` means start ≥ `meta.now` and not cancelled, `past` means start < `meta.now` (even if stored status is `scheduled`). With status omitted, cancelled sessions are included. `get_progress` takes optional inclusive `from`/`to` as `YYYY-MM-DD` or `DD/MM/YYYY`; invalid or inverted dates are `invalid_request`. `search_faqs` ranks relevant entries and returns `[]` when nothing matches rather than guessing.
- **Rescheduling.** Rules come from FAQs `F017` and `F016`: only a `scheduled`, future session can move, and both its original start and the new time must be at least 12 hours from `meta.now`. The new time is strict ISO 8601 with an explicit offset; a timezone-less value returns `needs_clarification`, malformed or impossible values `invalid_request`. New sessions cannot fall in the winter break (30 December–3 January, checked in IST), cannot overlap another non-cancelled session for the same student or mentor (adjacent slots are fine), and each student is limited to 3 reschedules per calendar month in IST. Successful moves persist for later calls until `POST /reset`.
- **Actions.** `escalate_to_coach` always resolves the coach from the student's record, never from caller arguments. The three action tools append one JSON object per line to `actions_log.jsonl` at the repository root (override with `ACTIONS_LOG_PATH`); read tools and failed/refused calls are not logged. They send no notifications. `POST /reset` restores the original data, clears counters and empties the log.

The test suite covers the sample calls exactly, the privacy matrix, data quirks, reschedule policy boundaries and action/reset sequences.
