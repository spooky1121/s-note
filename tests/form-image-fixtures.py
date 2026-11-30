"""Create synthetic sources for dealer-forms-image.browser.cjs.

Requires Pillow and ImageMagick. No operating documents or network requests.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess

from PIL import Image, ImageDraw

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--out', default=os.environ.get('SNOTE_FORM_IMAGE_FIXTURES', '/workspace/work/forms-image-upload-v2278/probe'))
out = Path(parser.parse_args().out)
out.mkdir(parents=True, exist_ok=True)
manifest = []

def save(name, image, kind, **options):
    destination = out / name
    image.save(destination, format=kind, **options)
    manifest.append({'name': name, 'width': image.width, 'height': image.height, 'sha256': hashlib.sha256(destination.read_bytes()).hexdigest()})

base = Image.new('RGB', (960, 640), '#e4edf8')
draw = ImageDraw.Draw(base)
draw.rectangle((40, 40, 920, 600), outline='#274e73', width=8)
draw.text((100, 150), 'SYNTHETIC FORM IMAGE 2026', fill='#16324f')
draw.line((100, 240, 820, 500), fill='#cc5429', width=16)
save('baseline.jpg', base, 'JPEG', quality=90)
save('progressive.jpg', base, 'JPEG', quality=90, progressive=True)
save('cmyk.jpg', base.convert('CMYK'), 'JPEG', quality=90)
save('rgb.png', base, 'PNG')
save('lossless.webp', base, 'WEBP', lossless=True)
magick = shutil.which('magick') or shutil.which('convert')
if not magick:
    raise SystemExit('ImageMagick is required to generate the interlaced PNG fixture.')
subprocess.run([magick, str(out / 'rgb.png'), '-interlace', 'PNG', str(out / 'interlaced.png')], check=True)
(out / 'baseline-padding.jpg').write_bytes((out / 'baseline.jpg').read_bytes() + b'\0\0')
large = Image.new('RGB', (8000, 6000), '#e8eff7')
ImageDraw.Draw(large).text((1000, 1000), 'SYNTHETIC 48 MP CAMERA FORM', fill='#18334e')
save('camera-48mp.jpg', large, 'JPEG', quality=90)
del large
noise = Image.effect_noise((1600, 1600), 100).convert('RGB')
save('large-noise.png', noise, 'PNG', compress_level=0)
(out / 'fixture-manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
print(f'Created synthetic form-image fixtures in {out}')
