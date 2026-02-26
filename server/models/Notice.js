const mongoose = require('mongoose');

/**
 * MongoDB schema for ICE Futures U.S. Exchange Notices.
 * noticeId is a compound string "<date>::<title>" used for deduplication.
 */
const noticeSchema = new mongoose.Schema({
    noticeId: {
        type: String,
        unique: true,
        required: true,
    },
    title: {
        type: String,
        default: 'Untitled Notice',
    },
    date: {
        type: String,
        default: '',
    },
    url: {
        type: String,
        default: 'https://www.theice.com/futures-us/notices',
    },
    processedAt: {
        type: Date,
        default: Date.now,
    },
});

module.exports = mongoose.model('Notice', noticeSchema);
