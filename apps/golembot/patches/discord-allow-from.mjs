#!/usr/bin/env node
/*
 * Patch the installed golembot so the bot listens only to the Discord accounts
 * listed in `channels.discord.allowFrom` (user ids, as strings), and so a
 * listed bot's messages are seen without being answered.
 *
 * Why (Bart, 2026-12-04): "set Stray so it only responds to and listens to you,
 * Claudia, and me, Bart, and also this Luke person", then "Make it so strays
 * can see your messages on discord". Stock golembot hears every human in every
 * channel it can see and drops every bot at the door.
 *
 * With a non-empty allowFrom:
 *   - a human not on the list is dropped before anything else happens (no
 *     first check, no history line);
 *   - a bot on the list (Claudia) is delivered marked senderType 'bot'. The
 *     gateway puts its line in the channel history, so the next job and the
 *     first check both see what it said, and stops there unless the message
 *     @mentions this bot. Claudia's ordinary replies never start a job;
 *   - the bot never hears itself.
 * Without allowFrom the stock behaviour stays: all humans, no bots.
 *
 * Two files: channels/discord.js and gateway.js. Idempotent per file. Re-run
 * after every `npm i -g golembot` (setup-mini.sh does it).
 */
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

const FILE = process.argv[2]
  || '/opt/homebrew/lib/node_modules/golembot/dist/channels/discord.js';
const GATEWAY = process.argv[3] || join(dirname(dirname(FILE)), 'gateway.js');
const MARKER = 'golembot-discord-allow-from-patch-v2';

function patch(file, label, pairs) {
  if (!existsSync(file)) { console.error(`not found: ${file}`); process.exit(1); }
  let src = readFileSync(file, 'utf8');
  if (src.includes(MARKER)) { console.log(`${label}: already patched (allow-from)`); return; }
  for (const [old, neu, what] of pairs) {
    if (!src.includes(old)) { console.error(`allow-from: anchor "${what}" not found in ${label}; golembot changed, re-anchor the patch`); process.exit(1); }
    src = src.replace(old, neu);
  }
  copyFileSync(file, file + '.pre-allow-from-v2');
  writeFileSync(file, src);
  console.log(`${label}: patched (allow-from)`);
}

patch(FILE, 'channels/discord.js', [
  [
    `        this.client.on('messageCreate', async (message) => {
            if (message.author.bot)
                return;`,
    `        this.client.on('messageCreate', async (message) => {
            // ${MARKER}: only the listed accounts are heard.
            const allowFrom = Array.isArray(this.config.allowFrom) ? this.config.allowFrom.map(String) : [];
            if (allowFrom.length) {
                if (message.author.id === botId || !allowFrom.includes(message.author.id))
                    return;
            }
            else if (message.author.bot)
                return;`,
    'messageCreate',
  ],
  [
    `                mentioned,
                raw: message,`,
    `                mentioned,
                senderType: message.author.bot ? 'bot' : undefined,
                raw: message,`,
    'onMessage',
  ],
]);

patch(GATEWAY, 'gateway.js', [
  [
    `        const mentioned = detectMention(msg.text, config.name) || !!msg.mentioned;`,
    `        const mentioned = detectMention(msg.text, config.name) || !!msg.mentioned;
        // ${MARKER}: another bot's line is seen (it is in the history above) but
        // starts nothing unless it @mentions this bot.
        if (msg.senderType === 'bot' && !mentioned)
            return;`,
    'mentioned',
  ],
]);
