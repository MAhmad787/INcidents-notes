/*
 * md.js — small, escape-first Markdown renderer for Malware Notes.
 *
 * Security model: every character of the input is HTML-escaped before it
 * reaches the output. The renderer only emits tags it builds itself and never
 * emits <a>, <img>, <iframe>, <script> or attributes copied from the input
 * (heading ids, classes and list start numbers are generated/sanitized here).
 * URLs, IPs and markdown link targets are shown as inline code, so nothing in
 * a report is ever clickable.
 */
(function (root) {
  'use strict';

  var PH_A = '\u0001';
  var PH_B = '\u0002';

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* ------------------------------------------------------------------ */
  /* Inline                                                              */
  /* ------------------------------------------------------------------ */

  // Normal and defanged URLs (hxxp, [:], [.]) plus bare www. hosts.
  var URL_RE = /\b(?:(?:https?|hxxps?|ftps?|wss?|file|smb)(?::|\[:\])\/\/|www\.)[^\s<>"'`\u0001\u0002]+/gi;
  // IPv4, optionally defanged with [.] and with a port.
  var IP_RE = /\b(?:\d{1,3}(?:\.|\[\.\])){3}\d{1,3}(?::\d{1,5})?\b/g;

  function count(s, c) {
    return s.split(c).length - 1;
  }

  // Split trailing punctuation off a matched URL ("see http://x.com)." etc).
  function trimUrl(u) {
    var tail = '';
    while (/[.,;:!?*'")\]]$/.test(u)) {
      var c = u.charAt(u.length - 1);
      if (c === ')' && count(u, '(') >= count(u, ')')) break;
      if (c === ']' && count(u, '[') >= count(u, ']')) break;
      tail = c + tail;
      u = u.slice(0, -1);
    }
    return [u, tail];
  }

  function iocHtml(s) {
    return '<code class="ioc">' + escapeHtml(s) + '</code>';
  }

  function renderInline(text) {
    var store = [];
    function hold(html) {
      store.push(html);
      return PH_A + (store.length - 1) + PH_B;
    }

    var s = String(text).replace(/[\u0001\u0002]/g, '');

    // Code spans first: their content is never processed further.
    s = s.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, function (_, ticks, code) {
      code = code.replace(/\n/g, ' ');
      if (/^ [\s\S]* $/.test(code) && /\S/.test(code)) code = code.slice(1, -1);
      return hold('<code>' + escapeHtml(code) + '</code>');
    });

    // Hard line breaks (two trailing spaces or a trailing backslash).
    s = s.replace(/(?: {2,}|\\)\n/g, function () {
      return hold('<br>') + '\n';
    });

    // Backslash escapes.
    s = s.replace(/\\([\\`*_{}\[\]()#+\-.!|~<>"'])/g, function (_, c) {
      return hold(escapeHtml(c));
    });

    // Images are never loaded: show alt text and the source as code.
    s = s.replace(/!\[([^\]\n]*)\]\(\s*<?((?:[^()\s>]|\([^()\s]*\))*)>?(?:\s+["'(][^)\n]*["')])?\s*\)/g, function (_, alt, url) {
      return hold('<span class="md-image">[image: ' + escapeHtml(alt || 'untitled') + ']</span>' +
        (url ? ' ' + iocHtml(url) : ''));
    });

    // Links are never clickable: keep the label, show the target as code.
    s = s.replace(/\[([^\]\n]+)\]\(\s*<?((?:[^()\s>]|\([^()\s]*\))*)>?(?:\s+["'(][^)\n]*["')])?\s*\)/g, function (_, label, url) {
      if (!url) return label;
      if (url === label) return hold(iocHtml(url));
      return label + ' ' + hold(iocHtml(url));
    });

    // Autolinks <scheme:...> and <user@host>.
    s = s.replace(/<((?:[a-z][a-z0-9+.\-]{1,31}:|www\.)[^\s<>]*)>/gi, function (_, u) {
      return hold(iocHtml(u));
    });
    s = s.replace(/<([^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)>/g, function (_, e) {
      return hold(iocHtml(e));
    });

    // Bare URLs and IPs.
    s = s.replace(URL_RE, function (m) {
      var t = trimUrl(m);
      return hold(iocHtml(t[0])) + t[1];
    });
    s = s.replace(IP_RE, function (m) {
      return hold(iocHtml(m));
    });

    // Everything left is plain text.
    s = escapeHtml(s);

    // Emphasis (operates on escaped text, only adds fixed tags).
    s = s.replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, '<strong><em>$1</em></strong>');
    s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, '$1<strong>$2</strong>');
    s = s.replace(/(^|[^\w*])\*(?![\s*])([^*\n]*?[^\s*])\*(?![\w*])/g, '$1<em>$2</em>');
    s = s.replace(/(^|[^\w])_(?![\s_])([^_\n]*?[^\s_])_(?!\w)/g, '$1<em>$2</em>');
    s = s.replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>');

    return s.replace(/\u0001(\d+)\u0002/g, function (_, i) {
      return store[+i];
    });
  }

  /* ------------------------------------------------------------------ */
  /* Blocks                                                              */
  /* ------------------------------------------------------------------ */

  var FENCE_RE = /^( {0,3})(`{3,}|~{3,})(.*)$/;
  var HEADING_RE = /^ {0,3}(#{1,6})(?=\s|$)(.*)$/;
  var HR_RE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
  var QUOTE_RE = /^ {0,3}> ?/;
  var LIST_RE = /^( *)([*+\-]|\d{1,9}[.)])(?:( +)(.*))?$/;
  var DELIM_RE = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;

  function isBlank(l) {
    return /^\s*$/.test(l);
  }

  function leading(l) {
    return l.match(/^ */)[0].length;
  }

  function matchFence(l) {
    var m = l.match(FENCE_RE);
    if (!m) return null;
    if (m[2].charAt(0) === '`' && m[3].indexOf('`') !== -1) return null;
    return { indent: m[1].length, fence: m[2], info: m[3].trim() };
  }

  function matchList(l) {
    var m = l.match(LIST_RE);
    if (!m) return null;
    var indent = m[1].length;
    if (indent > 3) return null;
    var marker = m[2];
    var content = m[4] || '';
    var spaces = m[3] ? m[3].length : 1;
    if (!m[3] && content === '' && l.length !== indent + marker.length) return null;
    if (spaces > 4 || content === '') spaces = 1;
    var ordered = /\d/.test(marker);
    return {
      indent: indent,
      ordered: ordered,
      start: ordered ? parseInt(marker, 10) : 1,
      offset: indent + marker.length + spaces,
      content: content
    };
  }

  function isBlockStart(l) {
    return !!(matchFence(l) || HEADING_RE.test(l) || HR_RE.test(l) || QUOTE_RE.test(l) || matchList(l));
  }

  function splitRow(line) {
    var s = line.trim();
    if (s.charAt(0) === '|') s = s.slice(1);
    if (s.charAt(s.length - 1) === '|' && s.charAt(s.length - 2) !== '\\') s = s.slice(0, -1);
    var cells = [];
    var cur = '';
    var inCode = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === '\\' && s.charAt(i + 1) === '|') {
        cur += '|';
        i++;
        continue;
      }
      if (c === '`') {
        var run = s.slice(i).match(/^`+/)[0].length;
        if (!inCode) inCode = run;
        else if (run === inCode) inCode = 0;
        cur += s.substr(i, run);
        i += run - 1;
        continue;
      }
      if (c === '|' && !inCode) {
        cells.push(cur.trim());
        cur = '';
        continue;
      }
      cur += c;
    }
    cells.push(cur.trim());
    return cells;
  }

  function slugify(text) {
    var s = String(text)
      .toLowerCase()
      .replace(/[`*_~\[\]()<>]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return s || 'section';
  }

  function uniqueId(ctx, text) {
    var base = slugify(text);
    var id = base;
    var n = 2;
    while (ctx.ids[id]) id = base + '-' + n++;
    ctx.ids[id] = true;
    return id;
  }

  function heading(ctx, level, text) {
    var id = uniqueId(ctx, text);
    var html = renderInline(text);
    ctx.headings.push({ level: level, id: id, html: html });
    return '<h' + level + ' id="' + id + '">' + html + '</h' + level + '>';
  }

  function codeBlock(code, lang) {
    lang = (lang || '').toLowerCase().replace(/[^a-z0-9_+#.\-]/g, '').slice(0, 24);
    return '<div class="code-block">' +
      (lang ? '<div class="code-lang">' + escapeHtml(lang) + '</div>' : '') +
      '<pre><code' + (lang ? ' class="language-' + escapeHtml(lang) + '"' : '') + '>' +
      escapeHtml(code) + '</code></pre></div>';
  }

  function parseList(lines, start, ctx) {
    var first = matchList(lines[start]);
    var items = [];
    var loose = false;
    var i = start;
    var n = lines.length;

    while (i < n) {
      var m = matchList(lines[i]);
      if (!m || m.ordered !== first.ordered) break;

      var body = [m.content];
      var minIndent = Math.min(m.offset, m.indent + 2);
      i++;
      while (i < n) {
        var l = lines[i];
        if (isBlank(l)) {
          body.push('');
          i++;
          continue;
        }
        var ind = leading(l);
        if (ind >= minIndent) {
          body.push(l.slice(Math.min(ind, m.offset)));
          i++;
          continue;
        }
        // Lazy continuation of the item's paragraph text.
        if (body[body.length - 1] !== '' && !isBlockStart(l)) {
          body.push(l.trim());
          i++;
          continue;
        }
        break;
      }

      var trailingBlank = false;
      while (body.length && body[body.length - 1] === '') {
        body.pop();
        trailingBlank = true;
      }
      if (trailingBlank && i < n && matchList(lines[i]) && matchList(lines[i]).ordered === first.ordered) loose = true;
      for (var k = 1; k < body.length; k++) {
        if (body[k] === '' && body[k - 1] !== '' && leading(body[k + 1] || '') === 0 && !matchList(body[k + 1] || '')) loose = true;
      }
      items.push(body);
      if (trailingBlank && !(i < n && matchList(lines[i]))) break;
    }

    var tag = first.ordered ? 'ol' : 'ul';
    var html = '<' + tag + (first.ordered && first.start !== 1 ? ' start="' + first.start + '"' : '') + '>';
    items.forEach(function (body) {
      var task = body[0].match(/^\[([ xX])\][ \t]+/);
      var cls = '';
      var prefix = '';
      if (task) {
        body[0] = body[0].slice(task[0].length);
        cls = ' class="task"';
        prefix = task[1] === ' '
          ? '<span class="task-box" aria-label="not done">☐</span> '
          : '<span class="task-box done" aria-label="done">☑</span> ';
      }
      html += '<li' + cls + '>' + prefix + parseBlocks(body, ctx, !loose) + '</li>';
    });
    html += '</' + tag + '>';
    return { html: html, next: i };
  }

  function parseBlocks(lines, ctx, tight) {
    var out = [];
    var para = [];
    var i = 0;
    var n = lines.length;

    function flushPara() {
      if (!para.length) return;
      var inner = renderInline(para.join('\n').trim());
      out.push(tight ? inner : '<p>' + inner + '</p>');
      para = [];
    }

    while (i < n) {
      var line = lines[i];
      var m;

      if (isBlank(line)) {
        flushPara();
        i++;
        continue;
      }

      // Fenced code block
      var f = matchFence(line);
      if (f) {
        flushPara();
        var closeRe = new RegExp('^ {0,3}' + (f.fence.charAt(0) === '`' ? '`' : '~') + '{' + f.fence.length + ',}[ \\t]*$');
        var stripRe = new RegExp('^ {0,' + f.indent + '}');
        var code = [];
        i++;
        while (i < n && !closeRe.test(lines[i])) {
          code.push(lines[i].replace(stripRe, ''));
          i++;
        }
        i++;
        out.push(codeBlock(code.join('\n'), f.info.split(/\s+/)[0]));
        continue;
      }

      // Indented code block (not inside a paragraph)
      if (!para.length && leading(line) >= 4) {
        var icode = [];
        while (i < n && (isBlank(lines[i]) || leading(lines[i]) >= 4)) {
          icode.push(lines[i].slice(4));
          i++;
        }
        while (icode.length && isBlank(icode[icode.length - 1])) icode.pop();
        out.push(codeBlock(icode.join('\n'), ''));
        continue;
      }

      // ATX heading
      if ((m = line.match(HEADING_RE))) {
        flushPara();
        var htext = m[2].replace(/[ \t]+#+[ \t]*$/, '').replace(/^[ \t]*#+[ \t]*$/, '').trim();
        out.push(heading(ctx, m[1].length, htext));
        i++;
        continue;
      }

      // Setext heading (text underlined with === or ---)
      if (para.length && /^ {0,3}(=+|-+)[ \t]*$/.test(line)) {
        var stext = para.join(' ').trim();
        para = [];
        out.push(heading(ctx, line.trim().charAt(0) === '=' ? 1 : 2, stext));
        i++;
        continue;
      }

      // Horizontal rule
      if (HR_RE.test(line)) {
        flushPara();
        out.push('<hr>');
        i++;
        continue;
      }

      // Blockquote (GitHub-style [!NOTE] callouts supported)
      if (QUOTE_RE.test(line)) {
        flushPara();
        var q = [];
        while (i < n) {
          if (QUOTE_RE.test(lines[i])) {
            q.push(lines[i].replace(QUOTE_RE, ''));
          } else if (!isBlank(lines[i]) && !isBlockStart(lines[i]) && q.length && !isBlank(q[q.length - 1])) {
            q.push(lines[i]);
          } else {
            break;
          }
          i++;
        }
        var callout = q.length && q[0].match(/^\s*\[!(note|tip|important|warning|caution)\]\s*$/i);
        if (callout) {
          var kind = callout[1].toLowerCase();
          out.push('<blockquote class="callout callout-' + kind + '"><p class="callout-title">' +
            kind.charAt(0).toUpperCase() + kind.slice(1) + '</p>' + parseBlocks(q.slice(1), ctx, false) + '</blockquote>');
        } else {
          out.push('<blockquote>' + parseBlocks(q, ctx, false) + '</blockquote>');
        }
        continue;
      }

      // Table (header row + delimiter row)
      if (line.indexOf('|') !== -1 && i + 1 < n && DELIM_RE.test(lines[i + 1]) &&
          (lines[i + 1].indexOf('|') !== -1 || line.trim().charAt(0) === '|')) {
        var head = splitRow(line);
        var aligns = splitRow(lines[i + 1]).map(function (c) {
          var l = c.charAt(0) === ':';
          var r = c.charAt(c.length - 1) === ':';
          return l && r ? 'center' : r ? 'right' : l ? 'left' : '';
        });
        if (head.length === aligns.length) {
          flushPara();
          i += 2;
          var cols = head.length;
          var cell = function (tagName, text, c) {
            return '<' + tagName + (aligns[c] ? ' class="al-' + aligns[c] + '"' : '') + '>' +
              renderInline(text || '') + '</' + tagName + '>';
          };
          var t = '<div class="table-wrap"><table><thead><tr>';
          for (var c = 0; c < cols; c++) t += cell('th', head[c], c);
          t += '</tr></thead><tbody>';
          while (i < n && !isBlank(lines[i]) && !(isBlockStart(lines[i]) && lines[i].indexOf('|') === -1)) {
            var row = splitRow(lines[i]);
            t += '<tr>';
            for (c = 0; c < cols; c++) t += cell('td', row[c], c);
            t += '</tr>';
            i++;
          }
          out.push(t + '</tbody></table></div>');
          continue;
        }
      }

      // List
      if (matchList(line)) {
        flushPara();
        var list = parseList(lines, i, ctx);
        out.push(list.html);
        i = list.next;
        continue;
      }

      para.push(line);
      i++;
    }
    flushPara();
    return out.join('\n');
  }

  function render(src) {
    var lines = String(src || '')
      .replace(/^﻿/, '')
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map(function (l) {
        return l.replace(/^[ \t]+/, function (ws) {
          return ws.replace(/\t/g, '    ');
        });
      });
    var ctx = { ids: {}, headings: [] };
    var html = parseBlocks(lines, ctx, false);
    return { html: html, headings: ctx.headings };
  }

  var api = { render: render, renderInline: renderInline, escapeHtml: escapeHtml, slugify: slugify };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MalwareMD = api;
})(this);
