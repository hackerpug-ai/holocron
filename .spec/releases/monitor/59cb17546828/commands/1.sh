set -euo pipefail
file="$(dirname "$0")/../S1.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "b032c3f65dd1ed6021c7f0bb74fa4a953112db1e2602201f84c713f998d6329d"
cat "$file"
