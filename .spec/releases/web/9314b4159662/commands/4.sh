set -eu
file="$(dirname "$0")/../observations/S4.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "222449a4224f9b70e011e62f5ebe2ee6c60a700e1f7e0b52884b2a67f6f82ba2"
cat "$file"
