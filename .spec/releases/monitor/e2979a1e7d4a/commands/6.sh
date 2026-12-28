set -euo pipefail
file="$(dirname "$0")/../S6.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "b6b79324cfc74199ebc3d2d7cb0083d9fb6f3e7f05d042acc78e28d7316cfb9f"
cat "$file"
