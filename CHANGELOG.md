# Changelog

## Unreleased

- Pending Collab questions appear beneath the asking agent. The sidebar separates task names, checkout details and CI failures, with clearer focus and waiting states.

- The sidebar shows wait times and clearer section markers. Agent details includes a context meter.
- Inbox shows the action for each request. Usage uses agent task names when available.
- Initialize each panel once, reuse helper lists during redraws and discard outdated task reads.

## 0.1.0 · Local preview

- Open **Inbox** to jump to requests, approvals and errors. **Usage** shows local Codex and Claude context, rate limits and reset times when available.
- Right-click an agent to pin it or mark it unread. The collapsed **Old** section collects idle sessions after 12 hours without interaction. **Terminals** appears only when a separate live terminal exists.
- Select an agent to see its model, context, checkout, PR and checks. The branch follows the checkout. The PR comes from the session. A clear link in a conversation can refer to a PR under discussion, so check the title before acting.
- With Sessions installed, the menu can restart eligible agents. With Collab installed, you can request peer review from the menu or details panel.
