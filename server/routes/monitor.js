const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Notice = require('../models/Notice');
const teamsService = require('../services/teams');
const iceScraperService = require('../services/iceScraper');

// Helper to check if MongoDB is connected
function isDbConnected() {
    return mongoose.connection.readyState === 1;
}

/**
 * GET /api/logs
 * Returns the last 50 processed ICE notices from the database, newest first.
 */
router.get('/logs', async (req, res) => {
    if (!isDbConnected()) {
        return res.json({ success: true, count: 0, data: [], dbStatus: 'disconnected' });
    }
    try {
        const logs = await Notice.find({})
            .sort({ processedAt: -1 })
            .limit(50);
        res.json({ success: true, count: logs.length, data: logs });
    } catch (error) {
        res.json({ success: true, count: 0, data: [], error: error.message });
    }
});

/**
 * GET /api/status
 * Returns system status: uptime, MongoDB connection state, and notice count.
 */
router.get('/status', async (req, res) => {
    const dbConnected = isDbConnected();
    let totalNotifications = 0;
    let lastNotificationAt = null;

    if (dbConnected) {
        try {
            totalNotifications = await Notice.countDocuments({});
            const latestNotice = await Notice.findOne({}).sort({ processedAt: -1 });
            lastNotificationAt = latestNotice ? latestNotice.processedAt : null;
        } catch (e) {
            // DB query failed, continue with defaults
        }
    }

    res.json({
        success: true,
        status: 'running',
        dbStatus: dbConnected ? 'connected' : 'disconnected - check IP whitelist in MongoDB Atlas',
        uptime: process.uptime(),
        totalNotificationsSent: totalNotifications,
        lastNotificationAt,
        teamsWebhookConfigured: !!process.env.TEAMS_WEBHOOK_URL,
        iceMonitorConfigured: true, // No API key needed — always available
    });
});

/**
 * POST /api/test-notification
 * Sends a FAKE test ICE notice notification to Teams.
 */
router.post('/test-notification', async (req, res) => {
    const fakeNotice = {
        id: 'TEST_' + Date.now(),
        title: '🧪 TEST — FCOJ Futures Daily Price Limit Reverts to 10 Cents Per Pound',
        date: new Date().toDateString(),
        url: 'https://www.theice.com/futures-us/notices',
    };

    try {
        await teamsService.sendToTeams(fakeNotice);
        res.json({ success: true, message: 'Test notification sent to Teams!', notice: fakeNotice });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * POST /api/sync-now
 * Immediately scrapes ICE notices and sends any NEW ones to Teams.
 * Same logic as the cron job but triggered manually from the dashboard.
 */
router.post('/sync-now', async (req, res) => {
    console.log(`\n[MANUAL SYNC] 🔄 ICE Notices check triggered at ${new Date().toLocaleTimeString()}`);
    try {
        const notices = await iceScraperService.fetchNotices();

        if (!notices || notices.length === 0) {
            return res.json({
                success: true,
                message: 'No notices found on the ICE page right now.',
                sent: 0,
                found: 0,
            });
        }

        let sent = 0;
        let skipped = 0;

        for (const notice of notices) {
            const isNew = await iceScraperService.saveIfNew(notice);
            if (isNew) {
                await teamsService.sendToTeams(notice);
                console.log(`[MANUAL SYNC] ✅ Notification sent for: "${notice.title}"`);
                sent++;
            } else {
                console.log(`[MANUAL SYNC] ⏭️  Already processed: "${notice.title}"`);
                skipped++;
            }
        }

        res.json({
            success: true,
            message: `Sync complete! Sent ${sent} new notification(s). Skipped ${skipped} already seen.`,
            found: notices.length,
            sent,
            skipped,
        });
    } catch (error) {
        console.error('[MANUAL SYNC] ❌ Error:', error.message);
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * DELETE /api/logs
 * Clears ALL notice logs from the database.
 */
router.delete('/logs', async (req, res) => {
    try {
        const result = await Notice.deleteMany({});
        res.json({ success: true, message: `Deleted ${result.deletedCount} records.` });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;
