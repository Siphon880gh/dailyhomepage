import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CATEGORY_ID, normalizeCategories, groupByCategory, addCategory, renameCategory,
  deleteCategory, applySeed, normalizeCollapsed, isCollapsed, toggleCollapsed,
} from '../../assets/js/lib/checkerCategories.js';

test('Archived and Default always exist in order and survive bad input', () => {
  assert.deepEqual(normalizeCategories(null), [{ id: 'archived', name: 'Archived' }, { id: 'default', name: 'Default' }]);
  const cats = normalizeCategories([{ id: 'a', name: ' A ' }, { id: 'default', name: 'X' }, { id: 'a', name: 'dup' }, { id: 'b', name: '' }]);
  assert.deepEqual(cats, [{ id: 'archived', name: 'Archived' }, { id: 'default', name: 'Default' }, { id: 'a', name: 'A' }]);
});

test('groupByCategory: category order, unknown ids fall to Default, empty groups hidden', () => {
  const cats = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
  const sites = [{ id: '1', categoryId: 'a' }, { id: '2' }, { id: '3', categoryId: 'gone' }];
  const groups = groupByCategory(sites, cats);
  assert.deepEqual(groups.map((g) => [g.category.id, g.sites.map((s) => s.id)]), [['default', ['2', '3']], ['a', ['1']]]);
  assert.deepEqual(groupByCategory([{ id: '1', categoryId: 'b' }], cats).map((g) => g.category.id), ['b']);
});

test('Archived stays first, is protected, and keeps an existing category id', () => {
  const cats = normalizeCategories([{ id: 'family', name: 'Family' }, { id: 'old-archive', name: 'Archived' }]);
  assert.deepEqual(cats.map((c) => c.name), ['Archived', 'Default', 'Family']);
  assert.deepEqual(renameCategory(cats, 'old-archive', 'Nope'), cats);
  assert.deepEqual(deleteCategory(cats, [], 'old-archive'), { categories: cats, moved: [] });
  assert.equal(addCategory(cats, 'archived').id, 'old-archive');
  const sites = [{ id: 'f', categoryId: 'family' }, { id: 'd' }, { id: 'a', categoryId: 'old-archive' }];
  assert.deepEqual(groupByCategory(sites, cats).map((g) => g.category.name), ['Archived', 'Default', 'Family']);
  assert.deepEqual(groupByCategory([], cats), []);
});

test('add, rename and delete categories; Default is protected', () => {
  let r = addCategory([], 'Parents', () => 'cat-p');
  assert.equal(r.id, 'cat-p');
  assert.equal(addCategory(r.categories, 'parents').id, 'cat-p', 'same name reuses the category');
  let cats = renameCategory(r.categories, 'cat-p', 'Family');
  assert.equal(cats[2].name, 'Family');
  assert.equal(renameCategory(cats, DEFAULT_CATEGORY_ID, 'Nope')[1].name, 'Default');
  const sites = [{ id: '1', categoryId: 'cat-p' }, { id: '2' }];
  const del = deleteCategory(cats, sites, 'cat-p');
  assert.deepEqual(del.categories.map((c) => c.id), ['archived', 'default']);
  assert.deepEqual(del.moved, [{ id: '1', categoryId: 'default' }]);
  assert.equal(deleteCategory(cats, sites, DEFAULT_CATEGORY_ID).categories.length, 3);
});

test('applySeed builds categories and checkers, keeping visits for matching URLs', () => {
  const seed = {
    categories: ['Family'],
    items: [
      { title: 'News', url: 'https://news.example.com/', interval: null },
      { title: 'Portal', url: 'https://portal.example.com/a?x=1', category: 'Family', note: 'n1', interval: { n: 2, unit: 'weeks' } },
      { title: 'Shop', url: 'https://shop.example.com/', category: 'Errands' },
      { title: 'Bad', url: 'javascript:alert(1)' },
    ],
  };
  const existing = [
    { id: 'old-news', url: 'https://news.example.com', createdAt: 5, logs: [{ id: 'l1', at: 99, source: 'click' }] },
    { id: 'old-gone', url: 'https://gone.example.com/', createdAt: 6 },
  ];
  let n = 0;
  const r = applySeed(seed, existing, 1000, () => 'new-' + (++n));
  assert.deepEqual(r.categories.map((c) => c.name), ['Archived', 'Default', 'Family', 'Errands']);
  assert.equal(r.sites.length, 3);
  const [news, portal, shop] = r.sites;
  assert.equal(news.id, 'old-news');
  assert.equal(news.createdAt, 5);
  assert.deepEqual(news.logs, [{ id: 'l1', at: 99, source: 'click' }]);
  assert.equal(news.categoryId, DEFAULT_CATEGORY_ID);
  assert.equal(portal.categoryId, r.categories[2].id);
  assert.equal(portal.note, 'n1');
  assert.deepEqual(portal.interval, { n: 2, unit: 'weeks' });
  assert.equal(portal.createdAt, 1000);
  assert.equal(shop.categoryId, r.categories[3].id);
  assert.equal(shop.interval, null);
  assert.ok(!r.sites.some((s) => s.id === 'old-gone'));
});

test('applySeed with no items keeps fixed categories', () => {
  assert.deepEqual(applySeed(null, []), { categories: [{ id: 'archived', name: 'Archived' }, { id: 'default', name: 'Default' }], sites: [] });
});

test('collapse state: expanded by default, toggle per category, stored list is cleaned', () => {
  assert.equal(isCollapsed(null, 'a'), false);
  assert.deepEqual(normalizeCollapsed(['a', 'a', 3, '', null]), ['a']);
  const one = toggleCollapsed(undefined, 'a');
  assert.deepEqual(one, ['a']);
  assert.equal(isCollapsed(one, 'a'), true);
  assert.equal(isCollapsed(one, 'default'), false);
  assert.deepEqual(toggleCollapsed(one, 'a'), []);
});

test('applySeed keeps a valid start date', () => {
  const r = applySeed({ items: [
    { title: 'Flex', url: 'https://example.com/flex', interval: { n: 3, unit: 'months' }, startDate: '2026-12-23' },
    { title: 'Bad', url: 'https://example.com/bad', startDate: 'soon' },
  ] }, []);
  assert.equal(r.sites[0].startDate, '2026-12-23');
  assert.equal('startDate' in r.sites[1], false);
});
