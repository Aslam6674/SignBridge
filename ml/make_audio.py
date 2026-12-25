"""Generate one mp3 per sign per language into web/public/audio/<lang>/<SIGN_ID>.mp3.

Reads the sign words from Supabase with the secret key (set it in the terminal
only, never in a file). Existing files are skipped; use --force to redo them.
"""
import asyncio
import os
import sys
from pathlib import Path

import edge_tts
import requests

VOICES = {
    "en": "en-IN-NeerjaNeural",
    "hi": "hi-IN-SwaraNeural",
    "te": "te-IN-ShrutiNeural",
}
force = "--force" in sys.argv

url = os.environ["SUPABASE_URL"].rstrip("/")
key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
headers = {"apikey": key}
if key.startswith("eyJ"):
    headers["Authorization"] = f"Bearer {key}"

r = requests.get(
    f"{url}/rest/v1/signs",
    headers=headers,
    params={"select": "sign_id,text_en,text_hi,text_te"},
    timeout=60,
)
r.raise_for_status()
signs = [s for s in r.json() if s["sign_id"] != "NOTHING"]
print(f"{len(signs)} signs")


async def main():
    for lang, voice in VOICES.items():
        out = Path(f"../web/public/audio/{lang}")
        out.mkdir(parents=True, exist_ok=True)
        for s in signs:
            path = out / f"{s['sign_id']}.mp3"
            if path.exists() and not force:
                continue
            text = s[f"text_{lang}"]
            await edge_tts.Communicate(text, voice).save(str(path))
            print(f"{lang} {s['sign_id']}: {text}")


asyncio.run(main())
print("done")