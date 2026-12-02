#!/usr/bin/env python3
"""Generate a compact multi-theme terminal Tech Stack SVG with crisp 15px official logo icons."""

from __future__ import annotations

import argparse
import json
import sys
from html import escape
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from terminal_themes import THEMES

REPO_ROOT = Path(__file__).resolve().parent.parent
ICONS_JSON = REPO_ROOT / "scripts" / "icon_paths.json"
OUT_SVG = REPO_ROOT / "assets" / "tech-stack.svg"

SECTIONS = [
    (
        "languages/",
        "teal",
        [
            ("java", "Java",       "red"),
            ("ts",   "TypeScript", "sapphire"),
            ("js",   "JavaScript", "yellow"),
            ("html", "HTML",       "peach"),
            ("css",  "CSS",        "blue"),
        ],
    ),
    (
        "frameworks & db/",
        "mauve",
        [
            ("springboot", "SpringBoot", "green"),
            ("react",      "React",      "sky"),
            ("mysql",      "MySQL",      "sky"),
        ],
    ),
    (
        "devops & infra/",
        "peach",
        [
            ("docker",     "Docker",     "sapphire"),
            ("nginx",      "Nginx",      "green"),
            ("linux",      "Linux",      "yellow"),
            ("jenkins",    "Jenkins",    "red"),
            ("grafana",    "Grafana",    "peach"),
            ("prometheus", "Prometheus", "red"),
        ],
    ),
    (
        "editors & tools/",
        "green",
        [
            ("lazyvim",  "LazyVim",       "blue"),
            ("intellij", "IntelliJ IDEA", "pink"),
            ("vscode",   "VS Code",       "blue"),
            ("postman",  "Postman",       "peach"),
            ("swagger",  "Swagger",       "green"),
            ("dbeaver",  "DBeaver",       "subtext1"),
            ("github",   "GitHub",        "text"),
        ],
    ),
    (
        "agents & harnesses/",
        "pink",
        [
            ("opencode",    "OpenCode",    "text"),
            ("t3code",      "T3 Code",     "mauve"),
            ("openchamber", "OpenChamber", "sky"),
            ("antigravity", "Antigravity", "blue"),
            ("codex",       "Codex",       "teal"),
        ],
    ),
]


def render_icon(icons: dict, key: str, x: float, y: float, size: float, color: str) -> str:
    if f"{key}_custom" in icons:
        custom = icons[f"{key}_custom"]
        parts: list[str] = []
        if "strokes" in custom:
            stroke_paths = "".join(f'<path d="{d}"/>' for d in custom["strokes"])
            parts.append(
                f'<g fill="none" stroke="{color}" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round">{stroke_paths}</g>'
            )
        if "fills" in custom:
            for item in custom["fills"]:
                parts.append(
                    f'<path d="{item["d"]}" fill="{color}" fill-opacity="{item["opacity"]}" fill-rule="evenodd"/>'
                )
        if "paths" in custom:
            parts.extend(f'<path d="{d}" fill="{color}" fill-rule="evenodd"/>' for d in custom["paths"])
        return f'    <svg x="{x:.1f}" y="{y:.1f}" width="{size:.1f}" height="{size:.1f}" viewBox="{custom["vb"]}">{"".join(parts)}</svg>'
    if key in ("vscode", "java") and f"{key}_devicon" in icons:
        dev = icons[f"{key}_devicon"]
        paths = "".join(f'<path d="{d}" fill="{color}"/>' for d in dev["paths"])
        return f'    <svg x="{x:.1f}" y="{y:.1f}" width="{size:.1f}" height="{size:.1f}" viewBox="{dev["vb"]}">{paths}</svg>'
    return f'    <svg x="{x:.1f}" y="{y:.1f}" width="{size:.1f}" height="{size:.1f}" viewBox="0 0 24 24"><path d="{icons[key]}" fill="{color}" fill-rule="evenodd"/></svg>'


def render_svg(theme_name: str = "tokyonight") -> str:
    C = THEMES[theme_name]
    icons = json.loads(ICONS_JSON.read_text(encoding="utf-8"))

    width = 860
    pad_x = 24.0
    pill_h = 32.0
    icon_sz = 15.0
    pill_gap = 8.0
    char_w = 7.2

    body_parts: list[str] = []
    cur_y = 76.0

    for sec_name, sec_tok, items in SECTIONS:
        body_parts.append(
            f'    <text x="{pad_x:.1f}" y="{cur_y:.1f}" class="sec">'
            f'<tspan fill="{C["mauve"]}">❯ </tspan>'
            f'<tspan fill="{C[sec_tok]}" font-weight="700">./{escape(sec_name)}</tspan>'
            f"</text>"
        )
        cur_y += 12.0

        cx = pad_x
        for key, label, col_tok in items:
            pw = round(10.0 + icon_sz + 7.0 + len(label) * char_w + 11.0, 1)
            body_parts.append(
                f'    <rect x="{cx:.1f}" y="{cur_y:.1f}" width="{pw:.1f}" height="{pill_h:.1f}" rx="7" '
                f'fill="{C["mantle"]}" stroke="{C["surface0"]}" stroke-width="1"/>'
            )
            body_parts.append(render_icon(icons, key, cx + 10.0, cur_y + (pill_h - icon_sz) / 2.0, icon_sz, C[col_tok]))
            body_parts.append(
                f'    <text x="{cx + 10.0 + icon_sz + 7.0:.1f}" y="{cur_y + 20.5:.1f}" class="lbl" fill="{C["text"]}">{escape(label)}</text>'
            )
            cx += pw + pill_gap

        cur_y += pill_h + 26.0

    height = int(cur_y + 4)

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" role="img" aria-label="midori-suzune — tech stack and tools">
  <defs>
    <linearGradient id="sbg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="{C["base"]}"/>
      <stop offset="100%" stop-color="{C["base_mid"]}"/>
    </linearGradient>
    <clipPath id="swc"><rect x="1" y="1" width="{width - 2}" height="{height - 2}" rx="12"/></clipPath>
  </defs>
  <style>
    .wt{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:12px;font-weight:600;fill:{C["subtext1"]}}}
    .pr{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:12px;font-weight:500}}
    .sec{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:12px}}
    .lbl{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:12px;font-weight:600}}
    .cur{{animation:blink 1.1s steps(1,end) infinite}}
    @keyframes blink{{0%,50%{{opacity:1}}50.01%,100%{{opacity:0}}}}
    @media (prefers-reduced-motion:reduce){{.cur{{animation:none}}}}
  </style>
  <g clip-path="url(#swc)">
    <rect width="{width}" height="{height}" fill="url(#sbg)"/>
    <rect width="{width}" height="34" fill="{C["mantle"]}"/>
    <line x1="0" y1="34" x2="{width}" y2="34" stroke="{C["surface0"]}" stroke-width="1"/>
    <g stroke="{C["subtext0"]}" stroke-width="1.35" stroke-linecap="round">
      <line x1="19" y1="17" x2="27" y2="17"/><line x1="23" y1="13" x2="23" y2="21"/>
      <line x1="35" y1="11" x2="35" y2="23" stroke="{C["surface1"]}" stroke-width="1"/>
      <path d="M42 15.5l3 3 3-3" fill="none"/>
    </g>
    <text x="{width / 2:.1f}" y="21" text-anchor="middle" class="wt">~/tech-stack — eza --icons</text>
    <g>
      <circle cx="{width - 74}" cy="17" r="8.5" fill="{C["surface0"]}" opacity="0.65"/>
      <line x1="{width - 78}" y1="17" x2="{width - 70}" y2="17" stroke="{C["subtext1"]}" stroke-width="1.2" stroke-linecap="round"/>
      <circle cx="{width - 48}" cy="17" r="8.5" fill="{C["surface0"]}" opacity="0.65"/>
      <rect x="{width - 51.2}" y="13.8" width="6.4" height="6.4" rx="1.1" fill="none" stroke="{C["subtext1"]}" stroke-width="1.15"/>
      <circle cx="{width - 22}" cy="17" r="8.5" fill="{C["surface0"]}" opacity="0.65"/>
      <path d="M{width - 25} 14l6 6M{width - 19} 14l-6 6" stroke="{C["subtext1"]}" stroke-width="1.2" stroke-linecap="round"/>
    </g>
    <text x="{pad_x:.1f}" y="53" class="pr">
      <tspan fill="{C["blue"]}" font-weight="600">suzune@linux</tspan>
      <tspan fill="{C["pink"]}"> ~/tech-stack</tspan>
      <tspan fill="{C["mauve"]}" font-weight="700"> &gt; </tspan>
      <tspan fill="{C["green"]}" font-weight="600">eza --icons --group-directories-first</tspan>
    </text>
    <rect class="cur" x="496" y="42" width="7.5" height="13" rx="1.2" fill="{C["mauve"]}"/>
{chr(10).join(body_parts)}
  </g>
  <rect x="0.75" y="0.75" width="{width - 1.5}" height="{height - 1.5}" rx="12" fill="none" stroke="{C["surface0"]}" stroke-width="1.5"/>
</svg>
"""


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--theme", default="tokyonight", choices=list(THEMES.keys()))
    args = parser.parse_args()
    OUT_SVG.parent.mkdir(parents=True, exist_ok=True)
    OUT_SVG.write_text(render_svg(args.theme), encoding="utf-8")
    print(f"Generated {OUT_SVG.name} ({OUT_SVG.stat().st_size / 1024:.1f} KB, theme={args.theme})")


if __name__ == "__main__":
    main()
