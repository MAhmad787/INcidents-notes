# CLAUDE.md — Malware Notes (handoff)

## Project Overview

- **What:** "Malware Notes", the owner's personal static website for storing and revising their own malware analysis reports.
- **Hosting:** Netlify free tier, deployed from the GitHub repo `MAhmad787/INcidents-notes` (local branch: `master`). Netlify redeploys on every push.
- **Stack:** plain HTML + CSS + vanilla JS. No framework, no database, no backend.
- **No build step.** There's no `build.js`, no Node and no generated JSON. Netlify publishes the repo as-is.
- **Reports are Markdown files** (`reports/*.md`), rendered in the browser by a small parser written for this project (`assets/md.js`).
- **Design history:** the original plan had a converter page (`new.html`), per-report HTML files, `build.js` and `reports.json`. The owner replaced it with "one index.html that lists the .md files and opens them". Don't reintroduce a build step or converter unless asked.

## File Structure

```
.
├── index.html          Single page: report list (home) and report viewer, both rendered by app.js
├── assets/
│   ├── app.js          Lists reports, parses metadata, search/tags, renders a report, TOC, copy buttons. CONFIG at top.
│   ├── md.js           Escape-first Markdown → HTML renderer (exposes window.MalwareMD; also works with require() in Node)
│   └── style.css       The only stylesheet: dark theme, responsive
├── reports/
│   └── wannacry.md     Sample report showing every supported feature (IOCs written from memory, unverified)
├── netlify.toml        publish = "."; security headers; serves /reports/* as text/plain
├── README.md           Owner-facing setup and usage guide
└── CLAUDE.md           This file
```

## How It Works

### Adding a new report (owner's workflow)
1. On GitHub: `reports/` → **Add file → Create new file** (the site's **+ New report** button links there when CONFIG is set).
2. Name it, e.g. `wannacry.md`, paste the Markdown report and commit.
3. Netlify redeploys automatically. The report shows up on the homepage at `/?r=wannacry`.
- No converter, no copy-paste of HTML, nothing to run locally.

### How the homepage gets its list (`app.js` → `listReports`)
1. **GitHub API:** `GET https://api.github.com/repos/{owner}/{repo}/contents/{dir}?ref={branch}`, keeping files ending in `.md`. Needs `CONFIG.owner`/`CONFIG.repo` set and a **public** repo. Unauthenticated limit is 60 req/hour/IP.
2. **Fallback:** parses the HTML directory listing at `reports/`. This works only on local dev servers such as `python3 -m http.server`, not on Netlify.
3. **Fallback:** the last good list cached in `localStorage` (`mn-listing-v1`), shown with a "last known list" notice.
4. On GitHub Pages (`*.github.io`), owner/repo are auto-detected.
- Each listed `.md` is fetched from the same site (`reports/<name>`). If that fails, the fallback is `raw.githubusercontent.com` (for a file pushed before the deploy finished).

### Routing
- `index.html` shows the home list. `index.html?r=<name>` shows `reports/<name>.md`.
- A query string is used instead of a hash, so in-page heading anchors (`#section`) work natively.
- Report names are validated by `isSafeName`: must end in `.md`, contain no `/` or `\`, and not start with `.`.

### Report metadata (`parseReport` in app.js)
- **Optional YAML-like front matter** at the top of the file:
  ```
  ---
  title: WannaCry Ransomware
  date: 2026-11-30
  tags: ransomware, worm, smb
  summary: One line for the card.
  ---
  ```
  This is simple `key: value` parsing; `tags` also accepts `[a, b]`.
- **Fallbacks when a field is missing:**
  - title: first `# H1`, else the file name made readable (`polin-rider.md` → "Polin Rider")
  - date: a `Date: YYYY-MM-DD` / `Analysis date:` line near the top, else "undated"
  - summary: first plain paragraph, truncated to about 240 characters
  - tags: none
- A leading `# H1` that becomes the title is removed from the body, so it isn't shown twice.
- **Sorting:** by date, newest first; undated reports last; then by title.
- **Search:** AND-match of whitespace-separated terms over title, tags, summary and file name. Clicking a tag fills the search box.

### Report page
- Header (back link, title, date, file name, "Edit on GitHub" link when CONFIG is set, tags).
- Sticky table of contents built from h1–h4. It needs at least 2 headings, and collapses above the content at ≤960px.
- Body = `MalwareMD.render(body).html`. A Copy button is added to each code block.

### Supported Markdown (md.js)
- Headings: ATX and setext; ids are slugified and de-duplicated.
- Inline: `**bold**`, `*italic*`, `_em_` (snake_case is safe), `~~strike~~`, inline code, hard breaks, backslash escapes.
- Lists: bullet, numbered (honors the start number), nested (lenient 2-space indent), task lists `- [ ]`/`- [x]`, lazy continuation lines.
- GFM tables with alignment, wrapped in `.table-wrap` for horizontal scroll.
- Code: fenced blocks (``` / ~~~ with a language label) and indented blocks.
- Blockquotes, GitHub callouts (`> [!NOTE|TIP|IMPORTANT|WARNING|CAUTION]`) and horizontal rules.
- **Not supported:** reference-style links, footnotes, HTML blocks (shown as text on purpose).

## Rules & Conventions

### Security (non-negotiable)
- **All input is escaped.** md.js HTML-escapes everything and only emits tags it builds itself. It never emits `<a>`, `<img>`, `<script>`, `<iframe>` or attributes copied from the input. Raw HTML in a report is shown as text.
- **Code is never executed.** Code blocks are escaped and displayed in `<pre><code>`.
- **Nothing in a report is clickable.** URLs (incl. defanged `hxxp`, `[:]`, `[.]`), `www.` hosts, IPv4 (incl. `[.]` and `:port`), autolinks and `[text](url)` links render as `<code class="ioc">` (orange, click selects the whole value). Images are never loaded: they show as `[image: alt]` plus the URL as code.
- **Defense in depth:**
  - `sanitizeTree()` in app.js strips any a/img/script/iframe/etc. and every attribute except id/class/start/aria-label after rendering.
  - CSP in `index.html` (meta) and `netlify.toml`: `script-src 'self'`, `style-src 'self'`, no remote images. The only `connect-src` hosts are api.github.com and raw.githubusercontent.com.
  - `/reports/*` is served as `text/plain`.
- **CSP consequences:** no inline `<script>`, no inline `style=""` attributes (table alignment uses `.al-left/.al-center/.al-right` classes), no CDN scripts or fonts.
- **Rendering UI text:** in app.js, use `el()`/`textContent`. The only `innerHTML` uses are md.js output and the TOC text extraction from md.js output.
- **Real links:** the only real links on the site are the owner's own GitHub new/edit links (`rel="noopener noreferrer"`) and internal links.

### Report files
- `reports/<lowercase-kebab-case>.md`, e.g. `wannacry.md`, `polin-rider.md`. The file name becomes the URL (`?r=polin-rider`).
- Only `.md` files are listed. Other files in `reports/` are ignored.

### Styling
- **One shared stylesheet:** `assets/style.css`.
- **Theme:** dark, with CSS variables in `:root`:
  - `--bg #0e1116`, `--surface`, `--border`, `--text`
  - `--accent #f2b45a` (amber), `--link`, `--ioc #ffae7a`, `--mono` / `--font` system stacks
- **Typography and layout:** 17px body, line-height 1.7, report column max 820px, TOC sidebar 240px.
- **Code blocks:** monospace with horizontal scroll (`white-space: pre`). Long inline tokens (hashes, wallets) wrap with `overflow-wrap: anywhere`.
- **Breakpoints:** 960px (TOC stacks) and 600px (mobile).
- **IDs:** app-owned element ids are prefixed `mn-` to avoid clashing with heading ids.

### Dependencies
- No external CDNs, fonts or libraries. Everything lives locally in `/assets`. The Markdown parser is custom (md.js), not marked.js.
- JS style: ES5-ish (`var`, `function`, IIFE, `'use strict'`), 2-space indent, single quotes.

### Working rules for Claude
- **Local changes only.** Never `git push`, create PRs or repos, deploy, or publish anything externally. The owner pushes and deploys themselves.
- Keep it simple: the owner wants one `index.html` that lists and opens `.md` files, with nothing to run.

## Current Status

### Built and tested
Tested with a local server and headless Chrome, desktop and 390px mobile:
- Home list with cards (date, file name, title, summary, tags), search, tag filter and report count.
- Report viewer with TOC, code copy buttons and an "Edit on GitHub" link.
- Escape-first Markdown renderer: XSS payloads (`<script>`, `onerror`, `<iframe>`, `javascript:` links) all render as text.
- netlify.toml with no build and security headers. README with setup and workflow.
- Everything is committed locally (`first commit`) on branch `master`, with remote `origin` = `https://github.com/MAhmad787/INcidents-notes.git`.

### Configuration
- `assets/app.js` CONFIG: `owner: 'MAhmad787'`, `repo: 'INcidents-notes'`, `branch: 'master'`, `dir: 'reports'`.
- If the GitHub default branch is ever renamed (e.g. to `main`), update `CONFIG.branch`.

### Open items
- The GitHub repo must be **public** for the API listing to work.
- The WannaCry sample IOCs were written from memory and should be verified, or the sample replaced with the owner's own report.

### Local preview (optional)
- `python3 -m http.server 8000` → http://localhost:8000.
- Opening via `file://` doesn't work because fetch is blocked.
- With CONFIG set, the list comes from GitHub (pushed files), not local files.
