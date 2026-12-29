set -eu
file="$(dirname "$0")/../observations/S15.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "d0213c7aa6aca5c3c88f96e85df805689444c96d8ce3e59e588217e09ddc4cda"
cat "$file"
