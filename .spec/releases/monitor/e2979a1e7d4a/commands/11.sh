set -euo pipefail
file="$(dirname "$0")/../S11.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "487e66df9008201ecdb808c42c2706a7ce42c3a385fc14d2e0e053ff2157833a"
cat "$file"
