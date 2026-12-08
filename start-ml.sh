#!/usr/bin/env bash
#
# Start the Python recommendation service in the background and wait until it
# actually answers.
#
# Running it with `python3 -m app.main` in a terminal tab works, but the
# process dies the moment that tab is closed, interrupted, or reused for
# something else - and the only symptom is "Cannot reach the recommendation
# service" in the app, which points at the wrong thing. Backgrounding it with
# a log file avoids that whole class of confusion.
#
# Usage:
#   ./start-ml.sh          start it (no-op if already running)
#   ./start-ml.sh stop     stop it
#   ./start-ml.sh status   is it up?

set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ML_DIR="$HERE/ml-service"
LOG="$ML_DIR/ml-service.log"
URL="http://127.0.0.1:8000/health"

is_up() { curl -fsS --max-time 2 "$URL" >/dev/null 2>&1; }

case "${1:-start}" in
  status)
    if is_up; then echo "recommendation service: UP   ($URL)"; else echo "recommendation service: DOWN"; fi
    exit 0
    ;;
  stop)
    pkill -f 'app\.main' 2>/dev/null && echo "stopped" || echo "was not running"
    exit 0
    ;;
esac

if is_up; then
  echo "already running - nothing to do"
  curl -fsS "$URL"; echo
  exit 0
fi

if [ ! -x "$ML_DIR/.venv/bin/python3" ]; then
  echo "No virtualenv at ml-service/.venv - create it first:" >&2
  echo "  cd ml-service && python3 -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt" >&2
  exit 1
fi

echo "starting the recommendation service..."
cd "$ML_DIR"
nohup .venv/bin/python3 -m app.main > "$LOG" 2>&1 &

# Give it a few seconds to load the dataset and bind the port.
for _ in $(seq 1 20); do
  if is_up; then
    echo "recommendation service: UP   ($URL)"
    echo "logs: $LOG"
    exit 0
  fi
  sleep 0.5
done

echo "It did not come up within 10s. Last lines of $LOG:" >&2
tail -20 "$LOG" >&2
exit 1
