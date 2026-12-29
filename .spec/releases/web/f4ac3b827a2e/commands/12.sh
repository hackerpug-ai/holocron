set -eu
file="$(dirname "$0")/../observations/S12.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "c61e8e4115850f8d468ed6d1179eb5d67c65301adc577e9dfd009fe6204a9a55"
cat "$file"
