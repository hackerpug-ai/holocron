set -euo pipefail
file="$(dirname "$0")/../S6.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "e0e424ec1cf065f7bfee74ba0ccedc1f84020b969714a8cfbd2bcc1b6ff9019f"
cat "$file"
