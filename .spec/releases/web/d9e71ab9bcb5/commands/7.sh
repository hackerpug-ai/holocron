set -eu
file="$(dirname "$0")/../observations/S7.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "f475b2d967fd7de2784b36ce66341a7d08bd924a5278bddef9bc5f1d68fb5d2c"
cat "$file"
