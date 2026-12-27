"""Private Vercel Blob storage compatible with SubTrack's original record keys."""

import hashlib
import os
import re

import httpx

API = "https://vercel.com/api/blob"


def path(namespace, key):
    return namespace + "/" + hashlib.sha256(key.encode()).hexdigest() + ".json"


class BlobStore:
    def __init__(self):
        store = os.environ["SUBTRACK_BLOB_ID"].removeprefix("store_")
        if not re.fullmatch(r"[a-zA-Z0-9]+", store):
            raise ValueError("Invalid store")
        self.origin = "https://" + store.lower() + ".private.blob.vercel-storage.com/"
        self.client = httpx.Client(
            headers={
                "Authorization": "Bearer " + os.environ["BLOB_READ_WRITE_TOKEN"],
                "x-api-version": "13",
            },
            timeout=12,
            follow_redirects=False,
        )

    def read(self, name):
        r = self.client.get(
            self.origin + name,
            params={"cache": "0"},
            headers={"Accept-Encoding": "identity", "Cache-Control": "no-cache"},
        )
        if r.status_code == 404:
            return None, None
        r.raise_for_status()
        return r.json(), r.headers["etag"]

    def save(self, name, value, etag=None):
        headers = {
            "x-vercel-blob-access": "private",
            "x-add-random-suffix": "0",
            "x-allow-overwrite": "1" if etag else "0",
            "x-content-type": "application/json",
        }
        if etag:
            headers["x-if-match"] = etag
        r = self.client.put(
            API + "/", params={"pathname": name}, headers=headers, json=value
        )
        if r.status_code in (409, 412) or (
            r.status_code == 400 and "already exists" in r.text.lower()
        ):
            self.conflict = ("update" if etag else "create") + "_" + str(r.status_code)
            return False
        r.raise_for_status()
        return True

    def delete(self, name):
        r = self.client.post(API + "/delete", json={"urls": [name]})
        r.raise_for_status()

    def keys(self, namespace):
        params = {"prefix": namespace + "/", "limit": 1000}
        while True:
            res = self.client.get(API + "/", params=params)
            res.raise_for_status()
            data = res.json()
            for item in data["blobs"]:
                key = item["pathname"]
                if re.fullmatch(re.escape(namespace) + "/[a-f0-9]{64}\\.json", key):
                    yield key
            if not data.get("hasMore"):
                return
            cursor = data.get("cursor")
            if not cursor or cursor == params.get("cursor"):
                raise RuntimeError("Invalid storage cursor")
            params["cursor"] = cursor

    def pending(self):
        r = self.client.get(API + "/", params={"prefix": "pending/", "limit": 20})
        r.raise_for_status()
        return [
            x["pathname"]
            for x in r.json()["blobs"]
            if re.fullmatch("pending/[a-f0-9]{64}.json", x["pathname"])
        ]


def storage():
    db = BlobStore()
    try:
        yield db
    finally:
        db.client.close()
