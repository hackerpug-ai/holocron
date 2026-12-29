set -eu
file="$(dirname "$0")/../observations/S4.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "65a295868e7b04634d27a3c873156b9faf42f5d18cf203200e4fb2e9bf825c56"
cat "$file"
