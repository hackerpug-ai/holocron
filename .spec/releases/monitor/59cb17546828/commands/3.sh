set -euo pipefail
file="$(dirname "$0")/../S3.log"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "7935231c206333fc4501289e4dbc87058db21f9e3b0d9debf24297acc5d4af57"
cat "$file"
