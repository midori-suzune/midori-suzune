#!/usr/bin/env python3
"""Generate the animated Classic ASCII 3D Cosmos fastfetch terminal Hero SVG."""

from __future__ import annotations

import argparse
import math
import re
import sys
import urllib.parse
from html import escape
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from terminal_themes import THEMES, TOKEN_TO_CLASS

REPO_ROOT = Path(__file__).resolve().parent.parent
README_PATH = REPO_ROOT / "README.md"
OUT_SVG = REPO_ROOT / "assets" / "hero-cosmos.svg"

COLS = 44
ROWS = 24
CLASSIC_RAMP = " .,:;~=+*#%@"


def generate_cosmos_frames(n_frames: int = 48) -> list[list[list[tuple[str, str]]]]:
    """Render a smoothly looping 3D ringed planet in soft Tokyo Night classic ASCII."""
    cx, cy = COLS / 2.0, ROWS / 2.0
    frames: list[list[list[tuple[str, str]]]] = []

    stars = []
    for i in range(36):
        sx = int(((math.sin(i * 12.9898) * 43758.5453) % 1.0) * COLS)
        sy = int(((math.sin(i * 78.233) * 43758.5453) % 1.0) * ROWS)
        ch = "✦" if i % 5 == 0 else "."
        tok = "yellow" if i % 3 == 0 else "subtext0"
        stars.append((sx, sy, ch, tok, i))

    for f in range(n_frames):
        tau = 2.0 * math.pi * f / n_frames
        grid: list[list[tuple[str, str]]] = [[(" ", "") for _ in range(COLS)] for _ in range(ROWS)]

        def put(x: float, y: float, ch: str, tok: str) -> None:
            ix, iy = round(x), round(y)
            if 0 <= ix < COLS and 0 <= iy < ROWS:
                grid[iy][ix] = (ch, tok)

        # Twinkling starfield
        for sx, sy, ch, tok, i in stars:
            if ch == "✦" or math.sin(tau + i * 0.7) > -0.6:
                put(sx, sy, ch, tok)

        # Back half of tilted rotating ring
        steps_back = 56
        for k in range(steps_back):
            a = math.pi + math.pi * k / steps_back
            rx = cx + math.cos(a + tau) * 17.0
            ry = cy + math.sin(a + tau) * 4.2 + math.cos(a + tau) * 2.2
            put(rx, ry, "·", "sapphire")

        # Classic ASCII shaded sphere with softened moonlit core
        for y in range(ROWS):
            for x in range(COLS):
                dx = (x - cx) / 10.5
                dy = (y - cy) / 5.4
                r2 = dx * dx + dy * dy
                if r2 <= 1.0:
                    z = math.sqrt(1.0 - r2)
                    light = max(0.10, dx * -0.55 + dy * -0.45 + z * 0.72)
                    idx = min(len(CLASSIC_RAMP) - 1, int(light * (len(CLASSIC_RAMP) - 1)))
                    ch = CLASSIC_RAMP[idx]
                    if light > 0.86:
                        tok = "subtext0"
                    elif light > 0.68:
                        tok = "blue"
                    elif light > 0.50:
                        tok = "lavender"
                    elif light > 0.34:
                        tok = "surface2"
                    else:
                        tok = "surface1"
                    put(x, y, ch, tok)

        # Front half of tilted rotating ring
        steps_front = 64
        for k in range(steps_front):
            a = math.pi * k / steps_front
            rx = cx + math.cos(a + tau) * 17.0
            ry = cy + math.sin(a + tau) * 4.2 + math.cos(a + tau) * 2.2
            ch = "=" if (a % 0.25) < 0.12 else "~"
            put(rx, ry, ch, "sky")

        frames.append(grid)
    return frames


def extract_live_stats(readme_text: str) -> dict[str, object]:
    """Read live English, Realm, and WakaTime summaries from README.md."""
    mastered_m = re.search(r"Mastered:\s*(\d+)\s+words", readme_text)
    total_m = re.search(r"^\s*Total\s+(\d+)\s+hrs?(?:\s+(\d+)\s+mins?)?", readme_text, re.MULTILINE)

    english_segments: list[tuple[str, str, str]] = []
    if mastered_m:
        english_segments.append((f"{int(mastered_m.group(1)):,} words", "green", "600"))
    if total_m:
        english_segments.append((f"{total_m.group(1)}h total", "sky", "600"))
    english_val = " · ".join(text for text, _, _ in english_segments) if english_segments else "Active study"

    rank_block = re.search(
        r"<!--\s*VOCAB_RANK:START\s*-->(.*?)<!--\s*VOCAB_RANK:END\s*-->",
        readme_text,
        re.DOTALL,
    )
    rank_m = (
        re.search(r"^\s*([^\n`]+?)\s+[⣿⣀]+\s+(\d+(?:\.\d+)?)%", rank_block.group(1), re.MULTILINE)
        if rank_block
        else None
    )
    realm_parts: tuple[str, str | None, str | None] = ("In progress", None, None)
    if rank_m:
        pct = f"{float(rank_m.group(2)):.1f}%"
        rank_label = rank_m.group(1).strip()
        realm_val = f"{rank_label} ({pct})"
        if "→" in rank_label:
            cur_rank, next_rank = (part.strip() for part in rank_label.split("→", 1))
            realm_parts = (cur_rank, next_rank, pct)
        else:
            realm_parts = (rank_label, None, pct)
    else:
        realm_val = "In progress"

    waka_m = re.search(r"!\[Code Time\]\([^)]*Code%20Time-([^?-]+)-", readme_text)
    if waka_m:
        decoded = urllib.parse.unquote(waka_m.group(1))
        hrs_m = re.search(r"([\d,]+)\s+hrs?", decoded)
        codetime_val = f"{hrs_m.group(1)} hrs (WakaTime)" if hrs_m else f"{decoded} (WakaTime)"
    else:
        codetime_val = "WakaTime"

    return {
        "english": english_val,
        "english_segments": english_segments,
        "realm": realm_val,
        "realm_parts": realm_parts,
        "codetime": codetime_val,
    }


def render_styled_value(spans: list[tuple[str, str, str | None]], palette: dict[str, str]) -> str:
    rendered: list[str] = []
    for text, tok, weight in spans:
        w_attr = f' font-weight="{weight}"' if weight else ""
        rendered.append(f'<tspan fill="{palette[tok]}"{w_attr}>{escape(text)}</tspan>')
    return "".join(rendered)


def render_frame_svg(grid: list[list[tuple[str, str]]], frame_idx: int, x0: float, y0: float, line_h: float) -> str:
    lines = [f'    <g class="af f{frame_idx}">']
    for r_idx, row in enumerate(grid):
        last_non_space = -1
        for i, (ch, _) in enumerate(row):
            if ch != " ":
                last_non_space = i
        if last_non_space < 0:
            continue
        y = y0 + r_idx * line_h
        runs: list[tuple[str, str]] = []
        cur_tok = ""
        cur_chars: list[str] = []
        for ch, tok in row[: last_non_space + 1]:
            eff_tok = tok if ch != " " else cur_tok
            if eff_tok != cur_tok and cur_chars:
                runs.append((cur_tok, "".join(cur_chars)))
                cur_chars = []
            cur_tok = eff_tok
            cur_chars.append(ch)
        if cur_chars:
            runs.append((cur_tok, "".join(cur_chars)))

        tspans = []
        for tok, text in runs:
            esc = escape(text)
            cls = TOKEN_TO_CLASS.get(tok)
            tspans.append(f'<tspan class="{cls}">{esc}</tspan>' if cls else esc)
        lines.append(f'      <text x="{x0:.1f}" y="{y:.1f}" xml:space="preserve">{"".join(tspans)}</text>')
    lines.append("    </g>")
    return "\n".join(lines)


def icon_svg(name: str, x: float, y: float, color: str) -> str:
    icons = {
        "linux": f'<g transform="translate({x},{y})" fill="none" stroke="{color}" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="5.5"/><path d="M5.2 5.4l2.2 1.6-2.2 1.6M7.6 8.8h1.8"/></g>',
        "branch": f'<g transform="translate({x},{y})" fill="none" stroke="{color}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="4" cy="3.5" r="1.5"/><circle cx="4" cy="10.5" r="1.5"/><circle cx="10" cy="5" r="1.5"/><path d="M4 5v4M10 6.5c0 2-2 2.5-6 2.5"/></g>',
        "user": f'<g transform="translate({x},{y})" fill="none" stroke="{color}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="4.8" r="2.4"/><path d="M2.5 12c.8-2.3 2.5-3.4 4.5-3.4s3.7 1.1 4.5 3.4"/></g>',
        "os": f'<g transform="translate({x},{y})" fill="none" stroke="{color}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"><path d="M1.8 2.2h6.4c2.2 0 4 1.8 4 4v2c0 2.2-1.8 4-4 4H5.8c-2.2 0-4-1.8-4-4V2.2z"/><path d="M4.2 4.6v3.3c0 1.1.8 1.9 1.9 1.9h3.4"/><path d="M6.3 8.1V6.2a1.05 1.05 0 0 1 2.1 0v1.9m0-1.9a1.05 1.05 0 0 1 2.1 0v1.9"/></g>',
        "editor": f'<g transform="translate({x},{y})" fill="none" stroke="{color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4L2 7l3 3M9 4l3 3-3 3M7.8 3.2L6.2 10.8"/></g>',
        "langs": f'<g transform="translate({x},{y})" fill="none" stroke="{color}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="6" height="6" rx="1"/><path d="M5.5 1.8V4M8.5 1.8V4M5.5 10v2.2M8.5 10v2.2M1.8 5.5H4M1.8 8.5H4M10 5.5h2.2M10 8.5h2.2"/></g>',
        "stack": f'<g transform="translate({x},{y})" fill="none" stroke="{color}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 2L1.8 4.8 7 7.6l5.2-2.8L7 2z"/><path d="M1.8 7.5L7 10.3l5.2-2.8M1.8 10.2L7 13l5.2-2.8"/></g>',
        "focus": f'<g transform="translate({x},{y})" fill="none" stroke="{color}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="5.2"/><polygon points="9.5,4.5 7.9,7.9 4.5,9.5 6.1,6.1" fill="{color}" stroke="none"/></g>',
        "book": f'<g transform="translate({x},{y})" fill="none" stroke="{color}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.2 3.2h3.4c1 0 1.4.6 1.4 1.4v7.2c-.6-.7-1.4-1-2.4-1H2.2V3.2z"/><path d="M11.8 3.2H8.4c-1 0-1.4.6-1.4 1.4v7.2c.6-.7 1.4-1 2.4-1h2.4V3.2z"/></g>',
        "status": f'<g transform="translate({x},{y})" fill="{color}"><path d="M7 1.5l1.3 3.7L12 6.5 8.3 7.8 7 11.5 5.7 7.8 2 6.5l3.7-1.3z"/></g>',
        "clock": f'<g transform="translate({x},{y})" fill="none" stroke="{color}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="5.2"/><path d="M7 4v3.2l2.2 1.4"/></g>',
        "palette": f'<g transform="translate({x},{y})" fill="none" stroke="{color}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9.8 2.2l2 2-5.6 5.6-2.8.8.8-2.8z"/></g>',
    }
    return icons[name]


def ghost_svg(x: float, y: float, color: str, eye_bg: str, idx: int) -> str:
    return (
        f'<g class="ghost g{idx}" transform="translate({x:.1f},{y:.1f})">'
        f'<path d="M0 6.5C0 2.9 2.7 0 6 0s6 2.9 6 6.5V12l-2-1.4L8 12l-2-1.4L4 12l-2-1.4L0 12V6.5z" fill="{color}"/>'
        f'<circle cx="4.1" cy="5.4" r="1.25" fill="{eye_bg}"/><circle cx="7.9" cy="5.4" r="1.25" fill="{eye_bg}"/></g>'
    )


def build_hero_svg(
    readme_text: str,
    theme_name: str = "tokyonight",
    n_frames: int = 48,
    frame_ms: int = 90,
) -> str:
    C = THEMES[theme_name]
    stats = extract_live_stats(readme_text)
    frames = generate_cosmos_frames(n_frames)
    total_dur = (n_frames * frame_ms) / 1000.0
    step_pct = 100.0 / n_frames

    color_css = " ".join(f".{cls}{{fill:{C[tok]}}}" for tok, cls in TOKEN_TO_CLASS.items())
    delay_css = " ".join(
        f".f{i}{{animation-delay:{-((n_frames - i) * frame_ms) / 1000.0:.3f}s}}"
        for i in range(n_frames)
    )
    ascii_svg = "\n".join(render_frame_svg(grid, i, x0=44.0, y0=102.0, line_h=10.8) for i, grid in enumerate(frames))

    english_segments = stats["english_segments"]
    if english_segments:
        eng_spans: list[tuple[str, str, str | None]] = []
        for idx, (seg_text, seg_tok, seg_w) in enumerate(english_segments):
            if idx:
                eng_spans.append((" · ", "overlay1", None))
            eng_spans.append((seg_text, seg_tok, seg_w))
        english_markup = render_styled_value(eng_spans, C)
    else:
        english_markup = escape(str(stats["english"]))

    cur_rank, next_rank, pct = stats["realm_parts"]
    if next_rank and pct:
        realm_markup = render_styled_value(
            [
                (cur_rank, "teal", "600"),
                (" → ", "overlay1", None),
                (next_rank, "yellow", "700"),
                (" ", "text", None),
                (f"({pct})", "mauve", "600"),
            ],
            C,
        )
    elif pct:
        realm_markup = render_styled_value([(cur_rank, "yellow", "700"), (" ", "text", None), (f"({pct})", "mauve", "600")], C)
    else:
        realm_markup = escape(str(stats["realm"]))

    info_rows: list[tuple[str, str, str, str, bool]] = [
        ("user",   "Handle",   C["lavender"], escape("Suzune"), False),
        ("os",     "OS",       C["blue"],     escape("Linux Mint"), False),
        ("editor", "Editors",  C["peach"],    escape("LazyVim · IntelliJ IDEA · VS Code"), False),
        ("langs",  "Langs",    C["teal"],     escape("Java · TS · JS"), False),
        ("stack",  "Harness",  C["mauve"],    escape("T3 Code · OpenChamber · Antigravity · Codex"), False),
        ("focus",  "Focus",    C["sky"],      escape("CS Fundamentals · System Design · English"), False),
        ("book",   "English",  C["green"],    english_markup, True),
        ("status", "Realm",    C["yellow"],   realm_markup, True),
        ("clock",  "CodeTime", C["red"],      escape(str(stats["codetime"])), False),
    ]

    info_x, info_y0, row_gap = 382, 132, 21.5
    info_parts = []
    for idx, (icon_key, label, lcol, val_markup, _is_rich) in enumerate(info_rows):
        ry = info_y0 + idx * row_gap
        info_parts.append(f"    {icon_svg(icon_key, info_x, ry - 11, lcol)}")
        info_parts.append(f'    <text x="{info_x + 20}" y="{ry:.1f}" class="ff-l" fill="{lcol}">{escape(label)}</text>')
        info_parts.append(f'    <text x="{info_x + 100}" y="{ry:.1f}" class="ff-v" fill="{C["text"]}">{val_markup}</text>')

    pal_y = info_y0 + len(info_rows) * row_gap + 14
    pac_cx, pac_cy = info_x + 106, pal_y - 4
    ghost_colors = [C["red"], C["green"], C["sapphire"], C["mauve"], C["text"]]
    ghosts_svg = "\n".join(
        f"    {ghost_svg(info_x + 160 + i * 20, pal_y - 10, col, C['base'], i)}" for i, col in enumerate(ghost_colors)
    )
    dots_svg = "\n".join(
        f'    <circle class="dot d{i}" cx="{info_x + 124 + i * 8}" cy="{pal_y - 4}" r="1.7" fill="{C["sapphire"]}"/>'
        for i in range(4)
    )

    width, height = 860, 420
    cmd_name = "fastfetch --ascii cosmos3d"
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" role="img" aria-label="midori-suzune — fastfetch 3D ASCII cosmos">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="{C["base"]}"/>
      <stop offset="55%" stop-color="{C["base_mid"]}"/>
      <stop offset="100%" stop-color="{C["mantle"]}"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="{C["blue"]}" stop-opacity="0.14"/>
      <stop offset="65%" stop-color="{C["mauve"]}" stop-opacity="0.04"/>
      <stop offset="100%" stop-color="{C["base"]}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="tline" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="{C["red"]}"/>
      <stop offset="35%" stop-color="{C["mauve"]}"/>
      <stop offset="70%" stop-color="{C["blue"]}"/>
      <stop offset="100%" stop-color="{C["blue"]}" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="wc"><rect x="1" y="1" width="{width - 2}" height="{height - 2}" rx="12"/></clipPath>
  </defs>
  <style>
    .asc text{{font-family:'JetBrains Mono','Fira Code','Cascadia Code','SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:10.0px;font-weight:700}}
    .wt{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:12px;font-weight:600;fill:{C["subtext1"]}}}
    .pr{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:12.5px;font-weight:500}}
    .ff-h{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:14px;font-weight:700}}
    .ff-l{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:12.5px;font-weight:700}}
    .ff-v{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:12.5px;font-weight:400}}
    {color_css}
    .af{{opacity:0;animation:play {total_dur:.3f}s step-end infinite}}
    {delay_css}
    @keyframes play{{0%{{opacity:1}}{step_pct:.4f}%{{opacity:0}}100%{{opacity:0}}}}
    .cur{{animation:blink 1.05s steps(1,end) infinite}}
    @keyframes blink{{0%,50%{{opacity:1}}50.01%,100%{{opacity:0}}}}
    .pt{{transform-origin:{pac_cx}px {pac_cy:.1f}px;animation:ct .38s ease-in-out infinite alternate}}
    .pb{{transform-origin:{pac_cx}px {pac_cy:.1f}px;animation:cb .38s ease-in-out infinite alternate}}
    @keyframes ct{{0%{{transform:rotate(-34deg)}}100%{{transform:rotate(-6deg)}}}}
    @keyframes cb{{0%{{transform:rotate(34deg)}}100%{{transform:rotate(6deg)}}}}
    .ghost{{animation:gb 1.8s ease-in-out infinite}}
    .g0{{animation-delay:0s}}.g1{{animation-delay:.18s}}.g2{{animation-delay:.36s}}.g3{{animation-delay:.54s}}.g4{{animation-delay:.72s}}
    @keyframes gb{{0%,100%{{opacity:.96}}50%{{opacity:.68}}}}
    .dot{{animation:dp 1.2s ease-in-out infinite}}
    .d0{{animation-delay:0s}}.d1{{animation-delay:.2s}}.d2{{animation-delay:.4s}}.d3{{animation-delay:.6s}}
    @keyframes dp{{0%,100%{{opacity:.3}}50%{{opacity:1}}}}
    @media (prefers-reduced-motion:reduce){{.af,.cur,.pt,.pb,.ghost,.dot{{animation:none}}.f0{{opacity:1}}.pt{{transform:rotate(-30deg)}}.pb{{transform:rotate(30deg)}}}}
  </style>
  <g clip-path="url(#wc)">
    <rect width="{width}" height="{height}" fill="url(#bg)"/>
    <rect width="{width}" height="38" fill="{C["mantle"]}"/>
    <line x1="0" y1="38" x2="{width}" y2="38" stroke="{C["surface0"]}" stroke-width="1"/>
    <g stroke="{C["subtext0"]}" stroke-width="1.4" stroke-linecap="round">
      <line x1="20" y1="19" x2="28" y2="19"/><line x1="24" y1="15" x2="24" y2="23"/>
      <line x1="36" y1="13" x2="36" y2="25" stroke="{C["surface1"]}" stroke-width="1"/>
      <path d="M43 17.5l3 3 3-3" fill="none"/>
    </g>
    <text x="{width / 2:.1f}" y="23" text-anchor="middle" class="wt">~/midori-suzune — zsh ({C["label"]})</text>
    <g>
      <circle cx="{width - 74}" cy="19" r="9" fill="{C["surface0"]}" opacity="0.65"/>
      <line x1="{width - 78}" y1="19" x2="{width - 70}" y2="19" stroke="{C["subtext1"]}" stroke-width="1.3" stroke-linecap="round"/>
      <circle cx="{width - 48}" cy="19" r="9" fill="{C["surface0"]}" opacity="0.65"/>
      <rect x="{width - 51.5}" y="15.5" width="7" height="7" rx="1.2" fill="none" stroke="{C["subtext1"]}" stroke-width="1.2"/>
      <circle cx="{width - 22}" cy="19" r="9" fill="{C["surface0"]}" opacity="0.65"/>
      <path d="M{width - 25} 16l6 6M{width - 19} 16l-6 6" stroke="{C["subtext1"]}" stroke-width="1.3" stroke-linecap="round"/>
    </g>
    <ellipse cx="186" cy="226" rx="152" ry="130" fill="url(#glow)"/>
    {icon_svg("linux", 22, 52, C["blue"])}
    <text x="42" y="63" class="pr"><tspan fill="{C["blue"]}" font-weight="600">suzune@linux</tspan><tspan fill="{C["pink"]}"> ~/midori-suzune</tspan></text>
    {icon_svg("branch", 258, 52, C["mauve"])}
    <text x="276" y="63" class="pr"><tspan fill="{C["subtext0"]}">master </tspan><tspan fill="{C["mauve"]}" font-weight="700">&gt; </tspan><tspan fill="{C["green"]}" font-weight="600">{escape(cmd_name)}</tspan></text>
    <g class="asc">
{ascii_svg}
    </g>
    <line x1="356" y1="88" x2="356" y2="356" stroke="{C["surface0"]}" stroke-width="1" stroke-dasharray="3 4"/>
    <text x="{info_x}" y="100" class="ff-h"><tspan fill="{C["red"]}">suzune</tspan><tspan fill="{C["overlay1"]}">@</tspan><tspan fill="{C["mauve"]}">midori-suzune</tspan></text>
    <rect x="{info_x}" y="108" width="230" height="1.5" rx="1" fill="url(#tline)"/>
{chr(10).join(info_parts)}
    {icon_svg("palette", info_x, pal_y - 11, C["subtext1"])}
    <text x="{info_x + 20}" y="{pal_y:.1f}" class="ff-l" fill="{C["subtext1"]}">Color</text>
    <g>
      <path class="pt" d="M{pac_cx},{pac_cy:.1f} L{pac_cx + 6.5},{pac_cy:.1f} A6.5,6.5 0 1,0 {pac_cx - 6.5},{pac_cy:.1f} Z" fill="{C["yellow"]}"/>
      <path class="pb" d="M{pac_cx},{pac_cy:.1f} L{pac_cx - 6.5},{pac_cy:.1f} A6.5,6.5 0 1,0 {pac_cx + 6.5},{pac_cy:.1f} Z" fill="{C["yellow"]}"/>
      <circle cx="{pac_cx + 0.5}" cy="{pac_cy - 3.6:.1f}" r="0.95" fill="{C["base"]}"/>
    </g>
{dots_svg}
{ghosts_svg}
    {icon_svg("linux", 22, 379, C["blue"])}
    <text x="42" y="390" class="pr"><tspan fill="{C["blue"]}" font-weight="600">suzune@linux</tspan><tspan fill="{C["pink"]}"> ~/midori-suzune</tspan></text>
    {icon_svg("branch", 258, 379, C["mauve"])}
    <text x="276" y="390" class="pr"><tspan fill="{C["subtext0"]}">master </tspan><tspan fill="{C["mauve"]}" font-weight="700">&gt; </tspan></text>
    <rect class="cur" x="342" y="378" width="8.5" height="15" rx="1.5" fill="{C["mauve"]}"/>
  </g>
  <rect x="0.75" y="0.75" width="{width - 1.5}" height="{height - 1.5}" rx="12" fill="none" stroke="{C["surface0"]}" stroke-width="1.5"/>
</svg>
"""


def update_hero(theme_name: str = "tokyonight") -> Path:
    readme_text = README_PATH.read_text(encoding="utf-8") if README_PATH.exists() else ""
    svg = build_hero_svg(readme_text, theme_name=theme_name)
    OUT_SVG.parent.mkdir(parents=True, exist_ok=True)
    if not OUT_SVG.exists() or OUT_SVG.read_text(encoding="utf-8") != svg:
        OUT_SVG.write_text(svg, encoding="utf-8")
    return OUT_SVG


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--theme", default="tokyonight", choices=list(THEMES.keys()))
    args = parser.parse_args()
    out = update_hero(args.theme)
    print(f"Generated {out.name} ({out.stat().st_size / 1024:.1f} KB, theme={args.theme})")


if __name__ == "__main__":
    main()
