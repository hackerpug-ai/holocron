set -eu
file="$(dirname "$0")/../observations/S13.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "1087028cac4bfdd67da61a33753287c44b7e150c3ca9948afdeadd161f876e74"
cat "$file"
