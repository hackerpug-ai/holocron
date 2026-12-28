set -euo pipefail
file="$(dirname "$0")/../S9.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "69223a9d6fc07e67ee771f34ce1df00e2db8bb47c1dbcbaabe80827c6c780200"
cat "$file"
