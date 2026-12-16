#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
# 兼容应用入口。默认离线导出，推送须显式使用 pnpm web:push。
exec pnpm web:pack --app platform "$@"
