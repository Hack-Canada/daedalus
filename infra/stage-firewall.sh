#!/usr/bin/env bash
# Stage only. Review with "vercel firewall diff" before publishing separately.
set -euo pipefail
vc="${VERCEL_CLI:-vercel}"
project=(--scope hackcanada --project daedalus-hacker-portal)
stage() {
  local name="$1" max="$2" method="$3"
  shift 3
  local groups=()
  for path in "$@"; do
    if (( ${#groups[@]} )); then groups+=(--or); fi
    groups+=(--condition "{\"type\":\"method\",\"op\":\"eq\",\"value\":\"$method\"}" --condition "{\"type\":\"path\",\"op\":\"re\",\"value\":\"^$path$\"}")
  done
  "$vc" firewall rules add "$name" "${project[@]}" --yes --action rate_limit --rate-limit-keys ip \
    --rate-limit-window 60 --rate-limit-requests "$max" --rate-limit-action log "${groups[@]}"
}
# Observe generous shared-network ceilings before enabling enforcement.
stage "Portal registration and recovery" 180 POST '/api/(auth/(register|forgot-password|email-verification/new-code)|mailing-list)/?'
stage "Portal sign-in" 600 POST '/api/auth/(login|callback/credentials|email-verification|reset-password)/?'
stage "Portal applications" 600 POST '/api/(application/submit|upload/resume)/?'
stage "Portal passes" 600 POST '/api/(wallet/pass|qr-code/send-email)/?'
stage "Judging project submissions" 600 POST '/api/judging/command/project[.]submit/?'
stage "Judging public displays" 1800 GET '/api/judging/display/[^/]+/?'
stage "Judging private views" 12000 GET '/api/judging/view/[^/]+/?'
stage "Portal pass artwork" 600 GET '/api/qr-code/pass-image/?'
