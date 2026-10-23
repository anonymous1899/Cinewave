"""Package source while excluding credentials, caches, and installed dependencies."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
project=Path(__file__).resolve().parents[1]
target=project.with_name('Cinewave-source.zip')
excluded={'.cache','.venv','__pycache__','node_modules','.backend','.git','.expo'}
def include(path):
    return path.is_file() and not any(part in excluded for part in path.relative_to(project).parts) and (not path.name.startswith('.env') or path.name=='.env.example')
files=[p for p in project.iterdir() if include(p)]
for folder in ('src','tests','scripts','plugins','assets','backend'):
    files.extend(p for p in (project/folder).rglob('*') if include(p))
with ZipFile(target,'w',ZIP_DEFLATED) as archive:
    for path in files:
        archive.write(path,Path('Cinewave')/path.relative_to(project))
keyfile=project/'backend/.env'
if keyfile.exists():
    key=next((line.split('=',1)[1].strip() for line in keyfile.read_text().splitlines() if line.startswith('WATCHMODE_API_KEY=')),'')
    with ZipFile(target) as archive:
        assert not key or all(key.encode() not in archive.read(name) for name in archive.namelist()), 'Credential found in package'
print(f'Packaged {len(files)} source files; configured key excluded.')
