#!/bin/bash
# .claude/hooks/pre-commit-security.sh
# Chạy trước mỗi commit — bắt secrets leak

echo "🔐 Running security pre-commit check..."

# 1. Check secrets leak
SECRETS_FOUND=$(grep -rn \
  "PRIVATE_KEY\s*=\s*['\"][^'\"]\|password\s*=\s*['\"][^'\"]\|secret\s*=\s*['\"][^'\"]" \
  services/ apps/ contracts/ \
  --include="*.go" \
  --include="*.py" \
  --include="*.ts" \
  --include="*.sol" \
  2>/dev/null | grep -v "_test\." | grep -v "example\|sample\|mock")

if [ -n "$SECRETS_FOUND" ]; then
  echo "❌ CRITICAL: Potential secrets found in code!"
  echo "$SECRETS_FOUND"
  echo "Fix these before committing."
  exit 1
fi

# 2. Check .env file không được commit
if git diff --cached --name-only | grep -q "\.env$"; then
  echo "❌ CRITICAL: .env file is being committed!"
  echo "Remove it: git reset HEAD .env"
  exit 1
fi

# 3. Check không push lên main trực tiếp
CURRENT_BRANCH=$(git rev-parse --abbrev-ref HEAD)
if [ "$CURRENT_BRANCH" = "main" ]; then
  echo "❌ Direct commit to main is not allowed!"
  echo "Create a feature branch instead."
  exit 1
fi

echo "✅ Security pre-commit check passed"
exit 0

---

#!/bin/bash
# .claude/hooks/post-write-lint.sh
# Chạy sau khi Write file — auto lint

FILE="$1"
if [ -z "$FILE" ]; then exit 0; fi

# Go files
if [[ "$FILE" == *.go ]]; then
  echo "🔍 Linting Go file: $FILE"
  gofmt -w "$FILE"
  go vet "./$(dirname $FILE)/..."
fi

# Solidity files
if [[ "$FILE" == *.sol ]]; then
  echo "🔍 Checking Solidity: $FILE"
  # Quick syntax check
  npx solhint "$FILE" 2>/dev/null || true
fi

# Python files
if [[ "$FILE" == *.py ]]; then
  echo "🔍 Linting Python: $FILE"
  python -m ruff check "$FILE" --fix 2>/dev/null || true
fi

exit 0

---

#!/bin/bash
# .claude/hooks/session-start.sh
# Load context khi bắt đầu session

echo "═══════════════════════════════════════"
echo "  Freelance Platform — Claude Code"
echo "═══════════════════════════════════════"
echo ""
echo "📋 Project: Freelance Digital Assets Platform"
echo "🌿 Branch: $(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo 'unknown')"
echo "📦 Changed files:"
git diff --name-only HEAD 2>/dev/null | head -10
echo ""
echo "⚠️  Context limit: 60% — run /compact if needed"
echo "📖 Read CLAUDE.md before starting any task"
echo "═══════════════════════════════════════"

exit 0

---

#!/bin/bash
# .claude/hooks/session-summary.sh
# Tóm tắt cuối session

echo ""
echo "═══════════════════════════════════════"
echo "  Session Summary"
echo "═══════════════════════════════════════"
echo "📝 Files changed this session:"
git diff --name-only 2>/dev/null
echo ""
echo "💡 Remember to:"
echo "  1. Run: make test"
echo "  2. Commit with conventional commit message"
echo "  3. Update CLAUDE.md if architecture changed"
echo "═══════════════════════════════════════"

exit 0

---

#!/bin/bash
# .claude/hooks/pre-tool-safety.sh
# Block dangerous commands

COMMAND="$1"

# Block mainnet deploy
if echo "$COMMAND" | grep -q "mainnet" && echo "$COMMAND" | grep -q "deploy"; then
  echo "⛔ BLOCKED: Mainnet deploy requires manual review!"
  echo "Run audit first: /audit-contract"
  exit 1
fi

# Block force push
if echo "$COMMAND" | grep -q "push --force"; then
  echo "⛔ BLOCKED: Force push is not allowed!"
  exit 1
fi

exit 0
