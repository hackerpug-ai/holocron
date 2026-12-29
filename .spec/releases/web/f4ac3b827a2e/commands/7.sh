set -eu
file="$(dirname "$0")/../observations/S7.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "29a2592ae5db9986a5ad52bed6348d26af7dd9565e48a3bef9ec67f34b11d549"
cat "$file"
