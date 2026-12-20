#!/bin/sh
# Builds the app so that it calls the hosted server, and puts it on Vercel as plain files.
# (It goes up as files because Vercel would otherwise try to run the server folder as well.)
# Needs `vercel link` to have been run once in this folder.
set -e
SERVER="${VITE_API_BASE:-https://lubdub-api.onrender.com}"
OUT="$(mktemp -d)"
npx tsc --noEmit
VITE_API_BASE="$SERVER" npx vite build --outDir "$OUT" --emptyOutDir
mkdir -p "$OUT/.vercel" && cp .vercel/project.json "$OUT/.vercel/"
printf '{ "framework": null, "installCommand": "", "buildCommand": "", "outputDirectory": "." }\n' > "$OUT/vercel.json"
(cd "$OUT" && vercel deploy --prod --yes)
