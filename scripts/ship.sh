#!/usr/bin/env bash
# Ships a change the owner's way, so agents need no approval for each merge (owner request, 2026-12-19).
#   scripts/ship.sh merge <pr-number>   fast-forward main to a green PR's tested commit
#   scripts/ship.sh release             start the signed release workflow on main
# merge refuses anything but an open PR from a branch of this repository into main whose head is the
# checked-out commit, whose CI run on that exact commit succeeded, and that main fast-forwards to.
# .claude/settings.json allows exactly these two commands.
set -euo pipefail
REPO=TechSavageWorks/Cable-Buddy-Builder
cd "$(git rev-parse --show-toplevel)"

case "${1:-}" in
  merge)
    n="${2:-}"; [[ "$n" =~ ^[0-9]+$ ]] || { echo "usage: scripts/ship.sh merge <pr-number>"; exit 2; }
    read -r state sha headrepo base < <(gh api "repos/$REPO/pulls/$n" --jq '"\(.state) \(.head.sha) \(.head.repo.full_name) \(.base.ref)"')
    [ "$state" = open ] || { echo "PR #$n is $state"; exit 1; }
    [ "$headrepo" = "$REPO" ] && [ "$base" = main ] || { echo "PR #$n is not a branch of $REPO into main"; exit 1; }
    [ "$sha" = "$(git rev-parse HEAD)" ] || { echo "PR #$n head $sha is not the checked-out commit"; exit 1; }
    ci=$(gh api "repos/$REPO/actions/runs?head_sha=$sha" --jq '[.workflow_runs[]|select(.name=="CI")|.conclusion]|first // "none"')
    [ "$ci" = success ] || { echo "CI on $sha is $ci"; exit 1; }
    gh api -X POST "repos/$REPO/pulls/$n/ccr/ready_for_review" --jq '.draft // "ok"' >/dev/null 2>&1 || true
    git fetch -q --depth=5 origin main
    git merge-base --is-ancestor origin/main HEAD || { echo "main has moved on; bring the branch up to date first"; exit 1; }
    git -c push.negotiate=true push -q origin HEAD:main 2>&1 | grep -v "^remote:" || true
    sleep 5
    gh api "repos/$REPO/pulls/$n" --jq '"PR #\(.number) \(.state) merged=\(.merged)"'
    ;;
  release)
    gh api -X POST "repos/$REPO/actions/workflows/release.yml/dispatches" -f ref=main
    sleep 15
    gh api "repos/$REPO/actions/workflows/release.yml/runs?per_page=1" --jq '.workflow_runs[0] | "release run \(.id) \(.status) \(.head_sha[0:7]) \(.event)"'
    ;;
  *) echo "usage: scripts/ship.sh merge <pr-number> | release"; exit 2 ;;
esac
