set -eu
file="$(dirname "$0")/../observations/S11.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "2f59bbd3320a3ca6ad02b84de8bfbbdb14553908e93c32554d314b3ce769cfdc"
cat "$file"
