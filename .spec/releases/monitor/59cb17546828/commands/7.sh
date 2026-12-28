set -euo pipefail
file="$(dirname "$0")/../S7.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "ba0ffd0597a98346338c3529fe72328daa39a77ec6f815befc18344de826f4d8"
cat "$file"
