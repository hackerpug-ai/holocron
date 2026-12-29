set -eu
file="$(dirname "$0")/../observations/S8.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "2d8819ab2f53c08809c8e329836292ed5c1e34cf6c99198c3cf5facfb0d03361"
cat "$file"
