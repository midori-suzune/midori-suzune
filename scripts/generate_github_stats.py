#!/usr/bin/env python3
"""Generate a compact 860px Tokyo Night TUI GitHub Stats SVG (including private contributions)."""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta
from html import escape
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
from terminal_themes import THEMES

REPO_ROOT = Path(__file__).resolve().parent.parent
OUT_SVG = REPO_ROOT / "assets" / "github-stats-tui.svg"
GRAPHQL_URL = "https://api.github.com/graphql"
SPINNER_FRAMES = ("⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏")

LANG_COLOR_TOKENS: dict[str, str] = {
    "TypeScript": "sapphire",
    "Java": "peach",
    "JavaScript": "yellow",
    "CSS": "mauve",
    "HTML": "red",
    "Python": "blue",
    "Rust": "peach",
    "Go": "sky",
    "Shell": "green",
    "Dockerfile": "teal",
    "C++": "blue",
    "C": "subtext1",
    "SQL": "teal",
}
FALLBACK_LANG_TOKENS = ("sapphire", "peach", "yellow", "mauve", "red", "blue")


def _graphql(query: str, variables: dict, token: str) -> dict:
    payload = json.dumps({"query": query, "variables": variables}).encode("utf-8")
    req = urllib.request.Request(
        GRAPHQL_URL,
        data=payload,
        headers={
            "Authorization": f"bearer {token}",
            "Content-Type": "application/json",
            "User-Agent": "midori-suzune-profile-stats",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    if data.get("errors"):
        raise RuntimeError(f"GitHub GraphQL error: {data['errors']}")
    return data["data"]


def fetch_github_stats(login: str, token: str) -> dict:
    """Fetch all-time GitHub stats (including private contributions when permitted by token)."""
    base_query = """
    query($login: String!, $after: String) {
      user(login: $login) {
        login
        repositories(first: 100, ownerAffiliations: OWNER, isFork: false, after: $after) {
          totalCount
          pageInfo { hasNextPage endCursor }
          nodes {
            name
            stargazerCount
            languages(first: 10, orderBy: {field: SIZE, direction: DESC}) {
              edges {
                size
                node { name }
              }
            }
          }
        }
        pullRequests { totalCount }
        contributionsCollection {
          contributionYears
        }
      }
    }
    """
    repos: list[dict] = []
    after: str | None = None
    repo_total = 0
    pr_total = 0
    years: list[int] = []

    while True:
        data = _graphql(base_query, {"login": login, "after": after}, token)
        user = data["user"]
        if not user:
            raise RuntimeError(f"GitHub user not found: {login}")
        repo_conn = user["repositories"]
        repo_total = repo_conn["totalCount"]
        repos.extend(repo_conn["nodes"])
        pr_total = user["pullRequests"]["totalCount"]
        years = user["contributionsCollection"]["contributionYears"]
        if not repo_conn["pageInfo"]["hasNextPage"]:
            break
        after = repo_conn["pageInfo"]["endCursor"]

    year_query = """
    query($login: String!, $from: DateTime!, $to: DateTime!) {
      user(login: $login) {
        contributionsCollection(from: $from, to: $to) {
          totalCommitContributions
          restrictedContributionsCount
          totalPullRequestContributions
          totalIssueContributions
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                date
                contributionCount
              }
            }
          }
        }
      }
    }
    """
    yearly_collections = []
    for yr in sorted(set(years)):
        ydata = _graphql(
            year_query,
            {"login": login, "from": f"{yr}-01-01T00:00:00Z", "to": f"{yr}-12-31T23:59:59Z"},
            token,
        )
        cc = ydata["user"]["contributionsCollection"]
        yearly_collections.append({"year": yr, **cc})

    return {
        "login": login,
        "repositories_total": repo_total,
        "repositories": repos,
        "pull_requests_total": pr_total,
        "yearly_collections": yearly_collections,
    }


def compute_streaks(day_counts: dict[str, int], today: date) -> tuple[int, int]:
    """Compute (current_streak, longest_streak) from YYYY-MM-DD -> count map."""
    if not day_counts:
        return 0, 0

    sorted_days = sorted(
        (date.fromisoformat(d), count)
        for d, count in day_counts.items()
        if date.fromisoformat(d) <= today
    )

    longest = 0
    run = 0
    prev_day: date | None = None
    for d, count in sorted_days:
        if count > 0:
            if prev_day is not None and (d - prev_day).days == 1:
                run += 1
            else:
                run = 1
            if run > longest:
                longest = run
            prev_day = d
        else:
            run = 0
            prev_day = None

    # Current streak: start at today if > 0, otherwise yesterday (grace window before day ends)
    cursor = today
    if day_counts.get(cursor.isoformat(), 0) == 0:
        cursor = today - timedelta(days=1)

    current = 0
    while day_counts.get(cursor.isoformat(), 0) > 0:
        current += 1
        cursor -= timedelta(days=1)

    return current, longest


def compute_rank(total_contribs: int, longest_streak: int, repos: int, prs: int) -> str:
    score = total_contribs * 0.6 + longest_streak * 8 + repos * 12 + prs * 15
    if score >= 3500:
        return "S+"
    if score >= 2400:
        return "S"
    if score >= 1400:
        return "A+"
    if score >= 700:
        return "A"
    return "B+"


def summarize_stats(raw: dict, today: date | None = None) -> dict:
    """Normalize raw GraphQL payload (or pre-summarized snapshot) into render metrics."""
    if "summary" in raw:
        return raw["summary"]

    if today is None:
        today = datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).date()

    day_counts: dict[str, int] = {}
    total_commits = 0
    pr_contribs = 0
    for cc in raw.get("yearly_collections", []):
        total_commits += int(cc.get("totalCommitContributions", 0)) + int(
            cc.get("restrictedContributionsCount", 0)
        )
        pr_contribs += int(cc.get("totalPullRequestContributions", 0))
        cal = cc.get("contributionCalendar", {})
        for week in cal.get("weeks", []):
            for item in week.get("contributionDays", []):
                d = item["date"]
                c = int(item["contributionCount"])
                day_counts[d] = max(day_counts.get(d, 0), c)

    total_contribs = sum(day_counts.values())
    current_streak, longest_streak = compute_streaks(day_counts, today)
    repos_total = int(raw.get("repositories_total", len(raw.get("repositories", []))))
    prs_total = max(int(raw.get("pull_requests_total", 0)), pr_contribs)

    lang_bytes: dict[str, int] = {}
    for repo in raw.get("repositories", []):
        for edge in repo.get("languages", {}).get("edges", []):
            name = edge["node"]["name"]
            lang_bytes[name] = lang_bytes.get(name, 0) + int(edge["size"])

    total_bytes = sum(lang_bytes.values()) or 1
    top_langs = [
        (name, size / total_bytes * 100.0)
        for name, size in sorted(lang_bytes.items(), key=lambda kv: -kv[1])[:6]
    ]

    rank = compute_rank(total_contribs, longest_streak, repos_total, prs_total)

    return {
        "login": raw.get("login", "midori-suzune"),
        "total_contributions": total_contribs,
        "current_streak": current_streak,
        "longest_streak": longest_streak,
        "total_commits": total_commits,
        "pull_requests": prs_total,
        "repositories": repos_total,
        "rank": rank,
        "top_languages": top_langs,
    }


def render_svg(summary: dict, theme_name: str = "tokyonight") -> str:
    C = THEMES[theme_name]
    width, height = 860, 274
    login = summary.get("login", "midori-suzune")

    overview_rows = [
        ("[*]", C["yellow"], "Total Contribs", f'{summary["total_contributions"]:,}'),
        ("[+]", C["green"],  "Current Streak", f'{summary["current_streak"]}d'),
        ("[^]", C["peach"],  "Longest Streak", f'{summary["longest_streak"]}d'),
        ("[~]", C["sky"],    "Total Commits",  f'{summary["total_commits"]:,}'),
        ("[>]", C["mauve"],  "Pull Requests",  f'{summary["pull_requests"]:,}'),
        ("[#]", C["blue"],   "Repositories",   f'{summary["repositories"]:,}'),
    ]

    ov_parts: list[str] = []
    for idx, (tag, tcol, label, val) in enumerate(overview_rows):
        ry = 116 + idx * 23.5
        ov_parts.append(
            f'    <text x="40" y="{ry:.1f}" class="row">'
            f'<tspan fill="{tcol}" font-weight="700">{escape(tag)}</tspan>'
            f'<tspan fill="{C["subtext1"]}"> {escape(label)}</tspan>'
            f"</text>"
        )
        ov_parts.append(
            f'    <text x="282" y="{ry:.1f}" class="val" fill="{C["white"]}" text-anchor="end">{escape(val)}</text>'
        )

    # Mini rank mosaic tiles (2 rows x 6 cols)
    mosaic_colors = [
        [C["mauve"], C["mauve"], C["sky"], C["sky"], C["teal"], C["green"]],
        [C["blue"], C["mauve"], C["mauve"], C["sky"], C["teal"], "#58b878"],
    ]
    mosaic_parts: list[str] = []
    for r_i, row_cols in enumerate(mosaic_colors):
        for c_i, col in enumerate(row_cols):
            mx = 329 + c_i * 11
            my = 186 + r_i * 8
            mosaic_parts.append(f'    <rect x="{mx}" y="{my}" width="9" height="6" rx="1.2" fill="{col}"/>')

    # Top languages Braille dot-matrix bars (3-row filled matrix + baseline dots)
    langs = summary.get("top_languages", [])[:6]
    max_pct = max((pct for _, pct in langs), default=100.0)
    bar_scale = max(max_pct * 1.12, 35.0)
    n_cols = 40
    dot_dx, dot_dy = 5.0, 3.0
    bar_x0 = 548.0

    lang_parts: list[str] = []
    for idx, (name, pct) in enumerate(langs):
        ry = 116 + idx * 23.5
        tok = LANG_COLOR_TOKENS.get(name, FALLBACK_LANG_TOKENS[idx % len(FALLBACK_LANG_TOKENS)])
        lcol = C[tok]
        display_name = name if len(name) <= 11 else name[:10] + "…"
        lang_parts.append(
            f'    <text x="452" y="{ry:.1f}" class="ln" fill="{C["white"]}">{escape(display_name)}</text>'
        )
        filled_cols = max(2, min(n_cols, round((pct / bar_scale) * n_cols)))
        filled_dots: list[str] = []
        empty_dots: list[str] = []
        for c_i in range(n_cols):
            cx = bar_x0 + c_i * dot_dx
            if c_i < filled_cols:
                for r_i in range(3):
                    cy = ry - 7.5 + r_i * dot_dy
                    filled_dots.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="1.15"/>')
            else:
                cy = ry - 7.5 + 2 * dot_dy
                empty_dots.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="0.95"/>')
        lang_parts.append(f'    <g fill="{lcol}">{"".join(filled_dots)}</g>')
        if empty_dots:
            lang_parts.append(f'    <g fill="{C["surface1"]}">{"".join(empty_dots)}</g>')
        lang_parts.append(
            f'    <text x="820" y="{ry:.1f}" class="lp" fill="{C["subtext1"]}" text-anchor="end">{pct:.1f}%</text>'
        )

    # Animated Braille spinner CSS
    n_spin = len(SPINNER_FRAMES)
    spin_dur = 1.0
    spin_step = 100.0 / n_spin
    spin_css = " ".join(
        f".s{i}{{animation-delay:{-((n_spin - i) * spin_dur / n_spin):.3f}s}}"
        for i in range(n_spin)
    )
    spin_nodes = "\n".join(
        f'    <text x="797" y="60" class="sp s{i}" fill="{C["sky"]}">{ch}</text>'
        for i, ch in enumerate(SPINNER_FRAMES)
    )

    cmd = f"gh stats --user {login} --tui"
    cursor_x = 24 + (len("suzune@linux ~/stats > ") + len(cmd)) * 7.2 + 8

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" role="img" aria-label="{escape(login)} — GitHub live TUI stats">
  <defs>
    <linearGradient id="gbg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="{C["base"]}"/>
      <stop offset="60%" stop-color="{C["base_mid"]}"/>
      <stop offset="100%" stop-color="{C["mantle"]}"/>
    </linearGradient>
    <clipPath id="gwc"><rect x="1" y="1" width="{width - 2}" height="{height - 2}" rx="12"/></clipPath>
  </defs>
  <style>
    .wt{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:12px;font-weight:600;fill:{C["subtext1"]}}}
    .pr{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:12px;font-weight:500}}
    .pt{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:11.5px;font-weight:700}}
    .row{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:12px;font-weight:500}}
    .val{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:12px;font-weight:700}}
    .ln{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:12px;font-weight:600}}
    .lp{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:11.5px;font-weight:500}}
    .rk-l{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:10px;font-weight:600;letter-spacing:1.2px}}
    .rk-v{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:18px;font-weight:700}}
    .act{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:11px;font-weight:600}}
    .cur{{animation:blink 1.05s steps(1,end) infinite}}
    @keyframes blink{{0%,50%{{opacity:1}}50.01%,100%{{opacity:0}}}}
    .sp{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:12px;font-weight:700;opacity:0;animation:spin {spin_dur:.2f}s step-end infinite}}
    {spin_css}
    @keyframes spin{{0%{{opacity:1}}{spin_step:.4f}%{{opacity:0}}100%{{opacity:0}}}}
    @media (prefers-reduced-motion:reduce){{.cur,.sp{{animation:none}}.s0{{opacity:1}}}}
  </style>
  <g clip-path="url(#gwc)">
    <rect width="{width}" height="{height}" fill="url(#gbg)"/>
    <rect width="{width}" height="36" fill="{C["mantle"]}"/>
    <line x1="0" y1="36" x2="{width}" y2="36" stroke="{C["surface0"]}" stroke-width="1"/>
    <g stroke="{C["subtext0"]}" stroke-width="1.35" stroke-linecap="round">
      <line x1="19" y1="18" x2="27" y2="18"/><line x1="23" y1="14" x2="23" y2="22"/>
      <line x1="35" y1="12" x2="35" y2="24" stroke="{C["surface1"]}" stroke-width="1"/>
      <path d="M42 16.5l3 3 3-3" fill="none"/>
    </g>
    <text x="{width / 2:.1f}" y="22" text-anchor="middle" class="wt">~/stats — gh stats --tui</text>
    <g>
      <circle cx="{width - 74}" cy="18" r="8.5" fill="{C["surface0"]}" opacity="0.65"/>
      <line x1="{width - 78}" y1="18" x2="{width - 70}" y2="18" stroke="{C["subtext1"]}" stroke-width="1.2" stroke-linecap="round"/>
      <circle cx="{width - 48}" cy="18" r="8.5" fill="{C["surface0"]}" opacity="0.65"/>
      <rect x="{width - 51.2}" y="14.8" width="6.4" height="6.4" rx="1.1" fill="none" stroke="{C["subtext1"]}" stroke-width="1.15"/>
      <circle cx="{width - 22}" cy="18" r="8.5" fill="{C["surface0"]}" opacity="0.65"/>
      <path d="M{width - 25} 15l6 6M{width - 19} 15l-6 6" stroke="{C["subtext1"]}" stroke-width="1.2" stroke-linecap="round"/>
    </g>
    <text x="24" y="60" class="pr">
      <tspan fill="{C["blue"]}" font-weight="600">suzune@linux</tspan>
      <tspan fill="{C["pink"]}"> ~/stats</tspan>
      <tspan fill="{C["mauve"]}" font-weight="700"> &gt; </tspan>
      <tspan fill="{C["green"]}" font-weight="600">{escape(cmd)}</tspan>
    </text>
    <rect class="cur" x="{cursor_x:.1f}" y="49" width="7.5" height="13" rx="1.2" fill="{C["mauve"]}"/>
{spin_nodes}
    <text x="836" y="60" class="pr" fill="{C["subtext0"]}" text-anchor="end">live</text>
    <rect x="24" y="82" width="398" height="172" rx="9" fill="{C["mantle"]}" fill-opacity="0.58" stroke="{C["surface0"]}" stroke-width="1"/>
    <rect x="34" y="75" width="72" height="14" fill="{C["base_mid"]}"/>
    <text x="40" y="86" class="pt" fill="{C["mauve"]}">overview</text>
{chr(10).join(ov_parts)}
    <line x1="302" y1="100" x2="302" y2="238" stroke="{C["surface0"]}" stroke-width="1" stroke-dasharray="3 4"/>
    <rect x="318" y="116" width="88" height="94" rx="6" fill="{C["mauve"]}" fill-opacity="0.06" stroke="{C["mauve"]}" stroke-width="1.2"/>
    <rect x="321.5" y="119.5" width="81" height="87" rx="4" fill="none" stroke="{C["mauve"]}" stroke-opacity="0.45" stroke-width="0.9"/>
    <text x="362" y="140" class="rk-l" fill="{C["subtext0"]}" text-anchor="middle">RANK</text>
    <text x="362" y="168" class="rk-v" fill="{C["yellow"]}" text-anchor="middle">{escape(summary["rank"])}</text>
{chr(10).join(mosaic_parts)}
    <text x="362" y="232" class="act" fill="{C["green"]}" text-anchor="middle">● active</text>
    <rect x="436" y="82" width="400" height="172" rx="9" fill="{C["mantle"]}" fill-opacity="0.58" stroke="{C["surface0"]}" stroke-width="1"/>
    <rect x="446" y="75" width="106" height="14" fill="{C["base_mid"]}"/>
    <text x="452" y="86" class="pt" fill="{C["teal"]}">top-languages</text>
{chr(10).join(lang_parts)}
  </g>
  <rect x="0.75" y="0.75" width="{width - 1.5}" height="{height - 1.5}" rx="12" fill="none" stroke="{C["surface0"]}" stroke-width="1.5"/>
</svg>
"""


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--user", default="midori-suzune")
    parser.add_argument("--theme", default="tokyonight", choices=list(THEMES.keys()))
    parser.add_argument("--input", type=Path, help="Optional JSON file instead of live GraphQL fetch")
    parser.add_argument("--output", type=Path, default=OUT_SVG)
    args = parser.parse_args()

    if args.input:
        raw = json.loads(args.input.read_text(encoding="utf-8"))
    else:
        token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
        if not token:
            parser.exit(1, "Missing GH_TOKEN or GITHUB_TOKEN for live GitHub GraphQL fetch (or pass --input)\n")
        raw = fetch_github_stats(args.user, token)

    summary = summarize_stats(raw)
    svg = render_svg(summary, theme_name=args.theme)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    if not args.output.exists() or args.output.read_text(encoding="utf-8") != svg:
        args.output.write_text(svg, encoding="utf-8")
    print(f"Generated {args.output.name} ({args.output.stat().st_size / 1024:.1f} KB, theme={args.theme})")


if __name__ == "__main__":
    main()
