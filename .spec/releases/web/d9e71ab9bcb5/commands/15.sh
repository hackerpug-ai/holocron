set -eu
file="$(dirname "$0")/../observations/S15.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "00209e445accc41ff3a3699631257204a6e2921da879aa400be758a7e4e7d495"
cat "$file"
