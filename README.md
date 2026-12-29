[![Herdr XForce — System and agent status in Herdr.](showcase/banner.svg)](https://justn-hyeok.github.io/herdr-xforce/)

# Herdr XForce

**Keep agent activity and Mac health above your terminal.** · [Interactive tour](https://justn-hyeok.github.io/herdr-xforce/)

**Under active development.** A macOS layout for [Herdr](https://herdr.dev) with a configurable widget strip, agent inbox, terminal tabs, file panel and the Neo-XForce palette. Widget labels are in Korean.

![Illustration of the XForce workspace](layouts/herdr-xforce.svg)

## Install

Use a recent Herdr desktop build with the built-in Usage Limits mod, Python 3.9+ and Git. Open Herdr once before installing.

```sh
git clone https://github.com/justn-hyeok/herdr-xforce.git
cd herdr-xforce && python3 install.py
```

Select **Settings → Layout → XForce** in Herdr. If you previously selected a theme override, choose **xforce-neon** to use the included palette.

The installer downloads the twelve T3 runtime mods at a pinned Git commit and installs them with the `xf3-` prefix. It adds XForce shortcut groups to `keys.json` and refuses collisions. Set `HERDR_APP_HOME` to try it in a separate profile. The installer does not switch your active layout.

## Make it yours

Click **⚙** at the right of the strip. Choose **표시** (shown) or **숨김** (hidden), use ↑ and ↓ to move cards, or drag a card into place. **기본값 복원** resets visibility and order. If you hide everything, the gear stays available. Preferences persist in the local Herdr profile. Narrow windows show a compact summary.

| Widget | Source |
| --- | --- |
| Agents and workspaces | Herdr agent states, spaces, tabs and pane counts |
| Mac load, storage, battery and network | Local macOS system tools. Network shows the default interface. |
| agy | Optional `agy usage --json` with an existing sign-in |
| Claude Code and Codex | Herdr Usage Limits reports for five-hour and weekly windows |
| Cursor | Optional [CodexBar CLI](https://github.com/steipete/CodexBar) with a configured Cursor provider |

The four usage cards start hidden. Enabling Cursor runs `codexbar usage --provider cursor --format json`. CodexBar may request access to your existing sign-in. Missing reports show an unavailable state. A zero is a real reading. The built-in Usage Limits status bar runs independently of card visibility.

## Remove

Switch to another layout first. From this checkout run:

```sh
python3 install.py --uninstall
```

Edited files and modified shortcut groups are kept. Review those before reinstalling. Herdr retains local display preferences and may leave generated editor files in the mod folders. These are safe to keep for reinstallation.

## Development

Run `python3 tests/smoke.py` with Git, Node.js 18+ and Python. The test installs into a temporary profile, checks layout references, runs Herdr mod checks when available, and exercises removal. Network access is required for upstream T3.

Based on [Herdr T3](https://github.com/JinJieBeWater/herdr-t3) under Apache-2.0. The [Neo-XForce theme](https://github.com/justn-hyeok/herdr-neo-xforce) has its own MIT license. See [NOTICE](NOTICE).
