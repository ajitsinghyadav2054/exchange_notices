require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const cron = require('node-cron');
const iceScraperService = require('./services/iceScraper');
const teamsService = require('./services/teams');
const monitorRoutes = require('./routes/monitor');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5000;

// ─────────────────────────────────────────────
// MongoDB Connection
// ─────────────────────────────────────────────
mongoose.connect(process.env.MONGODB_URI)
  .then(() => console.log('✅ Connected to MongoDB'))
  .catch(err => console.error('❌ MongoDB connection error:', err));

// ─────────────────────────────────────────────
// API Routes
// All dashboard/monitor routes are prefixed with /api
// ─────────────────────────────────────────────
app.use('/api', monitorRoutes);

// Simple root health check
app.get('/', (req, res) => {
  res.json({ message: 'ICE Notices Monitor Server is running 🚀' });
});

// ─────────────────────────────────────────────
// Background Job: Check ICE Notices every 5 minutes
// Cron syntax: '*/5 * * * *' = every 5 minutes
// Web scraping has no API cost or rate limit restrictions.
// ─────────────────────────────────────────────
cron.schedule('*/5 * * * *', async () => {
  console.log(`\n[${new Date().toLocaleTimeString()}] 🔄 Running ICE Notices Sync...`);
  try {
    const notices = await iceScraperService.fetchNotices();

    if (notices && notices.length > 0) {
      let sent = 0;
      for (const notice of notices) {
        const isNew = await iceScraperService.saveIfNew(notice);
        if (isNew) {
          await teamsService.sendToTeams(notice);
          console.log(`  ✅ Notification sent for: "${notice.title}"`);
          sent++;
        } else {
          console.log(`  ⏭️  Already processed: "${notice.title}"`);
        }
      }
      if (sent === 0) console.log('  ℹ️  No NEW notices found this cycle.');
    } else {
      console.log('  ℹ️  No notices returned from ICE page.');
    }
  } catch (error) {
    console.error('  ❌ Error in ICE cron job:', error.message);
  }
});

// ─────────────────────────────────────────────
// Start Server
// ─────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀 Server running on http://localhost:${PORT}`);
  console.log(`📊 Dashboard API:   http://localhost:${PORT}/api/status`);
  console.log(`📋 Logs API:        http://localhost:${PORT}/api/logs`);
  console.log(`🧪 Test Teams:      POST http://localhost:${PORT}/api/test-notification`);
  console.log(`🔄 Cron schedule:   every 5 minutes\n`);
});
