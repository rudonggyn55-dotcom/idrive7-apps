"""Package and audit the isolated Side View test session supervisor."""
import hashlib
import io
import json
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ID = 'amn-sideview-session-test'
ARTIFACTS = ROOT / 'artifacts'
FILES = {'session.js': ('session.js', 0o644)}
UNITS = {
    'amn-sideview-session-test.service': 'amn-sideview-session-test.service',
    'amn-sideview-session-test.socket': 'amn-sideview-session-test.socket',
}
FORBIDDEN = ('mgu-render.service', 'mgu-render.socket', 'idrive7-renderd', '/run/mgu-render/',
             '/run/amn-sideview-cam/')


def main():
    manifest = json.loads((ROOT / 'component.json').read_text(encoding='utf-8'))
    if manifest.get('id') != ID:
        raise ValueError('unexpected session component id')
    allowed = {'id', 'kind', 'version', 'title', 'description', 'requires', 'mguHmi', 'files', 'units', 'enable', 'uninstallable'}
    if set(manifest) - allowed or manifest['requires'] != {
        'mgu-deploy': '0.7.0', 'amn-sideview-render-test': '0.1.0',
        'amn-sideview-cam-test': '0.1.2', 'amn-sideview-overlay-test': '0.1.0'
    } or manifest.get('enable') != [{'unit': 'amn-sideview-session-test.socket', 'target': 'sockets.target'}]:
        raise ValueError('unexpected session manifest hook, dependency or enable policy')
    members = {}
    files = []
    for dest, (source, mode) in FILES.items():
        content = (ROOT / source).read_bytes()
        members['files/' + dest] = (content, mode)
        files.append({'path': dest, 'mode': format(mode, '04o'), 'sha256': hashlib.sha256(content).hexdigest()})
    units = []
    for name, source in UNITS.items():
        content = (ROOT / source).read_bytes()
        members['units/' + name] = (content, 0o644)
        units.append({'name': name})
    cleaned = {k: v for k, v in manifest.items() if k not in ('files', 'units', 'build')}
    cleaned['files'] = files
    cleaned['units'] = units
    metadata = json.dumps(cleaned, indent=2, sort_keys=True).encode('utf-8') + b'\n'
    members['component.json'] = (metadata, 0o644)
    for name, (content, _) in members.items():
        text = name + '\n' + content.decode('utf-8', errors='ignore')
        if any(token in text for token in FORBIDDEN):
            raise ValueError('production service/path reference in session package member: ' + name)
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
        expected = {'component.json', 'files/session.js'} | {'units/' + name for name in UNITS}
        if names != expected:
            raise ValueError('unexpected session package paths: %r' % sorted(names ^ expected))
        embedded = json.load(archive.extractfile('component.json'))
        if embedded != manifest:
            raise ValueError('embedded session manifest mismatch')
        service = archive.extractfile('units/amn-sideview-session-test.service').read().decode('utf-8')
        if 'amn-sideview-session-test.socket' not in service or 'ExecStopPost=-/bin/systemctl stop amn-sideview-overlay-test.service amn-sideview-cam-test.service amn-sideview-render-test.service' not in service:
            raise ValueError('session service does not manage only test units')
        if 'WantedBy=' in service or 'ExecStartPost=' in service:
            raise ValueError('session supervisor must not self-enable or run install hooks')
        session_js = archive.extractfile('files/session.js').read().decode('utf-8')
        if "PRODUCTION_COOKIES = '/dev/shm/amn-sideview-cookies'" not in session_js:
            raise ValueError('session must retain the read-only production claim guard')
        if 'writeFileSync(PRODUCTION_COOKIES' in session_js or 'unlinkSync(PRODUCTION_COOKIES' in session_js:
            raise ValueError('session must never write or remove production cookie state')
        socket = archive.extractfile('units/amn-sideview-session-test.socket').read().decode('utf-8')
        if 'ListenStream=/run/amn-sideview-session-test/session.sock' not in socket or 'WantedBy=sockets.target' not in socket:
            raise ValueError('session socket path or enable target mismatch')
        for name in names:
            text = name + '\n' + archive.extractfile(name).read().decode('utf-8', errors='ignore')
            if any(token in text for token in FORBIDDEN):
                raise ValueError('production reference survived session package audit: ' + name)


if __name__ == '__main__':
    main()
