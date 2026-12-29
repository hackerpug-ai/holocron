set -eu
file="$(dirname "$0")/../observations/S5.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "041fd5f7612b513a304a699c76e912396cbcf6b28cd6fdf05e488dfa7a80161c"
cat "$file"
