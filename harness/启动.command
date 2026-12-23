#!/bin/bash
set -e
cd "$(dirname "$0")"
if [ -s "$HOME/.nvm/nvm.sh" ]; then
  source "$HOME/.nvm/nvm.sh"
  nvm use --silent 22 || true
fi
if ! node -e 'require("node:sqlite")' 2>/dev/null; then
 echo '请安装 Node.js 22.13 或更高版本'; exit 1
fi
if curl -fsS http://127.0.0.1:4328/api/state >/dev/null 2>&1; then
 open http://127.0.0.1:4328; exit 0
fi
[ -d node_modules ] || npm ci --ignore-scripts
npm run build
(sleep 2;open http://127.0.0.1:4328)&
exec node server.js
