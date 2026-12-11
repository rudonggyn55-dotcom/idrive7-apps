"""Package and audit the isolated Side View overlay MGU component."""
import hashlib
import io
import json
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ARTIFACTS = ROOT / 'artifacts'
ID = 'amn-sideview-overlay-test'
FILES = {
    'overlay.js': ('overlay.js', 0o644),
    'LICENSE.mgu-renderd': ('LICENSE.mgu-renderd', 0o644),
    'LICENSE.project': ('LICENSE.project', 0o644),
    'kit/runtime/renderd.js': ('kit/runtime/renderd.js', 0o644),
    'kit/runtime/record.js': ('kit/runtime/record.js', 0o644),
    'kit/runtime/canvas.js': ('kit/runtime/canvas.js', 0o644),
    'kit/runtime/fonts.js': ('kit/runtime/fonts.js', 0o644),
    'kit/runtime/i18n.js': ('kit/runtime/i18n.js', 0o644),
    'kit/runtime/locale.json': ('kit/runtime/locale.json', 0o644),
}
FORBIDDEN = ('/run/amn-sideview-cam/', '/dev/shm/mgu-video-amn-sideview\n')
PRODUCTION_RENDER_SOCKETS = ("'/run/mgu-render/render.sock'", "'/run/mgu-renderd/renderd.sock'")


def main():
    manifest = json.loads((ROOT / 'component.json').read_text(encoding='utf-8'))
    if manifest.get('id') != ID:
        raise ValueError('unexpected overlay component id')
    allowed = {'id', 'kind', 'version', 'title', 'description', 'requires', 'mguHmi', 'files', 'units', 'uninstallable'}
    if set(manifest) - allowed or manifest['requires'] != {
        'mgu-deploy': '0.7.0', 'amn-sideview-render-test': '0.1.2', 'amn-sideview-cam-test': '0.1.2'
    }:
        raise ValueError('unexpected overlay manifest hook, dependency or integration field')
    members = {}
    packaged_files = []
    for dest, (source, mode) in FILES.items():
        content = (ROOT / source).read_bytes()
        members['files/' + dest] = (content, mode)
        packaged_files.append({'path': dest, 'mode': format(mode, '04o'), 'sha256': hashlib.sha256(content).hexdigest()})
    unit = (ROOT / 'systemd/amn-sideview-overlay-test.service').read_bytes()
    members['units/amn-sideview-overlay-test.service'] = (unit, 0o644)
    cleaned = {k: v for k, v in manifest.items() if k not in ('files', 'units', 'build')}
    cleaned['files'] = packaged_files
    cleaned['units'] = [{'name': 'amn-sideview-overlay-test.service'}]
    metadata = json.dumps(cleaned, indent=2, sort_keys=True).encode('utf-8') + b'\n'
    members['component.json'] = (metadata, 0o644)
    for name, (content, _) in members.items():
        text = name + '\n' + content.decode('utf-8', errors='ignore')
        if any(token in text for token in FORBIDDEN):
            raise ValueError('forbidden production path in package member ' + name)
        if name == 'files/kit/runtime/renderd.js' and any(socket in text for socket in PRODUCTION_RENDER_SOCKETS):
            raise ValueError('overlay runtime must not have a production renderer socket fallback')
    ARTIFACTS.mkdir(exist_ok=True)
    target = ARTIFACTS / (ID + '@' + manifest['version'] + '.tgz')
    with tarfile.open(target, 'w:gz', format=tarfile.USTAR_FORMAT) as archive:
        for name, (content, mode) in sorted(members.items()):
            info = tarfile.TarInfo(name)
            info.size = len(content); info.mode = mode
            info.uid = info.gid = 0; info.uname = info.gname = ''; info.mtime = 0
            archive.addfile(info, io.BytesIO(content))
    audit(target, cleaned)
    digest = hashlib.sha256(target.read_bytes()).hexdigest()
    (ARTIFACTS / 'package-audit.json').write_text(json.dumps({
        'component': ID, 'archive': target.name, 'sha256': digest,
        'members': sorted(members), 'archive_audit': 'passed',
        'vehicle_coexistence': 'pending vehicle logs and testing',
    }, indent=2) + '\n', encoding='utf-8')
    (ARTIFACTS / (target.name + '.sha256')).write_text(digest + '  ' + target.name + '\n', encoding='ascii')
    print(str(target)); print(digest)


def audit(path, manifest):
    with tarfile.open(path, 'r:gz') as archive:
        names = set(archive.getnames())
        expected = {'component.json', 'units/amn-sideview-overlay-test.service'} | {'files/' + p for p in FILES}
        if names != expected:
            raise ValueError('unexpected overlay package paths: %r' % sorted(names ^ expected))
        if json.load(archive.extractfile('component.json')) != manifest:
            raise ValueError('embedded overlay manifest mismatch')
        unit = archive.extractfile('units/amn-sideview-overlay-test.service').read().decode('utf-8')
        for required in ('Requires=amn-sideview-render-test.service amn-sideview-cam-test.service',
                         'PartOf=amn-sideview-render-test.service amn-sideview-cam-test.service',
                         'ExecStart=/usr/bin/node /var/opt/amn-sideview-overlay-test/current/overlay.js'):
            if required not in unit:
                raise ValueError('overlay unit missing required dependency or command: ' + required)
        if '[Install]' in unit:
            raise ValueError('overlay unit must not be enabled directly')
        for name in names:
            text = name + '\n' + archive.extractfile(name).read().decode('utf-8', errors='ignore')
            if any(token in text for token in FORBIDDEN):
                raise ValueError('forbidden production path in final archive: ' + name)
            if name == 'files/kit/runtime/renderd.js' and any(socket in text for socket in PRODUCTION_RENDER_SOCKETS):
                raise ValueError('production renderer fallback survived in final archive')


if __name__ == '__main__':
    main()
