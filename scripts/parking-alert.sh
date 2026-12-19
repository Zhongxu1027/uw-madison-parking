#!/usr/bin/env bash
set -euo pipefail

# The open bot issue is the incident marker across separate workflow runs.
title="Parking feed freshness alert"
issue=$(gh api --paginate "repos/$GITHUB_REPOSITORY/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100" \
  --jq '.[] | select(.title == "Parking feed freshness alert") | .number')

if [[ "$OUTCOME" == "failure" ]]; then
  if [[ -n "$issue" ]]; then
    echo "::warning::Parking data is still affected. Tracking in #$issue."
    echo "Parking data is still affected. See #$issue and the [latest check]($RUN_URL)." >> "$GITHUB_STEP_SUMMARY"
    exit 0
  fi
  gh issue create --title "$title" --body "The [first failed check]($RUN_URL) has details. Further failures are logged in the health workflow. This issue closes automatically after recovery."
  # Only the first failure should trigger a failed-run notification.
  exit 1
elif [[ "$OUTCOME" == "success" ]]; then
  if [[ -n "$issue" ]]; then
    gh issue close "$issue"
  fi
else
  echo "Unexpected check outcome" >&2
  exit 1
fi
