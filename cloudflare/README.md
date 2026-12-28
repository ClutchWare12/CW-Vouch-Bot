# CW-Vouch-Bot on Cloudflare

This folder is the production deployment root. The original Node bot remains at the repository root for rollback. Keep only one process connected.

Use Node 22.13+ and Wrangler 4. Run npm ci, node --test test.mjs http.test.mjs and npx wrangler deploy --keep-vars from this directory. Open [health](https://cw-vouch-bot.kenziesammons592.workers.dev/health) after deployment to check registration and signed ping status. The Discord interactions endpoint is the Worker URL with /discord in place of /health. The bot can appear offline. An alarm runs the scheduled jobs and website heartbeat. Keep the SQLite Durable Object class and instance name stable to preserve data. Set PAUSED=true and clear the Discord interactions endpoint before starting another copy.

Store TOKEN, GUILD_ID, CW_BRIDGE_URL and CW_BRIDGE_SECRET as production secrets. Also set CLIENT_ID. Use /vouch-export to back up the new records.

No historical Railway JSON records were available to import at deployment. Do not commit customer data or credentials.
