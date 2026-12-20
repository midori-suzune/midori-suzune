const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { test } = require("node:test");

const READER_MODULE_URL = pathToFileURL(
  path.resolve(__dirname, "../../english-grove/reader.js")
).href;

let readerPromise;
function loadReader() {
  if (!readerPromise) {
    readerPromise = import(READER_MODULE_URL);
  }
  return readerPromise;
}

const DAY1_MARKDOWN = `
- porter : 
    - the station porter helped me carry my heavy suitcases to the platform 

- have a cheerful desposition :
    - Even during stressfull days at work , I has a cheerful disposition that puts me colleagues at ease 

- incline forward :
    - I incline forward to quite places when I need to study 

- pass : 
    - I use my monthly bus pass to commute to work every day

- make someone lose composure : 
    - The difficult question made me lose my composure during the interview

- out of sight , out of mind :
    - I put my phone in another room so it's out of sight and out of mind while I focus on my work 

- get that far :
    - I nevery thought I would get that far in my carrer, but with hard work and dedication, I achieved my goals 
`;

test("escapeHtml escapes HTML special characters and handles empty/nullish input", async () => {
  const { escapeHtml } = await loadReader();

  assert.equal(
    escapeHtml('<img src=x onerror=alert(1)> & "quote" \'single\''),
    "&lt;img src=x onerror=alert(1)&gt; &amp; &quot;quote&quot; &#39;single&#39;"
  );
  assert.equal(escapeHtml(""), "");
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
});

test("isSafeUrl allows only http, https, mailto, and #anchor URLs", async () => {
  const { isSafeUrl } = await loadReader();

  // Allowed URLs
  assert.equal(isSafeUrl("https://example.com/a?x=1&y=2"), true);
  assert.equal(isSafeUrl("http://example.com/path"), true);
  assert.equal(isSafeUrl("HTTPS://EXAMPLE.COM/Docs"), true);
  assert.equal(isSafeUrl("  https://example.com/trimmed  "), true);
  assert.equal(isSafeUrl("mailto:reader@example.com"), true);
  assert.equal(isSafeUrl("#vocab-section"), true);

  // Blocked URLs
  assert.equal(isSafeUrl("javascript:alert(1)"), false);
  assert.equal(isSafeUrl("JaVaScRiPt:alert(1)"), false);
  assert.equal(isSafeUrl("java\tscript:alert(1)"), false);
  assert.equal(isSafeUrl("java\nscript:alert(1)"), false);
  assert.equal(isSafeUrl("\x01javascript:alert(1)"), false);
  assert.equal(isSafeUrl("vbscript:msgbox(1)"), false);
  assert.equal(isSafeUrl("data:text/html,<script>alert(1)</script>"), false);
  assert.equal(isSafeUrl("//evil.example/phish"), false);
  assert.equal(isSafeUrl("file:///etc/passwd"), false);
  assert.equal(isSafeUrl("/relative/path"), false);
  assert.equal(isSafeUrl("relative/path.html"), false);
  assert.equal(isSafeUrl("http:evil.com"), false);
  assert.equal(isSafeUrl("https://"), false);
  assert.equal(isSafeUrl("mailto:"), false);
  assert.equal(isSafeUrl(""), false);
  assert.equal(isSafeUrl("   "), false);
  assert.equal(isSafeUrl(null), false);
  assert.equal(isSafeUrl(undefined), false);
});

test("renderMarkdown preserves headings, formatting, blockquotes, code, breaks, and day1 nested lists with original spelling", async () => {
  const { renderMarkdown } = await loadReader();

  const basic = [
    "# Title H1",
    "## Section H2",
    "### Sub H3",
    "",
    "Line one",
    "Line two with **bold**, *italic*, and `inline_code`.",
    "",
    "> A helpful quote",
    "",
    "```js",
    "const x = 1 < 2;",
    "```",
  ].join("\n");

  const basicHtml = renderMarkdown(basic);
  assert.match(basicHtml, /<h1>Title H1<\/h1>/);
  assert.match(basicHtml, /<h2>Section H2<\/h2>/);
  assert.match(basicHtml, /<h3>Sub H3<\/h3>/);
  assert.match(basicHtml, /Line one<br>Line two/);
  assert.match(basicHtml, /<strong>bold<\/strong>/);
  assert.match(basicHtml, /<em>italic<\/em>/);
  assert.match(basicHtml, /<code>inline_code<\/code>/);
  assert.match(basicHtml, /<blockquote>[\s\S]*A helpful quote[\s\S]*<\/blockquote>/);
  assert.match(basicHtml, /<pre><code class="language-js">const x = 1 &lt; 2;\n<\/code><\/pre>/);

  // Real day1.md structure: 7 top-level items with nested example bullets and original spelling verbatim
  const day1Html = renderMarkdown(DAY1_MARKDOWN);
  // Top-level <ul> wraps 7 nested <ul> blocks -> count nested <ul> openings
  const ulOpenCount = (day1Html.match(/<ul>/g) || []).length;
  assert.equal(ulOpenCount, 8, `Expected 1 outer <ul> + 7 nested <ul>, got ${ulOpenCount}`);

  const liOpenCount = (day1Html.match(/<li>/g) || []).length;
  assert.equal(liOpenCount, 14, `Expected 7 top-level + 7 nested <li> items, got ${liOpenCount}`);

  // Original spelling & typos preserved verbatim
  assert.ok(day1Html.includes("have a cheerful desposition"));
  assert.ok(day1Html.includes("Even during stressfull days at work , I has a cheerful disposition that puts me colleagues at ease"));
  assert.ok(day1Html.includes("I incline forward to quite places when I need to study"));
  assert.ok(day1Html.includes("I nevery thought I would get that far in my carrer"));

  // Graceful empty / non-string inputs
  assert.equal(renderMarkdown(""), "");
  assert.equal(renderMarkdown(null), "");
  assert.equal(renderMarkdown(undefined), "");
  assert.equal(renderMarkdown(12345), "");
});

test("renderMarkdown neutralizes raw HTML blocks and inline HTML tags", async () => {
  const { renderMarkdown } = await loadReader();

  const payload = [
    "<script>alert(1)</script>",
    "",
    "<img src=x onerror=alert(1)>",
    "",
    "<svg/onload=alert(1)>",
    "",
    "<svg onload=alert(1)></svg>",
    "",
    '<iframe src="https://evil.test"></iframe>',
    "",
    'Inline <b onclick="alert(1)">hi</b> and <a href="javascript:alert(1)">bad</a>',
    "",
    'Inline script <script>var a = "<img src=x onerror=alert(1)>";</script> end',
  ].join("\n");

  const html = renderMarkdown(payload);

  // Zero dangerous executable HTML tags
  assert.doesNotMatch(html, /<script\b/i);
  assert.doesNotMatch(html, /<img\b/i);
  assert.doesNotMatch(html, /<svg[\s/>]/i);
  assert.doesNotMatch(html, /<iframe\b/i);
  assert.doesNotMatch(html, /<b\b/i);
  assert.doesNotMatch(html, /<a\b/i);

  // Zero event-handler attributes on any emitted HTML tag
  assert.doesNotMatch(html, /<[^>]+\bon[a-z]+\s*=/i);

  // Escaped as harmless visible text
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.ok(html.includes("&lt;svg/onload=alert(1)&gt;"));
  assert.ok(html.includes("&lt;iframe src=&quot;https://evil.test&quot;&gt;&lt;/iframe&gt;"));
  assert.ok(html.includes("&lt;b onclick=&quot;alert(1)&quot;&gt;hi&lt;/b&gt;"));
});

test("renderMarkdown blocks dangerous URLs in Markdown links and allows safe links", async () => {
  const { renderMarkdown } = await loadReader();

  const dangerousCases = [
    "[click](javascript:alert(1))",
    "[click](JaVaScRiPt:alert(1))",
    "[click](java\tscript:alert(1))",
    "[click](<java\tscript:alert(1)>)",
    "[click](data:text/html,<script>alert(1)</script>)",
    "[click](vbscript:msgbox(1))",
    "[click](//evil.example/redirect)",
    "<javascript:alert(1)>",
    "[click][bad]\n\n[bad]: javascript:alert(1)",
  ];

  for (const input of dangerousCases) {
    const html = renderMarkdown(input);
    assert.doesNotMatch(html, /<a\b/i, `Expected no <a> tag for: ${input}`);
    assert.doesNotMatch(html, /\bhref\s*=/i, `Expected no href attribute for: ${input}`);
    assert.doesNotMatch(html, /<script\b/i, `Expected no <script> tag for: ${input}`);
  }

  // Safe link with query parameters
  const safeHtml = renderMarkdown("[Docs](https://example.com/a?x=1&y=2)");
  assert.ok(
    safeHtml.includes(
      '<a href="https://example.com/a?x=1&amp;y=2" target="_blank" rel="noopener noreferrer">Docs</a>'
    ),
    `Unexpected safe link HTML: ${safeHtml}`
  );

  // Safe link with escaped title
  const titledHtml = renderMarkdown('[Docs](https://example.com "Read <docs> & \'notes\'")');
  assert.ok(
    titledHtml.includes('title="Read &lt;docs&gt; &amp; &#39;notes&#39;"'),
    `Expected escaped title in: ${titledHtml}`
  );
  assert.ok(titledHtml.includes('target="_blank" rel="noopener noreferrer"'));

  // Safe mailto and #anchor links
  const mailHtml = renderMarkdown("[Email](mailto:test@example.com)");
  assert.ok(mailHtml.includes('href="mailto:test@example.com"'));

  const anchorHtml = renderMarkdown("[Jump](#notes)");
  assert.ok(anchorHtml.includes('href="#notes"'));
});

test("renderMarkdown blocks automatic remote image loading and escapes alt text", async () => {
  const { renderMarkdown } = await loadReader();

  const imgHtml = renderMarkdown("![diagram](https://evil.example/tracker.png)");
  assert.doesNotMatch(imgHtml, /<img\b/i);
  assert.ok(imgHtml.includes("diagram"));
  assert.match(imgHtml, /<span class="md-image">.*diagram.*<\/span>/);

  const maliciousAltHtml = renderMarkdown(
    "![<img src=x onerror=alert(1)>](https://evil.example/tracker.png)"
  );
  assert.doesNotMatch(maliciousAltHtml, /<img\b/i);
  assert.doesNotMatch(maliciousAltHtml, /<[^>]+\bonerror\s*=/i);
  assert.ok(maliciousAltHtml.includes("&lt;img src=x onerror=alert(1)&gt;"));

  const emptyAltHtml = renderMarkdown("![](https://evil.example/tracker.png)");
  assert.doesNotMatch(emptyAltHtml, /<img\b/i);
  assert.match(emptyAltHtml, /<span class="md-image">/);
});

test("openLesson fetches lesson JSON, escapes plain-text title, and renders safe HTML", async () => {
  const { openLesson } = await loadReader();

  const lessonMeta = {
    id: "abc123",
    url: "data/lessons/abc123.json",
    title: "<img src=x onerror=alert(1)> Day 1 & Notes",
    date: "2026-11-30",
    category: "Writing",
    type: "Daily",
    topic: null,
    count: 7,
  };

  let requestedUrl = null;
  const fakeFetch = async (url) => {
    requestedUrl = url;
    return {
      ok: true,
      status: 200,
      async json() {
        return { markdown: "# Heading\n\n<script>alert(1)</script>\n\n[Ok](https://example.com)" };
      },
    };
  };

  const result = await openLesson(lessonMeta, fakeFetch);
  assert.equal(requestedUrl, "data/lessons/abc123.json");
  assert.equal(result.lesson, lessonMeta);
  assert.equal(
    result.safeTitle,
    "&lt;img src=x onerror=alert(1)&gt; Day 1 &amp; Notes"
  );
  assert.match(result.html, /<h1>Heading<\/h1>/);
  assert.doesNotMatch(result.html, /<script\b/i);
  assert.ok(result.html.includes('href="https://example.com"'));
  assert.equal(
    result.markdown,
    "# Heading\n\n<script>alert(1)</script>\n\n[Ok](https://example.com)"
  );
});

test("openLesson throws clear errors on invalid input, HTTP error, network failure, and malformed payload", async () => {
  const { openLesson } = await loadReader();

  await assert.rejects(() => openLesson(null), /lesson/i);
  await assert.rejects(() => openLesson({ id: "1", title: "No URL" }), /url/i);

  const meta = { id: "missing", url: "data/lessons/missing.json", title: "Missing" };

  // HTTP 404
  await assert.rejects(
    () =>
      openLesson(meta, async () => ({
        ok: false,
        status: 404,
        async json() {
          return {};
        },
      })),
    /404/
  );

  // Network failure
  await assert.rejects(
    () =>
      openLesson(meta, async () => {
        throw new Error("Network offline");
      }),
    /Network offline/
  );

  // Malformed JSON
  await assert.rejects(
    () =>
      openLesson(meta, async () => ({
        ok: true,
        status: 200,
        async json() {
          throw new SyntaxError("Unexpected token < in JSON");
        },
      })),
    /JSON/i
  );

  // Missing markdown field
  await assert.rejects(
    () =>
      openLesson(meta, async () => ({
        ok: true,
        status: 200,
        async json() {
          return { content: "wrong field" };
        },
      })),
    /markdown/i
  );
});
