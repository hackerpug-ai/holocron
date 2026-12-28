set -euo pipefail
file="$(dirname "$0")/../S4.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "4f3a7f6a1561fd075fdabb37450c95fd6e51ad27e8798643318c01697b10f528"
cat "$file"
