"""Pack the shared overlay recipe and both race scripts for the x86 plugin."""
import hashlib
import json
import lzma
from pathlib import Path
import shutil
import struct
import sys
import zlib

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parent / "Launcher"
sys.path.insert(0, str(SOURCE))
from build import payload


def words(*values):
    return struct.pack("<" + "I" * len(values), *values)


def string(value):
    data = value.encode("utf-8")
    return words(len(data)) + data


def path(name):
    if not name.isascii() or not 0 < len(name) < 128 or name.startswith("/") or ".." in name or ":" in name or "\\" in name:
        raise ValueError(name)
    return string(name.replace("/", "\\"))


def pack():
    raw = lzma.decompress((SOURCE / "data" / "overlay.qrd").read_bytes())
    end = 4 + int.from_bytes(raw[:4], "little")
    meta = json.loads(raw[4:end])
    buf = bytearray(words(len(meta["layout"]), len(meta["sources"]),
                          len(meta["program"]), len(raw) - end, meta["size"]))
    for name, (prefix, length, digest) in meta["layout"].items():
        buf += path(name) + words(prefix, length) + bytes.fromhex(digest)
        buf += bytes.fromhex(meta["stock"].get(name, "00" * 32))
    for name in meta["sources"]:
        buf += path(name)
    for command in meta["program"]:
        buf += struct.pack("<iII", *command)
    buf += raw[end:]
    scripts = payload()
    buf += string(json.dumps(scripts["roles"]))
    for mode in ("default", "random"):
        buf += string(scripts["templates"][mode])
    return buf


def main():
    out = HERE / "build"
    directory = out / "Scripts" / "QuickRace"
    directory.mkdir(parents=True, exist_ok=True)
    raw = pack()
    compressed = zlib.compress(raw, 9)
    digest = hashlib.sha256(compressed).hexdigest()
    (directory / "QuickRace.dat").write_bytes(compressed)
    (out / "data.h").write_text(
        f'#define RAW_SIZE {len(raw)}u\n#define DAT_SIZE {len(compressed)}u\n#define DAT_HASH "{digest}"\n',
        encoding="ascii",
    )
    for name in ("Music.ini", "Settings.ini"):
        if not (directory / name).exists():
            shutil.copyfile(SOURCE / name, directory / name)
    shutil.copyfile(HERE.parent / "dinput8.ini", out / "dinput8.ini")
    print("QuickRace.dat:", digest)


if __name__ == "__main__":
    main()
