const axios = require('axios');
const Notice = require('../models/Notice');

/**
 * ICE Futures U.S. Exchange Notices API
 * This is the real API behind the ICE website's notices page.
 * Returns JSON with { totalCount, results: [{ title, pubDate, url, rules }] }
 */
const ICE_API_URL = 'https://www.ice.com/api/site-search/search/websitenotices';

/**
 * Fetch exchange notices from the ICE API.
 * Returns an array of notice objects: { id, title, date, url }
 */
async function fetchNotices() {
    const currentYear = new Date().getFullYear();

    try {
        console.log(`  🌐 Fetching ICE notices from API for year ${currentYear}...`);

        const response = await axios.post(ICE_API_URL, null, {
            params: {
                searchCollections: 'futures_us_exchange_notice',
                year: currentYear,
                filterToken: '',
                max: 100,
                offset: 0,
                pageNumber: 1,
                sortOrder: 'down',
                sortType: 'pubDate',
            },
            headers: {
                'Accept': 'application/json',
                'Origin': 'https://www.ice.com',
                'Referer': 'https://www.ice.com/futures-us/notices',
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            },
            timeout: 15000,
        });

        const data = response.data;
        const results = data.results || [];

        console.log(`  ✅ ICE API responded. Total notices: ${data.totalCount}, fetched: ${results.length}`);

        // Map API results to our notice format
        const notices = results.map((item) => {
            const title = item.title || 'Untitled Notice';
            const date = item.pubDate || new Date().toDateString();
            const url = item.url || 'https://www.ice.com/futures-us/notices';
            const id = `${date}::${title}`; // unique ID for deduplication

            return { id, title, date, url };
        });

        console.log(`  📋 Parsed ${notices.length} notice(s) from ICE API.`);
        return notices;

    } catch (error) {
        if (error.response) {
            console.error(`  ❌ ICE API Error [${error.response.status}]:`, error.response.statusText);
        } else {
            console.error('  ❌ ICE API Network Error:', error.message);
        }
        return [];
    }
}

/**
 * Save a notice to the DB if it hasn't been seen before (deduplication).
 * Returns true  → it's NEW (caller should send Teams notification)
 * Returns false → already processed, skip it
 */
async function saveIfNew(noticeData) {
    try {
        const { id: noticeId, title, date, url } = noticeData;

        if (!noticeId) {
            console.warn('  ⚠️  Notice has no ID, skipping.');
            return false;
        }

        const existing = await Notice.findOne({ noticeId });
        if (existing) return false;

        const newNotice = new Notice({ noticeId, title, date, url });
        await newNotice.save();
        return true;

    } catch (error) {
        // Duplicate key error (race condition) — treat as "already seen"
        if (error.code === 11000) return false;
        console.error('  ❌ Database Error (saveIfNew):', error.message);
        return false;
    }
}

module.exports = { fetchNotices, saveIfNew };
