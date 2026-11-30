/*
 * app.js — Malware Notes.
 * Lists every .md file in /reports and renders the selected one.
 * No build step: the file list comes from the GitHub API (or, when running
 * locally, from the dev server's directory listing).
 */
(function () {
  'use strict';

  /* ================================================================== */
  /* CONFIG: point this at your GitHub repo (the repo must be public).   */
  /* ================================================================== */
  var CONFIG = {
    owner: '',        // your GitHub username, e.g. 'johndoe'
    repo: '',         // repository name, e.g. 'malware-notes'
    branch: 'main',
    dir: 'reports'
  };

  var CACHE_KEY = 'mn-listing-v1';
  var main = document.getElementById('mn-main');
  var nav = document.getElementById('mn-nav');

  /* ---------------- helpers ---------------- */

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'text') node.textContent = attrs[k];
        else if (k === 'class') node.className = attrs[k];
        else node.setAttribute(k, attrs[k]);
      });
    }
    (children || []).forEach(function (c) {
      if (c) node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function repoInfo() {
    if (CONFIG.owner && CONFIG.repo) return CONFIG;
    // Auto-detect when hosted on GitHub Pages (owner.github.io/repo).
    var host = location.hostname;
    if (/\.github\.io$/i.test(host)) {
      var seg = location.pathname.split('/')[1];
      return {
        owner: host.split('.')[0],
        repo: seg && !/\.html?$/i.test(seg) ? seg : host,
        branch: CONFIG.branch,
        dir: CONFIG.dir
      };
    }
    return null;
  }

  function githubUrl(kind, name) {
    var r = repoInfo();
    if (!r) return null;
    var base = 'https://github.com/' + r.owner + '/' + r.repo;
    if (kind === 'new') return base + '/new/' + r.branch + '/' + r.dir;
    if (kind === 'edit') return base + '/edit/' + r.branch + '/' + r.dir + '/' + encodeURIComponent(name);
    return null;
  }

  function rawUrl(name) {
    var r = repoInfo();
    if (!r) return null;
    return 'https://raw.githubusercontent.com/' + r.owner + '/' + r.repo + '/' + r.branch + '/' +
      r.dir + '/' + encodeURIComponent(name);
  }

  function isSafeName(name) {
    return typeof name === 'string' && name.length < 200 && /\.md$/i.test(name) &&
      !/[\/\\]/.test(name) && name.charAt(0) !== '.';
  }

  /* ---------------- listing ---------------- */

  function listFromGitHub() {
    var r = repoInfo();
    if (!r) return Promise.reject(new Error('GitHub repo not configured'));
    var url = 'https://api.github.com/repos/' + r.owner + '/' + r.repo + '/contents/' + r.dir +
      '?ref=' + encodeURIComponent(r.branch);
    return fetch(url, { headers: { Accept: 'application/vnd.github+json' } }).then(function (res) {
      if (!res.ok) {
        var why = res.status === 403 || res.status === 429 ? ' (rate limited, try again later)'
          : res.status === 404 ? ' (repo or folder not found, or repo is private)' : '';
        throw new Error('GitHub API returned ' + res.status + why);
      }
      return res.json();
    }).then(function (items) {
      if (!Array.isArray(items)) throw new Error('Unexpected GitHub API response');
      return items.filter(function (it) {
        return it.type === 'file' && isSafeName(it.name);
      }).map(function (it) {
        return it.name;
      });
    });
  }

  // Local dev servers (e.g. `python3 -m http.server`) list directory contents.
  function listFromDirIndex() {
    return fetch(CONFIG.dir + '/', { cache: 'no-cache' }).then(function (res) {
      var type = res.headers.get('content-type') || '';
      if (!res.ok || type.indexOf('html') === -1) throw new Error('No directory listing');
      return res.text();
    }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      var names = [];
      Array.prototype.forEach.call(doc.querySelectorAll('a[href]'), function (a) {
        var href = a.getAttribute('href').split(/[?#]/)[0];
        var name;
        try {
          name = decodeURIComponent(href.split('/').filter(Boolean).pop() || '');
        } catch (e) {
          return;
        }
        if (isSafeName(name) && names.indexOf(name) === -1) names.push(name);
      });
      if (!names.length) throw new Error('No .md files in directory listing');
      return names;
    });
  }

  function listReports() {
    return listFromGitHub()
      .catch(function (ghErr) {
        return listFromDirIndex().catch(function () {
          throw ghErr;
        });
      })
      .then(function (names) {
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(names));
        } catch (e) { /* storage unavailable */ }
        return { names: names, stale: false };
      })
      .catch(function (err) {
        var cached = null;
        try {
          cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
        } catch (e) { /* ignore */ }
        if (Array.isArray(cached) && cached.length) {
          return { names: cached.filter(isSafeName), stale: true, error: err };
        }
        throw err;
      });
  }

  function fetchReport(name) {
    return fetch(CONFIG.dir + '/' + encodeURIComponent(name), { cache: 'no-cache' })
      .then(function (res) {
        if (res.ok) return res.text();
        throw new Error('HTTP ' + res.status);
      })
      .catch(function (err) {
        // Fallback for a file pushed moments ago that isn't deployed yet.
        var raw = rawUrl(name);
        if (!raw) throw err;
        return fetch(raw, { cache: 'no-cache' }).then(function (res) {
          if (!res.ok) throw new Error('Report not found (HTTP ' + res.status + ')');
          return res.text();
        });
      });
  }

  /* ---------------- metadata ---------------- */

  function unquote(s) {
    s = s.trim();
    if (/^(['"]).*\1$/.test(s)) s = s.slice(1, -1);
    return s;
  }

  function plain(s) {
    return String(s)
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[`*_~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function prettyName(name) {
    return name.replace(/\.md$/i, '').replace(/[-_]+/g, ' ').replace(/\b\w/g, function (c) {
      return c.toUpperCase();
    });
  }

  function parseReport(name, text) {
    text = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    var meta = {};
    var body = text;

    // Optional front matter between --- lines at the very top.
    var fm = text.match(/^---[ \t]*\n([\s\S]*?)\n(?:---|\.\.\.)[ \t]*(?:\n|$)/);
    if (fm) {
      body = text.slice(fm[0].length);
      fm[1].split('\n').forEach(function (line) {
        var kv = line.match(/^\s*([A-Za-z_][\w-]*)\s*:\s*(.*?)\s*$/);
        if (kv) meta[kv[1].toLowerCase()] = unquote(kv[2]);
      });
    }

    var lines = body.split('\n');
    var title = meta.title ? plain(meta.title) : '';

    // A leading "# Title" line becomes the page title (and is not repeated).
    var firstIdx = 0;
    while (firstIdx < lines.length && /^\s*$/.test(lines[firstIdx])) firstIdx++;
    var h1 = (lines[firstIdx] || '').match(/^ {0,3}#[ \t]+(.+?)[ \t#]*$/);
    if (h1 && (!title || plain(h1[1]).toLowerCase() === title.toLowerCase())) {
      title = title || plain(h1[1]);
      lines.splice(firstIdx, 1);
      body = lines.join('\n');
    }
    if (!title) {
      var anyH1 = body.match(/^ {0,3}#[ \t]+(.+?)[ \t#]*$/m);
      title = anyH1 ? plain(anyH1[1]) : prettyName(name);
    }

    var tags = (meta.tags || '').replace(/^\[|\]$/g, '').split(',').map(function (t) {
      return unquote(t);
    }).filter(Boolean);

    var date = meta.date || '';
    if (!date) {
      var dm = body.slice(0, 3000).match(/^\s*(?:[-*]\s*)?\**\s*(?:date|analysis date|analy[sz]ed(?: on)?)\s*:?\**\s*:?\s*\**\s*(\d{4}-\d{2}-\d{2})/im);
      if (dm) date = dm[1];
    }

    var summary = meta.summary || meta.description || '';
    if (!summary) {
      var inFence = false;
      var buf = [];
      for (var i = 0; i < lines.length; i++) {
        var l = lines[i];
        if (/^ {0,3}(`{3,}|~{3,})/.test(l)) {
          inFence = !inFence;
          if (buf.length) break;
          continue;
        }
        if (inFence) continue;
        if (/^\s*$/.test(l)) {
          if (buf.length) break;
          continue;
        }
        if (/^ {0,3}(#|>|\||[-*_]{3,}\s*$|[-*+]\s|\d+[.)]\s)/.test(l) || /^\s*\**\s*[\w ]{1,30}\s*\**\s*:\s*\**/.test(l)) {
          if (buf.length) break;
          continue;
        }
        buf.push(l.trim());
      }
      summary = plain(buf.join(' '));
    }
    summary = plain(summary);
    if (summary.length > 240) summary = summary.slice(0, 237).replace(/\s+\S*$/, '') + '…';

    return {
      name: name,
      id: name.replace(/\.md$/, ''),
      title: title,
      date: date,
      sortKey: /^\d{4}-\d{2}-\d{2}/.test(date) ? date : (Date.parse(date) ? new Date(Date.parse(date)).toISOString() : ''),
      tags: tags,
      summary: summary,
      body: body
    };
  }

  function sortReports(list) {
    return list.sort(function (a, b) {
      if (a.sortKey !== b.sortKey) return a.sortKey < b.sortKey ? 1 : -1;
      return a.title.localeCompare(b.title);
    });
  }

  /* ---------------- home ---------------- */

  function renderNav(items) {
    clear(nav);
    items.forEach(function (it) {
      if (it) nav.appendChild(it);
    });
  }

  function newReportLink() {
    var url = githubUrl('new');
    if (!url) return null;
    return el('a', { class: 'btn btn-primary', href: url, target: '_blank', rel: 'noopener noreferrer', text: '+ New report' });
  }

  function showError(title, detail) {
    clear(main);
    main.appendChild(el('div', { class: 'notice notice-error' }, [
      el('strong', { text: title }),
      el('p', { text: detail })
    ]));
  }

  function showHome() {
    document.title = 'Malware Notes';
    renderNav([newReportLink()]);

    listReports().then(function (result) {
      return Promise.all(result.names.map(function (name) {
        return fetchReport(name).then(function (text) {
          return parseReport(name, text);
        }).catch(function () {
          return null;
        });
      })).then(function (reports) {
        renderHome(sortReports(reports.filter(Boolean)), result);
      });
    }).catch(function (err) {
      showError('Could not list reports.', err.message + '. Set your GitHub username and repo in assets/app.js (CONFIG), ' +
        'make sure the repo is public and the reports live in /' + CONFIG.dir + '/. See README.md.');
    });
  }

  function renderHome(reports, result) {
    clear(main);

    var search = el('input', {
      type: 'search',
      class: 'search',
      placeholder: 'Search title, tags or summary…',
      'aria-label': 'Search reports',
      autocomplete: 'off',
      spellcheck: 'false'
    });
    var countEl = el('span', { class: 'count' });

    main.appendChild(el('div', { class: 'page-head' }, [
      el('div', null, [el('h1', { text: 'Reports' }), countEl]),
      search
    ]));

    if (result.stale) {
      main.appendChild(el('div', { class: 'notice' }, [
        el('p', { text: 'Showing the last known report list (' + result.error.message + ').' })
      ]));
    }

    if (!reports.length) {
      main.appendChild(el('div', { class: 'notice' }, [
        el('p', { text: 'No reports yet. Add a .md file to the /' + CONFIG.dir + '/ folder in your repo.' })
      ]));
      countEl.textContent = '0 reports';
      return;
    }

    var grid = el('div', { class: 'cards' });
    var empty = el('p', { class: 'status', text: 'No reports match your search.', hidden: '' });
    main.appendChild(grid);
    main.appendChild(empty);

    var cards = reports.map(function (r) {
      var href = '?r=' + encodeURIComponent(r.id);
      var tagRow = el('div', { class: 'tags' }, r.tags.map(function (t) {
        var b = el('button', { type: 'button', class: 'tag', text: t, title: 'Filter by ' + t });
        b.addEventListener('click', function () {
          search.value = t;
          filter();
          search.focus();
        });
        return b;
      }));
      var card = el('article', { class: 'card' }, [
        el('div', { class: 'card-meta' }, [
          el('time', { text: r.date || 'undated' }),
          el('span', { class: 'card-file', text: r.name })
        ]),
        el('h2', null, [el('a', { href: href, text: r.title })]),
        r.summary ? el('p', { class: 'card-summary', text: r.summary }) : null,
        r.tags.length ? tagRow : null
      ]);
      grid.appendChild(card);
      return {
        node: card,
        hay: [r.title, r.tags.join(' '), r.summary, r.name].join(' ').toLowerCase()
      };
    });

    function filter() {
      var terms = search.value.toLowerCase().split(/\s+/).filter(Boolean);
      var shown = 0;
      cards.forEach(function (c) {
        var ok = terms.every(function (t) {
          return c.hay.indexOf(t) !== -1;
        });
        c.node.hidden = !ok;
        if (ok) shown++;
      });
      empty.hidden = shown !== 0;
      countEl.textContent = terms.length
        ? shown + ' of ' + cards.length + ' reports'
        : cards.length + (cards.length === 1 ? ' report' : ' reports');
    }

    search.addEventListener('input', filter);
    filter();
  }

  /* ---------------- report ---------------- */

  // Defense in depth: the renderer never emits these, but strip them anyway.
  function sanitizeTree(root) {
    Array.prototype.forEach.call(
      root.querySelectorAll('a, img, script, iframe, object, embed, form, input, link, meta, style, svg, math, video, audio, source, base'),
      function (n) {
        n.parentNode.replaceChild(document.createTextNode(n.textContent), n);
      }
    );
    Array.prototype.forEach.call(root.querySelectorAll('*'), function (n) {
      Array.prototype.slice.call(n.attributes).forEach(function (a) {
        if (!/^(id|class|start|aria-label)$/.test(a.name)) n.removeAttribute(a.name);
      });
    });
  }

  function addCopyButtons(root) {
    Array.prototype.forEach.call(root.querySelectorAll('.code-block'), function (block) {
      var code = block.querySelector('code');
      var btn = el('button', { type: 'button', class: 'copy-btn', text: 'Copy' });
      btn.addEventListener('click', function () {
        var done = function (ok) {
          btn.textContent = ok ? 'Copied' : 'Copy failed';
          setTimeout(function () {
            btn.textContent = 'Copy';
          }, 1500);
        };
        if (navigator.clipboard) {
          navigator.clipboard.writeText(code.textContent).then(function () {
            done(true);
          }, function () {
            done(false);
          });
        } else {
          done(false);
        }
      });
      block.appendChild(btn);
    });
  }

  function buildToc(headings) {
    var items = headings.filter(function (h) {
      return h.level <= 4;
    });
    if (items.length < 2) return null;
    var min = Math.min.apply(null, items.map(function (h) {
      return h.level;
    }));
    var list = el('ol');
    items.forEach(function (h) {
      var tmp = document.createElement('div');
      tmp.innerHTML = h.html; // renderer output: already escaped
      list.appendChild(el('li', { class: 'toc-l' + (h.level - min + 1) }, [
        el('a', { href: '#' + h.id, text: tmp.textContent })
      ]));
    });
    var details = el('details', { open: '' }, [el('summary', { text: 'Contents' }), list]);
    return el('aside', { class: 'toc' }, [details]);
  }

  function showReport(id) {
    var name = /\.md$/i.test(id) ? id : id + '.md';
    renderNav([newReportLink()]);

    if (!isSafeName(name)) {
      showError('Invalid report name.', 'Report names must be plain file names inside /' + CONFIG.dir + '/.');
      return;
    }

    fetchReport(name).then(function (text) {
      var r = parseReport(name, text);
      var out = window.MalwareMD.render(r.body);
      document.title = r.title + ' · Malware Notes';

      clear(main);
      var head = el('header', { class: 'report-head' }, [
        el('a', { class: 'back-link', href: './', text: '← Back to all reports' }),
        el('h1', { text: r.title }),
        el('div', { class: 'report-meta' }, [
          el('time', { text: r.date || 'undated' }),
          el('span', { class: 'card-file', text: r.name })
        ].concat(githubUrl('edit', name) ? [
          el('a', { class: 'edit-link', href: githubUrl('edit', name), target: '_blank', rel: 'noopener noreferrer', text: 'Edit on GitHub' })
        ] : [])),
        r.tags.length ? el('div', { class: 'tags' }, r.tags.map(function (t) {
          return el('span', { class: 'tag', text: t });
        })) : null
      ]);

      var body = el('div', { class: 'report-body' });
      body.innerHTML = out.html; // escape-first renderer output (see md.js)
      sanitizeTree(body);
      addCopyButtons(body);

      var toc = buildToc(out.headings);
      var layout = el('div', { class: 'report-layout' + (toc ? ' has-toc' : '') }, [toc, body]);
      main.appendChild(el('article', { class: 'report' }, [head, layout]));

      if (location.hash) {
        var target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
        if (target) target.scrollIntoView();
      }
    }).catch(function (err) {
      showError('Could not load ' + name + '.', err.message);
    });
  }

  /* ---------------- boot ---------------- */

  var id = new URLSearchParams(location.search).get('r');
  if (id) showReport(id);
  else showHome();
})();
