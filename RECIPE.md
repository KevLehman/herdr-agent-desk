# Agent Desk

See who needs input, what just finished and which pull request belongs to the selected agent. Keep the rest of the workspace visible while you check usage or jump into a terminal.

![Agent Desk](preview.png)

## What you see

Place Inbox and Usage in a 30px row above the sidebar lists. Keep spaces available. Give the agent list three shares of the remaining list area and put a 210px details panel underneath. Use the current Herdr theme, 11–13px labels, compact status dots, a highlighted selection and a divider above repository data.

## How it behaves

Group blocked agents under Needs you, show finished work with a short summary under Done, show Working and keep Idle foldable. Sort by space on request. Focus on click, offer pins and unread actions on right-click, and show a close menu on terminal rows. Keep Old closed at startup. Use the actual agent name for requests. Expose Usage and the read toggle in the palette.

## Built from

Register herdr-agent-desk once. The agents, inbox, usage and details parts share one entry point. Pass button=true for the two toolbar instances. Set the layout toast to this mod. Route row menus and sorting through overlay props. Use agents(), terminals(), panes(), focused(), shared(), nextCommand(), hc and run(). Use Ruby to read local transcripts, Git for the checkout and gh for CI. Reuse workspace-chrome icons and the bundled read, unread and restart SVGs.

## Watch out

Filter by live agent membership and program.agent. A shell can have an app name. Tie matches to the foreground process and verify PR links against checkout remotes. Ignore automatic branch links, unrelated issues and ambiguous messages. Omit unavailable readings. A wide sidebar gives the labels room. The compact rail has fewer actions.

## Done when

Launch with only Agent Desk. Verify Inbox, Usage and agent focus. Two agents in the same checkout retain separate PRs after a branch switch. Plain terminals stay accessible. Removing the companion blocks removes their menu actions.
