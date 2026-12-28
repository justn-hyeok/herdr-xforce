#!/usr/bin/env python3
"""Install an isolated XForce layout. Requires Python 3.9+ and Git."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent
REV = "c329f3aea8d8c501a9ac93b65fc1d84763ff0f43"
ORIGIN = "https://github.com/JinJieBeWater/herdr-t3.git"
APP = Path(os.environ.get("HERDR_APP_HOME", Path.home()/".config/herdr-app")).expanduser().resolve()
STATE = APP / ".herdr-xforce-install.json"
KEYS = APP / "keys.json"


def write(path, content):
    if path.is_symlink():
        raise ValueError("Refusing symlink " + path.name)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as out:
        out.write(content)
    try:
        os.replace(out.name, path)
    finally:
        Path(out.name).unlink(missing_ok=True)


def encode(data):
    return (json.dumps(data, ensure_ascii=False, indent=2)+"\n").encode()


def read_keys():
    if KEYS.is_symlink():
        raise ValueError("Refusing linked keys.json")
    raw = KEYS.read_bytes() if KEYS.exists() else None
    return raw, json.loads(raw) if raw is not None else {}


def stage(target):
    source = target / "upstream"
    subprocess.run(["git","init","-q",str(source)],check=True)
    subprocess.run(["git","-C",str(source),"fetch","-q","--depth=1",ORIGIN,REV],check=True)
    subprocess.run(["git","-C",str(source),"checkout","-q","--detach",REV],check=True)
    for part in ("layouts","themes","mods"):
        shutil.copytree(ROOT/part,target/part)
    for mod in (source/"mods").glob("t3-*"):
        out = target/"mods"/mod.name.replace("t3-","xf3-")
        for item in mod.rglob("*"):
            if item.is_symlink():
                raise ValueError("Linked asset")
            if not item.is_file() or item.suffix in (".ts",".cjs") or item.name in ("jsconfig.json",):
                continue
            dest = out/item.relative_to(mod)
            dest.parent.mkdir(parents=True,exist_ok=True)
            if item.suffix in (".js",".json"):
                body = item.read_text().replace("herdr-t3","herdr-xforce").replace("t3-","xf3-")
                if item.suffix == ".js":
                    body = "// Adapted for the XForce namespace from Herdr T3, Apache-2.0.\n"+body
                dest.write_text(body)
            else:
                shutil.copyfile(item,dest)
    if len(list((target/"mods").glob("xf3-*/main.js"))) != 12:
        raise ValueError("Unexpected T3 runtime")
    (target/"themes/LICENSE").unlink()
    for filename in ("LICENSE","NOTICE"):
        shutil.copyfile(ROOT/filename,target/"mods/xforce-widgets"/filename)
    shutil.copyfile(ROOT/"themes/LICENSE",target/"mods/xforce-widgets/THEME-LICENSE")


def fingerprint(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def install():
    if STATE.exists():
        raise SystemExit("Already installed. Switch layouts and uninstall before upgrading.")
    with tempfile.TemporaryDirectory() as tmp:
        target = Path(tmp)
        stage(target)
        paths = [p.relative_to(target) for d in ("layouts","themes","mods")
                 for p in (target/d).rglob("*") if p.is_file()]
        raw, keys = read_keys()
        bindings = json.loads((ROOT/"keys.json").read_bytes())
        if set(keys).intersection(bindings):
            raise SystemExit("XForce shortcut group already exists")
        for rel in paths:
            p=APP/rel
            if p.exists() or p.is_symlink() or any(a.is_symlink() for a in p.parents):
                raise SystemExit("Refusing to overwrite " + str(rel))
        for mod in (target/"mods").iterdir():
            dest=APP/"mods"/mod.name
            # Herdr can leave editor metadata after an otherwise clean removal.
            if dest.exists() and (not dest.is_dir() or any(
                f.is_symlink() or f.name not in ("gpui-kit.d.ts","jsconfig.json") or not f.is_file()
                for f in dest.iterdir()
            )):
                raise SystemExit("Existing mod " + mod.name)
        created=[]
        try:
            for rel in sorted(paths,key=lambda r:r.suffix==".json" and r.parts[0]=="layouts"):
                p=APP/rel
                p.parent.mkdir(parents=True,exist_ok=True)
                with p.open("xb") as out:
                    created.append(p)
                    out.write((target/rel).read_bytes())
            if read_keys()[0]!=raw:
                raise ValueError("Shortcuts changed during installation")
            STATE.write_bytes(encode({"files":{str(r):fingerprint(target/r) for r in paths},
                                      "bindings":bindings,"hadKeys":raw is not None}))
            write(KEYS,encode({**keys,**bindings}))
        except BaseException:
            for p in reversed(created):
                p.unlink(missing_ok=True)
            STATE.unlink(missing_ok=True)
            raise
    print("Installed. Select XForce in Herdr Settings → Layout.")


def uninstall():
    if not STATE.is_file():
        raise SystemExit("No XForce installation found")
    saved=json.loads(STATE.read_bytes())
    raw,keys=read_keys()
    for group,values in saved["bindings"].items():
        if keys.get(group)==values:
            del keys[group]
        elif group in keys:
            print("Keeping edited shortcut group",group)
    if raw is not None:
        if keys or saved["hadKeys"]:
            write(KEYS,encode(keys))
        else:
            KEYS.unlink()
    parents=set()
    for rel,h in saved["files"].items():
        p=APP/rel
        if p.is_symlink() or APP not in p.resolve().parents or p.resolve()!=p:
            continue
        if p.is_file() and fingerprint(p)==h:
            p.unlink()
            parents.update(a for a in p.parents if APP/"mods" in a.parents)
        elif p.exists():
            print("Keeping modified file",rel)
    for d in sorted(parents,key=lambda p:-len(p.parts)):
        try:d.rmdir()
        except OSError:pass
    STATE.unlink()
    print("Removed unmodified XForce files.")


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--uninstall",action="store_true")
    args=parser.parse_args()
    APP.mkdir(parents=True,exist_ok=True)
    uninstall() if args.uninstall else install()
