set -eu
file="$(dirname "$0")/../observations/S12.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "f95d7c87a543bf41ad1c22406cacfc9c1c98c5ef3f4567b5407eb55553d4a846"
cat "$file"
