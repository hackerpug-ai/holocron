set -eu
file="$(dirname "$0")/../observations/S4.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "991fa5e0aab174cf85fcc04b470232253944ce73b5328456a7c554e40cd634b1"
cat "$file"
