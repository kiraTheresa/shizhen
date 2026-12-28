#!/bin/zsh
# 拾帧 Demo · 作者 6.3 Astra
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
url="http://127.0.0.1:7316"
ready() {
  curl -fsS --noproxy '*' --max-time 2 "$url/api/health" 2>/dev/null | grep -q '"app":"shizhen"'
}
show_demo() {
  echo "拾帧已就绪   $url"
  if [[ "${1:-}" != --no-open ]]; then open "$url"; fi
}
if ready; then
  show_demo "$@"
  exit 0
fi
if [[ ! -x .venv/bin/python || ! -f dist/index.html || ! -f models/chinese-clip/pytorch_model.bin ]]; then
  echo "首次准备本地依赖、静态页面和中文检索模型。"
  ./scripts/setup
fi
./scripts/python -m uvicorn server.app:app --host 127.0.0.1 --port 7316 --no-access-log &
server=$!
trap 'kill -TERM "$server" 2>/dev/null || true' EXIT INT TERM
for try in {1..75}; do
  if ready; then
    show_demo "$@"
    echo "终端保持打开即可使用，按 Control + C 停止。"
    wait "$server"
    exit 0
  fi
  if ! kill -0 "$server" 2>/dev/null; then echo '服务未启动，请检查上面的提示。'; exit 1; fi
  sleep 0.2
done
echo "启动超时，请查看终端提示。"
exit 1
