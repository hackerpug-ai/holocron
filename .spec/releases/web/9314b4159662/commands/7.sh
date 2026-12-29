set -eu
file="$(dirname "$0")/../observations/S7.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "65edf5aa1532c1bf63aaefeb4db0f7b6a1cad1ebc07409eedb04107ed48d65e7"
cat "$file"
