# Skylark Pulse

Founder intelligence for live monday.com Deals and Work Orders.

**Live prototype:** [skylark-signal.sidaraymsarawad496.chatgpt.site](https://skylark-signal.sidaraymsarawad496.chatgpt.site/)

Skylark Pulse answers conversational business questions using current monday.com data. It normalizes messy board fields, calculates auditable commercial and operational metrics, discloses data-quality limitations, and uses Groq to turn verified results into concise executive explanations.

> Every business number is calculated deterministically. Groq interprets the question and explains the verified result; it does not calculate revenue, pipeline, delivery, or quality metrics.

## Why it exists

Founders frequently need answers such as:

- How is the pipeline looking this quarter?
- Which sectors have the strongest coverage?
- How much revenue has been booked?
- Which work orders need intervention?
- Where is cash tied up in receivables?
- What should go into the next leadership update?

Answering these questions normally requires exporting multiple boards, cleaning inconsistent values, joining sales and delivery context, and manually explaining incomplete records. Skylark Pulse performs that workflow on demand against live boards.

## Submission deliverables

| Deliverable | Location |
|---|---|
| Hosted prototype | [Open Skylark Pulse](https://skylark-signal.sidaraymsarawad496.chatgpt.site/) |
| Decision log | [DECISION_LOG.md](DECISION_LOG.md) |
| monday.com setup guide | [docs/MONDAY_SETUP.md](docs/MONDAY_SETUP.md) |
| Source code | This repository / submission ZIP |

## Core capabilities

### Live monday.com integration

- Reads Deals and Work Orders as separate boards through monday.com's GraphQL API.
- Uses cursor pagination so analysis is not limited to the first page.
- Executes GraphQL queries only—there are no monday.com mutations.
- Refreshes both boards for every question.
- Supports managed server credentials and a temporary browser-tab connection override.

### Resilient business data

- Resolves common column-title aliases instead of depending on fixed column IDs.
- Normalizes dates, money, percentages, sectors, client text, stages, and execution statuses.
- Supports INR lakh/crore plus USD, EUR, GBP, and K/M/B notation.
- Detects repeated headers and placeholder import rows.
- Excludes incomplete values only from the metrics they affect.
- Reports retrieved rows, usable rows, field gaps, and calculation caveats.
- Does not silently convert currencies.

### Founder-level intelligence

- Pipeline value, weighted forecast, stage mix, close-date coverage, and concentration.
- Booked revenue and remaining probability-weighted upside.
- Sector comparisons and single-sector performance.
- Delivery status, overdue work, probable end dates, risks, and intervention priorities.
- Receivables and workforce assignments.
- Client, owner, board freshness, and cross-board inventory questions.
- Dedicated Leadership Brief and Data Health views.
- Copy-ready leadership updates grounded in the same live snapshot.

### Grounded Groq explanations

- Uses `openai/gpt-oss-20b` through Groq's OpenAI-compatible Chat Completions API.
- Converts conversational questions into a constrained analytics request.
- Produces a structured executive readout after deterministic calculations finish.
- Checks narrative numbers against the verified analytics payload.
- Falls back to the deterministic response if interpretation, inference, parsing, or grounding fails.
- Never sends monday.com or Groq credentials to the browser.

## Architecture

```text
Founder question
      │
      ▼
React conversational workspace
      │  POST /api/query
      ▼
Cloudflare Worker
      ├── Groq structured query interpreter
      ├── monday.com GraphQL reader
      │     └── read-only cursor pagination
      ├── schema-adaptive field resolver
      ├── normalization layer
      │     └── dates · money · probability · sectors · status · artifacts
      ├── deterministic BI engine
      │     └── verified metrics · exclusions · data-quality score
      └── Groq grounded explanation
            └── executive context · implications · follow-up questions
      │
      ▼
Decision cards · charts · caveats · leadership brief
```

| Layer | Technology | Reason |
|---|---|---|
| Frontend | React, TypeScript, Vite | Fast, responsive conversational interface with typed response rendering. |
| API runtime | Cloudflare Worker | Keeps external API calls and credentials server-side while serving the SPA from one origin. |
| Business data | monday.com GraphQL API `2026-07` | Version-pinned, read-only access with cursor pagination. |
| Language layer | Groq `openai/gpt-oss-20b` | Fast structured interpretation and executive explanation. |
| Analytics | Deterministic TypeScript | Reproducible calculations without model-generated business numbers. |
| Hosting | OpenAI Sites | Public prototype that requires no reviewer setup. |

## Data semantics

The engine preserves the source dataset's business meaning:

| Business field | Interpretation |
|---|---|
| Tentative / Expected Close Date | Forecast period for active pipeline |
| Close Date (A) / Actual Close Date | Historical close date for won revenue |
| Probable End Date | Work-order delivery due date |
| Execution Status | Categorical delivery state, not percentage progress |
| Closure Probability | Weighted forecast input; stage-derived fallback is disclosed |
| Amount Receivable | Outstanding work-order receivable |

“This quarter” uses the UTC calendar quarter unless the user provides another period. In-period pipeline includes only active opportunities with a usable value and expected close date inside that period. Value outside the period and missing-date records are shown separately.

## Local setup

### Requirements

- Node.js 22.13 or newer
- pnpm
- A monday.com personal API token with access to both boards
- A Groq API key

### 1. Install dependencies

```bash
pnpm install
```

### 2. Configure local secrets

Create `.dev.vars` in the project root:

```dotenv
MONDAY_API_TOKEN=your_monday_token
MONDAY_DEALS_BOARD_ID=your_deals_board_id
MONDAY_WORK_ORDERS_BOARD_ID=your_work_orders_board_id
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=openai/gpt-oss-20b
```

`.dev.vars` and `.env*` files are ignored by Git and removed from deployment packaging. Never place real credentials in `.env.example`, frontend code, URLs, screenshots, or commits.

### 3. Start the app

```bash
pnpm dev
```

### 4. Validate the production build

```bash
pnpm lint
pnpm build
```

## monday.com configuration

1. Import the Deals CSV/XLSX into one monday.com board.
2. Import the Work Orders CSV/XLSX into a second board.
3. Use appropriate monday.com column types where possible: Date, Numbers, Status, People, and Text.
4. Copy the numeric board IDs from the board URLs.
5. Configure the three `MONDAY_*` values shown above.

Exact source columns may vary because the integration performs title-based alias matching. Recommended mappings, import guidance, and dataset-specific semantics are documented in [docs/MONDAY_SETUP.md](docs/MONDAY_SETUP.md).

## API endpoints

### `GET /api/health`

Returns service status, read-only scope, monday.com API version, and the active explanation provider.

### `POST /api/connect`

Validates access to both boards and returns their names, types, and row counts.

```json
{
  "connection": {
    "token": "optional-browser-override",
    "dealsBoardId": "123456789",
    "workOrdersBoardId": "987654321"
  }
}
```

The `connection` object can be omitted when managed server credentials are configured.

### `POST /api/query`

Fetches both boards, interprets the question, calculates the answer, and produces a grounded explanation.

```json
{
  "query": "Compare pipeline performance by sector for Q3 2026",
  "history": []
}
```

Responses contain verified metrics, insights, recommended actions, optional breakdowns, quality issues, board provenance, Groq status, and an optional leadership brief.

## Suggested reviewer prompts

1. `Give me a Q3 2026 leadership brief covering revenue, pipeline, delivery risk, and data caveats.`
2. `Compare pipeline performance across all sectors this quarter.`
3. `Which work orders need intervention and why?`
4. `How much is recorded as receivable, and where should leadership focus collections?`
5. `Assess data health across both boards and recommend the three highest-impact cleanup actions.`
6. `How many worker assignments are reported, and which sectors use the most?`
7. `What about fintech?` after a pipeline question to test conversational context.

## Error handling and safeguards

- Missing authentication or inaccessible boards return actionable connection errors.
- monday.com and Groq failures are scrubbed before reaching the browser.
- Questions are length-limited and empty requests are rejected.
- Board IDs are validated before GraphQL execution.
- Unsupported questions request clarification instead of silently substituting another metric.
- Groq failures do not prevent deterministic analytics from returning.
- Model narratives cannot replace the verified metrics displayed in the response.
- Retrieved and usable row counts remain visible on every answer.

## Project structure

```text
src/
  App.tsx                 Conversational workspace and result presentation
  product.css             Skylark Pulse visual system and responsive UI
worker/
  index.ts                API routing, credential resolution, and orchestration
  monday.ts               Read-only monday.com GraphQL integration
  engine.ts               Normalization, deterministic BI, and data quality
  groq.ts                 Structured interpretation and grounded explanation
  model.ts                Normalized board-domain types
shared/
  types.ts                Typed client/server contract
docs/
  MONDAY_SETUP.md         Board import and configuration guide
scripts/
  prepare-sites.mjs       Safe hosted-build packaging
DECISION_LOG.md           Assumptions, trade-offs, and next steps
```

## Security and production considerations

- Credentials are server-side secrets and are never returned in API responses.
- The monday.com integration contains queries only and stores no board data.
- Groq receives the user question and a bounded verified analytics summary, not API credentials.
- The prototype uses one managed monday.com identity for immediate testing.
- A production rollout should add monday.com OAuth, SSO, tenant isolation, rate limiting, audit logs, secret rotation, and immutable historical snapshots.

## Further improvements

- Fiscal-calendar and target configuration.
- Governed foreign-exchange rates for mixed-currency portfolios.
- Admin-confirmed column mapping and status semantics.
- Historical snapshots for true quarter-over-quarter analysis.
- Entity resolution for client aliases and deduplicated worker identity.
- A larger founder-question evaluation suite with response-grounding tests.

## Documentation

- [Decision log](DECISION_LOG.md)
- [monday.com setup guide](docs/MONDAY_SETUP.md)
- [monday.com authentication](https://developer.monday.com/api-reference/docs/authentication)
- [monday.com API versioning](https://developer.monday.com/api-reference/docs/api-versioning)
- [monday.com item pagination](https://developer.monday.com/api-reference/docs/querying-board-items)
- [Groq API reference](https://console.groq.com/docs/api-reference)
- [Groq structured outputs](https://console.groq.com/docs/structured-outputs)

---

Built for the founder-intelligence hackathon: live data, auditable calculations, grounded explanations, and leadership-ready decisions.
