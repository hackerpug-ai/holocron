set -euo pipefail
file="$(dirname "$0")/../S8.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "68822c15a930fcb00b3c74906c8085b5b42c31562e367e675cf74407d17c67f5"
cat "$file"
