"""Package documentation sources and evidence; never read model weights."""
from pathlib import Path
import zipfile

root = Path(__file__).resolve().parents[2]
patterns = [
    'report/main.tex', 'report/references.bib', 'report/README.md',
    'report/sections/*.tex', 'report/figures/graphical_abstract.tex',
    'report/generated/report_values.tex', 'report/lab5/generated/*.tex',
    'report/lab5/figures/*.pdf', 'report/lab5/figures/*.svg',
    'report/lab5/figures/*.png', 'report/lab5/figures/screenshots/*.png',
    'report/lab5/screenshots/*.png', 'report/lab5/*.tex',
    'report/lab5/*.py', 'report/lab5/*.ps1', 'report/lab5/*.json',
    'report/lab5/evidence-originals.zip',
    'report/lab5/history/report-before-lab5-e02b119.zip',
    'report/lab5/history/report-before-lab02-1.zip',
    'docs/lab5/*.md',
]
files = sorted({p for pattern in patterns for p in root.glob(pattern)
                if p.is_file() and not p.name.endswith('-preview.png')})
assert root / 'report/main.tex' in files
output = root / 'report/lab5/report-source-bundle.zip'
with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_DEFLATED) as bundle:
    for path in files:
        bundle.write(path, path.relative_to(root).as_posix())
with zipfile.ZipFile(output) as bundle:
    assert bundle.testzip() is None
print(f'{output}: {len(files)} files, {output.stat().st_size} bytes')
