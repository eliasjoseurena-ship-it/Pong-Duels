#!/bin/sh
# Run before each push: gives this version a new number, so phones know there is an update
# and never mix old and new files.
set -e
cd "$(dirname "$0")"
v=$(date -u +%Y%m%d-%H%M%S)
echo "$v" > version.txt
sed -i -E "s/(<meta name=\"version\" content=\")[^\"]*/\1$v/; s/(<script src=\"[a-z]+\.js)(\?v=[^\"]*)?\"/\1?v=$v\"/" index.html
echo "$v"
