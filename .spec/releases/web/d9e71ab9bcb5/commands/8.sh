set -eu
file="$(dirname "$0")/../observations/S8.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "7cbc4b6ee667aaa8e54e7ed358ac1a160a3e57716f2376daebeab8d7d2937719"
cat "$file"
