#!/usr/bin/env bash
set -euo pipefail
(cd dist && sha256sum -c SHA256SUMS)
mkdir image
mkdir image/app
tar -xOzf "dist/anirss-${VERSION}.fpk" app.tgz | tar -xzf - -C image/app server www
cp package.json image/
python3 -X utf8 dev/build-next.py --runtime-dockerfile image/Dockerfile
test -f image/app/server/api.bundle.js
test ! -e image/app/server/native-api.js
grep -q '<title>AniRSS 追番台</title>' image/app/www/index.html
test -f image/app/www/index.html
