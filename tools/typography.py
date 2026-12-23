"""Build a small OFL CJK webfont with the characters used by the shipped interface."""
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
import sys

root=Path(__file__).resolve().parent.parent
chars=set(''.join(p.read_text('utf-8') for p in (root/'src').glob('*.ts*')))
font=TTFont(sys.argv[1] if len(sys.argv)>1 else 'C:/Windows/Fonts/NotoSansSC-VF.ttf')
options=subset.Options()
options.name_IDs=['*']
options.name_languages=['*']
options.layout_features=['kern','liga','locl','ccmp','palt']
sub=subset.Subsetter(options=options)
sub.populate(unicodes=[ord(c) for c in chars if ord(c)>255])
sub.subset(font)
for r in font['name'].names:
    if r.nameID in (1,3,4,6,16):
        name='JihaoSC' if r.nameID!=6 else 'JihaoSC-Regular'
        r.string=name.encode(r.getEncoding())
font.flavor='woff2'
font.save(root/'src/fonts/JihaoSC.woff2')
print('Glyphs:',len(font.getBestCmap()))
