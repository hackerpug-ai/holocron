set -eu
file="$(dirname "$0")/../observations/S7.txt"
test "$(shasum -a 256 "$file" | cut -d" " -f1)" = "38b235457c5ae7dfd33c36634b821d6a700276a090593a785d70ef725e7f9db7"
cat "$file"
