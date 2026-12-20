import {
  addDays,
  buildForestWindow,
  buildHeatmap,
  canShiftForest,
  forestBounds,
  formatDateVN,
  formatMinutesVN,
  heatmapYears,
  shiftForestDate,
  shortDateVN,
  todayInVietnam,
} from "./calendar.mjs";
import { escapeHtml, openLesson } from "./reader.js";

const TABS = [
  { id: "overview", label: "Tổng quan" },
  { id: "openquiz", label: "OpenQuiz" },
  { id: "IELTS", label: "IELTS", linkLabel: "Reading & Listening", heading: "Recent Activity · IELTS" },
  { id: "Daily Reading", label: "Daily Reading", linkLabel: "Bài đọc", heading: "Daily Reading" },
  { id: "Daily Watching", label: "Daily Watching", linkLabel: "Video", heading: "Daily Watching" },
  { id: "Writing", label: "Writing", linkLabel: "Luyện viết", heading: "Writing" },
];

const OVERVIEW_LESSON_LIMIT = 5;
const MIN_FONT_SIZE = 14;
const MAX_FONT_SIZE = 24;

const $ = (selector) => document.querySelector(selector);

const state = {
  index: null,
  today: todayInVietnam(),
  bounds: null,
  tab: 0,
  theme: "dark",
  endDate: null,
  heatmapYear: null,
  fontSize: 16,
  scrollTopBeforeRead: 0,
  calendarX: Infinity,
  activeLessonId: null,
  lastLessonButtonId: null,
};

function formatNumberVN(value) {
  return new Intl.NumberFormat("vi-VN").format(value);
}

function formatPercentVN(value) {
  return new Intl.NumberFormat("vi-VN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
}

function renderTreeMarkup(day) {
  const crown = day.isGolden
    ? `<g fill="#e8a24f"><circle cy="-73" r="31"/><circle cx="-13" cy="-48" r="23"/><circle cx="12" cy="-51" r="24"/></g>
       <circle cx="-11" cy="-81" r="15" fill="#f8c36a"/><path d="M0-8v-47m0 28-15-13m15 4 10-12" stroke="#87532f" stroke-width="3" fill="none"/>`
    : `<path d="M0-105 -23-62 -16-63 -31-34 -22-35 -35-15Q0-3 35-15L22-35 31-34 16-63 23-62Z" fill="#154f3e"/>
       <path d="M0-105 -23-62 -16-63 -31-34 -22-35 -35-15 0-20Z" fill="#87c185" opacity=".65"/>`;

  return `<div class="tree" title="${escapeHtml(day.tooltip)}"><svg viewBox="0 0 70 125" aria-hidden="true">
    <ellipse cx="35" cy="116" rx="${day.hasTree ? 29 : 17}" ry="${day.hasTree ? 7 : 4}" fill="#173d3055"/>
    ${
      day.hasTree
        ? `<g transform="translate(35 116) scale(${day.scale.toFixed(4)})"><path d="M0 0V-52" stroke="#603e2d" stroke-width="7"/>${crown}</g>`
        : ""
    }
  </svg>${escapeHtml(day.label)}</div>`;
}

function renderForestSection() {
  return `<strong id="range" aria-live="polite"></strong>
    <h1>Khu rừng của Suzune</h1>
    <div class="forest" role="group" aria-label="Khu rừng 7 ngày">
      <div class="window"><div class="trees"></div></div>
      <button id="left" type="button" aria-label="Lùi một ngày">‹</button>
      <button id="right" type="button" aria-label="Tiến một ngày">›</button>
    </div>
    <small id="empty" hidden>Chưa có dữ liệu thời gian học OpenQuiz trong khoảng này.</small>`;
}

function updateForest(delta = 0) {
  const { index, bounds } = state;
  if (!index || !bounds) return;

  if (delta !== 0) {
    const next = shiftForestDate(state.endDate, delta, bounds);
    if (!next) return;
    state.endDate = next;
  }

  const win = buildForestWindow(state.endDate, index.history);
  const { canLeft, canRight } = canShiftForest(state.endDate, bounds);

  const rangeEl = $("#range");
  const emptyEl = $("#empty");
  const leftBtn = $("#left");
  const rightBtn = $("#right");
  const strip = $(".trees");
  if (!rangeEl || !strip) return;

  rangeEl.textContent = win.rangeLabel;
  if (emptyEl) emptyEl.hidden = !win.isEmpty;
  if (leftBtn) leftBtn.disabled = !canLeft;
  if (rightBtn) rightBtn.disabled = !canRight;

  const renderFinal = () => {
    strip.innerHTML = win.days.map(renderTreeMarkup).join("");
  };

  if (typeof strip.getAnimations === "function") {
    for (const animation of strip.getAnimations()) animation.cancel();
  }

  const reducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (!delta || reducedMotion || typeof strip.animate !== "function") {
    renderFinal();
    return;
  }

  const extraDate = delta > 0 ? addDays(win.startDate, -1) : addDays(win.endDate, 1);
  const extraDay = buildForestWindow(extraDate, index.history).days[6];
  const eightDays = delta > 0 ? [extraDay, ...win.days] : [...win.days, extraDay];
  strip.innerHTML = eightDays.map(renderTreeMarkup).join("");

  const frames = [
    { transform: "translateX(0)" },
    { transform: `translateX(${-100 / 7}%)` },
  ];
  const anim = strip.animate(delta > 0 ? frames : frames.reverse(), {
    duration: 320,
    easing: "ease-in-out",
  });
  anim.onfinish = renderFinal;
}

function renderHeatmapSection() {
  const { index, today } = state;
  const years = heatmapYears(index.history, today);
  if (!years.includes(state.heatmapYear)) {
    state.heatmapYear = years[0];
  }

  const hm = buildHeatmap(state.heatmapYear, index.history, index.levels, today);
  const focusIndex = hm.cells.length > 0 ? hm.cells.length - 1 : -1;

  const labelsHtml = hm.months
    .map((m) => `<small style="left:${m.leftPx}px">${escapeHtml(m.label)}</small>`)
    .join("");

  const cellsHtml = hm.cells
    .map(
      (cell, idx) =>
        `<i role="img" aria-label="${escapeHtml(cell.tooltip)}" tabindex="${
          idx === focusIndex ? 0 : -1
        }" class="c${cell.level}" style="grid-area:${cell.row + 1}/${cell.col + 1}"></i>`
    )
    .join("");

  const yearButtonsHtml = years
    .map(
      (y) =>
        `<button type="button" data-year="${y}" aria-pressed="${y === state.heatmapYear}">${y}</button>`
    )
    .join("");

  const legendHtml = ["0", "1–25", "26–50", "51–100", "101+"]
    .map((label, i) => `<i class="c${i}"></i>${label}`)
    .join("");

  return `<section class="heat">
    <div class="row">
      <div>
        <h2>Study Heatmap</h2>
        <strong>${formatNumberVN(hm.studiedDays)} ngày học · ${hm.year}</strong>
      </div>
      <div class="years" role="group" aria-label="Chọn năm">${yearButtonsHtml}</div>
    </div>
    <div class="calendar">
      <div class="labels"><span>T2</span><span></span><span>T4</span><span></span><span>T6</span><span></span><span>CN</span></div>
      <div class="scroll">
        <div class="months" style="width:${hm.width}px">${labelsHtml}</div>
        <div class="matrix" style="grid-template-columns:repeat(${hm.cols},12px);width:${hm.width}px">${cellsHtml}</div>
      </div>
    </div>
    <div class="row">
      <small>OpenQuiz · Số từ mỗi ngày</small>
      <div class="legend">${legendHtml}</div>
    </div>
    <div id="tip" hidden></div>
  </section>`;
}

function showTooltip(cell) {
  const tip = $("#tip");
  const heat = $(".heat");
  if (!tip || !heat || !cell) return;
  const r = cell.getBoundingClientRect();
  const p = heat.getBoundingClientRect();
  tip.textContent = cell.getAttribute("aria-label") || "";
  tip.hidden = false;
  const left = Math.max(0, Math.min(p.width - tip.offsetWidth, r.x - p.x + 6 - tip.offsetWidth / 2));
  tip.style.left = `${left}px`;
  tip.style.top = `${r.y - p.y - 34}px`;
}

function hideTooltip() {
  const tip = $("#tip");
  if (tip) tip.hidden = true;
}

function bindHeatmapEvents() {
  const heatEl = $(".heat");
  if (!heatEl) return;

  const scrollEl = heatEl.querySelector(".scroll");
  if (scrollEl) {
    scrollEl.addEventListener("scroll", () => {
      state.calendarX = scrollEl.scrollLeft;
      hideTooltip();
    });
  }

  heatEl.querySelectorAll(".years button[data-year]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextYear = Number(btn.dataset.year);
      if (nextYear === state.heatmapYear) return;
      state.heatmapYear = nextYear;
      state.calendarX = Infinity;
      heatEl.outerHTML = renderHeatmapSection();
      bindHeatmapEvents();
      const nextScroll = $(".heat .scroll");
      if (nextScroll) nextScroll.scrollLeft = nextScroll.scrollWidth;
      const activeBtn = $('.heat .years button[aria-pressed="true"]');
      if (activeBtn) activeBtn.focus({ preventScroll: true });
    });
  });

  const matrix = heatEl.querySelector(".matrix");
  if (matrix) {
    matrix.addEventListener("pointerover", (e) => {
      if (e.target.matches("i")) showTooltip(e.target);
    });
    matrix.addEventListener("pointerout", (e) => {
      if (e.target.matches("i")) hideTooltip();
    });
    matrix.addEventListener("focusin", (e) => {
      if (e.target.matches("i")) showTooltip(e.target);
    });
    matrix.addEventListener("focusout", (e) => {
      if (e.target.matches("i")) hideTooltip();
    });
    matrix.addEventListener("click", (e) => {
      if (e.target.matches("i")) showTooltip(e.target);
    });
  }
}

function renderStatsSection() {
  const { stats } = state.index;
  const rank = stats.rank;
  const rankTitle = rank.next
    ? `${escapeHtml(rank.current)} → ${escapeHtml(rank.next)}`
    : escapeHtml(rank.current);
  const progress = Math.max(0, Math.min(100, Number(rank.percent) || 0));
  const masteredLine = rank.target
    ? `Mastered · ${formatNumberVN(stats.mastered)} / ${formatNumberVN(rank.target)} từ`
    : `Mastered · ${formatNumberVN(stats.mastered)} từ`;

  const study7d =
    stats.last7Days.minutes === null ? "—" : formatMinutesVN(stats.last7Days.minutes);
  const words7d =
    stats.last7Days.words === null ? "—" : `${formatNumberVN(stats.last7Days.words)} từ`;
  const totalTime = formatMinutesVN(stats.totalMinutes);

  return `<div class="part">
    <div class="row">
      <h2>English Study Time</h2>
      ${state.tab === 0 ? '<button type="button" class="link" data-open-tab="1">OpenQuiz Activity →</button>' : ""}
    </div>
    <div class="rank">
      <div class="row">
        <b>${rankTitle}</b>
        <strong>${formatPercentVN(progress)}%</strong>
      </div>
      <div class="bar" style="--progress:${progress}%"></div>
      <div class="row">
        <small>${masteredLine}</small>
        <small>Chuỗi tốt nhất · ${formatNumberVN(stats.bestStreak)} ngày</small>
      </div>
    </div>
    <div class="stats">
      <div><small>Study (7d)</small><b>${escapeHtml(study7d)}</b><small>7 ngày gần nhất</small></div>
      <div><small>Words (7d)</small><b>${escapeHtml(words7d)}</b><small>7 ngày gần nhất</small></div>
      <div><small>Total</small><b>${escapeHtml(totalTime)}</b><small>OpenQuiz</small></div>
    </div>
  </div>`;
}

function renderActivityTab() {
  const rows = state.index.activity || [];
  const recordsHtml =
    rows.length === 0
      ? '<p class="status-msg">Chưa có bản ghi hoạt động OpenQuiz.</p>'
      : rows
          .map((row) => {
            const mins = row.minutes === null ? "Chưa ghi nhận" : formatMinutesVN(row.minutes);
            const words =
              row.words === null ? "Chưa ghi nhận" : `${formatNumberVN(row.words)} từ`;
            return `<div class="record">
              <b>${escapeHtml(formatDateVN(row.date))}</b>
              <span>${escapeHtml(mins)}</span>
              <span>${escapeHtml(words)}</span>
            </div>`;
          })
          .join("");

  return `${renderStatsSection()}
    <h2>OpenQuiz Activity</h2>
    <small>${formatNumberVN(rows.length)} ngày được ghi nhận</small>
    ${recordsHtml}`;
}

function formatLessonSubtitle(lesson) {
  const parts = [];
  if (lesson.topic) {
    parts.push(lesson.topic);
  } else if (lesson.type) {
    parts.push(lesson.type);
  }
  if (lesson.count !== null && lesson.count !== undefined) {
    const unit =
      lesson.category === "Writing" && lesson.type === "Daily" ? "câu ví dụ" : "từ/cụm từ";
    parts.push(`${formatNumberVN(lesson.count)} ${unit}`);
  }
  return parts.join(" · ");
}

function renderLessonGroup(tabIndex, limit = null) {
  const tabMeta = TABS[tabIndex];
  const allLessons = (state.index.lessons || []).filter(
    (lesson) => lesson.category === tabMeta.id
  );
  const visible = limit ? allLessons.slice(0, limit) : allLessons;

  const listHtml =
    visible.length === 0
      ? '<p class="status-msg">Chưa có bài học nào trong mục này.</p>'
      : visible
          .map((lesson) => {
            const btnId = `lesson-${tabIndex}-${lesson.id}`;
            const dateLabel = limit ? shortDateVN(lesson.date) : formatDateVN(lesson.date);
            const subtitle = formatLessonSubtitle(lesson);
            return `<button type="button" class="entry" id="${btnId}" data-lesson-id="${escapeHtml(lesson.id)}">
              <span class="date">${escapeHtml(dateLabel)}</span>
              <span class="entry-body">
                <b>${escapeHtml(lesson.title)}</b>
                ${subtitle ? `<small>${escapeHtml(subtitle)}</small>` : ""}
              </span>
              <span aria-hidden="true">›</span>
            </button>`;
          })
          .join("");

  const headerRight =
    state.tab === 0
      ? `<button type="button" class="link" data-open-tab="${tabIndex}">${escapeHtml(
          tabMeta.linkLabel
        )} (${formatNumberVN(allLessons.length)}) →</button>`
      : `<small>${formatNumberVN(allLessons.length)} bài</small>`;

  return `<div class="part">
    <div class="row">
      <h2>${escapeHtml(tabMeta.heading)}</h2>
      ${headerRight}
    </div>
    ${listHtml}
  </div>`;
}

function renderNav() {
  const nav = $("nav");
  if (!nav) return;
  nav.innerHTML = TABS.map(
    (t, idx) =>
      `<button type="button" data-tab="${idx}" aria-pressed="${
        idx === state.tab && !state.activeLessonId
      }">${escapeHtml(t.label)}</button>`
  ).join("");
}

function saveCalendarScroll() {
  const scrollEl = $(".heat .scroll");
  if (scrollEl) state.calendarX = scrollEl.scrollLeft;
}

export function renderOverview(restoreFocusId = null) {
  state.activeLessonId = null;
  renderNav();

  const main = $("main");
  if (!main) return;

  if (state.tab === 0) {
    main.innerHTML =
      renderForestSection() +
      renderHeatmapSection() +
      renderStatsSection() +
      [2, 3, 4, 5].map((tabIdx) => renderLessonGroup(tabIdx, OVERVIEW_LESSON_LIMIT)).join("");

    updateForest(0);
    bindHeatmapEvents();

    const scrollEl = $(".heat .scroll");
    if (scrollEl) {
      scrollEl.scrollLeft = Math.min(state.calendarX, scrollEl.scrollWidth);
    }
  } else if (state.tab === 1) {
    main.innerHTML = renderActivityTab();
  } else {
    main.innerHTML = `<div class="tag">ENGLISH STUDY LOGS</div>${renderLessonGroup(state.tab)}`;
  }

  bindMainActions();

  if (restoreFocusId) {
    const trigger = document.getElementById(restoreFocusId);
    if (trigger) trigger.focus({ preventScroll: true });
    window.scrollTo(0, state.scrollTopBeforeRead);
  } else {
    window.scrollTo(0, 0);
  }
}

function applyFontSize() {
  document.body.style.setProperty("--size", `${state.fontSize}px`);
  const minusBtn = $("#font-minus");
  const plusBtn = $("#font-plus");
  if (minusBtn) minusBtn.disabled = state.fontSize <= MIN_FONT_SIZE;
  if (plusBtn) plusBtn.disabled = state.fontSize >= MAX_FONT_SIZE;
}

function changeFontSize(delta) {
  state.fontSize = Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, state.fontSize + delta));
  applyFontSize();
}

async function showLesson(lessonId, triggerButtonId = null) {
  saveCalendarScroll();
  state.scrollTopBeforeRead = window.scrollY;
  state.lastLessonButtonId = triggerButtonId;
  state.activeLessonId = lessonId;
  renderNav();

  const lesson = (state.index.lessons || []).find((item) => item.id === lessonId);
  const backLabel = TABS[state.tab]?.label || "Tổng quan";
  const main = $("main");
  if (!main) return;

  if (!lesson) {
    main.innerHTML = `<div class="row">
        <button type="button" class="link back" id="back-top">← ${escapeHtml(backLabel)}</button>
      </div>
      <div class="status-card">
        <strong>Không tìm thấy bài học</strong>
        <p>Bài học này không còn trong chỉ mục hiện tại.</p>
      </div>`;
    bindReaderActions();
    window.scrollTo(0, 0);
    $("#back-top")?.focus({ preventScroll: true });
    return;
  }

  const metaParts = [lesson.category, lesson.type];
  if (lesson.topic) metaParts.push(lesson.topic);
  const metaTag = `${metaParts.filter(Boolean).join(" / ")} · ${formatDateVN(lesson.date)}`;

  main.innerHTML = `<div class="row">
      <button type="button" class="link back" id="back-top">← ${escapeHtml(backLabel)}</button>
      <div class="reader-tools">
        <button type="button" id="font-minus" aria-label="Giảm cỡ chữ">A−</button>
        <button type="button" id="font-plus" aria-label="Tăng cỡ chữ">A+</button>
      </div>
    </div>
    <div class="tag">${escapeHtml(metaTag)}</div>
    <h1>${escapeHtml(lesson.title)}</h1>
    <article><p class="status-msg">Đang tải nội dung bài học…</p></article>
    <button type="button" class="link back" id="back-bottom">← Quay lại ${escapeHtml(backLabel)}</button>`;

  applyFontSize();
  bindReaderActions();
  window.scrollTo(0, 0);
  $("#back-top")?.focus({ preventScroll: true });

  try {
    const rendered = await openLesson(lesson);
    if (state.activeLessonId !== lessonId) return;
    const article = main.querySelector("article");
    if (article) {
      article.innerHTML = rendered.html || '<p class="status-msg">Bài học chưa có nội dung.</p>';
    }
  } catch {
    if (state.activeLessonId !== lessonId) return;
    const article = main.querySelector("article");
    if (article) {
      article.innerHTML = `<div class="status-card">
        <strong>Không tải được bài học</strong>
        <p>Vui lòng thử lại sau hoặc quay lại danh sách bài.</p>
      </div>`;
    }
  }
}

function bindReaderActions() {
  document.querySelectorAll(".back").forEach((btn) => {
    btn.addEventListener("click", () => {
      renderOverview(state.lastLessonButtonId);
    });
  });
  $("#font-minus")?.addEventListener("click", () => changeFontSize(-1));
  $("#font-plus")?.addEventListener("click", () => changeFontSize(1));
}

function bindMainActions() {
  $("#left")?.addEventListener("click", () => updateForest(-1));
  $("#right")?.addEventListener("click", () => updateForest(1));

  document.querySelectorAll("[data-open-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      saveCalendarScroll();
      state.tab = Number(btn.dataset.openTab);
      renderOverview();
    });
  });

  document.querySelectorAll("[data-lesson-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      showLesson(btn.dataset.lessonId, btn.id);
    });
  });
}

function bindGlobalEvents() {
  const nav = $("nav");
  if (nav) {
    nav.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-tab]");
      if (!btn) return;
      saveCalendarScroll();
      state.tab = Number(btn.dataset.tab);
      renderOverview();
    });
  }

  const themeBtn = $("#theme");
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const isLight = document.body.classList.toggle("light");
      state.theme = isLight ? "light" : "dark";
      themeBtn.textContent = isLight ? "Nền tối" : "Nền sáng";
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideTooltip();
      return;
    }

    if (
      e.target &&
      typeof e.target.closest === "function" &&
      e.target.closest(".forest") &&
      (e.key === "ArrowLeft" || e.key === "ArrowRight")
    ) {
      e.preventDefault();
      updateForest(e.key === "ArrowLeft" ? -1 : 1);
      return;
    }

    if (e.target && typeof e.target.matches === "function" && e.target.matches(".matrix i")) {
      const jump = { ArrowRight: 7, ArrowLeft: -7, ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (!jump) return;
      e.preventDefault();
      const cells = Array.from(document.querySelectorAll(".matrix i"));
      const target = cells[cells.indexOf(e.target) + jump];
      if (target) {
        e.target.tabIndex = -1;
        target.tabIndex = 0;
        target.focus();
      }
    }
  });
}

async function init() {
  bindGlobalEvents();
  applyFontSize();

  try {
    const response = await fetch("data/index.json");
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    state.index = await response.json();
    state.today = todayInVietnam();
    state.bounds = forestBounds(state.index, state.today);
    state.endDate = state.bounds.defaultEndDate;
    state.heatmapYear = heatmapYears(state.index.history, state.today)[0];
    renderOverview();
  } catch {
    renderNav();
    const main = $("main");
    if (main) {
      main.innerHTML = `<div class="status-card">
        <strong>Không tải được dữ liệu English Grove</strong>
        <p>Không thể đọc chỉ mục <code>data/index.json</code>. Vui lòng thử tải lại trang.</p>
      </div>`;
    }
  }
}

init();
