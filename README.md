# Workflow recovery lab

[![test](https://github.com/shaafbleh/workflow-recovery-lab/actions/workflows/test.yml/badge.svg)](https://github.com/shaafbleh/workflow-recovery-lab/actions/workflows/test.yml)

A background worker meets three problems sooner or later: the same event arrives twice, the service it calls times
out, and the worker stops halfway through a write. This is a small engine that handles all three, and a page where you
can cause each one and watch the recovery. Try it at [shaafbleh.github.io/workflow-recovery-lab](https://shaafbleh.github.io/workflow-recovery-lab/).

## What it handles

| Fault | What should happen | What the engine does |
|---|---|---|
| The same event arrives again | No second job, no second record | The event ID is the idempotency key. A repeat is counted and ignored, before or after the job ran. |
| The connector times out | The job is not lost | The job gets one retry at a later tick. Other ready work runs first. |
| The worker stops after the write, before the acknowledgement | Recover without writing twice | The job stays `running` until the saved state is restored. The retry finds the record already made under the same key and reuses it. |
| The input is invalid | Stop retrying | One attempt, then `needs_review`. Retrying unchanged input would not help. |
| A saved snapshot is damaged | Refuse it | `restore()` checks every field before the page can render it. |

## Checks kept apart from the engine

`check(state)` does not trust the engine. It reads the stored state and tests five rules:

1. One job per event ID.
2. No connector effect happens twice.
3. Every job marked succeeded has its effect.
4. Every effect belongs to a job.
5. A permanent error was tried once and is waiting for review.

The tests corrupt the state on purpose (a copied effect, a success with no effect) to prove the checks catch it.

## Run it

```bash
node --test   # 14 tests, Node 22 or newer, nothing to install
```

To use the page on your own machine, serve the folder, because browsers do not load modules from `file://`:

```bash
python3 -m http.server 8000   # then open http://localhost:8000/
```

CI runs the tests on Node 22, 24 and 26 for every push.

## The tests

| # | What it proves |
|---|---|
| 1 | Damaged saved fields are refused before they can break the page. |
| 2 | A successful job creates exactly one checked effect. |
| 3 | 100 copies of one event, sent before it runs, make one job. |
| 4 | A repeat after completion never repeats the effect. |
| 5 | A timeout schedules a retry, and the job then succeeds. |
| 6 | Ready work runs before a later retry. |
| 7 | A restart after the write reuses that write. |
| 8 | An interrupted worker stays stopped until it is restored. |
| 9 | A permanent error is tried once, not 20 times. |
| 10 | A snapshot keeps queued work and still recognises repeated event IDs. |
| 11 | The engine never changes its input. |
| 12 | Bad IDs, unknown modes and unknown snapshot versions are refused. |
| 13 | The checks catch a copied effect and a success with no effect. |
| 14 | A mixed workload of 200 events, each sent twice: 150 succeed, 50 wait for review, exactly 150 effects, 200 repeats ignored, and all five checks pass. |

## Design choices

- Every function takes a state and returns a new one. Nothing is changed in place, so any moment can be saved,
  restored or compared.
- Time is a logical clock, so a retry delay can be inspected at once instead of waited for.
- The engine is about 90 lines, small enough to read in one sitting.

## Limits, said plainly

- One worker, state kept in the browser, and a simulated CRM connector. It calls no real service.
- It shows the logic, not production scale. A real integration also needs a durable server-side store, atomic job
  claiming, and a downstream service that honours the idempotency key.

## Layout

| File | What it is |
|---|---|
| [engine.mjs](engine.mjs) | The engine: `fresh`, `submit`, `step`, `restore`, `check` |
| [engine.test.mjs](engine.test.mjs) | The 14 tests |
| [index.html](index.html), [ui.mjs](ui.mjs), [lab.css](lab.css) | The page |

## Terms

Copyright 2026 Shaaf. You are welcome to read and run this code to judge my work. For anything else, get in touch
through [vorthryss.com](https://vorthryss.com/).
