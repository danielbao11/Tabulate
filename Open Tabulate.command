#!/bin/zsh
cd -- "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then
  echo "Tabulate needs Node.js 20.19 or newer. Install Node.js, then reopen this file."
  read -r "?Press Return to close."
  exit 1
fi
node launch.mjs
