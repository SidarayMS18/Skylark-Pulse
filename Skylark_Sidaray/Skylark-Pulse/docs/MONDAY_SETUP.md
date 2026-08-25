# monday.com setup

Import the supplied CSVs into separate boards named **Deals** and **Work Orders**. Skylark Pulse resolves fields by column title aliases, so exact IDs are not required, but the following structure gives the clearest results.

## Deals board

| Business field | Recommended monday.com type | Suggested title |
|---|---|---|
| Deal / opportunity name | Item name | Deal name |
| Client or account | Text | Client |
| Sector / vertical | Dropdown or Status | Sector |
| Deal stage | Status | Stage |
| Deal value | Numbers with currency | Deal Value |
| Win probability | Numbers with `%` | Probability |
| Expected close | Date | Expected Close |
| Sales owner | People | Owner |

Suggested stage labels: `Discovery`, `Qualified`, `Proposal`, `Negotiation`, `Commercial`, `Closed Won`, `Closed Lost`.

## Work Orders board

| Business field | Recommended monday.com type | Suggested title |
|---|---|---|
| Project / work-order name | Item name | Work Order |
| Client or account | Text | Client |
| Sector / vertical | Dropdown or Status | Sector |
| Execution status | Status or Text | Execution Status |
| Order value / budget | Numbers with currency | Order Value |
| Start date | Date | Start Date |
| Delivery deadline | Date | Due Date |
| Delivery owner | People | Owner |
| Explicit health / risk | Status | Risk |

Suggested delivery labels: `Planning`, `On Track`, `In Progress`, `At Risk`, `Delayed`, `Blocked`, `Complete`.

For the supplied Work Order dataset, Skylark Pulse maps **Probable Start Date** to start date, **Probable End Date** to delivery deadline, and treats **Execution Status** as a categorical status—not a completion percentage. It uses **Amount in Rupees (Excl of GST) (Masked)** as default work-order value and **Amount Receivable (Masked)** for receivables questions.

## Import workflow

1. In monday.com, create a board and choose **Import data → Excel/CSV**.
2. Import each supplied file to its own board. Map the record name to the item-name column.
3. Convert dates, currency/value, probability/progress, status, and people fields to the recommended types above.
4. Keep genuinely missing values empty. Do not replace them with zero or `N/A`; Skylark Pulse distinguishes missing from zero.
5. Confirm the importing user can read both boards.
6. Copy each numeric board ID from the board URL or from monday.com Developer Mode.
7. In Skylark Pulse, choose **Connect monday.com**, then enter the token and both IDs. The connection is validated before the workspace opens.

## Token setup

In monday.com: profile picture → **Developers** → **API token** → **Show**. Personal-token permissions mirror the user’s monday.com permissions. For a judged or production deployment, create a dedicated user that can view only the two required boards.

Skylark Pulse calls `https://api.monday.com/v2` with the stable `API-Version: 2026-07` header. It reads up to 500 items per page and follows `next_items_page` cursors for larger boards. The code contains no GraphQL mutations.

## Messy-data guidance

The agent can interpret common aliases (`Account` vs `Client`, `Industry` vs `Sector`), mixed casing and whitespace, Indian currency suffixes, and several date formats. Still, leadership accuracy improves when:

- each open deal has value, stage, probability, close date, sector, and owner;
- each active work order has status, due date, progress, sector, and owner;
- one currency is used per board, or an explicit converted-value column is supplied;
- ambiguous dates are converted to monday.com Date columns during import;
- the same client spelling is used across both boards.

The response’s **Data confidence** section identifies the highest-impact cleanup work after every query.
