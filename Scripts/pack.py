"""Build QuickRace.dat and the matching C++ header. No game or network access."""
import hashlib
import json
import lzma
from pathlib import Path
import re
import shutil
import struct
import zlib

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
MODULES = """
retry music transition awards gauntlet events difficulty patrol relocation
reinforcements barricades intersections roadblocks police deployment gunfire
pursuit-plan replacement pursuit-grid pace traction traffic rotation attacks
pursuit visibility standings race roster lighting racers shortcuts waterfront
approach start tunnels lanes radio-cast radio-priority radio-stories radio-road
radio-channel radio-shortcuts radio-reactions radio-scenes radio garage
""".split()


def template(random_shortcuts):
    """Assemble the same modules for both INI policies; only random adds route choices."""
    parts = []
    for name in MODULES:
        if name == "shortcuts" and not random_shortcuts:
            continue
        text = (HERE / "runtime" / (name + ".js")).read_text(encoding="utf-8")
        if name == "racers" and random_shortcuts:
            for arg in ("null", "grid"):
                anchor = f"qrToll.start({arg});"
                if text.count(anchor) != 1:
                    raise ValueError(f"Missing grid initialization: {arg}")
                text = text.replace(anchor, anchor + f"qrShortcutGrid({arg});")
        parts.append(text)

    def inline(match):
        kind, name = match.groups()
        table = (DATA / (name + ".json")).read_text(encoding="utf-8").strip()
        json.loads(table)
        if kind == "String":
            return json.dumps(table)
        if kind == "Quoted":
            return "'" + table.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "\\n") + "'"
        return table

    script = re.sub(r'qr(Table|String|Quoted)\("([a-z-]+)"\)', inline, "".join(parts))
    for key in ("MUSIC", "TUNING", "AUDIO"):
        token = f"__QR_{key}__"
        if script.count(token) != 1:
            raise ValueError(f"Expected one {token} in the player script")
        script = script.replace(token, f"@QR_{key}@")
    return script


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
    raw = lzma.decompress((DATA / "overlay.qrd").read_bytes())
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
    buf += string(json.dumps(json.loads((DATA / "music.json").read_bytes())))
    buf += string(template(False))
    buf += string(template(True))
    if not re.fullmatch("[0-9a-f]{64}", meta["target"]):
        raise ValueError("Invalid cache digest")
    return buf, meta


def main():
    out = HERE.parent / "build"
    package = out / "package"
    directory = package / "Scripts" / "QuickRace"
    directory.mkdir(parents=True, exist_ok=True)
    raw, meta = pack()
    compressed = zlib.compress(raw, 9)
    digest = hashlib.sha256(compressed).hexdigest()
    (directory / "QuickRace.dat").write_bytes(compressed)
    fields = {
        "RAW_SIZE": len(raw), "DAT_SIZE": len(compressed), "DAT_HASH": digest,
        "QR_TARGET_SIZE": meta["size"], "QR_TARGET_HASH": meta["target"],
        "QR_CACHE_ID": meta["target"][:8], "QR_SOURCE_COUNT": len(meta["sources"]),
        "QR_RUN_COUNT": len(meta["program"]),
    }
    definitions = "".join(f'#define {k} {v}u\n' if isinstance(v, int) else
                          f'#define {k} "{v}"\n' for k, v in fields.items())
    (out / "data.h").write_text(definitions, encoding="ascii")
    for name in ("Music.ini", "Settings.ini"):
        shutil.copyfile(HERE / name, directory / name)
    for name in ("dinput8.ini", "LICENSES.txt"):
        shutil.copyfile(HERE.parent / name, package / name)
    print("QuickRace.dat:", digest)


if __name__ == "__main__":
    main()
