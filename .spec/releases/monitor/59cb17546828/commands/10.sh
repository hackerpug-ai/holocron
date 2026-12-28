set -euo pipefail
file="$(dirname "$0")/../S10.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "14f248ec623b7c7034071c75b43296106b898f2fe10ebe4ff37b543ebf005340"
cat "$file"
