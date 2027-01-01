#!/usr/bin/env bash
# Optional AI super-resolution setup for ClearClip (Apple Silicon / CPU).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

python3 -m venv .venv-sr
.venv-sr/bin/python -m pip install --upgrade pip
.venv-sr/bin/pip install torch numpy pillow

mkdir -p .wa-models
MODEL=".wa-models/realesr-general-x4v3.pth"
if [ ! -f "$MODEL" ]; then
  curl -L --fail -o "$MODEL" \
    https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesr-general-x4v3.pth
fi

echo "AI upscaler siap. Diaktifkan otomatis untuk video <= 30 detik dengan tinggi <= 1000 px."
