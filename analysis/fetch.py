"""Download every monthly chess.com archive for a player. Finished months are cached; only the newest is refreshed."""

import json
import sys
import time
import urllib.request
from pathlib import Path

user = sys.argv[1].lower()
out = Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)


def get(u):
    for i in range(5):
        try:
            return json.load(
                urllib.request.urlopen(
                    urllib.request.Request(u, headers={"User-Agent": "chess-pattern-tool/1.0"}), timeout=60
                )
            )
        except Exception as e:
            err = e
            time.sleep(3 * (i + 1))
    raise err


urls = get(f"https://api.chess.com/pub/player/{user}/games/archives")["archives"]
for k, u in enumerate(urls):
    f = out / ("-".join(u.split("/")[-2:]) + ".json")
    if f.exists() and k < len(urls) - 1:
        continue
    f.write_text(json.dumps(get(u)))
    time.sleep(0.3)
print(len(urls), "months,", sum(len(json.loads(f.read_text())["games"]) for f in out.glob("*.json")), "games")
