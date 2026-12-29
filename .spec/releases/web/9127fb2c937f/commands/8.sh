set -eu
file="$(dirname "$0")/../observations/S8.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "d1b4f6a75a5b4016fd2efc92e6fb0c470476b4200a1cc1b837113c4a3d2be6f2"
cat "$file"
