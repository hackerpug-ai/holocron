set -euo pipefail
file="$(dirname "$0")/../S9.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "8f684466fdb1deea3b829fb0967a0f59fe93811ee5e95f80e158f50a13321213"
cat "$file"
