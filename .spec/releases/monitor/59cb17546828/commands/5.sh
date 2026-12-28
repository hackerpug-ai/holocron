set -euo pipefail
file="$(dirname "$0")/../S5.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "f3bc1071a552234f923132c7d0c28c947666f95e29f29dd0b36e3df5966705e5"
cat "$file"
