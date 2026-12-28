set -euo pipefail
file="$(dirname "$0")/../S11.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "88930d103c926442ee07995b87c4f25e7d278a9c495c2acabecfb21da9d86597"
cat "$file"
