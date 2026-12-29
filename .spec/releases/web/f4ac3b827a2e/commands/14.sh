set -eu
file="$(dirname "$0")/../observations/S14.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "36e733f0d5e6596d0b73b861385a28159bfc804d84f445f619724065d2246670"
cat "$file"
