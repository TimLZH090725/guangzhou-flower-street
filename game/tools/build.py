"""Bundle the runtime and game assets. The original viewer remains byte-identical."""
import base64
import argparse
import gzip
import re
from pathlib import Path

root=Path(__file__).resolve().parents[1]
src=root/'src'

def extract(page,assets):
    """Recover the editable payloads from a distributed offline copy."""
    assets.mkdir(parents=True,exist_ok=True)
    html=page.read_text(encoding='utf8')
    for name in ('world','people','life'):
        dst=assets/f'{name}.bin'
        start=html.index(f'id="asset-{name}">')+len(f'id="asset-{name}">')
        blob=base64.b64decode(html[start:html.index('</script>',start)],validate=True)
        data=gzip.decompress(blob)
        if dst.exists() and dst.read_bytes()!=data:
            raise FileExistsError(f'Use a fresh destination to avoid replacing {dst.name}')
        dst.write_bytes(data)
        (assets/f'{name}.bin.gz').write_bytes(blob)

def bundle(assets,template,destination):
    # The standalone archive carries the same vendor block as the original viewer.
    page=root/'index.html'
    previous=(page if page.is_file() else root.parent/'index.html').read_text(encoding='utf8')
    vendor=re.search(r'<script id="three-vendor">.*?</script>',previous,re.S)[0]
    def insert(match):
        name=match[1]
        if name=='vendor':return vendor
        if name.endswith('.bin'):
            f=assets/name
            cache=f.with_suffix('.bin.gz')
            if not cache.exists() or cache.stat().st_mtime<f.stat().st_mtime or gzip.decompress(cache.read_bytes())!=f.read_bytes():
                cache.write_bytes(gzip.compress(f.read_bytes(),6,mtime=0))
            data=base64.b64encode(cache.read_bytes()).decode('ascii')
            return f'<script type="application/octet-stream" id="asset-{f.stem}">{data}</script>'
        return (src/name).read_text(encoding='utf8')
    out=re.sub(r'@@([\w.-]+)@@',insert,template.read_text(encoding='utf8'))
    assert vendor in out
    staging=destination.with_suffix('.partial.html')
    staging.write_text(out,encoding='utf8')
    staging.replace(destination)
    print(destination,destination.stat().st_size)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('assets',type=Path)
    parser.add_argument('--extract',action='store_true')
    parser.add_argument('--page',type=Path,default=root/'index.html')
    args=parser.parse_args()
    if args.extract:extract(args.page,args.assets)
    else:bundle(args.assets,src/'layout.html',args.page)
