#!/usr/bin/env bash
# KeepFlare 本地冒烟测试
#
# 用法：
#   终端 1: npm run dev          # 先启动开发服务器（默认 :8787）
#   终端 2: bash scripts/smoke.sh
#
# 可用 BASE=http://localhost:9999 bash scripts/smoke.sh 指定地址

set -u
BASE="${BASE:-http://localhost:8787}"
PASS=0
FAIL=0

say()  { printf '%s\n' "$*"; }
ok()   { PASS=$((PASS + 1)); say "  ✅ $1"; }
bad()  { FAIL=$((FAIL + 1)); say "  ❌ $1"; }

check() { # check <说明> <实际值> <期望子串>
  if echo "$2" | grep -q "$3"; then ok "$1"; else bad "$1（期望包含「$3」，实际：$(echo "$2" | head -c 160)）"; fi
}

jsonget() { python3 -c "import json,sys;d=json.load(sys.stdin);print(d$1)" 2>/dev/null; }

say "🧪 KeepFlare 冒烟测试 → $BASE"

# 1. 健康检查
R=$(curl -s -m 10 "$BASE/api/health" || true)
check "健康检查 /api/health" "$R" '"ok":true'

# 2. 注册随机用户（首位用户为 admin，这里通常非首位）
EMAIL="smoke-$(date +%s)@test.local"
R=$(curl -s -m 10 -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"username\":\"smoke\",\"password\":\"smoke123456\"}" || true)
TOKEN=$(echo "$R" | jsonget "['token']")
if [ -n "$TOKEN" ] && [ "$TOKEN" != "None" ]; then ok "注册用户 $EMAIL"; else bad "注册失败：$(echo "$R" | head -c 160)"; fi

AUTH="Authorization: Bearer $TOKEN"

# 3. 当前用户
R=$(curl -s -m 10 "$BASE/api/auth/me" -H "$AUTH" || true)
check "获取当前用户 /api/auth/me" "$R" "$EMAIL"

# 4. 适配器元信息
R=$(curl -s -m 10 "$BASE/api/adapters" -H "$AUTH" || true)
check "适配器元信息（含 upstash）" "$R" 'upstash'

# 5. 创建 TCP 自连任务并手动执行
PORT=$(echo "$BASE" | sed -E 's|.*:([0-9]+)/*$|\1|')
R=$(curl -s -m 20 -X POST "$BASE/api/tasks" -H "$AUTH" -H 'Content-Type: application/json' \
  -d "{\"name\":\"冒烟TCP\",\"type\":\"tcp\",\"config\":{\"host\":\"localhost\",\"port\":$PORT,\"timeout_seconds\":10},\"interval_minutes\":5}" || true)
TASK_ID=$(echo "$R" | jsonget "['task']['id']")
if [ -n "$TASK_ID" ] && [ "$TASK_ID" != "None" ]; then ok "创建 TCP 任务"; else bad "创建任务失败：$(echo "$R" | head -c 160)"; fi

R=$(curl -s -m 30 -X POST "$BASE/api/tasks/$TASK_ID/run" -H "$AUTH" || true)
check "手动执行 TCP 任务（自连）" "$R" '"ok":true'

# 6. 触发一次调度（wrangler dev Local Explorer API）
R=$(curl -s -m 60 -X POST "$BASE/cdn-cgi/local/explorer/api/local/scheduled?worker=keepflare" \
  -H 'Content-Type: application/json' -d '{"cron":"* * * * *"}' || true)
check "触发 scheduled 调度" "$R" '"outcome":"ok"'

sleep 2

# 7. 日志落库
R=$(curl -s -m 10 "$BASE/api/logs?limit=5" -H "$AUTH" || true)
check "日志查询 /api/logs" "$R" '"total"'

# 8. 统计
R=$(curl -s -m 10 "$BASE/api/stats" -H "$AUTH" || true)
check "统计 /api/stats" "$R" 'total_tasks'

# 9. 公开设置
R=$(curl -s -m 10 "$BASE/api/public/settings" || true)
check "公开设置 /api/public/settings" "$R" 'site_name'

say ""
say "结果：$PASS 通过，$FAIL 失败"
[ "$FAIL" -eq 0 ]
