const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const root = path.join(__dirname, "..");
const workflow = fs.readFileSync(path.join(root, ".github/workflows/english-study-chart.yml"), "utf8");
const reset = fs.readFileSync(path.join(root, ".github/workflows/reset-openquiz-stats.yml"), "utf8");

test("refresh has README push, bot-workflow completion and hourly fallback triggers", () => {
  assert.match(workflow, /push:\s*\n\s+branches: \[master\]\s*\n\s+paths:\s*\n\s+- README\.md/);
  assert.match(workflow, /workflow_run:[\s\S]*workflows: \["Update IELTS Stats"\][\s\S]*types: \[completed\]/);
  assert.match(workflow, /cron: "17 \* \* \* \*"/);
  assert.match(workflow, /workflow_call:/);
  assert.match(workflow, /concurrency:[\s\S]*group: openquiz-refresh[\s\S]*cancel-in-progress: false/);
});

test("refresh resets stale summaries before building and commits all outputs", () => {
  assert.ok(workflow.indexOf("node scripts/reset-openquiz-stats.js") >= 0);
  assert.ok(workflow.indexOf("node scripts/reset-openquiz-stats.js") < workflow.indexOf("python3 scripts/update-english-study-chart.py"));
  assert.match(workflow, /git add README\.md assets\/openquiz-history\.json assets\/openquiz-skills\.json assets\/openquiz-heatmap\.svg/);
  assert.match(workflow, /github\.event\.workflow_run\.conclusion == 'success'/);
});

test("manual reset shares the date-aware refresh pipeline instead of a competing schedule", () => {
  assert.match(reset, /uses: \.\/\.github\/workflows\/english-study-chart\.yml/);
  assert.doesNotMatch(reset, /schedule:|reset-openquiz-stats\.js|git push/);
});

test("a rejected refresh push must not replay an old reset over a concurrent daily sync", () => {
  // A fresh daily sync can have the same Today value as yesterday. Replaying
  // a reset commit can then cleanly zero that value without a merge conflict.
  // Abort publishing instead; the next run regenerates from a fresh checkout.
  assert.doesNotMatch(workflow, /git (?:pull --rebase|rebase|push --force)/);
  assert.match(workflow, /git push origin HEAD:master/);
});
