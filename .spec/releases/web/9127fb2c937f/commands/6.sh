set -eu
file="$(dirname "$0")/../observations/S6.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "29d9ba903e55668240bc9ad29d1cebe2918bfb89a412c845f96ba4be3f87ea1e"
cat "$file"
