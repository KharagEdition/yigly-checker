#!/usr/bin/env bash
# For each small model: quality run on the GPU (Vulkan llama.cpp, all 354 cases, minimal-edits prompt),
# then a speed sample on the CPU only (8 threads, first 40 cases), which is what a PC without a usable
# GPU gets. Logs keep llama.cpp's memory lines (model and KV buffer sizes).
set -u
B="$(cd "$(dirname "$0")" && pwd)"
M="${MODELS:?}"
VK="$M/vulkan/llama-server.exe"
CPU="${CPU_SERVER:?}"
export REPO="${REPO:?}"
cd "$B"

wait_ready() { for i in $(seq 1 240); do curl -sf "http://127.0.0.1:$1/health" >/dev/null && return 0; sleep 1; done; return 1; }

while read -r name file; do
  [ -z "$name" ] && continue
  until [ -f "$M/$file" ]; do sleep 20; done
  if [ ! -f "llm-$name-min.json" ] || ! grep -q medianMs "llm-$name-min.json"; then
    "$VK" -m "$M/$file" --port 8091 -ngl 99 -c 4096 --jinja > "logs/$name-gpu.log" 2>&1 &
    pid=$!
    if wait_ready 8091; then
      SYSTEM_FILE=nano-minimal-prompt.txt PORT=8091 node llm-run.mjs "$name" "llm-$name-min.json" > "logs/$name-gpu-run.log" 2>&1
      echo "$(date +%T) $name GPU: $(tail -1 "logs/$name-gpu-run.log")"
    else echo "$(date +%T) $name GPU: server did not start"; fi
    kill $pid 2>/dev/null; taskkill //F //PID $(ps -p $pid -o winpid= 2>/dev/null) >/dev/null 2>&1; sleep 3
  fi
  if [ ! -f "speed/$name-cpu.json" ]; then
    "$CPU" -m "$M/$file" --port 8092 -t 8 -c 4096 --jinja > "logs/$name-cpu.log" 2>&1 &
    pid=$!
    if wait_ready 8092; then
      SYSTEM_FILE=nano-minimal-prompt.txt PORT=8092 LIMIT=40 node llm-run.mjs "$name-cpu" "speed/$name-cpu.json" > "logs/$name-cpu-run.log" 2>&1
      echo "$(date +%T) $name CPU: $(tail -1 "logs/$name-cpu-run.log")"
    else echo "$(date +%T) $name CPU: server did not start"; fi
    kill $pid 2>/dev/null; taskkill //F //PID $(ps -p $pid -o winpid= 2>/dev/null) >/dev/null 2>&1; sleep 3
  fi
done < "${LIST:?}"
echo "ALL DONE"
