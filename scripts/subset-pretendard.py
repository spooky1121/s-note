import sys, json
from fontTools.ttLib import TTFont
from fontTools import subset
src, outdir = sys.argv[1], sys.argv[2]
cmap = TTFont(src).getBestCmap()
common = set()
for hi in range(0xB0, 0xC9):
    for lo in range(0xA1, 0xFF):
        try:
            ch = bytes([hi, lo]).decode('euc-kr')
        except UnicodeDecodeError:
            continue
        c = ord(ch)
        if 0xAC00 <= c <= 0xD7A3: common.add(c)
def cjk(c): return 0x3400<=c<=0x4DBF or 0x4E00<=c<=0x9FFF or 0xF900<=c<=0xFAFF or 0x20000<=c<=0x2FFFF
def latin(c): return c<=0x24F or 0x2000<=c<=0x206F or 0x20A0<=c<=0x20CF or 0x2100<=c<=0x214F or c in (0x2190,0x2191,0x2192,0x2193,0x2212)
groups = {
 'latin': [c for c in cmap if latin(c)],
 'symbols': [c for c in cmap if not latin(c) and not (0xAC00<=c<=0xD7A3) and not cjk(c)],
 'hangul-common': [c for c in cmap if c in common],
 'hangul-rest': [c for c in cmap if 0xAC00<=c<=0xD7A3 and c not in common],
 'cjk': [c for c in cmap if cjk(c)],
}
def ranges(cps):
    cps=sorted(cps); out=[]; s=p=cps[0]
    for c in cps[1:]:
        if c==p+1: p=c; continue
        out.append((s,p)); s=p=c
    out.append((s,p))
    return ','.join(f'U+{a:X}' if a==b else f'U+{a:X}-{b:X}' for a,b in out)
meta={}
for name, cps in groups.items():
    if not cps: continue
    opts = subset.Options(); opts.layout_features=['*']; opts.flavor='woff2'; opts.name_IDs=['*']; opts.name_languages=['*']; opts.notdef_outline=True; opts.glyph_names=False; opts.hinting=True; opts.legacy_kern=True; opts.drop_tables=[]
    f = TTFont(src); s = subset.Subsetter(opts); s.populate(unicodes=cps); s.subset(f)
    path=f'{outdir}/PretendardVariable-{name}.woff2'; f.flavor='woff2'; f.save(path)
    import os; meta[name]={'count':len(cps),'bytes':os.path.getsize(path),'range':ranges(cps)}
    print(name, len(cps), os.path.getsize(path), file=sys.stderr)
json.dump(meta, open(f'{outdir}/subsets.json','w'), indent=1)
