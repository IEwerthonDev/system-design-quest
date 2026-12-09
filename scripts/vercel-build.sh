#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
ALIAS='--alias:@sdq/shared=./libs/shared/src/index.ts'

bundle_api() {
  local entry="$1"
  local out="$2"
  shift 2
  npx esbuild "$entry" --bundle --platform=node --format=cjs "$ALIAS" --outfile="$out" "$@"
}

bundle_api server/src/vercel/api-judge.ts api/judge.js
bundle_api server/src/vercel/api-sessions.ts api/sessions.js
bundle_api server/src/vercel/api-cron.ts api/cron.js
bundle_api server/src/vercel/api-auth.ts api/auth.js
bundle_api server/src/vercel/api-mentor.ts api/mentor.js
bundle_api server/src/vercel/api-progress.ts api/progress.js
bundle_api server/src/vercel/api-rogue.ts api/rogue.js
# Prévia do link curto (AD-125): o wasm do resvg e as fontes vão dentro do bundle.
bundle_api server/src/vercel/api-share.ts api/share.js --loader:.wasm=binary --loader:.ttf=binary --target=node22
npx nx run client:build
# `/` precisa de index.html: sem ele a Vercel resolve `/` para outro index.*.html (servia o EN).
cp dist/client/index.pt.html dist/client/index.html
