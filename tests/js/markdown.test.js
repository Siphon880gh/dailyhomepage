import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown, normalizeMdFile, imageSrc } from '../../assets/js/lib/markdown.js';
import { checkerKind, checkerTarget } from '../../assets/js/lib/visits.js';
import { applySeed } from '../../assets/js/lib/checkerCategories.js';

const has = (html, s) => assert.ok(html.includes(s), 'missing ' + s + ' in ' + html);

test('markdown: headings, paragraphs, bold, italic, code, links', () => {
  const html = renderMarkdown('# Title\n\nPlain **bold** *it* ' + String.fromCharCode(96) + 'c' + String.fromCharCode(96) + ' [x](https://example.com/)');
  has(html, '<h1>Title</h1>');
  has(html, '<strong>bold</strong>');
  has(html, '<em>it</em>');
  has(html, '<code>c</code>');
  has(html, '<a href="https://example.com/" target="_blank" rel="noopener noreferrer">x</a>');
});

test('markdown: task lists become interactive checkboxes', () => {
  const html = renderMarkdown('- [ ] One\n- [x] Two\n- plain');
  assert.equal(html.split('type="checkbox"').length - 1, 2);
  has(html, '<li class="md-task is-checked"><label><input type="checkbox" class="md-task-check" checked>');
  has(html, '<li>plain</li>');
});

test('markdown: indented image under a task item renders from the private image endpoint', () => {
  const html = renderMarkdown('- [ ] Shot\n  ![Alt](shot.png)');
  has(html, 'md-task-extra"><img class="md-image" src="api/status-tracker-md.php?image=shot.png" alt="Alt"');
});

test('markdown: raw HTML is escaped and unsafe links are dropped', () => {
  const html = renderMarkdown('<img src=x onerror=alert(1)>\n\n[bad](javascript:alert)');
  assert.ok(!html.includes('<img src=x'));
  has(html, '&lt;img src=x onerror=alert(1)&gt;');
  assert.ok(!html.includes('javascript:'));
});

test('markdown: file names and image sources stay inside private/', () => {
  assert.equal(normalizeMdFile('notes.md'), 'notes.md');
  assert.equal(normalizeMdFile('private/notes.md'), 'notes.md');
  assert.equal(normalizeMdFile('../notes.md'), null);
  assert.equal(normalizeMdFile('notes.txt'), null);
  assert.equal(imageSrc('../a.png'), null);
  assert.equal(imageSrc('javascript:alert(1)'), null);
  assert.equal(imageSrc('https://example.com/a.png'), 'https://example.com/a.png');
});

test('markdown checkers: kind and target', () => {
  assert.equal(checkerKind({ kind: 'md', md: 'a.md' }), 'md');
  assert.equal(checkerTarget({ kind: 'md', md: 'a.md' }), 'a.md');
});

test('markdown checkers: seed imports md items and keeps their history', () => {
  const seed = { items: [{ title: 'Checklist', url: 'private/checklist.example.md' }, { title: 'Other', md: 'other.md', kind: 'md' }] };
  const first = applySeed(seed, [], 1000);
  assert.equal(first.sites.length, 2);
  assert.equal(first.sites[0].kind, 'md');
  assert.equal(first.sites[0].md, 'checklist.example.md');
  assert.equal(first.sites[0].url, undefined);
  const existing = [{ ...first.sites[0], logs: [{ id: 'l', at: 5, source: 'click' }] }];
  const again = applySeed(seed, existing, 2000);
  assert.equal(again.sites[0].id, first.sites[0].id);
  assert.equal(again.sites[0].logs.length, 1);
});

test('markdown: a link inside a task item opens in a new tab and sits inside the task label', () => {
  const html = renderMarkdown('- [ ] Inbox [mail](https://example.com/inbox)');
  assert.ok(html.includes('<a href="https://example.com/inbox" target="_blank" rel="noopener noreferrer">mail</a>'), html);
  assert.ok(html.includes('<label>') && html.indexOf('<a ') > html.indexOf('<label>') && html.indexOf('<a ') < html.indexOf('</label>'), html);
});
