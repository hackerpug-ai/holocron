set -eu
file="$(dirname "$0")/../observations/S9.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "973a38a6857e6ec37dd7681ceb1aaf185be57a44093f7516e1f9cdfec3672e50"
cat "$file"
