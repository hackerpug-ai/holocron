set -eu
file="$(dirname "$0")/../observations/S12.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "46cd7f9717ee689f9f8506427afcb7883482b955eb6c2347701b51cbc24ef998"
cat "$file"
