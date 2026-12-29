set -eu
file="$(dirname "$0")/../observations/S10.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "31c23a7e1d1880ddec2bd5f1c90c2d6f5f323b9bb9da51dcecf010fb87feb6f4"
cat "$file"
