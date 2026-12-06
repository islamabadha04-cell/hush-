"""Rebuild website/downloads/hush-extension.zip from extension/ excluding Chrome _metadata."""

import hashlib
import os
import zipfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
EXT_DIR = os.path.join(ROOT, "extension")
ZIP_PATH = os.path.join(ROOT, "website", "downloads", "hush-extension.zip")


def main():
    os.makedirs(os.path.dirname(ZIP_PATH), exist_ok=True)
    with zipfile.ZipFile(ZIP_PATH, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for root, dirs, files in os.walk(EXT_DIR):
            dirs[:] = sorted(d for d in dirs if d != "_metadata" and not d.startswith("."))
            files.sort()
            for fn in files:
                if fn.startswith("."):
                    continue
                full = os.path.join(root, fn)
                arc = "hush/" + os.path.relpath(full, EXT_DIR).replace("\\", "/")
                zf.write(full, arc)

    zip_hashes = {}
    with zipfile.ZipFile(ZIP_PATH, "r") as zf:
        for info in zf.infolist():
            if not info.is_dir():
                assert "_metadata" not in info.filename, f"Unexpected _metadata entry: {info.filename}"
                zip_hashes[info.filename] = hashlib.sha256(zf.read(info.filename)).hexdigest()

    ext_hashes = {}
    for root, dirs, files in os.walk(EXT_DIR):
        dirs[:] = [d for d in dirs if d != "_metadata" and not d.startswith(".")]
        for fn in files:
            if fn.startswith("."):
                continue
            full = os.path.join(root, fn)
            arc = "hush/" + os.path.relpath(full, EXT_DIR).replace("\\", "/")
            with open(full, "rb") as f:
                ext_hashes[arc] = hashlib.sha256(f.read()).hexdigest()

    assert zip_hashes == ext_hashes, "ZIP parity check failed"
    print(f"Rebuilt {ZIP_PATH}: {len(zip_hashes)} files ({os.path.getsize(ZIP_PATH)} bytes)")


if __name__ == "__main__":
    main()
