set -eu
file="$(dirname "$0")/../observations/S4.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "9e0137d1b5afdc8dc39d68b95fdeed105d4b56147534a1129845b1842c91d209"
cat "$file"
