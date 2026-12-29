set -eu
file="$(dirname "$0")/../observations/S13.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "fb7922098f8ff2a86ca2aacae20e16413da2ef35518665b5952e88ed5b7c1d86"
cat "$file"
