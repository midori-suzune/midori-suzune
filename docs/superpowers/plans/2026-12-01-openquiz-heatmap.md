# OpenQuiz Heatmap Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for inline execution.

**Goal:** Replace the monthly plot with the approved daily vocabulary heatmap.

**Architecture:** PreMiD sends explicit observed daily records in README alongside
the legacy payload. The shared Action archives these and generates both SVGs.

**Tech Stack:** TypeScript, Node.js/esbuild, Python standard library, SVG, Actions.

**Spec:** ../specs/2026-12-01-openquiz-heatmap-design.md

## Global Constraints

- Four months including the current month, using Vietnam dates.
- Preserve historical data, existing README sections and seven-day chart.
- Keep OpenQuiz local, reuse the existing token, and use the shared workflow.
- Avoid generated sample data and unrelated user files.

## Review Focus

- Retries and overlapping writes acknowledge only the successfully sent snapshot.
- Midnight and year boundaries work with a machine outside Vietnam.
- Legacy all-zero rows cannot erase known data or become invented observations.
- Unknown metrics survive merging and future days remain unfilled.
- A long absence still uploads local observations older than seven days.

### Task 1 — Daily transport

- [x] Add Node tests exercising the real presence with mocked browser/network boundaries.
- [x] Observe failure for daytime sync, old pending days, midnight and explicit zero.
- [x] Implement Vietnam date handling and snapshot-based five-minute sync.
- [x] Add OPENQUIZ_RECORDS, preserving remote days and nullable metrics.
- [x] Verify retries, time-only updates, unchanged snapshots and build the activity.

### Task 2 — Archive and heatmap

- [x] Add Python tests for daily colors, year/leap boundaries and future/unknown days.
- [x] Observe failure, then implement the renderer and transport parsing.
- [x] Replace obsolete monthly aggregation/sample code, tests and generated SVG.
- [x] Update README placement and shared workflow artifact paths.

### Task 3 — Verification

- [x] Run Python, Node, presence and CLI tests, type-check/build the local activity.
- [x] Run the Action's commands in a disposable copy twice and verify idempotence.
- [x] Render the generated SVG for visual inspection and review the whole change.

## Decisions and verification ledger

- Work in the user's existing two checkouts. The local-only activity is untracked
  and depends on existing edits in that checkout. No automatic commits or pushes.
- Pre-flight interface: Python accepts nullable records emitted by PreMiD, while
  legacy README snapshots remain supported. Legacy zero/zero rows stay ambiguous.
- Baseline: 18 Python tests and 15 profile Node tests passed before edits.

- Task 1 complete: presence transport cases failed before implementation and now
  pass, including retry, daytime/time-only sync, overseas midnight, legacy data,
  metadata migration, and preservation of day/week/lifetime summaries.
- Task 2 complete: observed-record parser and new renderer tests failed before
  implementation and now pass. Heatmap generated from real archived daily data.
- Task 3 complete: Python 21 tests, profile Node 15 tests, presence Node 10 tests,
  CLI Vitest 29 tests passed. Local activity type-check/build and scoped ESLint pass.
  Shared Action commands run twice in a disposable copy with byte-identical
  outputs and preserved history. SVG rendered to PNG for visual inspection.
- Review: independent read-only reviewer checked both repos. Fixed its migration
  and storage-loss findings with RED-to-GREEN tests. No remaining introduced
  Critical/Important finding was reported. The final lifetime-total recovery has
  its own RED-to-GREEN regression test and a fresh build.
- Ruling: known missing days use a dashed empty cell and future days a solid empty
  outline. Explicit zero uses the legend zero color. The distinction avoids
  fabricating activity in old snapshots.
- Publishing: no commit or push requested in this implementation turn. Local
  activity is rebuilt; changes in both checkouts remain available for review.
