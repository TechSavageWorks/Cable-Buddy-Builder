# Cable Buddy Builder start-up splash: shown by the portable EXE while it unpacks the app (build.portable.splashImage).
# NSIS shows it as a 24-bit BMP with no transparency, so it is drawn on the app's dark background.
# Usage: python scripts/make-splash.py  (writes assets/splash.bmp)
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W, H, K = 640, 360, 3                      # final size; drawn K times larger, then scaled down for clean edges
BG, TEXT, MUTED, EDGE = (17, 22, 28), (236, 239, 244), (150, 160, 175), (58, 66, 82)
FONT = os.path.join(ROOT, 'parts', 'fonts', 'RobotoCondensed-Bold.ttf')

img = Image.new('RGB', (W * K, H * K), BG)
d = ImageDraw.Draw(img)
icon = Image.open(os.path.join(ROOT, 'assets', 'icon.png')).convert('RGBA').resize((128 * K, 128 * K), Image.LANCZOS)
img.paste(icon, ((W * K - icon.width) // 2, 62 * K), icon)

def centered(text, size, y, color):
    font = ImageFont.truetype(FONT, size * K)
    w = d.textlength(text, font=font)
    d.text(((W * K - w) / 2, y * K), text, font=font, fill=color)

centered('Cable Buddy Builder', 38, 210, TEXT)
centered('Starting. On a busy PC this can take a minute.', 20, 268, MUTED)
d.rectangle([0, 0, W * K - 1, H * K - 1], outline=EDGE, width=K)   # thin edge, so it stands out on a dark desktop

out = img.resize((W, H), Image.LANCZOS)
path = os.path.join(ROOT, 'assets', 'splash.bmp')
out.save(path + '.tmp', format='BMP')
os.replace(path + '.tmp', path)
print('wrote', path, out.size)
