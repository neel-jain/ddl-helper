require('dotenv').config();
const { Client, GatewayIntentBits } = require('discord.js');
const { google } = require('googleapis');
const fs = require('fs');

// ---- Config ----
// Add your per-person channel names here, or leave empty to monitor ALL channels
const MONITORED_CHANNELS = [
    'live-links'
];

const SHEET_TAB = 'Sheet1';

// ---- Google Sheets Auth ----
const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_CREDENTIALS_PATH));
const auth = new google.auth.GoogleAuth({
  credentials,
  scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});
const sheets = google.sheets({ version: 'v4', auth });

// ---- URL Regex ----
const URL_REGEX = /https?:\/\/(www\.)?[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_+.~#?&/=]*)/gi;

// ---- Append to Google Sheet ----
async function appendLinks(rows) {
  await sheets.spreadsheets.values.append({
    spreadsheetId: process.env.SPREADSHEET_ID,
    range: `${SHEET_TAB}!A:D`,
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody: {
      values: rows,
    },
  });
}

// ---- Set up header row if sheet is empty ----
async function ensureHeaders() {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: process.env.SPREADSHEET_ID,
    range: `${SHEET_TAB}!A1:D1`,
  });

  const firstRow = res.data.values?.[0];
  if (!firstRow || firstRow[0] !== 'Timestamp') {
    await sheets.spreadsheets.values.update({
      spreadsheetId: process.env.SPREADSHEET_ID,
      range: `${SHEET_TAB}!A1:D1`,
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [['Timestamp', 'Username', 'Channel', 'Link']],
      },
    });
    console.log('Header row added to sheet.');
  }
}

// ---- Discord Bot ----
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

client.once('ready', async () => {
  console.log(`✅ Logged in as ${client.user.tag}`);
  await ensureHeaders();
});

client.on('messageCreate', async (message) => {
  // Ignore bots
  if (message.author.bot) return;

  // Filter to monitored channels (if list is set)
  if (
    MONITORED_CHANNELS.length > 0 &&
    !MONITORED_CHANNELS.includes(message.channel.name)
  ) return;

  // Extract all URLs from the message
  const links = message.content.match(URL_REGEX);
  if (!links) return;

  const timestamp = new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' });
  const username = message.author.username;
  const channelName = message.channel.name;

  const rows = links.map((link) => [timestamp, username, channelName, link]);

  try {
    await appendLinks(rows);
    console.log(`✅ Logged ${rows.length} link(s) from ${username} in #${channelName}`);
  } catch (err) {
    console.error('❌ Failed to write to sheet:', err.message);
  }
});

client.login(process.env.DISCORD_TOKEN);