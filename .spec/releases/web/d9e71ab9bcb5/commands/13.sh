set -eu
file="$(dirname "$0")/../observations/S13.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "0aa6b458283652163a94ad2b08a17c0887f72f6d1367cbb24a43f7253f1c95b3"
cat "$file"
