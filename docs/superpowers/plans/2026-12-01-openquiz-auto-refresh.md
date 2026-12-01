# OpenQuiz Auto Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Refresh charts after sync and recover stale daily summaries automatically.

**Architecture:** Consolidate date-aware reset and chart generation in the existing
chart Action, with push, workflow completion and periodic fallback triggers.

**Tech Stack:** Node.js standard library, Python standard library, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-01-openquiz-auto-refresh-design.md`

## Global Constraints

- Keep OpenQuiz local and its GitHub token unchanged.
- Preserve daily history, longest streak and the study/words titles.
- Never reset a same-day snapshot because a scheduled run is late.

## Review Focus

- Same-day and future snapshots must survive delayed executions.
- Monday/new-year boundaries must use Vietnam dates.
- Missing/invalid dates must fail safely rather than erase data.
- Hidden daily history and unrelated README sections must remain intact.
- Skip-CI bot updates and concurrent refreshes require fallback triggers.

### Task 1: Date-aware summary reset

**Files:** `scripts/reset-openquiz-stats.js`, `scripts/reset-openquiz-stats.test.js`

**Interface:** `resetStaleOpenQuizStats(readme, now = new Date()) -> string`

- [x] Add failing tests for stale/same-day/future snapshots, midnight, missed Monday,
  missing dates and preservation of history.
- [x] Implement the wrapper and make the CLI use it, preserving the legacy reset API.
- [x] Run `node --test scripts/reset-openquiz-stats.test.js`.

### Task 2: Automatic refresh and publish

**Files:** `.github/workflows/english-study-chart.yml`,
`.github/workflows/reset-openquiz-stats.yml`, chart documentation and generated assets.
Local only: `activities/websites/O/OpenQuiz/presence.ts` and its built activity.

- [x] Add workflow wiring tests; confirm failure on the previous configuration.
- [x] Add serialized README-push, learning-workflow-completion and hourly/nightly
  triggers; reset before rebuilding; commit all changed outputs together.
- [x] Make manual reset call the shared refresh workflow.
- [x] Remove skip-CI from local presence sync commits and rebuild it.
- [x] Run all Node/Python tests, validate workflow syntax and generated SVGs.
- [ ] Review the diff, refresh from remote, commit only scoped profile changes,
  push and verify the remote SHA; retain untracked user images/ZIP.

## Verification ledger

- Task 1 complete: date-aware reset tests observed failing before implementation;
  current 11 reset tests pass.
- Task 2 implementation complete: 4 workflow contract tests pass; all 18 Python
  tests pass. Local presence type-check and build succeeded.
- Fresh review found a rebase race that could overwrite today's equal-valued
  snapshot and an invalid-newest-date parsing gap. Both have RED-to-GREEN
  regression tests; publishing now fails safely if a concurrent sync wins.
- End-to-end refresh: Today zeroed, same-week total preserved, Monday
  2026-11-30 rendered as 66 minutes/104 words, longest streak 71, both SVGs valid.
  Repeating the full refresh changes no outputs.
- Ruling: use the latest visible activity date as the summary snapshot date;
  the existing PreMiD renderer always includes today's row. If that contract
  changes, a dedicated snapshot-date marker will be needed.
- Ruling: on concurrent writes, prefer a rejected push and the next fresh run
  over rebasing a generated reset. Cost: one missed refresh interval, not data loss.
