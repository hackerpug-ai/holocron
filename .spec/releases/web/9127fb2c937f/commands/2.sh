set -eu
file="$(dirname "$0")/../observations/S2.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "971d74b6944432e6821111acdcb9f6ae32b3538c3cfe50c07a88a1e065202b35"
cat "$file"
