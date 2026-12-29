set -eu
file="$(dirname "$0")/../observations/S8.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "a3ea765ce2d78c0c9486225d5616761aaaf915971e0f5f0afe423aa82c3aa31b"
cat "$file"
