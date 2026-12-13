#!/usr/bin/env bash
# Minifies the site's scripts and styles into the files index.html loads, and stamps their ?v= with a
# version so every visitor gets the new files at once. Run from the repository root with esbuild on the PATH
# (npx esbuild works). .github/workflows/assets.yml runs it on every push that changes a source file:
#   assets/app.js + assets/visuals.js  ->  assets/app.min.js, assets/visuals.min.js
#   assets/style.css + assets/v2.css   ->  assets/site.min.css
set -euo pipefail
ESBUILD="${ESBUILD:-npx --yes esbuild@0.24.0}"
$ESBUILD assets/app.js --minify --charset=utf8 --target=es2020 --legal-comments=none --log-level=warning --outfile=assets/app.min.js
$ESBUILD assets/visuals.js --minify --charset=utf8 --target=es2020 --legal-comments=none --log-level=warning --outfile=assets/visuals.min.js
cat assets/style.css assets/v2.css > assets/.site.css
$ESBUILD assets/.site.css --minify --log-level=warning --outfile=assets/site.min.css
rm assets/.site.css
v="$(cat assets/app.min.js assets/visuals.min.js assets/site.min.css | sha1sum | cut -c1-10)"
files=(index.html)
[ -f 404.html ] && files+=(404.html)
for d in notes whoami labs; do [ -d "$d" ] && while IFS= read -r f; do files+=("$f"); done < <(find "$d" -name index.html); done
sed -i -E "s/(\.min\.(js|css))\?v=[A-Za-z0-9]+/\1?v=$v/g" "${files[@]}"
echo "assets version $v, $(wc -c < assets/app.min.js) + $(wc -c < assets/visuals.min.js) bytes of script, $(wc -c < assets/site.min.css) bytes of style"
