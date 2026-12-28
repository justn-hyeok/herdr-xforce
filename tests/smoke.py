"""Exercise the installer in a disposable Herdr home."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

root=Path(__file__).resolve().parents[1]
subprocess.run(["/opt/homebrew/bin/node" if Path("/opt/homebrew/bin/node").is_file() else "node",root/"tests/widgets.mjs"],check=True)
with tempfile.TemporaryDirectory() as tmp:
    app=Path(tmp)
    env=dict(os.environ,HERDR_APP_HOME=tmp)
    keys=app/'keys.json'
    original={"global":{"example":"example.action"}}
    keys.write_text(json.dumps(original))
    def install(*args):
        subprocess.run([sys.executable,root/'install.py',*args],check=True,env=env)
    install()
    assert json.loads(keys.read_bytes())['global']==original['global']
    layout=json.loads((app/'layouts/herdr-xforce.json').read_bytes())
    def check_refs(obj):
        if isinstance(obj,dict):
            if 'mod' in obj and isinstance(obj['mod'],str) and obj['mod'].startswith(('xf3-','xforce-')):
                assert (app/'mods'/obj['mod']/'main.js').exists(),obj['mod']
            for v in obj.values():check_refs(v)
        if isinstance(obj,list):
            for v in obj:check_refs(v)
    check_refs(layout)
    assert len(list((app/'mods').glob('*/main.js')))==13
    cli=Path.home()/'.local/bin/herdr-app'
    if cli.exists():
        for mod in sorted((app/'mods').glob("x*")):
            subprocess.run([cli,"check",str(mod.resolve())],check=True)
    modified=app/'themes/xforce-neon.json'
    modified.write_text('{}')
    install('--uninstall')
    assert modified.read_text()=='{}'
    assert json.loads(keys.read_bytes())==original
    leftovers=[p for p in (app/"mods").rglob("*") if p.is_file()]
    assert all(p.name in ("gpui-kit.d.ts","jsconfig.json") for p in leftovers)
    assert not list((app/"mods").rglob("main.js"))
    assert not list((app/'layouts').iterdir())
    print('Install, layout links, shortcut preservation and safe uninstall passed')
