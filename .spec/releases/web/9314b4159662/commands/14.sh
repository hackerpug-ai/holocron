set -eu
file="$(dirname "$0")/../observations/S14.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "2e471b9f0b14ed8eaff21bcda4b94e060e9d4e1119854fd20229e800f35aed18"
cat "$file"
