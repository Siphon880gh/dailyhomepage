// Module registry. Contract: { id, title, defaultWide?, onTitleClick?, titleClickLabel?, render(container, ctx) } where render may be async.
// ctx: { db, config, api(path, options), refresh(), reload(), setTools(...els), notify(id) }
import search from './search.js';
import links from './links.js';
import sites from './sites.js';
import notes from './notes.js';
import adhd from './adhd.js';
import selfcare from './selfcare.js';
import flashcards from './flashcards.js';
import weather from './weather.js';
import stocks from './stocks.js';
import news from './news.js';
import learning from './learning.js';
import habits from './habits.js';
import calendar from './calendar.js';

export const MODULES = [search, sites, links, notes, adhd, selfcare, flashcards, weather, stocks, news, calendar, learning, habits];
