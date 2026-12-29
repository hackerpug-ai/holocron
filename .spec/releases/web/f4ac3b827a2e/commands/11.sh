set -eu
file="$(dirname "$0")/../observations/S11.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "fa0c51e7b7c248ad24d8e9648ac3d5b48886e3df7689a99182262363ae220c93"
cat "$file"
