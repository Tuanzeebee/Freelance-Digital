#!/bin/bash
# PreToolUse(Bash): chặn lệnh nguy hiểm. exit 2 = chặn, stderr gửi lại cho Claude.
CMD=$(python -c "import sys,json;d=json.load(sys.stdin);print(d.get(\"tool_input\",{}).get(sys.argv[1],\"\"))" command)

# Mainnet Avalanche C-Chain = network "avalanche" trong contracts/hardhat.config.ts
if echo "$CMD" | grep -Eqi -- "--network[ =]+(avalanche|mainnet)( |$)"; then
  echo "BLOCKED: deploy mainnet phải review thủ công (Slither trước)." >&2; exit 2
fi
if echo "$CMD" | grep -Eq "git push.*(--force|-f( |$))"; then
  echo "BLOCKED: không được force push." >&2; exit 2
fi
exit 0
