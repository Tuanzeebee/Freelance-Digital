#!/bin/bash
# PreToolUse(Write|Edit): không ghi file .env thật, không ghi private key vào code.
INPUT=$(cat)
FILE=$(echo "$INPUT" | python -c "import sys,json;d=json.load(sys.stdin);print(d.get(\"tool_input\",{}).get(sys.argv[1],\"\"))" file_path)
CONTENT=$(echo "$INPUT" | python -c "import sys,json;t=json.load(sys.stdin).get('tool_input',{});print(t.get('content') or t.get('new_string') or '')")

case "$(basename "$FILE")" in
  .env|.env.local|.env.production|.env.staging)
    echo "BLOCKED: không ghi $FILE, dùng .env.example." >&2; exit 2 ;;
esac
if echo "$CONTENT" | grep -q -- "-----BEGIN [A-Z ]*PRIVATE KEY-----"; then
  echo "BLOCKED: nội dung chứa private key." >&2; exit 2
fi
exit 0
