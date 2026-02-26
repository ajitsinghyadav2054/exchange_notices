const axios = require('axios');

/**
 * Send an ICE Exchange Notice notification to MS Teams
 * via the Power Automate "Volume Alerts" group webhook.
 *
 * Uses the Adaptive Card format expected by the
 * "Send webhook alerts to a chat" Power Automate template.
 */
async function sendToTeams(notice) {
    const webhookUrl = process.env.TEAMS_WEBHOOK_URL;

    if (!webhookUrl) {
        console.warn('  ⚠️  MS Teams Webhook URL not configured in .env');
        return;
    }

    const noticeTitle = notice.title || 'Untitled Notice';
    const noticeDate = notice.date || new Date().toDateString();
    const noticeUrl = notice.url || 'https://www.theice.com/futures-us/notices';

    // Adaptive Card payload for Power Automate workflow webhook
    const payload = {
        type: 'message',
        attachments: [
            {
                contentType: 'application/vnd.microsoft.card.adaptive',
                contentUrl: null,
                content: {
                    '$schema': 'http://adaptivecards.io/schemas/adaptive-card.json',
                    type: 'AdaptiveCard',
                    version: '1.4',
                    body: [
                        {
                            type: 'TextBlock',
                            text: '🔔 New ICE Exchange Notice!',
                            weight: 'Bolder',
                            size: 'Medium',
                            color: 'Accent',
                        },
                        {
                            type: 'TextBlock',
                            text: noticeTitle,
                            wrap: true,
                            spacing: 'Medium',
                        },
                        {
                            type: 'FactSet',
                            facts: [
                                { title: 'Date', value: noticeDate },
                                { title: 'Source', value: 'ICE Futures U.S. – Exchange Notices' },
                            ],
                        },
                    ],
                    actions: [
                        {
                            type: 'Action.OpenUrl',
                            title: 'View Notice on ICE',
                            url: noticeUrl,
                        },
                    ],
                },
            },
        ],
    };

    try {
        const response = await axios.post(webhookUrl, payload, {
            headers: { 'Content-Type': 'application/json' },
        });
        console.log(`  📨 Teams response: ${response.status}`);
    } catch (error) {
        console.error(
            '  ❌ Teams Notification Error:',
            error.response ? JSON.stringify(error.response.data) : error.message
        );
        throw error;
    }
}

module.exports = { sendToTeams };
