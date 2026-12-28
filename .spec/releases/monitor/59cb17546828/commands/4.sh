set -euo pipefail
file="$(dirname "$0")/../S4.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "22336c5e33dbcfd07c5e1fb5670621fbec175ea63d9529178031792fd77efb16"
cat "$file"
