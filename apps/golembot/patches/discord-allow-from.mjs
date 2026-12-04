#!/usr/bin/env node
/*
 * Patch the installed golembot Discord adapter so the bot listens only to the
 * accounts listed in `channels.discord.allowFrom` (Discord user ids, as strings).
 *
 * Why (Bart, 2026-12-04): "set Stray so it only responds to and listens to you,
 * Claudia, and me, Bart, and also this Luke person". Stock golembot hears every
 * human in every channel it can see and drops every bot at the door.
 *
 * With a non-empty allowFrom:
 *   - a human not on the list is dropped before anything else happens (no
 *     triage call, no history line);
 *   - a bot on the list (Claudia) gets through only when its message @mentions
 *     this bot, so Claudia's ordinary replies to people never wake it;
 *   - the bot never hears itself.
 * Without allowFrom the stock behaviour stays: all humans, no bots.
 *
 * Idempotent. Re-run after every `npm i -g golembot` (setup-mini.sh does it).
 */
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';

const FILE = process.argv[2]
  || '/opt/homebrew/lib/node_modules/golembot/dist/channels/discord.js';
const MARKER = 'golembot-discord-allow-from-patch';

if (!existsSync(FILE)) { console.error(`not found: ${FILE}`); process.exit(1); }
let src = readFileSync(FILE, 'utf8');
if (src.includes(MARKER)) { console.log('channels/discord.js: already patched (allow-from)'); process.exit(0); }

const OLD = `        this.client.on('messageCreate', async (message) => {
            if (message.author.bot)
                return;`;
const NEW = `        this.client.on('messageCreate', async (message) => {
            // ${MARKER}: only the listed accounts are heard.
            const allowFrom = Array.isArray(this.config.allowFrom) ? this.config.allowFrom.map(String) : [];
            if (allowFrom.length) {
                if (message.author.id === botId || !allowFrom.includes(message.author.id))
                    return;
                if (message.author.bot && !new RegExp(\`<@!?\${botId}>\`).test(message.content || ''))
                    return;
            }
            else if (message.author.bot)
                return;`;

if (!src.includes(OLD)) { console.error('allow-from: anchor not found; golembot changed, re-anchor the patch'); process.exit(1); }
copyFileSync(FILE, FILE + '.pre-allow-from');
writeFileSync(FILE, src.replace(OLD, NEW));
console.log('channels/discord.js: patched (allow-from)');
