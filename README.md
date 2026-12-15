# Agent Desk for Herdr

See who needs input, what just finished and which pull request belongs to the selected agent. Keep the rest of the workspace visible while you check usage or jump into a terminal.

![Agent Desk opens the attention inbox](demo.gif)

*Herdr previews use fictional data. [View a still image](preview.png).*

## Install

Open Herdr once to create its default layout. Use Node.js 22 and the macOS system Ruby. Git and a signed-in GitHub CLI enable PR checks. Claude can optionally report usage through the included status line script.

From this repository, run

```sh
node install.mjs
herdr-app check "${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/herdr-agent-desk"
```

Select **agent-desk** in Herdr if this is your first mod. When you install another of these three mods, select the combined layout printed by the installer. Agent Desk, Sessions and Collab work independently. The installer adds one mod and a separate layout based on the stock main layout. It leaves your current layout, keys and existing files alone.

## Use Agent Desk

- Open **Inbox** to jump to requests, approvals and errors. **Usage** shows local Codex and Claude context, rate limits and reset times when available.
- Right-click an agent to pin it or mark it unread. The collapsed **Old** section collects idle sessions after 12 hours without interaction. **Terminals** appears only when a separate live terminal exists.
- Select an agent to see its model, context meter, checkout, PR and checks. The branch follows the checkout. The PR comes from the session. A clear link in a conversation can refer to a PR under discussion, so check the title before acting.
- With Sessions installed, the menu can restart eligible agents. With Collab installed, request peer review from the menu or details panel. Pending questions appear under the asking agent with the Collab approval queue installed. Choose **Review question** to inspect the recipient and exact text before you approve or decline.

## Data and permissions

The sidebar reads local Herdr Core state, terminal rows and matching Codex and Claude transcripts. It can reuse the Sessions index. It stores short labels and PR links in Herdr shared state, plus local offsets and usage snapshots. The details panel and sidebar call Git and query GitHub through `gh pr view` for linked PRs. The queries include the repository and PR number. No transcript is uploaded by this mod. A plain terminal may show its checked-out branch’s PR.

### Optional Claude status line

The script at `mods/herdr-agent-desk/details/claude-status.sh` needs system jq. Point Claude Code’s status line command at the installed script if you want the extra metrics. It forwards to an executable `~/.claude/statusline.sh` when present and otherwise prints the model. Keep a copy of any existing setting. The installer leaves Claude settings alone.

## Remove or update

Switch to another layout. Move `mods/herdr-agent-desk` and the layout files generated for it outside the Herdr home. Keep `data/herdr-agent-desk` if you want the local cache. Reinstall to update. The installer stops if the mod or target layout already exists.

## Check a checkout

```sh
node --test install.test.mjs mods/herdr-agent-desk/*/*.test.mjs
for file in mods/herdr-agent-desk/*/*.test.rb; do /usr/bin/ruby "$file" || exit 1; done
herdr-app check "$PWD/mods/herdr-agent-desk"
```

Tested on macOS with Herdr 0.1.21 and Core 0.1.23. See the [build recipe](RECIPE.md) and [source notes](NOTICE.md).
