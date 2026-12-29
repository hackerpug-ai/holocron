set -eu
file="$(dirname "$0")/../observations/S13.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "64def1e0e0222b8a61608469d77a72029bf4abf08aeae29d7af943df1b046147"
cat "$file"
