import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTags, splitTags, filterNotes, sortNotes, collectFolders, collectTags } from '../../assets/js/lib/notes.js';

test('parseTags finds unique lowercase hashtags, ignores mid-word #', () => {
  assert.deepEqual(parseTags('Idea #PHP and #php, also #sqlite_3 but not a#b'), ['php', 'sqlite_3']);
  assert.deepEqual(parseTags(''), []);
});
test('splitTags handles commas, spaces, #', () => {
  assert.deepEqual(splitTags('#work, ideas  Work'), ['work', 'ideas']);
});
const notes = [
  { id: 1, title: 'Alpha', body: 'chrome history', tags: ['dev'], folder: 'Work', pinned: false, updatedAt: 3 },
  { id: 2, title: 'Beta', body: 'groceries', tags: ['home'], folder: 'Home', pinned: true, updatedAt: 1 },
  { id: 3, title: 'Gamma', body: 'SM-2 notes', tags: ['dev', 'learn'], folder: 'Work', pinned: false, updatedAt: 5 },
];
test('filterNotes by query, folder, tag', () => {
  assert.deepEqual(filterNotes(notes, { query: 'CHROME' }).map((n) => n.id), [1]);
  assert.deepEqual(filterNotes(notes, { folder: 'Work' }).map((n) => n.id), [1, 3]);
  assert.deepEqual(filterNotes(notes, { tag: 'dev', query: 'sm-2' }).map((n) => n.id), [3]);
  assert.equal(filterNotes(notes, {}).length, 3);
});
test('sortNotes pinned first then newest', () => {
  assert.deepEqual(sortNotes(notes).map((n) => n.id), [2, 3, 1]);
});
test('collect folders and tags', () => {
  assert.deepEqual(collectFolders(notes), ['Home', 'Work']);
  assert.deepEqual(collectTags(notes), ['dev', 'home', 'learn']);
});
