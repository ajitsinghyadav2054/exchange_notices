# ICE Exchange Notices Monitor — Implementation Plan

## Overview

This document describes **all the changes** required to replace the existing **Twitter (X) monitoring system** with a **website scraper** that monitors the **ICE Futures U.S. Exchange Notices page** (`https://www.theice.com/futures-us/notices`) for new notices and sends Teams notifications to the **Volume Alerts** group via the existing Power Automate webhook.

---

## What Is Being Changed

| Area | Before (Twitter) | After (ICE Website Monitor) |
|---|---|---|
| Data source | Twitter API (GetXAPI) | ICE Exchange Notices webpage (web scraping) |
| Trigger | New #cocoa tweet | New exchange notice on ICE website |
| Notification content | Tweet text + tweet ID + link to tweet | Notice title + date + link to notice |
| Environment variable | `TWITTER_BEARER_TOKEN` | Removed (not needed) |
| Cron schedule | Daily at 9:00 AM | Every 30 minutes (configurable) |
| DB stored field | Tweet ID | Notice title + date (for deduplication) |
| Dashboard label | "Twitter Sync" | "ICE Notices Sync" |

---

## Files to Be Changed

### 1. `server/services/twitter.js` → **REPLACED** with `server/services/iceScraper.js`

**Action**: Delete `twitter.js` and create a new file `iceScraper.js`.

**What the new file does**:
- Uses `axios` to fetch the HTML of `https://www.theice.com/futures-us/notices`
- Uses `cheerio` (jQuery-like HTML parser) to extract exchange notice entries from the page
- Each notice has a **date** and a **title/link**
- Returns a list of notice objects: `{ id, title, date, url }`

**Key logic**:
```javascript
// Fetch and parse ICE Notices page
const response = await axios.get('https://www.theice.com/futures-us/notices');
const $ = cheerio.load(response.data);

// Extract notices from the table rows
const notices = [];
$('table tbody tr').each((i, row) => {
    const date  = $(row).find('td').eq(0).text().trim();
    const title = $(row).find('td a').text().trim();
    const href  = $(row).find('td a').attr('href');
    const url   = href ? `https://www.theice.com${href}` : 'https://www.theice.com/futures-us/notices';
    const id    = `${date}::${title}`;  // unique ID for deduplication
    if (title && date) notices.push({ id, title, date, url });
});
return notices;
```

**Package to install**: `cheerio`
```
npm install cheerio   (inside server/)
```

---

### 2. `server/models/Tweet.js` → **REPLACED** with `server/models/Notice.js`

**Action**: Delete `Tweet.js` and create `Notice.js`.

**New schema** stores ICE notice records instead of tweets:
```javascript
const mongoose = require('mongoose');
const noticeSchema = new mongoose.Schema({
    noticeId:    { type: String, unique: true, required: true },  // "<date>::<title>"
    title:       String,
    date:        String,
    url:         String,
    processedAt: { type: Date, default: Date.now }
});
module.exports = mongoose.model('Notice', noticeSchema);
```

---

### 3. `server/services/teams.js` → **UPDATED**

**Action**: Modify `sendToTeams()` to accept an ICE notice object instead of a tweet.

**Changes**:
- Remove all tweet-specific fields (`tweetId`, `tweetUrl` pointing to twitter.com)
- Replace with notice fields: `title`, `date`, `url` (link to the ICE page)
- Update the Adaptive Card title from `"🔔 New #cocoa Tweet Detected!"` to `"🔔 New ICE Exchange Notice!"`
- Update the FactSet to show `Notice Date` instead of `Tweet ID`
- Change the action button from `"View Tweet on X/Twitter"` to `"View Notice on ICE"`

**Updated card structure**:
```javascript
body: [
    { type: "TextBlock", text: "🔔 New ICE Exchange Notice!", weight: "Bolder", size: "Medium", color: "Accent" },
    { type: "TextBlock", text: notice.title, wrap: true, spacing: "Medium" },
    { type: "FactSet", facts: [
        { title: "Date",   value: notice.date },
        { title: "Source", value: "ICE Futures U.S. – Exchange Notices" }
    ]}
],
actions: [
    { type: "Action.OpenUrl", title: "View Notice on ICE", url: notice.url }
]
```

---

### 4. `server/routes/monitor.js` → **UPDATED**

**Action**: Replace all Twitter references with ICE scraper references.

**Changes**:
- Remove: `const twitterService = require('../services/twitter');`
- Add: `const iceScraperService = require('../services/iceScraper');`
- Remove: `const Tweet = require('../models/Tweet');`
- Add: `const Notice = require('../models/Notice');`
- Update **`GET /api/logs`**: query `Notice` model instead of `Tweet` model; return `noticeId`, `title`, `date`, `url`, `processedAt`
- Update **`GET /api/status`**: 
  - Remove `twitterConfigured: !!process.env.TWITTER_BEARER_TOKEN`
  - Add `iceMonitorConfigured: true` (always true, no API key needed)
  - Rename `totalNotificationsSent` to count from `Notice` collection
- Update **`POST /api/test-notification`**: Send a fake notice structure instead of a fake tweet
- Update **`POST /api/sync-now`**: Call `iceScraperService.fetchNotices()` and `iceScraperService.saveIfNew()` instead of `twitterService.*`
- Update **`DELETE /api/logs`**: Call `Notice.deleteMany({})` instead of `Tweet.deleteMany({})`

---

### 5. `server/index.js` → **UPDATED**

**Action**: Replace Twitter cron job with ICE scraper cron job.

**Changes**:
- Remove: `const twitterService = require('./services/twitter');`
- Add: `const iceScraperService = require('./services/iceScraper');`
- Remove health check message referencing Twitter API token
- Update the **cron schedule**: Change from `'0 9 * * *'` (once daily at 9am) to `'*/30 * * * *'` (every 30 minutes). ICE notices can appear at any time during business hours, and website scraping doesn't have API rate limit costs.
- Update cron job body to call `iceScraperService.fetchNotices()` and loop through them the same way
- Update log messages from `"Twitter Sync"` to `"ICE Notices Sync"`
- Update startup console logs to remove Twitter/tweet references

---

### 6. `server/.env` → **UPDATED**

**Action**: Remove the `TWITTER_BEARER_TOKEN` environment variable (no longer needed).

**Keep**:
- `PORT=5000`
- `MONGODB_URI=...` (unchanged)
- `TEAMS_WEBHOOK_URL=...` (unchanged – same Volume Alerts webhook)

**Remove**:
- `TWITTER_BEARER_TOKEN=...`
- `POLLING_INTERVAL=86400000`

**Add**:
```
SCRAPE_INTERVAL_MINUTES=30
ICE_NOTICES_URL=https://www.theice.com/futures-us/notices
```

---

### 7. `client/src/App.jsx` → **UPDATED**

**Action**: Update the React dashboard UI to reflect ICE website monitoring.

**Changes**:

**a) Header**:
- Icon: Change 🍫 to 📋 (or 📊)
- Title: `"ICE Notices Monitor Dashboard"`
- Subtitle: `"Monitoring ICE Futures U.S. Exchange Notices → Microsoft Teams"`

**b) Config badges row**:
- Remove `"Twitter API Token"` badge (since no API key required)
- Keep `"Teams Webhook"` badge
- Add `"ICE Website"` badge (always green ✅ — scraping needs no credentials)

**c) Sync button**:
- Change label from `"🐦 Run Twitter Sync Now"` to `"🔍 Check ICE Notices Now"`

**d) Notification Log Table columns**:
- Column 1: Change `"Tweet ID"` → `"Notice Date"`
- Column 2: Keep `"Content"` (now shows notice title)
- Column 3: Keep `"Processed At"`
- Add a clickable link on each row that opens the notice URL

**e) Status check**:
- Remove check for `twitterConfigured`
- Add check for `iceMonitorConfigured`

---

### 8. `server/package.json` → **UPDATED**

**Action**: Add `cheerio` as a dependency; remove any Twitter-specific packages if present.

```json
"dependencies": {
    "axios": "...",
    "cheerio": "^1.0.0",    ← ADD THIS
    "cors": "...",
    "dotenv": "...",
    "express": "...",
    "mongoose": "...",
    "node-cron": "..."
}
```

Install command:
```bash
cd server
npm install cheerio
```

---

## Summary of Implementation Steps (in order)

1. **Install `cheerio`** in the server: `cd server && npm install cheerio`
2. **Create** `server/services/iceScraper.js` (fetch + parse ICE notices page + deduplication save)
3. **Create** `server/models/Notice.js` (new MongoDB schema for notices)
4. **Update** `server/services/teams.js` (new Adaptive Card layout for ICE notices)
5. **Update** `server/routes/monitor.js` (swap Tweet → Notice, twitterService → iceScraperService)
6. **Update** `server/index.js` (swap cron job to use iceScraperService, update schedule to every 30 min)
7. **Update** `server/.env` (remove Twitter token, add ICE URL variable)
8. **Update** `client/src/App.jsx` (rename labels, update columns, remove Twitter references)
9. **Delete** old files: `server/services/twitter.js`, `server/models/Tweet.js`

---

## No Changes Required

- `client/src/index.css` — styling stays the same
- `client/index.html` — no changes
- `client/vite.config.js` — no changes
- `server/package.json` scripts — no changes (just one new dependency)
- MongoDB Atlas connection — no changes
- Teams webhook URL — **no changes** (same `TEAMS_WEBHOOK_URL` for Volume Alerts group)

---

## How It Will Work End-to-End

```
Every 30 minutes (cron job)
        ↓
iceScraper.fetchNotices()
        ↓
Scrape https://www.theice.com/futures-us/notices
        ↓
Parse HTML → extract [{ id, title, date, url }]
        ↓
For each notice → check MongoDB (Notice collection)
        ↓
If NEW → save to MongoDB + call teamsService.sendToTeams(notice)
        ↓
POST Adaptive Card → Power Automate Webhook → Volume Alerts Teams group
        ↓
If ALREADY SEEN → skip (deduplication)
```

---

## Expected Teams Notification Card (after change)

```
🔔 New ICE Exchange Notice!

FCOJ Futures Daily Price Limit Reverts to 10 Cents Per Pound

Date:   Feb 23 2026
Source: ICE Futures U.S. – Exchange Notices

[View Notice on ICE]   ← clickable button opening the ICE page
```
