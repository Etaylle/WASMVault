#!/usr/bin/env bash
# wv-mac-clean-env.sh
#
# Prepare or restore a clean macOS measurement environment for WasmVault
# benchmark campaigns. Targets the per-engine contention CV thresholds the
# methodology defines (CV < 0.10 is uncontended).
#
# Usage:
#   ./wv-mac-clean-env.sh prep      # before starting a Full-preset campaign
#   ./wv-mac-clean-env.sh restore   # after exporting the bundle
#   ./wv-mac-clean-env.sh status    # quick check of what's currently disabled
#
# Requires sudo for the Spotlight, Time Machine, and pmset bits. The script
# self-prompts for the password the first time those steps run in this shell.
#
# State is saved to ~/.wasmvault-measurement-env.json so 'restore' can return
# the machine to exactly its prior values rather than blind defaults.

set -euo pipefail

STATE_FILE="${HOME}/.wasmvault-measurement-env.json"
CAFFEINATE_PID_FILE="/tmp/wv-caffeinate.pid"

# ----------------------------------------------------------------------------
# Helpers
# ----------------------------------------------------------------------------

c_ok()   { printf "  \033[32m[OK]\033[0m   %s\n" "$1"; }
c_warn() { printf "  \033[33m[WARN]\033[0m %s\n" "$1"; }
c_skip() { printf "  \033[90m[SKIP]\033[0m %s\n" "$1"; }
c_info() { printf "  \033[36m[INFO]\033[0m %s\n" "$1"; }
c_head() { printf "\n\033[1;36m%s\033[0m\n\n" "$1"; }

# Quit a GUI app if it's running. Uses AppleScript so the app saves state
# and dialogues stay closeable. Failure is silent (app may not be installed).
quit_app() {
  local app="$1"
  if osascript -e "tell application \"System Events\" to (count (every process whose name is \"$app\")) > 0" 2>/dev/null | grep -q true; then
    osascript -e "tell application \"$app\" to quit" 2>/dev/null \
      && c_ok "$app quit" \
      || c_warn "$app could not be quit cleanly"
  fi
}

# ----------------------------------------------------------------------------
# Status
# ----------------------------------------------------------------------------

cmd_status() {
  c_head "WasmVault clean environment: status"

  # Spotlight
  local sl
  sl=$(mdutil -s / 2>/dev/null | grep -Ei "Indexing (enabled|disabled)" | head -1 || echo "?")
  echo "  Spotlight:    $sl"

  # Time Machine
  local tm
  tm=$(tmutil status 2>/dev/null | awk '/Running/{print $3}' || echo "?")
  echo "  Time Machine: Running=${tm}"

  # pmset display/sleep
  local ds sl2
  ds=$(pmset -g 2>/dev/null | awk '/displaysleep/{print $2; exit}')
  sl2=$(pmset -g 2>/dev/null | awk '/^[[:space:]]*sleep[[:space:]]/{print $2; exit}')
  echo "  Display sleep timeout: ${ds:-?} min"
  echo "  System sleep timeout:  ${sl2:-?} min"

  # caffeinate
  if [[ -f "$CAFFEINATE_PID_FILE" ]] && kill -0 "$(cat "$CAFFEINATE_PID_FILE")" 2>/dev/null; then
    echo "  caffeinate:   running (pid $(cat "$CAFFEINATE_PID_FILE"))"
  else
    echo "  caffeinate:   not running"
  fi

  # Process load proxy
  local load
  load=$(uptime | awk -F'load averages?: ' '{print $2}')
  echo "  load avg:     $load"
  echo
}

# ----------------------------------------------------------------------------
# Prep
# ----------------------------------------------------------------------------

cmd_prep() {
  c_head "WasmVault clean environment: prep"

  # Capture prior state -------------------------------------------------------
  local prior_spotlight prior_tm prior_displaysleep prior_systemsleep
  prior_spotlight=$(mdutil -s / 2>/dev/null | grep -ciE "Indexing enabled" || true)
  prior_tm=$(tmutil status 2>/dev/null | awk '/Running/{print $3}' || true)
  prior_displaysleep=$(pmset -g 2>/dev/null | awk '/displaysleep/{print $2; exit}')
  prior_systemsleep=$(pmset -g 2>/dev/null | awk '/^[[:space:]]*sleep[[:space:]]/{print $2; exit}')

  cat > "$STATE_FILE" <<EOF
{
  "savedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "spotlightWasEnabled": ${prior_spotlight:-0},
  "timeMachineWasRunning": ${prior_tm:-0},
  "displaySleepMinutes": ${prior_displaysleep:-10},
  "systemSleepMinutes": ${prior_systemsleep:-30}
}
EOF
  c_info "Prior state saved to $STATE_FILE"

  # 1. Spotlight indexing -----------------------------------------------------
  if sudo mdutil -i off / >/dev/null 2>&1; then
    c_ok "Spotlight indexing disabled on /"
  else
    c_warn "Could not disable Spotlight (sudo failed or System Integrity blocks it)"
  fi

  # 2. Time Machine ----------------------------------------------------------
  # Only act if a destination is actually configured. On modern macOS the
  # `sudo tmutil disable` call is restricted; without a destination there is
  # nothing to disable anyway.
  if tmutil destinationinfo 2>/dev/null | grep -qv "No destinations"; then
    tmutil stopbackup 2>/dev/null || true
    if sudo tmutil disable >/dev/null 2>&1; then
      c_ok "Time Machine automatic backups disabled"
    else
      c_warn "Could not disable Time Machine via CLI (macOS Ventura+ restricts this; toggle 'Back Up Automatically' off in System Settings -> Time Machine if you want it off)"
    fi
  else
    c_skip "Time Machine: no destinations configured, nothing to disable"
  fi

  # 3. Cloud sync clients ----------------------------------------------------
  for app in "OneDrive" "Google Drive" "Dropbox" "Dropbox Maestro" "Box" "Backup and Sync from Google"; do
    quit_app "$app"
  done
  # iCloud Drive cannot be 'quit' the same way; the bird daemon will keep
  # running but it sleeps when no files change. Skipped intentionally.

  # 4. Chatty user apps -------------------------------------------------------
  for app in "Slack" "Microsoft Teams" "Zoom" "zoom.us" "Discord" "Spotify" "Skype" "Telegram" "WhatsApp" "Signal"; do
    quit_app "$app"
  done

  # 5. Photos sync (if running) -----------------------------------------------
  quit_app "Photos"

  # 6. caffeinate -------------------------------------------------------------
  # Keep display, system, and disk awake. -i ignores idle, -m disk, -s system, -u user idle.
  if [[ -f "$CAFFEINATE_PID_FILE" ]] && kill -0 "$(cat "$CAFFEINATE_PID_FILE")" 2>/dev/null; then
    c_info "caffeinate already running (pid $(cat "$CAFFEINATE_PID_FILE"))"
  else
    caffeinate -dimsu &
    echo $! > "$CAFFEINATE_PID_FILE"
    c_ok "caffeinate started (pid $(cat "$CAFFEINATE_PID_FILE"))"
  fi

  # 7. Display/system sleep timeouts ------------------------------------------
  if sudo pmset -a displaysleep 0 sleep 0 disksleep 0 >/dev/null 2>&1; then
    c_ok "Display, system, and disk sleep set to 0"
  else
    c_warn "Could not modify pmset; caffeinate alone will keep the system awake"
  fi

  # 8. Disable App Nap for the foreground app ---------------------------------
  defaults write NSGlobalDomain NSAppSleepDisabled -bool YES
  c_ok "App Nap disabled globally"

  # 9. Show practical next-step instructions ----------------------------------
  cat <<'EOF'

============================================================
  Environment prepped. Before starting the campaign:

  1. Manually enable Do Not Disturb (Control Center -> Focus
     -> Do Not Disturb -> 1 hour). The script cannot toggle
     Focus modes reliably across macOS versions.

  2. Open ONLY the browser you are measuring. Close every
     window and tab in the other two engines (Safari, Chrome,
     Firefox). The script does not auto-close browsers — they
     are the tools you are about to use.

  3. If you keep working on this Mac during the campaign:
     - use the OTHER browsers for reading/writing
     - avoid IDE work with active LSP (rust-analyzer / TS server)
     - no Docker, no builds, no video calls

  4. Verify the dashboard reports crossOriginIsolated = true,
     pick the Full preset, hit Start.

  When the bundle is exported:
     ./wv-mac-clean-env.sh restore
============================================================
EOF
}

# ----------------------------------------------------------------------------
# Restore
# ----------------------------------------------------------------------------

cmd_restore() {
  c_head "WasmVault clean environment: restore"

  local prior_spotlight=1 prior_tm=1 prior_disp=10 prior_sys=30
  if [[ -f "$STATE_FILE" ]] && command -v python3 >/dev/null 2>&1; then
    prior_spotlight=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1])).get('spotlightWasEnabled',1))" "$STATE_FILE" 2>/dev/null || echo 1)
    prior_tm=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1])).get('timeMachineWasRunning',1))" "$STATE_FILE" 2>/dev/null || echo 1)
    prior_disp=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1])).get('displaySleepMinutes',10))" "$STATE_FILE" 2>/dev/null || echo 10)
    prior_sys=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1])).get('systemSleepMinutes',30))" "$STATE_FILE" 2>/dev/null || echo 30)
  else
    c_warn "No prior state found; using safe defaults"
  fi

  # 1. Spotlight
  if (( prior_spotlight > 0 )); then
    sudo mdutil -i on / >/dev/null 2>&1 && c_ok "Spotlight indexing re-enabled" || c_warn "Could not re-enable Spotlight"
  else
    c_info "Spotlight was already disabled before prep — leaving as is"
  fi

  # 2. Time Machine
  if (( prior_tm > 0 )); then
    sudo tmutil enable >/dev/null 2>&1 && c_ok "Time Machine automatic backups re-enabled" || c_warn "Could not re-enable Time Machine"
  else
    c_info "Time Machine was not running before prep — leaving as is"
  fi

  # 3. caffeinate
  if [[ -f "$CAFFEINATE_PID_FILE" ]]; then
    local pid; pid=$(cat "$CAFFEINATE_PID_FILE")
    if kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null && c_ok "caffeinate stopped (pid $pid)"
    fi
    rm -f "$CAFFEINATE_PID_FILE"
  fi

  # 4. pmset back to prior values
  if sudo pmset -a displaysleep "$prior_disp" sleep "$prior_sys" disksleep 10 >/dev/null 2>&1; then
    c_ok "Display sleep restored to ${prior_disp} min, system sleep to ${prior_sys} min"
  else
    c_warn "Could not restore pmset values"
  fi

  # 5. App Nap
  defaults delete NSGlobalDomain NSAppSleepDisabled 2>/dev/null || true
  c_ok "App Nap re-enabled (global default removed)"

  # 6. State file cleanup
  rm -f "$STATE_FILE"
  c_info "State file removed"

  cat <<'EOF'

============================================================
  Restored. Sync clients (OneDrive, Dropbox, etc.) need to
  be relaunched manually if you want them back.

  Don't forget to turn Do Not Disturb back off (Control
  Center -> Focus -> Do Not Disturb).
============================================================
EOF
}

# ----------------------------------------------------------------------------
# Entry point
# ----------------------------------------------------------------------------

case "${1:-}" in
  prep)    cmd_prep ;;
  restore) cmd_restore ;;
  status)  cmd_status ;;
  *)
    cat <<EOF
Usage: $0 {prep|restore|status}

  prep     Disable Spotlight indexing, Time Machine, cloud sync,
           chatty apps and sleep timeouts. Starts a caffeinate
           process to keep the Mac awake.

  restore  Reverse everything prep did, using state saved in
           ${STATE_FILE}.

  status   Show current state of the things this script manages.
EOF
    exit 1
    ;;
esac
