import { Marked } from "./vendor/marked-18.4.2.esm.js";

const HTML_ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const ASCII_CONTROL_RE = /[\u0000-\u001f\u007f]+/g;

/**
 * Escape HTML special characters for safe plain-text interpolation.
 * @param {unknown} text
 * @returns {string}
 */
export function escapeHtml(text) {
  if (text === null || text === undefined) {
    return "";
  }
  return String(text).replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

function normalizeUrl(rawUrl) {
  if (typeof rawUrl !== "string") {
    return "";
  }
  return rawUrl.replace(ASCII_CONTROL_RE, "").trim();
}

/**
 * Allow only safe external/anchor URLs: http:, https:, mailto:, and #anchor.
 * Strips ASCII control characters and surrounding whitespace before checking.
 * @param {unknown} rawUrl
 * @returns {boolean}
 */
export function isSafeUrl(rawUrl) {
  const cleaned = normalizeUrl(rawUrl);
  if (!cleaned) {
    return false;
  }

  if (cleaned.startsWith("#")) {
    return cleaned.length > 1 && !/\s/.test(cleaned);
  }

  if (/^https?:\/\//i.test(cleaned)) {
    try {
      const parsed = new URL(cleaned);
      return (
        (parsed.protocol === "http:" || parsed.protocol === "https:") &&
        Boolean(parsed.hostname)
      );
    } catch {
      return false;
    }
  }

  if (/^mailto:/i.test(cleaned)) {
    const target = cleaned.slice("mailto:".length).trim();
    if (!target) {
      return false;
    }
    try {
      const parsed = new URL(cleaned);
      return parsed.protocol === "mailto:";
    } catch {
      return false;
    }
  }

  return false;
}

const safeMarked = new Marked({
  gfm: true,
  breaks: true,
});

safeMarked.use({
  renderer: {
    html(token) {
      return escapeHtml(token?.text ?? token?.raw ?? "");
    },
    text(token) {
      if (token && "tokens" in token && token.tokens) {
        return this.parser.parseInline(token.tokens);
      }
      if (token && token.escaped) {
        return escapeHtml(token.text ?? "");
      }
      return false;
    },
    link({ href, title, text, tokens, autolink }) {
      const label = autolink
        ? escapeHtml(text ?? "")
        : this.parser.parseInline(tokens ?? []);
      const cleanHref = normalizeUrl(href);
      if (!isSafeUrl(cleanHref)) {
        return `<span class="blocked-link">${label}</span>`;
      }
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
      return `<a href="${escapeHtml(cleanHref)}"${titleAttr} target="_blank" rel="noopener noreferrer">${label}</a>`;
    },
    image({ href, text }) {
      const alt = typeof text === "string" ? text.trim() : "";
      const fallback = typeof href === "string" ? href.trim() : "";
      const label = alt || fallback || "image";
      return `<span class="md-image">[Ảnh: ${escapeHtml(label)}]</span>`;
    },
  },
});

/**
 * Safely render Markdown to HTML with raw HTML disabled, unsafe URLs blocked,
 * and automatic remote image loading disabled.
 * @param {unknown} markdown
 * @returns {string}
 */
export function renderMarkdown(markdown) {
  if (typeof markdown !== "string" || markdown.length === 0) {
    return "";
  }
  return safeMarked.parse(markdown);
}

/**
 * Fetch and render a lesson JSON payload `{ markdown }`.
 * @param {{ id?: string, url: string, title?: string, date?: string, category?: string, type?: string, topic?: string | null, count?: number | null }} lessonMeta
 * @param {typeof fetch} [fetcher=globalThis.fetch]
 * @returns {Promise<{ lesson: object, safeTitle: string, html: string, markdown: string }>}
 */
export async function openLesson(lessonMeta, fetcher = globalThis.fetch) {
  if (!lessonMeta || typeof lessonMeta !== "object") {
    throw new Error("Missing lesson metadata.");
  }
  if (typeof lessonMeta.url !== "string" || !lessonMeta.url.trim()) {
    throw new Error("Missing lesson URL.");
  }
  if (typeof fetcher !== "function") {
    throw new Error("Missing fetch implementation.");
  }

  const response = await fetcher(lessonMeta.url);
  if (!response || !response.ok) {
    const status =
      response && typeof response.status === "number" ? response.status : "unknown";
    throw new Error(`Failed to fetch lesson (${status}): ${lessonMeta.url}`);
  }

  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    throw new Error(`Invalid lesson JSON for ${lessonMeta.url}: ${error.message}`);
  }

  if (!payload || typeof payload !== "object" || typeof payload.markdown !== "string") {
    throw new Error(`Lesson JSON is missing a valid markdown string: ${lessonMeta.url}`);
  }

  const { markdown } = payload;
  return {
    lesson: lessonMeta,
    safeTitle: escapeHtml(typeof lessonMeta.title === "string" ? lessonMeta.title : ""),
    html: renderMarkdown(markdown),
    markdown,
  };
}
