// Small, safe Markdown renderer for Status Trackers Markdown sources (private/*.md).
// Supports headings, paragraphs, bold/italic, inline code, fenced code, links (new tab),
// images, bullet/numbered lists, task lists (- [ ] / - [x]), blockquotes and horizontal rules.
// All text is HTML-escaped first, so raw HTML in a file is shown as text, never executed.
// Task list checkboxes are plain <input type="checkbox"> elements: toggling them only changes
// the page, never the file.

export const MD_ENDPOINT = 'api/status-tracker-md.php';

// 'notes.md' or 'private/notes.md' -> 'notes.md'; anything else (paths, other extensions) -> null.
export function normalizeMdFile(raw) {
  let s = String(raw ?? '').trim();
  if (/^private\//i.test(s)) s = s.slice(8);
  if (!s || s.includes('..') || /[\/\\]/.test(s)) return null;
  return /^[A-Za-z0-9][A-Za-z0-9._-]*\.md$/i.test(s) ? s : null;
}

export function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function safeLink(href) {
  const h = href.trim();
  if (/^(https?:|mailto:)/i.test(h)) return h;
  if (/^[a-z][a-z0-9+.-]*:/i.test(h) || h.startsWith('//')) return null;
  return h; // relative link
}

// Image source -> URL the browser can load. Local images are served from private/ by the endpoint.
export function imageSrc(src) {
  const s = src.trim().replace(/^<|>$/g, '');
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) || s.startsWith('//')) return null;
  let name = s.replace(/^\.\//, '');
  if (/^private\//i.test(name)) name = name.slice(8);
  if (!name || name.includes('..') || /[\/\\]/.test(name)) return null;
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.(png|jpe?g|gif|webp)$/i.test(name)) return null;
  return MD_ENDPOINT + '?image=' + encodeURIComponent(name);
}

// Inline formatting on already-escaped text.
export function renderInline(text) {
  const codes = [];
  let s = escapeHtml(text).replace(/\`([^\`]+)\`/g, (_, c) => {
    codes.push(c);
    return '\u0000' + (codes.length - 1) + '\u0000';
  });
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^)]*&quot;)?\)/g, (m, alt, src) => {
    const url = imageSrc(src.replace(/&amp;/g, '&'));
    if (!url) return alt;
    return '<img class="md-image" src="' + escapeHtml(url) + '" alt="' + alt + '" loading="lazy">';
  });
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^)]*&quot;)?\)/g, (m, label, href) => {
    const url = safeLink(href.replace(/&amp;/g, '&'));
    if (!url) return label;
    return '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_]+)__/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<em>$2</em>');
  s = s.replace(/(^|[^_\w])_([^_\s][^_]*?)_(?!_)/g, '$1<em>$2</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => '<code>' + codes[Number(i)] + '</code>');
}

const LIST_RE = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const TASK_RE = /^\[([ xX])\]\s*(.*)$/;

export function renderMarkdown(src) {
  const lines = String(src ?? '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  let para = [];
  const flushPara = () => {
    if (para.length) out.push('<p>' + para.map(renderInline).join('<br>') + '</p>');
    para = [];
  };
  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*\`\`\`/.test(line)) {
      flushPara();
      const buf = [];
      i++;
      while (i < lines.length && !/^\s*\`\`\`/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push('<pre><code>' + escapeHtml(buf.join('\n')) + '</code></pre>');
      continue;
    }
    if (!line.trim()) { flushPara(); i++; continue; }
    const h = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (h) {
      flushPara();
      out.push('<h' + h[1].length + '>' + renderInline(h[2]) + '</h' + h[1].length + '>');
      i++;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flushPara(); out.push('<hr>'); i++; continue; }
    if (/^\s*>/.test(line)) {
      flushPara();
      const buf = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, ''));
      out.push('<blockquote>' + renderMarkdown(buf.join('\n')) + '</blockquote>');
      continue;
    }
    const li = LIST_RE.exec(line);
    if (li) {
      flushPara();
      const ordered = /\d/.test(li[2]);
      const items = [];
      let task = false;
      while (i < lines.length) {
        const m = LIST_RE.exec(lines[i]);
        if (!m || /\d/.test(m[2]) !== ordered) break;
        let text = m[3];
        const t = TASK_RE.exec(text);
        // Indented continuation lines belong to the same item.
        const extra = [];
        i++;
        while (i < lines.length && lines[i].trim() && !LIST_RE.test(lines[i]) && /^\s{2,}/.test(lines[i])) {
          extra.push(lines[i++].trim());
        }
        if (t) {
          task = true;
          const checked = t[1] !== ' ';
          items.push('<li class="md-task' + (checked ? ' is-checked' : '') + '"><label><input type="checkbox" class="md-task-check"'
            + (checked ? ' checked' : '') + '> <span class="md-task-text">' + renderInline(t[2]) + '</span></label>'
            + (extra.length ? '<div class="md-task-extra">' + extra.map(renderInline).join('<br>') + '</div>' : '') + '</li>');
        } else {
          items.push('<li>' + [text, ...extra].map(renderInline).join('<br>') + '</li>');
        }
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push('<' + tag + (task ? ' class="md-tasks"' : '') + '>' + items.join('') + '</' + tag + '>');
      continue;
    }
    para.push(line.trim());
    i++;
  }
  flushPara();
  return out.join('\n');
}
