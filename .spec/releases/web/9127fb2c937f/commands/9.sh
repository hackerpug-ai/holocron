set -eu
file="$(dirname "$0")/../observations/S9.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "56799611b5065779d0c652777ed114aeed9917833ebd133ea49dcdaf9655ae81"
cat "$file"
