set -eu
file="$(dirname "$0")/../observations/S9.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "5b7191f88957f3bb073d9739347863615c0db2e7d6fc934d355447448067154f"
cat "$file"
