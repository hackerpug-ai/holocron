set -eu
file="$(dirname "$0")/../observations/S15.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "7c71da4b8f2eebc1a40a1b48c5df4b7042b9fcdba83bc5ae1edb45779f7ff6e9"
cat "$file"
