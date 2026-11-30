# Malware Notes

A personal static site for malware analysis reports. Write each report as a
Markdown file in `reports/`, and `index.html` lists them all and renders them
in the browser. There's no build step, no Node and no database.

```
index.html          the whole site (report list + report viewer)
assets/app.js       lists reports/*.md, search, rendering    ← set CONFIG here
assets/md.js        safe Markdown renderer (no external libraries)
assets/style.css    dark theme
reports/*.md        your reports, one file each
netlify.toml        Netlify settings (no build) + security headers
```

## One-time setup

1. Create a **public** GitHub repo (for example `malware-notes`) and push these files to it.
2. Open `assets/app.js` and fill in `CONFIG` at the top:
   ```js
   var CONFIG = {
     owner: 'your-github-username',
     repo: 'malware-notes',
     branch: 'main',
     dir: 'reports'
   };
   ```
   The site uses the GitHub API to see which `.md` files are in `reports/`,
   because static hosting can't list a folder by itself.
3. Connect the repo to Netlify:
   - Netlify → **Add new site** → **Import an existing project** → GitHub → pick the repo.
   - Leave **Build command** empty and set **Publish directory** to `.`. `netlify.toml` already sets these.
   - Deploy. Netlify redeploys automatically on every push.

## Adding a report

1. On GitHub, open the repo → `reports/` → **Add file** → **Create new file**.
   The **+ New report** button on the site opens this page for you.
2. Name it, for example `wannacry.md`, and paste your Markdown report.
3. Commit. The report appears on the homepage within a minute or so. The page URL is `/?r=wannacry`.

### Optional front matter

You can paste a report as-is. The title comes from the first `# Heading`
(or the file name) and the summary from the first paragraph. To set the
date, tags and summary yourself, put this at the very top of the file:

```markdown
---
title: WannaCry Ransomware
date: 2026-11-30
tags: ransomware, worm, smb
summary: One-line summary shown on the homepage card.
---
```

Reports are sorted newest first by `date`. Undated reports go last. Search
matches title, tags, summary and file name, and clicking a tag filters by it.

## Supported Markdown

Headings, bold/italic/strikethrough, bullet, numbered, nested and task lists,
tables, inline code, fenced code blocks (with a language label and a Copy
button), blockquotes, GitHub callouts (`> [!NOTE]`, `> [!WARNING]`, …) and
horizontal rules. A table of contents is built from the headings.

## Safety

Reports often contain live malware code, URLs, IPs and wallet addresses, so
everything is displayed as text:

- All raw HTML in a report is escaped. `<script>`, `<iframe>`, event handlers
  and the like show up as plain text and never run.
- Code blocks are escaped and only displayed.
- Nothing in a report is clickable. URLs, defanged URLs (`hxxp://`, `[.]`),
  IPv4 addresses and `[text](url)` links are shown as orange inline code.
  Click once to select the whole IOC for copying. Images are never loaded.
- A Content-Security-Policy (in `index.html` and `netlify.toml`) blocks inline
  scripts, remote scripts and remote images as a second line of defense.
- `reports/*.md` are served as `text/plain`, so opening one directly is safe too.

## Preview on your own computer (optional, you can skip this)

You never need this for the live site. It's only for viewing the site on
your own computer before pushing. Double-clicking `index.html` won't work,
because browsers don't let a page read other files from your disk. Any
small local server gets around that, for example:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Notes and limits

- The repo must be **public** for the GitHub API listing to work. If it is
  private, the homepage can't see the file list.
- The GitHub API allows 60 unauthenticated requests per hour per IP. The site
  makes one request per homepage visit and falls back to the last known list
  if it is rate-limited.
- Hosting on GitHub Pages instead of Netlify also works, and the owner and
  repo are then detected automatically.
