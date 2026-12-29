set -eu
file="$(dirname "$0")/../observations/S11.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "03c7f2d8da0b49f7abe102e53775ea8e2e376b4fcd8b616adebdf810c39014e7"
cat "$file"
