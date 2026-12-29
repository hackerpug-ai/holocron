set -eu
file="$(dirname "$0")/../observations/S6.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "7c587ab617e877587f45de737b87ead83cd2559fb476ff81f8aaba9114201a7c"
cat "$file"
