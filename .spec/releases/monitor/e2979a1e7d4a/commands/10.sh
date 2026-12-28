set -euo pipefail
file="$(dirname "$0")/../S10.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "b295e5898068c129caf51e956604200d8c83f18ef389af9b8aede5ef2d9eaa19"
cat "$file"
