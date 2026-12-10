"""Package the compiled isolated camera tool for the existing MGU deployer."""
import hashlib
import io
import json
import tarfile
from pathlib import Path

root = Path(__file__).resolve().parent
component = json.loads((root / 'component.json').read_text(encoding='utf-8'))
entries = []
for item in component['files']:
    data = (root / item.pop('from')).read_bytes()
    if item['path'] == component['id']:
        if data[:6] != b'\x7fELF\x02\x01':
            raise ValueError('Expected a compiled ELF64 little-endian camera binary')
    item['sha256'] = hashlib.sha256(data).hexdigest()
    entries.append(('files/' + item['path'], data, int(item['mode'], 8)))
for unit in component['units']:
    data = (root / unit.pop('from')).read_bytes()
    entries.append(('units/' + unit['name'], data, 0o644))
component.pop('build', None)
entries.append(('component.json', json.dumps(component, indent=2).encode(), 0o644))
output = root / 'artifacts'
output.mkdir(exist_ok=True)
target = output / (component['id'] + '@' + component['version'] + '.tgz')
with tarfile.open(target, 'w:gz', format=tarfile.USTAR_FORMAT) as archive:
    for name, data, mode in sorted(entries):
        info = tarfile.TarInfo(name)
        info.size = len(data)
        info.mode = mode
        archive.addfile(info, io.BytesIO(data))
print(target)
print(hashlib.sha256(target.read_bytes()).hexdigest())
