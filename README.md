# Open-FiestaSMP Status

Upptime status page and GitHub Actions checks for FiestaSMP. The monitor runs on GitHub-hosted runners and does not depend on the game servers or the Oracle/Luna hosts to keep the page online.

Status page: https://open-fiestasmp.github.io/status/

## Monitors

- FiestaSMP Java through the Oracle proxy: Minecraft Server List Ping at fiesta.debarkak.xyz:25565.
- FiestaSMP Bedrock / Geyser through the Oracle proxy: RakNet Unconnected Ping at fiesta.debarkak.xyz:19132.
- Luna Java and Bedrock endpoints: the same protocol checks at 157.173.204.104 ports 25565 and 19132.
- Website, News, Updates, Connection Test, Fiesta Login, and BlueMap: HTTP checks against the verified URLs in .upptimerc.yml.

There are no separate public health endpoints for the loopback Paper and queue backends. Their listeners are reachable only from Oracle, and the main and queue backends share the public proxy path. The public Java/Bedrock checks therefore report the player-facing proxy path, not independent backend health.

Oracle/Luna UDP 19133 did not answer the RakNet check and is not presented as a healthy Bedrock service. The Arcade and queue hostnames did not resolve during endpoint verification, so they are not included.

## GitHub Settings

1. Keep the repository public so the Upptime page can read status and incident data through the GitHub API.
2. In Settings → Actions → General, allow GitHub Actions and set the workflow token to read and write permissions. Individual workflows request only contents and issues access.
3. In Settings → Pages, select Deploy from a branch, then select gh-pages and /(root). The Static Site workflow creates that branch on its first successful run.
4. Add the DISCORD_WEBHOOK_URL repository secret for outage and recovery notifications. Without it, status checks and issues still work.

The custom Java/RakNet workflow runs every five minutes and can also be started manually. The status page checks for new results every 10 seconds. Its uptime history shows one bar per minute for the last hour, with longer 24-hour, 7-day, 30-day, and lifetime views; each real probe result is carried forward for up to 10 minutes, then displayed as no recent data. Outages and recoveries open or close Upptime status-labeled issues. The maintenance dispatcher opens/closes scheduled issues labeled maintenance and status; the page surfaces these at the top even if game endpoints are all down.

## Local Probe Dry Run

    python3 scripts/mc_uptime.py --dry-run

This probes all ten verified endpoints without writing files or changing GitHub. The Luna Java and Bedrock addresses are fixed from the verified monitor inventory. No internal management ports are published.

The weekly upstream template updater and generic Upptime Uptime CI are disabled so custom protocol probes and styling remain under local control.
