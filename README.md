# 🎙️ Customer voice prototype

Customer conversations in, ranked and quotable insights out. A working rebuild of an internal system I designed at Sortlist, run here on fictional data for **Outbound Studio, a fictional sales outreach tool**.

Built with AI-assisted development.

```bash
npm install && npm run build && npm start   # the site, from the saved results. No API key needed.
```

> Everything in this repository is fictional: the company, its customers, the people and every word they say. The data comes from a separate synthetic dataset, [Outbound Studio dataset](https://github.com/saikali/outbound-studio-dataset).

## The problem

A software company hears from customers every day, in sales calls, support tickets and team chat. That feedback rarely reaches product decisions in a usable form:

- It is spread over tools that don't talk to each other.
- It is read once, by one person, and then lost.
- When someone does count it, the counting is manual, slow and hard to trust.

So roadmap debates run on anecdotes and on whoever spoke last.

## Who it is for

- **Product managers** who need to know what to fix first in their area, and want the quotes to back it up.
- **Leadership** who want to see what changed this quarter without reading tickets.
- **Support and sales leads** who want proof that what they hear reaches the product team.

## What it shows

| Page          | What you get                                                                                                                                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview      | Totals, then each product area with its top topics for the period you pick                                                                                                                                                      |
| Product area  | Period and source filters, cards for what is worsening, improving, new or resolved, and a sortable ranked table. Shareable by URL                                                                                               |
| Topic panel   | Sentiment and severity split, a trend with its own period, quotes (most severe first), source conversations, other areas                                                                                                        |
| CX health     | Per quarter: customer sentiment (share negative) and coverage (share of accounts heard from), each against that quarter's target and green or red by it. Targets tighten over time, from 80% and 50% in Q2 to 70% and 75% in Q4 |
| Ask the data  | A replay of Claude answering three questions through the MCP connector: thinking, tool calls, then the answer. Recorded, not live                                                                                               |
| Conversation  | The full source conversation with the extracted quotes highlighted next to their insights                                                                                                                                       |
| How it worked | The original system as one diagram: sources, the bronze, silver and gold layers, the AI agent with its rules check, and the three ways people read the result                                                                   |

The layout follows the internal dashboard I built at Sortlist: product areas in the sidebar, a period selector everywhere, and a quarter selector for the health page. Filters run in the browser on the saved results.

Every page is real HTML text. Charts have a sentence and a table next to them, so screen readers and AI agents get the numbers too. Light and dark mode, works on a phone, a skippable three-step tour.

## Decisions and trade-offs

**One insight per signal.** A single ticket can hold a bug report and a pricing complaint. Each becomes its own insight, so each count stays honest. The cost is more output tokens per conversation.

**Verbatim quotes, checked by code.** The model must copy the customer's words exactly, in the original language, and adds a one-line English summary. A self-check confirms every quote appears in what a customer said, or in what a colleague passed on in team chat, never in a support agent's reply, and sends the answer back once with the list of problems. Quotes that still fail are dropped and logged. Paraphrases are where LLM extraction quietly goes wrong, and an exact quote is what makes an insight trustworthy to a reader.

**Fixed lists of areas and topics.** The model picks from 6 areas and 21 topics instead of inventing labels, so counts add up over months. The original system turned anything that didn't fit into a proposal for a person to approve. Here the lists are fixed, and "Uncategorized" collects the rest. It is left out of rankings and shown as a count to review.

**One topic, two at most.** Most insights get the one most relevant topic. A second is added only when the feedback is clearly about it too. Only the first counts in rankings and trends, so nothing is counted twice, and a short list keeps each topic focused.

**Conversation date, not processing date.** Trends use when the customer spoke. Re-running the pipeline never moves a complaint into another month.

**Rules before AI for noise.** Auto-replies, empty chats and open tickets are filtered by simple rules before any API call. Cheaper and easy to audit. One early rule ("out of office") also caught a real complaint about out-of-office replies breaking sequences. It now only matches the auto-reply phrasing, with a test to keep it that way.

**A priority score you can read, presented as a hypothesis.** Inside an area, each insight weighs 1, 2 or 3 by severity, twice as much from a sales call, and three times as much with a churn signal. Score = sum of the weights × ln(1 + conversations), so a topic raised in many conversations beats the same weight piled into one. The app scales it so the top topic of the period is 100, and says what the score can't tell you: it doesn't compare areas, ignores revenue and effort, and can't hear quiet customers. The weights live in one place, [`src/lib/analytics.ts`](src/lib/analytics.ts), shared by the app and the MCP server.

**Sentiment counts customers only.** The CX health sentiment KPI uses sales calls and support tickets. Team chat is colleagues talking, so it is left out. While a quarter is still running, it uses the last 90 days, so an early reading doesn't rest on a few weeks. Areas under 30 insights are marked "trend only".

**Changes that need more than one ticket.** On an area page, a topic only counts as worsening, improving or resolved when at least two conversations moved, compared with the previous period of the same length. The MCP server's `what_changed` is stricter: it compares the last three months with the three before, scales for overall volume, and only reports changes larger than normal noise (about two standard deviations, Poisson). Fewer arrows, but each one means something.

**Versioned prompts with a quality gate.** The prompt is a file ([`prompts/extract-insights.v2.md`](prompts/extract-insights.v2.md), with [v1](prompts/extract-insights.v1.md) kept next to it) with a version in its header. Every insight records the prompt version and model that made it. `npm run quality` scores the output against 25 hand-labelled conversations; it prints whether the new version passes, and keeps every version's scores in `data/gold/quality_history.json`. A new prompt version only replaces the old one if it scores at least as well.

**Bronze, silver, gold.** Raw exports stay untouched (bronze). Normalizing gives one shape for every source, with noise flagged and a content hash (silver). Extraction writes insights (gold). Any layer can be rebuilt from the one before, and extraction is resumable: an unchanged conversation with the same prompt version is never sent twice.

**No live AI on the site.** The site is static and reads saved results. It costs nothing to host, can't be abused, and every visitor sees the same numbers. The trade-off: new data means re-running the pipeline and rebuilding.

## Not built, and why

| Not built                    | Why                                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Review screen for new topics | It matters in production, but on fixed fictional data there is nothing to approve. Small scope first.        |
| Live LLM calls from the site | Cost and abuse risk for a public page, and visitors learn as much from recorded results.                     |
| Hosted MCP server            | It would need authentication and rate limits. The connector runs locally instead, in one command.            |
| Scheduled runs (cron)        | The data is a fixed six-month snapshot. The pipeline is resumable, so a nightly job would be a thin wrapper. |
| Churn reasons                | Useful in the original, but they need real outcomes data to mean anything.                                   |
| Support team KPIs            | Response times and ticket volumes are a support dashboard, not a product question. Out of scope here.        |

## Architecture

```
outbound-studio-dataset (separate repo)
   │  bronze exports: support tickets, sales calls, team chat
   ▼
pipeline/normalize.ts ──► data/silver/conversations.json   one shape, noise flagged, content hash
   ▼
pipeline/extract.ts   ──► data/gold/insights.json          Claude + versioned prompt + self-check
                          data/gold/extraction_log.json    one line per conversation: status, retries, tokens
   ▼
pipeline/quality.ts   ──► data/gold/quality.json           score against the hand-labelled answers
   ▼
src/lib/analytics.ts  ◄── shared rules: priority score, what changed, filters
   ├──► src/app/      Next.js static site
   └──► mcp/          local read-only MCP server ──► pipeline/record-mcp.ts ──► data/gold/mcp_recordings.json
```

| Folder      | What it holds                                                               |
| ----------- | --------------------------------------------------------------------------- |
| `data/`     | Reference lists, bronze copies, and the saved silver and gold outputs       |
| `pipeline/` | The steps above, each runnable on its own                                   |
| `prompts/`  | Versioned extraction prompts                                                |
| `src/lib/`  | Data contracts (zod schemas), loading, and every calculation the site shows |
| `src/app/`  | Pages. Server components only, except the theme switch and the tour         |
| `mcp/`      | The MCP server: tool definitions with their own defaults and limits         |
| `tests/`    | Unit tests on a small frozen data slice in `tests/fixtures/`                |

Stack: TypeScript (strict), Next.js static export, zod, the Anthropic TypeScript SDK, the MCP TypeScript SDK, Vitest.

## How to run

Requires Node 20 or later.

```bash
npm install
npm run dev          # the site at http://localhost:3000, from the saved results
npm run check        # types, lint, formatting and tests
npm run build        # static site in ./out
```

### Re-run the pipeline (optional, costs money)

The saved results are in `data/`. To produce them again you need an Anthropic API account.

```bash
ant auth login       # or copy .env.example to .env.local and set ANTHROPIC_API_KEY
npm run normalize
npm run extract -- --limit 5    # try a few conversations first
npm run extract                 # the rest. Prints a cost estimate when done
npm run quality
npm run record-mcp              # re-records the three "Ask the data" examples
```

No API account? `npm run agent-run -- export` writes the prompt and batches of conversations for AI agents (for example in Claude Code) to answer, and `npm run agent-run -- import` runs the same self-check and writes the same files. `npm run mcp:call -- list` lets you try the MCP tools from the command line.

`npm run extract -- --dry-run` prints the prompt and one rendered conversation without calling the API. Requests use `claude-opus-5-5` at medium effort, with the API's server-side fallback enabled: if a request is declined, the API retries it on another model and the run carries on.

### Use the MCP server in your AI assistant

The server is read-only and runs on your machine over stdio. For Claude Code, from this folder:

```bash
claude mcp add customer-voice -- npx tsx mcp/server.ts
```

For Claude Desktop, add this to `claude_desktop_config.json` (use the absolute path to this folder):

```json
{
  "mcpServers": {
    "customer-voice": {
      "command": "npx",
      "args": ["tsx", "mcp/server.ts"],
      "cwd": "/absolute/path/to/app"
    }
  }
}
```

Then ask, for example: "What should we fix first in outbound channels, and why?"

| Tool                    | What it returns                                                                                                       |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `about_dataset`         | What the data covers and the rules behind every number                                                                |
| `list_areas_and_topics` | The fixed lists, with ids to use in other tools                                                                       |
| `top_priorities`        | Topics ranked by priority score inside an area (5 by default, 10 at most)                                             |
| `what_changed`          | New, rising, falling and gone topics, with monthly counts                                                             |
| `find_insights`         | Quotes filtered by area, topic, flag, text or date (10 by default, 25 at most)                                        |
| `accounts_at_risk`      | Accounts with churn signals, split into current customers and those already gone (10 per list by default, 25 at most) |
| `get_conversation`      | One conversation in full, to check a quote in context                                                                 |

Limits are enforced in the tools, not left to the assistant. Unknown ids return an error that points to `list_areas_and_topics`.

## Quality results

Both prompt versions, scored on the same 25 hand-labelled conversations (30 expected insights):

| Check                                   | v1      | v2 (live) |
| --------------------------------------- | ------- | --------- |
| Found (expected insights the AI found)  | 80%     | 83%       |
| Not invented (AI insights matching one) | 100%    | 96%       |
| Product area                            | 88%     | 100%      |
| Main topic                              | 88%     | 92%       |
| Sentiment                               | 79%     | 80%       |
| Flags (bug, feature request, churn)     | 83%     | 88%       |
| Severity                                | 54%     | 48%       |
| Noise ignored                           | 100%    | 100%      |
| **Overall** (average)                   | **84%** | **86%**   |

What v1 showed, and what v2 changed:

- **Where feedback is filed.** v2 says the area is where the problem lives (the source side when data moves between tools), and that a topic used across areas doesn't change the area. Product area went from 88% to 100%.
- **Complaints about a competitor.** Prospects on sales calls describe problems with the tool they use today. v1 skipped them; my labels filed them. v2 says to file them, marked as about their current tool, never as a churn signal.
- **Severity is still the weakest field.** v2 added a rubric with examples, and the score didn't move in a meaningful way. Most remaining differences are judgement calls in both directions. The next step would be a better-defined label, not more prompt text.
- **A second noise filter.** In both runs the model found nothing to file in the same 4 conversations that the rules let through: a sales pitch, a partnership inquiry, a job application and a message meant for another company.

Read the gain with care. Some of v2's filing hints came from v1's misses on this same set, so part of it may not carry over to new data, and with 30 expected insights one insight is about 3 points. A larger, separate test set is the honest next step.

Both runs were done with Claude Opus 5.5 through Claude Code agents, using the same prompt and self-check (`npm run agent-run`, which defaults to v2). Each agent saw only the prompt and its batch of conversations, never the answer key. The raw answers are in [`data/agent-run/`](data/agent-run). `npm run extract` does the same through the API.

## Built with AI-assisted development

I designed the system, the decisions above and the fictional dataset's patterns, and built this rebuild with AI-assisted development (Claude Code). The extraction itself runs on Claude through the Anthropic API.

---

© 2026 Nathalie Saikali. All rights reserved. The code is public to read. Please ask before reusing it.
