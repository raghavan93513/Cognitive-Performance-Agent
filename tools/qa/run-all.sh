#!/bin/bash
# Every logic test in one go (no network, no accounts needed): the break formula, the planner and Plan Agent, the
# guardrails, the AI checks, points, sleep nights and more. The Mac app's own self-test is separate: mac/test.sh.
#   bash tools/qa/run-all.sh
cd "$(dirname "$0")/../.." || exit 1
fail=0
for t in break study-rule link night evidence insight guard agent community stats native-auth webpush compare evaldata replay phone; do
  out=$(node "tools/qa/$t-test.mjs" 2>&1); code=$?
  printf "%-12s %s\n" "$t" "$(echo "$out" | tail -1)"
  [ $code -ne 0 ] && { fail=1; echo "$out" | grep -E "FAIL" | head -5; }
done
[ $fail -eq 0 ] && echo "all test files passed" || { echo "some tests failed"; exit 1; }
