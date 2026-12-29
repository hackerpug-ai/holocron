set -eu
file="$(dirname "$0")/../observations/S6.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "87aae3eb96f21aece776c2c3f86e37a47b4d7f4fbc6b1ab814d5e5260b68feb8"
cat "$file"
