# Decision Log — Skylark Pulse

## Product interpretation

I interpreted the assignment as a decision-support agent, not a chat wrapper around rows. A founder should receive a direct answer, a few decision-relevant metrics, what needs attention, recommended moves, and visible caveats. Raw records support the analysis rather than becoming the interface.

“This quarter” means the UTC calendar quarter unless another period is named. The supplied CSVs are an onboarding mechanism only: they should be imported into separate monday.com boards, and the agent never reads or embeds them. Every answer queries monday.com again. Because the original files were not present in the workspace, the integration uses schema-adaptive column aliases rather than assuming exact headers.

## Key decisions and trade-offs

### 1. monday.com GraphQL API over MCP

I chose monday.com's versioned GraphQL API (`2026-07`) for predictable hosted authentication and pagination. A connection check reads both specified boards before opening the workspace. The integration then fetches all active rows through `items_page` / `next_items_page` on every question. There are no mutations.

Trade-off: personal tokens inherit user permissions. Production should use OAuth or a dedicated read-only user, scoped to the required boards.

### 2. Groq language layer after deterministic BI

Groq (`openai/gpt-oss-20b`) converts conversational founder language into a constrained analytics request and explains the resulting evidence. The response format is schema-constrained. Metrics, filters, normalization, data-quality caveats, and leadership totals remain deterministic TypeScript calculations. A numeric grounding check rejects explanations that introduce unsupported figures, and provider failure falls back to the verified result.

Trade-off: two small inference calls add latency and send the question plus bounded result context to Groq. This is preferable to allowing a model to calculate financial metrics, and no monday.com credential is shared with Groq.

Unsupported or underspecified questions ask for the missing metric or comparison instead of silently becoming pipeline questions. Schema-agnostic retrieval ranks matches across item names and returned column values, then narrates only fields in those matches. Workforce questions sum recognized worker-count or crew-size fields on active work orders and disclose possible double-counting because stable worker identities are absent.

### 3. Schema-adaptive normalization

The integration resolves business fields through common title aliases, not hardcoded column IDs. Dataset-specific semantics are preserved: Tentative Close Date drives forecasts, Close Date (A) drives historical won analysis, Probable End Date drives delivery timing, and Execution Status remains categorical rather than being invented as percentage progress. It normalizes sector names, qualitative and numeric probability, common date formats, INR lakh/crore, and international K/M/B notation. Repeated headers and empty monday.com placeholder items are classified and excluded while retrieved and usable counts remain visible. Missing data excludes only the affected metric.

Trade-off: production onboarding should let an admin confirm inferred mappings.

### 4. No silent currency conversion

For mixed currencies, totals use the dominant currency and disclose exclusions. Assuming exchange rates would create false precision and introduce a time-sensitive dependency.

Trade-off: governed FX rates are required for complete cross-currency totals.

### 5. monday.com-only hosted workspace

The public prototype deliberately contains no synthetic fallback or embedded board rows. The hosted deployment reads its token and two board IDs from encrypted runtime configuration, validates board access and row counts automatically, and then enables analysis. A browser-tab-only override remains available for reviewers who need to test different boards.

Trade-off: the prototype is immediately testable but uses one managed monday.com identity. A production release should replace the shared personal token with monday.com OAuth and encrypted per-user sessions.

### 6. Cloudflare Worker + React on OpenAI Sites

One Worker deployment keeps monday.com requests server-side while serving a responsive React interface from the same origin. No database is required because the system is read-only and each answer is a fresh snapshot.

Trade-off: without a warehouse, historical comparisons depend on dates in current rows. Production should ingest immutable daily snapshots.

## Leadership updates

I interpreted the optional requirement as a copy-ready executive brief rather than another generic dashboard. The dedicated Leadership Brief view combines both boards into a fixed structure: one-line headline; booked revenue; explicitly period-dated pipeline; active value outside or unassigned to the period; active and at-risk delivery; decisions or asks; and a compact data-quality note. It refreshes from monday.com and can be copied in one click. The narrative shares the same typed response as the visible metrics, preventing number drift.

## What I would do next

- Expand the structured intent schema and add a broad founder-question evaluation suite.
- Add fiscal calendars, targets, governed FX, stage configuration, entity resolution, and immutable snapshots.
- Add OAuth/SSO, tenant controls, mapping confirmation, audit logs, rate limiting, and redacted live-board contract tests.
