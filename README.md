By Weng (Weng Fei Fung)

![Last Commit](https://img.shields.io/github/last-commit/Siphon880gh/dailyhomepage/main)
<a target="_blank" href="https://github.com/Siphon880gh" rel="nofollow"><img src="https://img.shields.io/badge/GitHub--blue?style=social&logo=GitHub" alt="Github" data-canonical-src="https://img.shields.io/badge/GitHub--blue?style=social&logo=GitHub" style="max-width:8.5ch;"></a>
<a target="_blank" href="https://www.linkedin.com/in/weng-fung/" rel="nofollow"><img src="https://img.shields.io/badge/LinkedIn-blue?style=flat&logo=linkedin&labelColor=blue" alt="Linked-In" data-canonical-src="https://img.shields.io/badge/LinkedIn-blue?style=flat&amp;logo=linkedin&amp;labelColor=blue" style="max-width:10ch;"></a>
<a target="_blank" href="https://www.youtube.com/@WengTeachesCode/" rel="nofollow"><img src="https://img.shields.io/badge/Youtube-red?style=flat&logo=youtube&labelColor=red" alt="Youtube" data-canonical-src="https://img.shields.io/badge/Youtube-red?style=flat&amp;logo=youtube&amp;labelColor=red" style="max-width:10ch;"></a>

**Daily Homepage** is a personal start page that puts your whole morning on one screen: Google search, the sites you mean to revisit (they turn red when overdue), your links, quick notes, spaced-repetition flashcards, weather, stocks, news headlines, a learning log, and habit streaks. Your data is saved by PHP in files on the server it runs from (a copy stays in your browser for offline use). It runs as a single `index.php` with plain JavaScript and no build step.

![Dashboard](docs/screenshots/dashboard.png)

## Features

| Module | What it does |
|--------|--------------|
| **Google search** | Type and press Enter to open Google results in a new tab. |
| **Status Trackers** | Track sites, app links and reminders with an optional "remind me every N hours / days / weeks / months" interval, grouped into categories. Shows time since your last visit, and turns **red** only when a site has an interval and the last visit is older than it. A never-visited site counts from when you added it. Last visit = the latest of Chrome history, a click on the link here, or the **Visited** button. Overdue sites sort first within each category until you set a custom checker order in Configuration. See [Status Trackers](#status-trackers) below. |
| **Quick Links** | Every link opens in a new tab, including internal app links (relative paths, localhost, same host). Links have optional groups. The sliders button opens options: **List** or **Cards**, where each link is a card. Click a group heading to collapse or expand it. The grip button turns on rearranging: arrows move a section, or a link within its section. The view, collapsed groups, link order, and section order are saved. |
| **Notes** | Quick capture where the first line is the title and `#tags` are picked up automatically. Edit, pin, give a note a folder and tags, search, and filter by folder or tag. |
| **ADHD Focus Techniques** | Placed right after Notes. Five technique links (Interval hacking, Hand technique, Mosaic Notes, Music to help the brain tone in, Stickies), each with an (i) button right after its name that explains it. Web links open in a new tab; Stickies opens the Shortcuts app. The (i) next to the title explains why to keep coming back. See [ADHD Focus Techniques](#adhd-focus-techniques) below. |
| **Flashcards** | Decks and cards with **SM-2** spaced repetition (Again / Hard / Good / Easy), a due badge, a review session, and a "Nothing due" state. The search icon opens a field that finds cards whose front or back contains a word; **Quiz** or **Review** then runs on those matches. |
| **Weather** | Current conditions plus a 3-day forecast (7 days when expanded to full row) from [Open-Meteo](https://open-meteo.com/) (no key needed). City and °F/°C are configurable. |
| **Stocks** | Watchlist showing today's price vs yesterday's close and the change, from [Finnhub](https://finnhub.io/) (free key). |
| **News** | Top 10 headlines from Google News RSS, or headlines for a topic you set (no key needed). Each story has a uniform square thumbnail on the left: the article's image (found by the server from the article's `og:image`, cached per article for 24h) or, when none is found, the publisher's favicon in a neutral tile. Hovering a real image shows a larger 16:9 preview next to it (not on touch devices). |
| **Calendar** | Today, tomorrow, and the day after from one or more of your Google Calendars (private iCal addresses), each with its own color. Each day lists all-day events first, then timed events with local start–end times, title, and location. Recurring events (daily, weekly, monthly, yearly) are expanded. |
| **Learning** | Log sessions (topic, minutes, date, note). Shows this week's total and per-topic bars, and every day you studied with that day's sessions and total. Also shows how you're doing in each learning app you track on the [learning dashboard](../learning-dashboard/): behind, on pace or ahead, today's work and streak. See [Learning](#learning) below. |
| **Habits** | Dated Monday–Sunday view with week navigation, daily or every-N-days check-ins, current streaks, and red missed intervals. |
| **Customizable layout** | **Customize** lets you move modules up or down, make them wide or normal, hide or show them, and reset the layout. **Layout** chooses Mosaic (each card keeps its own height) or Even rows (cards in a row share one height). **Feature** makes the first 1, 2, or 3 cards after Search larger. Each label has an (i) that explains the control. The layout is saved in the browser. Cards can also be linked with connection lines; see [Connection lines between cards](#connection-lines-between-cards). |
| **Expand to full row** | Every card can span the whole grid row. The expand/collapse button in a card's header shows on **Weather** and **Calendar**, which have their own expanded views, and on every card except the search box while **Customize** is on. A card expanded in Customize stays full row after you leave it. The choice is saved in the browser. Expanded **Weather** keeps current conditions (with today's sunrise and sunset) on the left. On the right, **Next 24 hours** is a horizontally scrollable strip of equal columns starting with a highlighted **Now**: time (midnight shows the new day's name), icon (moon icons between sunset and sunrise), temperature on a trend line, chance of rain when it's 10% or more, and rain amount for that hour when rain is expected. ‹ › buttons page through the hours. Below it, the **7-day forecast** lists one row per day: name, icon, chance of rain, rain amount for the day when rain is expected, low, a low-to-high bar on the week's coldest-to-warmest scale (today's bar marks the current temperature), and high. See [Expanded Weather](#expanded-weather). Expanded **Calendar** switches from the list to a grid with today, tomorrow, and the day after as side-by-side columns, all-day events in a top band, and timed events on hour rows. To keep the card short, the 3-day grid shows one part of the day at a time: **Overnight** (12–7 AM), **Morning** (7 AM–12 PM), **Afternoon** (12–6 PM), or **Evening** (6 PM–12 AM), starting with the part that contains the current time. Every other part is listed as a jump button with its event count across the 3 days: earlier parts stacked above the grid (▲), later parts below (▼). Clicking one jumps straight to it; parts further from the current one are shown smaller. **Show all** stacks the full 24-hour day (taller), and **Show less** returns to the previous part. The chosen part, or Show all, is saved in the browser for that day. The all-day band always shows. |
| **Calendar month view** | When the Calendar card is expanded to full row, a **3 days \| 2 weeks \| Month** switch in its header changes between the 3-day grid, a 2-week grid (2 rows starting on the Sunday of the current week, moving 14 days with prev/next), and a month grid (weeks start Sunday, with prev/next month and **Today**). The 2-week cells are compact like the month cells (same height). Each day shows up to 3 events and a "+N more" line. Clicking a day opens a side panel with that day's hour-by-hour grid, with prev/next day arrows; × or Esc closes it. The chosen view is saved in the browser. |

Every module is on by default. Each one has its own loading, empty, and error states (with Retry), so one failing API never breaks the board. Weng is always signed in, and there is no logout in this MVP.

![Customize mode](docs/screenshots/customize.png)

![Flashcard review](docs/screenshots/flashcards-review.png)

### Notes app shortcuts

The Notes module has three labeled sections separated by spacing and dividers: **Note-taking apps**, **Organize your notes**, and **Quick notes**. Evernote and UpNote shortcuts appear in Note-taking apps with their app icons. These links open the installed desktop/mobile apps; UpNote opens All Notes. Scatter Notes and Mosaic Notes open the local organizing apps in new tabs, keeping Daily Homepage open. Each has a separate information button beside its link, divided by a vertical line: Scatter Notes explains AI grouping of captured thoughts, and Mosaic Notes explains visual organization with colored sticky notes and columns. The Quick notes section is explicitly scoped to Daily Homepage and contains quick capture, saved reminders, and their search, folder, and tag filters.

### ADHD Focus Techniques

The **ADHD Focus Techniques** card comes right after **Notes**, both in the default layout and in a saved layout that doesn't have it yet. Once it has been placed, moving it elsewhere is kept. The (i) next to the card title explains: "ADHD makes it unpredictable what your neurodivergent brain responds to day to day. A technique that works one day may not work the next, so these techniques won't work consistently. Keep coming back here to test what works for the current day."

The card lists five links, each with its own (i) button right after the name. Web links open in a new tab; Stickies opens the Shortcuts app:

- **Interval hacking** (Google Sheet): "Document yourself failing until the brain kicks in."
- **Hand technique** (Google Sheet): "Maintains awareness of the tasks you can juggle."
- **Mosaic Notes** (local app): "Laying it out on a board, categorized into columns and colors, may give you enough of a signal to choose and start a task."
- **Music to help the brain tone in** (local player, playlists filtered to `ADHD-`): "Focus music tagged ADHD- (stationary or moving), for when sound is what gets the brain to tone in."
- **Stickies** (Shortcuts): "Name sections of the monitors with stickies to keep you focused. Only if a stickies exist: CTRL+OPT+CMD+S"

The (i) buttons are separate from the links, so clicking one doesn't open the link. Only one popover is open at a time; it closes on an outside click, Esc, or a second click on the same (i). The links are fixed in the code.

![ADHD Focus Techniques with a popover open](docs/screenshots/adhd-focus.png)

### Connection lines between cards

Cards can be linked with plain lines (no arrows). A line is straight and horizontal between cards side by side, straight and vertical between stacked cards, and otherwise an elbow with rounded corners. Lines are routed through the gaps between cards and never cross another card: every visible card is treated as an obstacle, and the line takes the shortest path through the gutters with as few bends as possible, choosing which sides of the two cards to leave from and arrive at. Cards next to each other keep the straight line. Each end is a small filled dot centered on the card's border. The lines are drawn behind the cards, so even in an unusual layout a line can't cover card content. When the window is resized or the layout changes (reordering, expanding, hiding, content growing), the lines are re-routed from the cards' actual positions, so a horizontal line can become vertical or an elbow on a narrow screen.

Connections are saved in the browser as unordered pairs of module ids (settings key `layout.connections`), with no duplicates or self-links. A line is only drawn while both of its cards are visible.

To add or remove connections, turn on **Customize**:

- Each card shows small dots at the middle of its four edges. Drag from a dot onto another card to connect them; the card under the pointer is highlighted, and dropping anywhere else cancels.
- Each card also has a **Connect…** button (keyboard accessible) that opens a list of the other cards to connect to or disconnect from.
- Click a line to select it, then click the × at its middle to delete it. Esc or clicking elsewhere deselects.

Outside Customize the lines are shown but can't be clicked, and no dots or buttons appear.

#### Line colors and legend

Each line has a color from a fixed palette of seven: Pine (the default), Blue, Violet, Rose, Amber, Teal, and Slate, each with light and dark theme shades. A connection can store its color as an optional `color`; older saved pairs without one use Pine. Legend names are stored by color in `layout.lineLegend`.

While **Customize** is on and at least one connection exists, the Customize bar shows a **Lines (N)** button. It opens a **Lines** panel that lists each connection as "Card A ↔ Card B" with a row of color swatches; hovering or focusing a row highlights that line on the dashboard. Below the list, a **Legend** section lists the colors in use, each with a text field to name it. Clicking a line to select it also shows a compact swatch picker under the ×, so its color can be changed in place.

The top bar groups three compact controls on the right: a **Line legend** button (a small link icon, shown only while there are connections), the **theme** button (one button showing the current theme; clicking it opens Match system, Light, and Dark), and **Customize**. Clicking the Line legend button opens a popover with the swatch and name chips of the colors in use, so the legend never takes a row of its own. Only one popover is open at a time, and Esc, an outside click, or a second click on the button closes it. It lists only the colors in use and can't be edited there. A color without a name shows as a muted italic "Line legend". Hovering a legend chip highlights the lines of that color.

**Reset layout** clears the connections, their colors, and the legend names.

![Connection lines between cards, with the Line legend button in the top bar](docs/screenshots/connections.png)

![Customize mode: connector dots, Connect… buttons, and the Lines panel with color swatches and legend names](docs/screenshots/connections-customize.png)

### Flashcards: Open all tiles

**Archived cards.** Archived is a fixed, muted deck at the top of the deck list, hidden when empty. Its cards are excluded from global review and the due badge; you can still review or quiz them from its menu. In **Manage cards**, use the folder button beside a card to **Move to deck**, including Archived. Moving preserves review progress and schedule. Flashcards has no built-in Default deck.

**Search cards.** The search icon in the Flashcards header opens a field. Typing a word lists every card whose front or back contains it, with the deck name. **Quiz** quizzes those matches (Missed / Got it, no schedule change). **Review** reviews those matches with the usual ratings. Both follow the current review layout (1 by 1, or 3 tiles).

![All tiles modal](docs/screenshots/flashcards-all.png)

The review layout can be set to **3 at a time — tiles** (the menu next to **Start global review**). When a tile session has more than 3 tiles, an **Open all (N)** button appears next to the session summary, where N is every tile in the session. It opens a modal with all of them in a scrollable grid. The modal uses the same tiles as the card: the side chevrons step Front → Back → Rate, the Front, Back, and Rate labels jump to that side, and grading a tile there grades it in the session. Close it with the × button, Esc, or a click on the backdrop. Focus moves into the modal when it opens, stays inside it, and returns to **Open all** when it closes; the page behind doesn't scroll. With 3 or fewer tiles the button is hidden, since the card already shows them all.

## Setup

Requirements: PHP 7.4+ with `curl`, `sqlite3`, and `SimpleXML`. MAMP's PHP 7.4 has all of them. No Composer, no npm packages, no build step.

1. Put the folder under your web root. With MAMP it is served at
   `http://localhost:8888/weng/app/dailyhomepage/`.
2. Optional: copy the example env file and add your keys:
   ```bash
   cp .example.env .env   # .env is gitignored and blocked by .htaccess
   ```
3. Edit `.env`:
   ```
   FINNHUB_KEY=your_finnhub_key
   CHROME_HISTORY_PATH=          # empty = ~/Library/Application Support/Google/Chrome/Default/History
   NEWS_HL=en-US
   NEWS_GL=US
   NEWS_CEID=US:en
   GOOGLE_CALENDAR_ICS_URL=      # optional, see Calendar below
   ```
   A small dependency-free PHP loader (`server/env.php`) reads `.env`. The root `.htaccess` returns 403 for dotfiles such as `.env` and `.git` on Apache servers that allow `.htaccess` (MAMP does). Empty values fall back to these defaults.

### API keys

| Module | Provider | Key |
|--------|----------|-----|
| Weather | Open-Meteo | none |
| News | Google News RSS | none (set `NEWS_HL` / `NEWS_GL` / `NEWS_CEID` in `.env` for another edition) |
| Stocks | Finnhub `/quote` | free key from [finnhub.io/register](https://finnhub.io/register), saved as `FINNHUB_KEY` in `.env` |

Without a Finnhub key, the Stocks module shows an "add a key" message with these steps instead of an error. Keys stay on the server and are never sent to the browser.

### Calendar

The Calendar module connects a Google account and lists every calendar on it. Add any of them. They are equal: each one is shown in its own color, and none is treated as the only calendar.

1. In Google Cloud Console, enable the **Google Calendar API** and create an OAuth client (Web application).
2. On the Calendar card, open the gear. Under **Authorized redirect URIs**, add this next to the appointments callback: `http://localhost:8888/weng/app/dailyhomepage/api.php?action=google-callback`
3. Paste the Client ID and Client secret and press **Save**, then **Connect Google Calendar**.
4. **Add a calendar from this account** is a dropdown of every calendar on that account that is not shown yet. Choose one and press **Add calendar**. **Shown** is what the card displays. **Remove** takes one off.

A secret iCal address still works as a fallback (paste it in the gear, or set `GOOGLE_CALENDAR_ICS_URL` in `.env`) when no Google account calendar is added. Those pasted calendars keep a color, an on/off switch, and a delete confirmation. A single address saved by an earlier version is migrated into that list as "My calendar".

**Multiple calendars.** Events from every added calendar are merged in every view (list, 3-day grid, 2 weeks, month, and the day panel) and colored by their calendar. If one calendar fails to load, a small notice names it and the others still show.

![Calendar gear panel with two calendars](docs/screenshots/calendar-manage.png)

Optional fallback: `GOOGLE_CALENDAR_ICS_URL` in `.env`. It is used only when no calendars are saved in the app.

The server only fetches `https://calendar.google.com/...` addresses, or `https://` addresses ending in `.ics` on a public host. Anything else is rejected, so the endpoint can't be used as an open proxy. Keep this address private: anyone who has it can see that calendar. Events are shown in Pacific time (`America/Los_Angeles`). Calendar automatically refreshes every 5 minutes while the dashboard tab is visible, including the 3-day, 2-week, and month views. It catches up when you return to an overdue tab, skips hidden/disabled calendars and open calendar settings, and avoids overlapping refreshes. The server caches the feed for 5 minutes per address and date range; automatic refresh respects that cache, while the ↻ button fetches it again immediately. Google may cache its iCal feed, so changes are not guaranteed to appear within five minutes. If the address can't be fetched or parsed, the card shows the error with Retry and Change address.

**How far dates load.** Refresh loads one window for every enabled calendar: it starts on the Sunday two weeks ago and runs 56 days, including the last day. The chevron on the Refresh button opens **Load further**, with 56 days, 6 months (180 days), or 1 year (365 days). Choosing one loads that far and remembers it in this browser. The 2-week and month grids can move only inside that window. Days the refresh did not load are gray, show no events, and cannot be opened. Previous and next stay disabled when the next page would leave the window. The compact card and the 3-day grid still show today, tomorrow, and the day after.

**Expanded Calendar views.** Expanded to full row, the Calendar card has the **3 days | 2 weeks | Month** switch and splits the 3-day grid into day parts (Overnight, Morning, Afternoon, Evening). Clicking a day in the 2-week or month grid opens that day's hour-by-hour panel.

![Expanded Weather and Calendar with day parts](docs/screenshots/expanded-weather-calendar.png)

![Calendar 2 weeks view with the day panel](docs/screenshots/calendar-2weeks.png)

![Calendar month view with the day panel](docs/screenshots/calendar-month.png)

### Expanded Weather

![Expanded Weather: next 24 hours and 7-day forecast](docs/screenshots/expanded-weather.png)

The server asks Open-Meteo for 7 days and sends the hourly forecast from the current local hour onward, including rain amount for each hour and each day (cached for 10 minutes under the `weather5` key); the page drops any hours that have passed since. The compact card still shows 3 days.

### Status Trackers

![Status Trackers with example categories](docs/screenshots/status-checkers.png)

**Intervals.** "Remind me every" takes a number and a unit: **hours**, **days**, **weeks** or **months**. Leave the number blank for no reminder. A checker is due one interval after its last visit (or after it was added, if never visited). Months are calendar months, so a visit on Jan 31 is due on Feb 28/29.

**Start date.** The add/edit form has an optional **Start date**. With an interval, the schedule is the start date, then every interval after it (calendar months for months). The checker isn't due before its start date. After a visit, the next due date is the first scheduled date after that visit; a visit before the start date leaves the start date as the due date. For example, every 3 months starting Dec 23, 2026 is due Dec 23, Mar 23, Jun 23 and so on. A checker with a start date shows a small calendar icon next to its name (tooltip: "Scheduled from a start date"); the date itself isn't shown on the row. An overdue checker turns its whole row solid red. Checkers saved before units existed kept a day count; they are migrated to the same number of **days** the first time the card loads.

**Categories.** **Archived** and **Default** are fixed categories, always ordered first and second and hidden when empty. Archived uses muted styling and its checkers do not contribute to overdue alerts. Use a checker’s row menu → **Move to category…** to move it while retaining its visit history, interval, and notes. Neither fixed category can be renamed or deleted. Each category gets its own heading and table, and a category with no checkers is hidden. Click a heading to collapse or expand its table; categories start expanded, and collapsed ones are remembered in this browser. Each heading is a centered uppercase label with a divider line on each side, a chevron and the number of checkers, so it reads as a section header rather than a row. Pick a category in the add/edit form, or choose **+ New category…** there to create one. The folder button in the card header opens **Categories**, where you can rename a category or delete it. Delete asks for confirmation inline, and the category's checkers move to Default.

**Roll back done time.** Open any checker’s row menu → **Roll back done time…**. Select an earlier recorded completion, enter a past local date/time, or choose **Never done**, then select **Restore done time**. The last/due times and overdue alerts recalculate immediately. History stays intact; **Use full history again** removes the correction. Existing Chrome visits are ignored after the correction, while new visits and new completions count normally. “Never done” uses the original creation/start date for scheduling.

**Configuration.** The sliders button beside Categories and Add checker opens section and checker ordering. Use the up/down arrows to move sections or checkers within a section; each change saves automatically. Archived stays first and Default second, with both sections pinned. Their checkers can still be rearranged. Empty sections appear in Configuration but stay hidden from the main list. A custom checker order takes priority over automatic due sorting, and newly added or moved-in checkers follow the saved items.

**Private list (`private/status-checkers.json`).** Checkers that include personal details (member IDs, dates of birth, names in URLs) belong in a private file that is never committed:

1. Copy the example: `cp private/status-checkers.example.json private/status-checkers.json`.
2. Edit it. `categories` lists category names in display order; each item has a `title`, a `url` (or `text` for a reminder), an optional `note`, an optional `category` (missing = Default) and an optional `interval` such as `{ "n": 2, "unit": "weeks" }` (or `null`) and an optional `startDate` such as `"2026-12-23"`.
3. Reload the page.

`private/` is gitignored except for the example file, and `.htaccess` blocks it from the web. `api/status-checkers-seed.php` returns the file's contents and a content hash. When the hash differs from the last one imported (stored in IndexedDB), the app replaces the Status Trackers list and categories with the file, keeping the visit history of checkers whose URL is unchanged. Edits made in the app stay until the file changes again. Without the file, nothing is imported. `scripts/verify.sh` fails if `private/status-checkers.json` is tracked or not ignored, and the smoke tests and screenshots always use the example file instead of the private one.

### Learning

The manual log works as before: a topic, minutes, and optionally a day and a note. Below this week's bars, **Days you studied** lists each day you logged something (newest first) with its sessions and total minutes. It shows 7 days; **Show older days** adds 7 more.

**Learning apps** comes from the learning dashboard's stats API (`../learning-dashboard/api/stats.php`, or `LEARNING_DASHBOARD_URL` in `.env`). It lists only the apps with tracking on in the dashboard: each one's status (Behind by N, On pace, Ahead, Stalled), today's progress against its daily goal, and its streak. Apps that haven't sent progress for over a day say "as of" that day. An app appears once the dashboard has saved its progress to its files, so open the dashboard after studying in an app. The card fetches the stats at most every 2 minutes.

On the server, both apps need the same token: set `DATA_TOKEN` here and `LEARNING_TOKEN` in the dashboard's `.env` to the same value. The browser saves it once for both.

### News

Each story shows a square thumbnail: the article image, or the publisher's favicon when none is found. Hovering a real image opens a larger 16:9 preview. A story can be pinned for 24 hours or permanently; the pin popover offers to switch a 24-hour pin to permanent.

![News card with thumbnails](docs/screenshots/news-thumbnails.png)

![News thumbnail hover preview](docs/screenshots/news-hover-preview.png)

![News pin popover in its confirm state](docs/screenshots/news-pin-popover.png)

### Chrome history (visit tracking)

`api/history.php` reads Chrome's local history so that visits outside this page still count:

- It copies `~/Library/Application Support/Google/Chrome/Default/History` to a temp file (Chrome keeps the original locked), reads `urls.last_visit_time`, and deletes the copy.
- Chrome stores time in microseconds since 1601-01-01 UTC, which the endpoint converts to Unix milliseconds.
- A visit matches a tracked site when the host matches (ignoring `www.`) and the page path starts with the tracked path. A tracked `https://news.ycombinator.com/` matches any page on that site.
- To use a different Chrome profile, set `CHROME_HISTORY_PATH` in `.env` (for example `.../Chrome/Profile 1/History`).

**macOS permission:** macOS privacy protection blocks the web server from reading another app's data by default. If the Status Trackers card says *"Chrome history unavailable (macOS blocked access; give MAMP Full Disk Access)"*:

1. Open System Settings → Privacy & Security → Full Disk Access.
2. Add `/Applications/MAMP/Library/bin/httpd` (or `MAMP.app`) and turn it on.
3. Restart MAMP's servers.

Until then, the app falls back to tracking clicks on links in Status Trackers plus the **Visited** button, and shows that small notice. The endpoint only runs on your Mac, so it doesn't work when the app is hosted elsewhere.

## Usage

- **Search:** the search box is focused when the page loads. Type and press Enter.
- **Status Trackers:** use **+** to add a URL, app link or reminder, a name, an optional interval (number + hours/days/weeks/months; blank = no reminder) and a category. Open a site from its link, or press **Visited** after you've been there.
- **Notes:** type in the quick box and press ⌘↵ or **Add note**. Click a `#tag` chip or pick a folder to filter, and use ☆ to pin a note.
- **Flashcards:** **Review N due** starts a session. In the tiles layout, **Open all (N)** shows every tile in a modal. Use **Show answer**, then grade the card. Click a deck to add or remove cards. **+ Deck** creates a deck. The search icon finds cards by a word on the front or back, then **Quiz** or **Review** those matches.
- **Weather / Stocks / News:** use ⚙ to change the city and unit, the watchlist symbols, or the news topic.
- **Learning:** enter a topic and minutes, then press **Log**. Older days are under **Show older days**; app names open the app.
- **Habits:** opens to this week (Monday–Sunday). Each bubble shows its weekday and date. Use the chevrons to browse past weeks and return toward this week, or **Back to this week** to jump home. Tick today's box or click a past date to check in. One completion covers the habit's whole interval, including intervals that cross weeks. Green means done, amber means the current interval is due, and a missed interval turns brick red after its last day ends. Future dates and dates before the habit started are inactive. Use **Edit** to rename a habit, change its interval, or delete it.
- **Layout:** **Customize** → ↑ ↓ / Wide / Hide, re-add hidden modules from the bar, or **Reset layout**.

### File storage

Data is saved by PHP in `data/<store>.json.php` (one file per kind of data: settings, links, sites, notes, decks, cards, learning, habits, habitLogs) through `api/store.php`, so it is the same in every browser and other apps can read it. Each file starts with a line that exits, so a web request for it shows nothing even on servers that ignore `.htaccess`. `data/` is gitignored.

- **First run:** the first browser to connect copies its IndexedDB data into the empty files. Another browser that connects later adds only what the files don't have yet; the files win when both have the same item.
- **Browser copy:** IndexedDB keeps a copy of the files. When file storage can't be reached, the app keeps working from that copy, queues your changes, and sends them the next time it connects. A small button at the top right says when this is happening.
- **Access:** on your Mac (localhost) no token is needed. On a server, set `DATA_TOKEN` in `.env` (for example `openssl rand -hex 24`), then click **Connect file storage** at the top right and paste it once per browser. With no `DATA_TOKEN`, the server refuses file storage from anywhere but localhost and the app stays in the browser.
- `DATA_DIR` in `.env` moves the folder. The smoke test and screenshot script use their own folder (`data/ns-smoke`, `data/ns-screenshot`, via `?ns=`, which only works on localhost), so they never touch your data.

## Project structure

```
index.php              App shell (the only page)
api/                   JSON endpoints: store.php (file storage), history.php, weather.php, stocks.php, news.php, calendar.php, status-checkers-seed.php
server/                PHP helpers (.env config, file storage + token check, HTTP + cache, Chrome history, calendar ICS, providers)
assets/js/app.js       Bootstrap, layout + customize
assets/js/shell.js     Module cards with loading / error states
assets/js/db.js        Data layer: file storage, with an IndexedDB copy for offline
assets/js/lib/         Pure logic (SM-2, visit rhythm, streaks, notes, layout…), unit-tested in Node
assets/js/modules/     One file per dashboard module
.example.env           Copy to .env for API keys / paths
private/               Gitignored private data; status-checkers.example.json is the committed template
data/                  Gitignored file storage (the app's data)
.htaccess              Denies web access to dotfiles (.env, .git) and server/, tests/, scripts/, private/, data/
docs/product/          Product plan, epics, milestones
docs/prompts/          Graph + loop prompts used to build the MVP
.agents/state.json     Milestone status
```

## Verification

```bash
bash scripts/verify.sh
```

This runs `php -l` on all PHP files (using MAMP's PHP 7.4 when available), the Node built-in test runner on `tests/js`, the PHP CLI tests in `tests/php`, HTTP checks that `index.php` and every `api/*.php` return 200 with valid JSON, and a headless Chrome smoke test (`tests/smoke/smoke.mjs`, which uses the DevTools protocol over Node's built-in WebSocket). The smoke test loads the app in a fresh profile, fails on any console error, and exercises each module. To regenerate the screenshots, run `node tests/smoke/screenshot.mjs`.
