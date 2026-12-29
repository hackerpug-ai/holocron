set -eu
file="$(dirname "$0")/../observations/S3.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "c89c4a4324fa734898f4fb5bf3391edd67a705251c1a6dd077fc97151ddbb69e"
cat "$file"
