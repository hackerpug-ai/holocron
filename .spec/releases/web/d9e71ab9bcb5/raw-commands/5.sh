set -o pipefail
doppler run -p holocron -c dev -- node packages/web/scripts/canary-page.mjs status 2>&1 | sed -En 's#^canary (https://docs\.holocrnlib\.com)/d/[^ ]+: ([0-9]+), marker holocron-canary-serving (present|absent)$#canary \1/d/[redacted]: \2, marker holocron-canary-serving \3#p'
