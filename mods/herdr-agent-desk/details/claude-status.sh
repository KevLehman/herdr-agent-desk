#!/bin/bash
# Preserve the original status line. Collect only figures for terminals owned by Herdr.
forward() {
  if [[ -x "$HOME/.claude/statusline.sh" ]]; then
    "$HOME/.claude/statusline.sh"
  else
    /usr/bin/jq -r '.model.display_name // "Claude"'
  fi
}
[[ "${HC_TERMINAL_ID:-}" =~ ^t[1-9][0-9bcdfghjkmnpqrstvwxyz]*$ ]] || { forward; exit; }
payload=$(/bin/cat)
(
  umask 077
  dir="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/data/herdr-agent-desk"
  /bin/mkdir -p "$dir" || exit 1
  tmp=$(/usr/bin/mktemp "$dir/.snapshot.XXXXXXXX") || exit 1
  trap '/bin/rm -f "$tmp"' EXIT
  /usr/bin/jq -ce 'select(.session_id | type=="string") | {
    session:.session_id,model:.model.display_name,effort:.effort.level,
    used:.context_window.total_input_tokens,context:.context_window.used_percentage,capacity:.context_window.context_window_size,
    five:.rate_limits.five_hour.used_percentage,week:.rate_limits.seven_day.used_percentage,
    fiveReset:.rate_limits.five_hour.resets_at,weekReset:.rate_limits.seven_day.resets_at,
    cost:.cost.total_cost_usd
  } | with_entries(select(.value!=null))' <<<"$payload" > "$tmp" &&
    /bin/mv -f "$tmp" "$dir/$HC_TERMINAL_ID.json"
) 2>/dev/null
printf '%s\n' "$payload" | forward
