set -eu
file="$(dirname "$0")/../observations/S6.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "10c303adbd11d307d2cbe6fa7090d0f1d192cc40080d9c9d8ea4bfc5278efe8f"
cat "$file"
