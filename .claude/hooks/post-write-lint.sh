#!/bin/bash
# PostToolUse(Write|Edit): format/lint file vừa sửa. Không bao giờ chặn.
FILE=$(python -c "import sys,json;d=json.load(sys.stdin);print(d.get(\"tool_input\",{}).get(sys.argv[1],\"\"))" file_path)
FILE=${FILE//\\//}   # đường dẫn Windows dùng "\" → "/" để case khớp
[ -f "$FILE" ] || exit 0
case "$FILE" in
  *.go)   gofmt -w "$FILE" ;;
  *.py)   ruff check --fix --quiet "$FILE" >&2 || true ;;
  *.sol)  (cd contracts 2>/dev/null && npx --no-install solhint "$FILE" >&2) || true ;;
  *.dart) dart format "$FILE" >/dev/null 2>&1 || true ;;
  # ponytail: ~6-8s mỗi lần sửa file web (eslint load config); bỏ dòng này nếu thấy chậm
  */apps/web/*.ts|*/apps/web/*.tsx)
          (cd apps/web && npx --no-install eslint --fix --cache --cache-location node_modules/.cache/eslint-hook "$FILE" >&2) || true ;;
esac
exit 0
