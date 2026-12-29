set -eu
file="$(dirname "$0")/../observations/S1.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "399140cc4bb98b70d2c14bb19b8c43599d36e4db3def7e09e35e620413971070"
cat "$file"
