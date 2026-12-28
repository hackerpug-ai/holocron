set -euo pipefail
file="$(dirname "$0")/../S2.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "0c6be58b5d3d918ad46cfff109c362540c948e0eae951e5a84ad4ec93e999d8f"
cat "$file"
