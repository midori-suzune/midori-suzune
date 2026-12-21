const assert = require("node:assert/strict");
const { test } = require("node:test");
const { isMondayInVietnam, resetOpenQuizStats, resetStaleOpenQuizStats } = require("./reset-openquiz-stats.js");

const readme = `Before
<!-- OPENQUIZ_STATS:START -->
Mastered: 715 words

\`\`\`text
⏱️ English Study Time

Today        2 hrs 14 mins    100 words

This Week    7 hrs 51 mins    189 words

Total        7 hrs 51 mins
\`\`\`

\`\`\`text
📅 OpenQuiz Activity
26.10.18    Sunday       2 hrs 14 mins    100 words
\`\`\`
<!-- OPENQUIZ_STATS:END -->
After Today        unchanged
`;

test("resets only Today on other days", () => {
  const result = resetOpenQuizStats(readme, false);
  assert.match(result, /Today        0 mins\s+0 words/);
  assert.match(result, /This Week    7 hrs 51 mins    189 words/);
  assert.match(result, /Total        7 hrs 51 mins/);
  assert.match(result, /26\.10\.18    Sunday       2 hrs 14 mins    100 words/);
  assert.match(result, /After Today        unchanged/);
  assert.equal(resetOpenQuizStats(result, false), result);
});

test("resets Today and This Week on Monday in Vietnam", () => {
  const result = resetOpenQuizStats(readme, true);
  assert.match(result, /Today        0 mins\s+0 words/);
  assert.match(result, /This Week    0 mins\s+0 words/);
  assert.match(result, /Total        7 hrs 51 mins/);
  assert.equal(isMondayInVietnam(new Date("2026-10-18T23:00:00Z")), true);
  assert.equal(isMondayInVietnam(new Date("2026-10-17T23:00:00Z")), false);
});

test("fails safely when the study block is missing", () => {
  assert.throws(() => resetOpenQuizStats("<!-- OPENQUIZ_STATS:START -->\n<!-- OPENQUIZ_STATS:END -->", true));
});

test("adds zero words when resetting legacy time-only lines", () => {
  const legacy = readme.replace("Today        2 hrs 14 mins    100 words", "Today        2 hrs 14 mins")
    .replace("This Week    7 hrs 51 mins    189 words", "This Week    7 hrs 51 mins");
  const result = resetOpenQuizStats(legacy, true);
  assert.match(result, /Today        0 mins\s+0 words/);
  assert.match(result, /This Week    0 mins\s+0 words/);
});

test("late hourly refresh preserves a snapshot already synced today", () => {
  assert.equal(resetStaleOpenQuizStats(readme, new Date("2026-10-18T16:59:00Z")), readme);
});

test("Vietnam midnight resets only stale Today without touching activity or totals", () => {
  const hidden = `<!-- OPENQUIZ_DAYS:{"2026-10-18":[134,100]} -->
<!-- OPENQUIZ_RECORDS:{"2026-10-18":[134,100]} -->
<!-- OPENQUIZ_SKILLS:{"2026-10-18":{"vocabulary":1200,"speaking":600}} -->`;
  const source = readme.replace("<!-- OPENQUIZ_STATS:END -->", `${hidden}\n<!-- OPENQUIZ_STATS:END -->`);
  const result = resetStaleOpenQuizStats(source, new Date("2026-10-19T17:01:00Z"));
  assert.match(result, /Today        0 mins\s+0 words/);
  assert.match(result, /This Week    0 mins\s+0 words/); // Missed Monday reset also recovers.
  assert.match(result, /Total        7 hrs 51 mins/);
  assert.ok(result.includes(hidden));
  assert.match(result, /26\.10\.18    Sunday       2 hrs 14 mins    100 words/);
  assert.match(result, /After Today        unchanged/);
  assert.equal(resetStaleOpenQuizStats(result, new Date("2026-10-19T17:01:00Z")), result);
});

test("stale Today from the same calendar week does not reset This Week", () => {
  const monday = readme.replace("26.10.18    Sunday", "26.10.19    Monday");
  const result = resetStaleOpenQuizStats(monday, new Date("2026-10-20T03:00:00Z"));
  assert.match(result, /Today        0 mins\s+0 words/);
  assert.match(result, /This Week    7 hrs 51 mins    189 words/);
});

test("does not reset future-dated snapshots", () => {
  assert.equal(resetStaleOpenQuizStats(readme, new Date("2026-10-17T12:00:00Z")), readme);
});

test("fails safely with missing or impossible activity dates", () => {
  assert.throws(() => resetStaleOpenQuizStats(readme.replace("26.10.18", "invalid"), new Date("2026-10-20")), /Invalid OpenQuiz activity date/);
  assert.throws(() => resetStaleOpenQuizStats(readme.replace("26.10.18", "26.02.31"), new Date("2026-10-20")), /Invalid OpenQuiz activity date/);
});

test("year boundary compares Vietnam calendar weeks rather than week numbers", () => {
  const source = readme.replace("26.10.18    Sunday", "26.12.31    Thursday");
  const result = resetStaleOpenQuizStats(source, new Date("2026-12-31T17:01:00Z"));
  assert.match(result, /Today        0 mins\s+0 words/);
  assert.match(result, /This Week    7 hrs 51 mins    189 words/);
});

test("malformed newest date cannot be silently skipped in favor of an older row", () => {
  const source = readme.replace(
    "26.10.18    Sunday       2 hrs 14 mins    100 words",
    "invalid    Monday       1 hr 6 mins    104 words\n26.10.18    Sunday       2 hrs 14 mins    100 words",
  );
  assert.throws(
    () => resetStaleOpenQuizStats(source, new Date("2026-10-19T12:00:00Z")),
    /Invalid OpenQuiz activity date/,
  );
});
