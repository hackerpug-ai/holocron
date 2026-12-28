set -euo pipefail
file="$(dirname "$0")/../S1.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "e6344ba3da96afd4b70ea985e135b46926691654702c2dd00766857d79e679ca"
cat "$file"
