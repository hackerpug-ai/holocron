set -eu
file="$(dirname "$0")/../observations/S9.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "1729a6b071a77765f7e6190cc77a35656b4183fc84e7933e76d906bdabb30c50"
cat "$file"
