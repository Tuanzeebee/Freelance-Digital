#!/bin/bash
# SessionStart: stdout được thêm vào context của Claude.
echo "Branch: $(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo unknown)"
echo "Changed files (top 10):"
git status --short 2>/dev/null | grep -v graphify-out | head -10
exit 0
