set -eu
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
cp tools/permit-pdf/package.json tools/permit-pdf/package-lock.json "$temp/"
npm ci --prefix "$temp" --ignore-scripts --no-audit --no-fund
mkdir -p permit-assets
cp "$temp/node_modules/pdf-lib/dist/pdf-lib.min.js" permit-assets/pdf-lib.min.js
cp "$temp/node_modules/@pdf-lib/fontkit/dist/fontkit.umd.min.js" permit-assets/fontkit.umd.min.js
cp "$temp/node_modules/pdf-lib/LICENSE.md" permit-assets/PDF-LIB-LICENSE.md
