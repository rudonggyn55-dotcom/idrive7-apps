"""Exercise package allowlists in temporary trees; fixture ELF is never delivered."""
import importlib.util
import json
import shutil
import tempfile
import tarfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]


def check(name):
    root = REPO / 'native' / ('amn-sideview-' + name + '-test')
    spec = importlib.util.spec_from_file_location('package_' + name, root / 'package.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    with tempfile.TemporaryDirectory(prefix='sideview-package-audit-') as temporary:
        dest = Path(temporary)
        shutil.copy(root / 'component.json', dest / 'component.json')
        manifest = json.loads((dest / 'component.json').read_text(encoding='utf-8'))
        for entry in manifest['files'] + manifest['units']:
            relative = entry['from']
            target = dest / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            if name == 'render' and relative == 'build/target/mgu-render':
                target.write_bytes(b'\x7fELF\x02\x01' + b'\0' * 58)
            else:
                shutil.copy(root / relative, target)
        module.ROOT = dest
        module.ARTIFACTS = dest / 'artifacts'
        if name == 'render':
            module.ELF = dest / 'build/target/mgu-render'
        module.main()
        for package in module.ARTIFACTS.glob('*.tgz'):
            with tarfile.open(package, 'r:gz') as archive:
                names = archive.getnames()
                assert names == sorted(names)
                for member in archive.getmembers():
                    assert member.isfile(), member.name
                    raw = archive.extractfile(member).read()
                    text = member.name + '\n' + ('' if raw.startswith(b'\x7fELF') else raw.decode('utf-8', 'ignore'))
                    for forbidden in ('/run/mgu-render/', '/run/mgu-renderd/', '/run/amn-sideview-cam/',
                                      '/dev/shm/mgu-video-amn-sideview\n', 'mgu-render.service', 'idrive7-renderd'):
                        assert forbidden not in text, (package.name, member.name, forbidden)
        report = json.loads((module.ARTIFACTS / 'package-audit.json').read_text(encoding='utf-8'))
        assert report['archive_audit'] == 'passed'
        for field, value in [('postInstall', ['touch', '/tmp/forbidden']),
                             ('requires', {'mgu-render': '0.6.33'}),
                             ('enable', [{'unit': 'mgu-render.service', 'target': 'multi-user.target'}])]:
            bad = dict(manifest)
            bad[field] = value
            (dest / 'component.json').write_text(json.dumps(bad), encoding='utf-8')
            try:
                module.main()
            except ValueError:
                pass
            else:
                raise AssertionError(name + ' accepted forbidden manifest change: ' + field)
        print('PASS:', name, 'package allowlist and forbidden hook/dependency/enable rejection')


for component in ('render', 'overlay', 'session'):
    check(component)
