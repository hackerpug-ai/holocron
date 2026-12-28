set -euo pipefail
file="$(dirname "$0")/../S7.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "00f867e0ce140bb6652bf52270d1e7bba839ea43e6fb27d0beb873ebb434adcd"
cat "$file"
