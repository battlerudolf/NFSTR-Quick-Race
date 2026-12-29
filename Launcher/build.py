"""Assemble the shared race scripts and the Windows launcher."""
import hashlib
import json
import lzma
from pathlib import Path
import re
import shutil

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
MODULES = """
retry music transition awards gauntlet events difficulty patrol relocation
reinforcements barricades intersections roadblocks police deployment gunfire
pursuit-plan replacement pursuit-grid pace traction traffic rotation attacks
pursuit visibility standings race roster lighting racers shortcuts waterfront
approach start tunnels lanes radio
""".split()


def template(random_shortcuts):
    # Keep one source tree for both shortcut policies. Only the random
    # policy needs an extra module and a reset on each new starting grid.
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


def payload():
    return {
        "roles": json.loads((DATA / "music.json").read_bytes()),
        "templates": {"default": template(False), "random": template(True)},
    }


def main():
    home = HERE / "build"
    core = home / "Core"
    core.mkdir(parents=True, exist_ok=True)
    for name in ("Settings.ini", "Music.ini"):
        if not (home / name).exists():
            shutil.copyfile(HERE / name, home / name)
    files = ("play.py", "overlay.py", "burst.py", "music_config.py", "tuning.py")
    for name in files:
        shutil.copyfile(HERE / "core" / name, core / name)
    shutil.copyfile(DATA / "overlay.qrd", core / "overlay.qrd")
    runtime = json.dumps(payload(), ensure_ascii=False, separators=(",", ":")).encode()
    (core / "runtime.xz").write_bytes(lzma.compress(runtime, preset=7))
    hashes = {name: hashlib.sha256((core / name).read_bytes()).hexdigest()
              for name in (*files, "overlay.qrd", "runtime.xz")}
    (core / "release.json").write_text(json.dumps({"files": hashes}, indent=2) + "\n", encoding="utf-8")
    print("Launcher:", core / "play.py")


if __name__ == "__main__":
    main()
