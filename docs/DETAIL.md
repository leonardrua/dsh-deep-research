# Deep research

Deep research turns one topic into a multi-round web investigation and a long-form report. It is a working plugin bundle for DeepSeek Harness, not a prompt preset: the Host half owns the research run, the web gathering, citation bookkeeping, and report storage; the browser half adds a **Deep research** entry to the sidebar.

## What it does

- **Structured runs, not one-shot answers.** `research_start` creates a run with a depth budget (Quick, Standard, or Deep), recommended research angles, and an outline. The run directory lives under `research/<timestamp>-<slug>/` in the session workspace.
- **Bulk gathering with stable citations.** `research_gather` searches several queries at once, deduplicates and ranks the hits, fetches the best pages, extracts the passages most relevant to the topic, and numbers every fetched source as `[S1]`, `[S2]`, … The full page text is saved next to the run for follow-up reads.
- **Validated reports.** `research_save` checks the depth's minimum cited sources and word count, rejects citations to sources that were never fetched, strips a hand-written reference list, and appends a canonical linked reference section. It writes `report.md`, updates the run metadata, and refreshes `research/index.md`.
- **Conversation-style launcher.** The sidebar page is shaped like the harness's own new-session screen: a greeting, one composer card, prompt suggestions, and a history of earlier threads. It takes a topic, a depth, optional focus questions, and an optional workspace, then creates a real session, sends a short research brief, pins the session title to `Deep research: …`, and opens the session so the investigation and its tool calls are visible.
- **Recent research list.** The page lists earlier sessions whose title starts with `Deep research` or `深度研究`, with running state, and opens them again.

## Usage

1. Open **Deep research** in the sidebar.
2. Enter a topic. Pick a depth: Quick (3–5 min, 8-source target), Standard (8–12 min, 15-source target), or Deep (15–25 min, 25-source target).
3. Optionally add focus questions or constraints, pick a depth, select a workspace, and press the send arrow.
4. The session runs autonomously: it plans angles, gathers in several rounds, cross-checks claims, and writes a cited report. The agent presents the Markdown report as a deliverable when the `present` tool is available, and the file is also visible in the workspace's `research/` directory.

The same workflow is available from chat: ask for a deep research and the agent gets the `research_*` tools plus a short protocol in its system prompt. `/research` is not registered; starting from the page or asking in chat both work.

## Limits

- The report is written by the session's model from the fetched evidence. Sources are real fetched pages, but the model's synthesis can still be wrong; read the cited references before relying on a claim.
- Gathering is bounded by the deployment's web search and fetch providers. Without a usable provider `research_start` and `research_gather` are not offered to the model, so a run cannot begin.
- PDFs and other non-HTML resources are not extracted; the gatherer skips them and records the skipped failures.
- Reports are plain Markdown in the session workspace. Nothing is uploaded or synced.
