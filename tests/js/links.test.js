import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isInternal, normalizeLink, groupLinks } from '../../assets/js/lib/links.js';

test('isInternal', () => {
  assert.equal(isInternal('../other-app/'), true);
  assert.equal(isInternal('/weng/app/'), true);
  assert.equal(isInternal('#notes'), true);
  assert.equal(isInternal('http://localhost:8888/weng/'), true);
  assert.equal(isInternal('https://wengindustries.com/app', 'wengindustries.com'), true);
  assert.equal(isInternal('https://github.com'), false);
  assert.equal(isInternal('github.com'), false);
  assert.equal(isInternal(''), false);
});
test('normalizeLink adds scheme, label and kind', () => {
  const l = normalizeLink({ href: ' github.com/Siphon880gh ', label: '' });
  assert.equal(l.href, 'https://github.com/Siphon880gh');
  assert.equal(l.label, 'github.com/Siphon880gh');
  assert.equal(l.kind, 'external');
  assert.equal(normalizeLink({ href: '../app/', label: 'Apps' }).kind, 'internal');
  assert.equal(normalizeLink({ href: 'https://x.com', kind: 'internal' }).kind, 'internal');
});
test('normalizeLink keeps custom URL schemes', () => {
  assert.equal(normalizeLink({ href: 'obsidian://open?vault=x' }).href, 'obsidian://open?vault=x');
  assert.equal(normalizeLink({ href: 'mailto:a@b.com' }).href, 'mailto:a@b.com');
  assert.equal(normalizeLink({ href: 'things:///show?id=today' }).href, 'things:///show?id=today');
});
test('groupLinks defaults group by kind', () => {
  const g = groupLinks([
    { label: 'B', kind: 'external', group: '' },
    { label: 'A', kind: 'internal', group: '' },
    { label: 'C', kind: 'external', group: 'Dev' },
  ]);
  assert.deepEqual(g.map(([k, v]) => [k, v.map((x) => x.label)]), [['Internal apps', ['A']], ['Web', ['B']], ['Dev', ['C']]]);
});
