"""Download all training samples from Supabase into ml/data/samples.json.

Uses the SECRET (service role) key, because row-level security only lets each
user read their own clips. Run it on your own PC only. Never commit the key
and never put it in a file.
"""
import json
import os
import pathlib

import requests

url = os.environ["SUPABASE_URL"].rstrip("/")
key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]

headers = {"apikey": key}
if key.startswith("eyJ"):  # legacy JWT-style key
    headers["Authorization"] = f"Bearer {key}"

PAGE = 100  # clips are ~40 KB each, so keep pages small
rows, offset = [], 0
while True:
    r = requests.get(
        f"{url}/rest/v1/training_samples",
        headers={**headers, "Range-Unit": "items", "Range": f"{offset}-{offset + PAGE - 1}"},
        params={
            "select": "id,contributor,performer,sign_id,frames,fps,consent_version,created_at",
            "order": "created_at.asc",
        },
        timeout=120,
    )
    r.raise_for_status()
    batch = r.json()
    rows += batch
    print(f"downloaded {len(rows)} clips")
    if len(batch) < PAGE:
        break
    offset += PAGE

out = pathlib.Path("data")
out.mkdir(exist_ok=True)
(out / "samples.json").write_text(json.dumps(rows))
print(f"saved {len(rows)} clips to data/samples.json")