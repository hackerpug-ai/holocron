set -eu
file="$(dirname "$0")/../observations/S10.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "5b193ca6ef408d6e63c94aa6382a1dbd462cca9f23c8518151bd423b877f5825"
cat "$file"
