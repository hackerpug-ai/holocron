set -eu
file="$(dirname "$0")/../observations/S12.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "1be0fc210678c1d73e7159e13aa2a0a01b0e3bcf539945559afdce22a9e3235e"
cat "$file"
