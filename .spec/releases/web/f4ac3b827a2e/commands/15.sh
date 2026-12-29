set -eu
file="$(dirname "$0")/../observations/S15.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "40be550ac2bc3e09f6c7b7d3b3f26357deda0dab393ba028008269f5d1fb1e70"
cat "$file"
