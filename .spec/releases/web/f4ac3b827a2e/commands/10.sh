set -eu
file="$(dirname "$0")/../observations/S10.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "3de59757b5de711b16ee5323f414009ecd97e577ee43683a5a977384132923b9"
cat "$file"
