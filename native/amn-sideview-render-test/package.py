"""Build and audit the isolated Side View renderer MGU component."""
import hashlib
import io
import json
import re
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ARTIFACTS = ROOT / 'artifacts'
ELF = ROOT / 'build' / 'target' / 'mgu-render'
COMPONENT_ID = 'amn-sideview-render-test'
FORBIDDEN = (
    '/run/mgu-render/', '/run/mgu-renderd/', '/run/amn-sideview-cam/',
    '/dev/shm/mgu-video-amn-sideview', 'mgu-render.service',
    'mgu-render.socket', 'mgu-render-hmi', 'display-bridge',
    'postInstall', 'keepRunning',
)


def main():
    manifest = json.loads((ROOT / 'component.json').read_text(encoding='utf-8'))
    if manifest.get('id') != COMPONENT_ID:
        raise ValueError('unexpected renderer test component id')
    allowed = {'id', 'kind', 'version', 'title', 'description', 'requires', 'mguHmi', 'build', 'files', 'units', 'uninstallable'}
    if set(manifest) - allowed or manifest['requires'] != {'mgu-deploy': '0.7.0'}:
        raise ValueError('unexpected renderer manifest hook, dependency or integration field')
    data = ELF.read_bytes()
    if data[:6] != b'\x7fELF\x02\x01':
        raise ValueError('renderer target must be ELF64 little-endian')
    members = {
        'files/amn-sideview-render-test': (data, 0o755),
        'files/mgu-render-test.conf': ((ROOT / 'mgu-render-test.conf').read_bytes(), 0o644),
        'files/LICENSE.mgu-renderd': ((ROOT / 'LICENSE.mgu-renderd').read_bytes(), 0o644),
        'units/amn-sideview-render-test.service': ((ROOT / 'systemd/amn-sideview-render-test.service').read_bytes(), 0o644),
    }
    cleaned = {k: v for k, v in manifest.items() if k not in ('build', 'files', 'units')}
    cleaned['files'] = []
    for member, (content, mode) in sorted(members.items()):
        if member.startswith('files/'):
            cleaned['files'].append({
                'path': member[6:], 'mode': format(mode, '04o'),
                'sha256': hashlib.sha256(content).hexdigest(),
            })
    cleaned['units'] = [{'name': 'amn-sideview-render-test.service'}]
    metadata = json.dumps(cleaned, indent=2, sort_keys=True).encode('utf-8') + b'\n'
    for name, (content, _) in members.items():
        text = name + '\n' + ('' if content.startswith(b'\x7fELF') else content.decode('utf-8', errors='ignore'))
        for token in FORBIDDEN:
            if token in text:
                raise ValueError('forbidden production integration in package member %s: %s' % (name, token))
        if name == 'files/mgu-render-test.conf':
            config = {}
            for line in text.splitlines():
                if '=' in line and not line.lstrip().startswith('#'):
                    key, value = line.split('=', 1)
                    config[key.strip()] = value.strip()
                if line.startswith(('foreground_gate =', 'controller_gate =', 'local_conf =',
                                    'shared_path =', 'bridge_path =', 'controller_lib =')) and line.split('=', 1)[1].strip():
                    raise ValueError('test renderer configuration must keep gate and shared paths empty')
            if config.get('touch') != '1' or config.get('touch_iface') != 'vlan73' or \
                    config.get('touch_saddr') != '160.48.199.115' or config.get('touch_area') != '0,0,1920,720':
                raise ValueError('test renderer touch route must be source-pinned and limited to the ID7 display')
    members['component.json'] = (metadata, 0o644)
    ARTIFACTS.mkdir(exist_ok=True)
    target = ARTIFACTS / (COMPONENT_ID + '@' + manifest['version'] + '.tgz')
    with tarfile.open(target, 'w:gz', format=tarfile.USTAR_FORMAT) as archive:
        for name, (content, mode) in sorted(members.items()):
            info = tarfile.TarInfo(name)
            info.size = len(content)
            info.mode = mode
            info.uid = info.gid = 0
            info.uname = info.gname = ''
            info.mtime = 0
            archive.addfile(info, io.BytesIO(content))
    audit(target, cleaned)
    digest = hashlib.sha256(target.read_bytes()).hexdigest()
    (ARTIFACTS / 'package-audit.json').write_text(json.dumps({
        'component': COMPONENT_ID, 'archive': target.name, 'sha256': digest,
        'members': sorted(members), 'archive_audit': 'passed',
        'vehicle_coexistence': 'pending vehicle logs and testing',
    }, indent=2) + '\n', encoding='utf-8')
    (ARTIFACTS / (target.name + '.sha256')).write_text(digest + '  ' + target.name + '\n', encoding='ascii')
    print(str(target))
    print(digest)


def audit(path, manifest):
    with tarfile.open(path, 'r:gz') as archive:
        names = set(archive.getnames())
        expected = {
            'component.json', 'files/amn-sideview-render-test',
            'files/mgu-render-test.conf', 'files/LICENSE.mgu-renderd',
            'units/amn-sideview-render-test.service',
        }
        if names != expected:
            raise ValueError('unexpected component archive paths: %r' % sorted(names ^ expected))
        embedded = json.load(archive.extractfile('component.json'))
        if embedded != manifest:
            raise ValueError('embedded component metadata differs from audited manifest')
        unit = archive.extractfile('units/amn-sideview-render-test.service').read().decode('utf-8')
        if not re.search(r'^ExecStart=.*amn-sideview-render-test -c .*mgu-render-test\.conf$', unit, re.M):
            raise ValueError('service does not start only the isolated renderer configuration')
        if re.search(r'^\s*(WantedBy|RequiredBy)=', unit, re.M) or 'ExecStartPost=' in unit:
            raise ValueError('test renderer must not be enabled or run post-install hooks')
        for name in names:
            raw = archive.extractfile(name).read()
            text = name + '\n' + ('' if raw.startswith(b'\x7fELF') else raw.decode('utf-8', errors='ignore'))
            for token in FORBIDDEN:
                if token in text:
                    raise ValueError('forbidden integration survived archive audit: %s (%s)' % (name, token))
            if name == 'files/mgu-render-test.conf':
                config = {}
                for line in text.splitlines():
                    if '=' in line and not line.lstrip().startswith('#'):
                        key, value = line.split('=', 1)
                        config[key.strip()] = value.strip()
                    if line.startswith(('foreground_gate =', 'controller_gate =', 'local_conf =',
                                        'shared_path =', 'bridge_path =', 'controller_lib =')) and line.split('=', 1)[1].strip():
                        raise ValueError('non-empty production gate/shared path in packaged renderer config')
                if config.get('touch') != '1' or config.get('touch_iface') != 'vlan73' or \
                        config.get('touch_saddr') != '160.48.199.115' or config.get('touch_area') != '0,0,1920,720':
                    raise ValueError('packaged renderer touch route is not source-pinned to ID7')


if __name__ == '__main__':
    main()
