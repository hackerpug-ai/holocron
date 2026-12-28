set -euo pipefail
file="$(dirname "$0")/../S2.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "2e3f3386ae141d4ceeb89bd1d61e20187ea92fbbacc17d0c1de13be55f4f3072"
cat "$file"
