set -euo pipefail
file="$(dirname "$0")/../S8.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "4af50b18f18c583bd019b2688eff9a2794d65d3719d3f3997d41c34ea4620591"
cat "$file"
