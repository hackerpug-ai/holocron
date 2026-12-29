set -eu
file="$(dirname "$0")/../observations/S10.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "f6241d390b80b07b3e703183baef850be331e499276f7b1a7850de3e85eb7be0"
cat "$file"
