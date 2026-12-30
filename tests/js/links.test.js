import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isInternal, normalizeLink, groupLinks, normalizeView, normalizeCollapsed, isCollapsed, toggleCollapsed,
  normalizeGroupOrder, moveLinkInGroup, moveGroup,
} from '../../assets/js/lib/links.js';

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
test('groupLinks follows a saved section order and appends new sections', () => {
  const links = [
    { id: 'a', label: 'A', kind: 'internal', group: '', order: 0 },
    { id: 'b', label: 'B', kind: 'external', group: '', order: 1 },
    { id: 'c', label: 'C', kind: 'external', group: 'Dev', order: 2 },
  ];
  assert.deepEqual(normalizeGroupOrder(['Web', 'Web', 3, '', null]), ['Web']);
  assert.deepEqual(groupLinks(links, ['Dev', 'Web']).map(([k]) => k), ['Dev', 'Web', 'Internal apps']);
});
test('moveLinkInGroup swaps neighbors and reindexes that section', () => {
  const links = [
    { id: 'g', label: 'GitHub', kind: 'external', group: 'Web', order: 1 },
    { id: 'm', label: 'Gmail', kind: 'external', group: 'Web', order: 2 },
    { id: 'a', label: 'Apps', kind: 'internal', group: 'Internal apps', order: 0 },
  ];
  const moved = moveLinkInGroup(links, [], 'Web', 'm', -1);
  assert.deepEqual(moved.map((l) => [l.id, l.order]), [['m', 0], ['g', 1]]);
  assert.deepEqual(moveLinkInGroup(links, [], 'Web', 'g', -1), []);
});
test('moveGroup swaps neighboring sections', () => {
  const links = [
    { id: 'a', label: 'Apps', kind: 'internal', group: 'Internal apps', order: 0 },
    { id: 'g', label: 'GitHub', kind: 'external', group: 'Web', order: 1 },
  ];
  assert.deepEqual(moveGroup(links, [], 'Web', -1), ['Web', 'Internal apps']);
  assert.deepEqual(moveGroup(links, [], 'Internal apps', -1), ['Internal apps', 'Web']);
});
test('normalizeView accepts cards and falls back to list', () => {
  assert.equal(normalizeView('cards'), 'cards');
  assert.equal(normalizeView('list'), 'list');
  assert.equal(normalizeView('grid'), 'list');
  assert.equal(normalizeView(null), 'list');
  assert.equal(normalizeView(undefined), 'list');
});
test('collapse state: expanded by default, toggle per group, stored list is cleaned', () => {
  assert.equal(isCollapsed(null, 'Web'), false);
  assert.deepEqual(normalizeCollapsed(['Web', 'Web', 3, '', null]), ['Web']);
  const one = toggleCollapsed(undefined, 'Web');
  assert.deepEqual(one, ['Web']);
  assert.equal(isCollapsed(one, 'Web'), true);
  assert.equal(isCollapsed(one, 'Internal apps'), false);
  assert.deepEqual(toggleCollapsed(one, 'Web'), []);
});
