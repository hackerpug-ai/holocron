set -eu
file="$(dirname "$0")/../observations/S14.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "25b24d0f1c361ed5d92348dbab8067ed69c36230f9636bf85a3f6e8e8fa6ac1d"
cat "$file"
