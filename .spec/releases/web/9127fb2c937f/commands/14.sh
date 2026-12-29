set -eu
file="$(dirname "$0")/../observations/S14.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "7a001ec83309c6aff53ee01cd20f7ce5f056d1b4347c679b97b185a1461c63ad"
cat "$file"
