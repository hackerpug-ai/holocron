set -eu
file="$(dirname "$0")/../observations/S11.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "e076d12f9f6ff0b98f73ac5c6e04bedfc04ed76360addfd739813bb8aa0db619"
cat "$file"
