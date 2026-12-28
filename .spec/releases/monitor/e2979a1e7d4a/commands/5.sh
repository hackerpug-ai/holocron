set -euo pipefail
file="$(dirname "$0")/../S5.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "3818d5f0a7dd598eb38c18fa167ec5884eb51a1efabfcafd4d8b0d67ca2db9a0"
cat "$file"
