#!/bin/sh
# Whiteboard with LLM - start the board server and open the board page.
cd "$(dirname "$0")"
(sleep 1; xdg-open http://localhost:8787/ 2>/dev/null || open http://localhost:8787/ 2>/dev/null) &
node serve.js
