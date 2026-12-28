set -euo pipefail
file="$(dirname "$0")/../S3.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "79a0ac140926bc64b8dbc741108825fe97f0a587e3fdff67e8618b8494e792ef"
cat "$file"
