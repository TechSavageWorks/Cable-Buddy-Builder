# Cable Buddy Builder icon: flat, rounded square, matching the owner's other app icons.
import sys
from PIL import Image, ImageDraw, ImageFont
S = 4096  # draw big, then scale down for clean edges
U = S / 1024
img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
def r(v): return int(round(v * U))
def rr(box, rad, fill): d.rounded_rectangle([r(box[0]), r(box[1]), r(box[2]), r(box[3])], radius=r(rad), fill=fill)

# background tile
rr((24, 24, 1000, 1000), 210, (29, 33, 48, 255))
cab = [(255, 196, 61), (94, 207, 177), (240, 108, 96)]
xs = [312, 512, 712]
# module body (purple) with the port face
rr((132, 430, 892, 812), 70, (94, 67, 183, 255))
# ports: RJ45 openings with the latch notch
for x in xs:
    rr((x - 78, 470, x + 78, 600), 16, (20, 22, 32, 255))
    rr((x - 30, 596, x + 30, 630), 10, (20, 22, 32, 255))
# three cables coming down into the ports, drawn last so nothing crosses them: each cable, its plug boot and the
# plug in the port are one unbroken shape in the cable color
for x, c in zip(xs, cab):
    rr((x - 34, 0 + 24, x + 34, 400), 30, c)          # cable
    rr((x - 62, 330, x + 62, 560), 24, c)             # plug boot and plug
# number strip with the port numbers
rr((172, 664, 852, 772), 26, (245, 244, 250, 255))
try:
    f = ImageFont.truetype(sys.argv[1], r(86))
except Exception:
    f = ImageFont.load_default()
for x, t in zip(xs, ['1', '3', '5']):
    d.text((r(x), r(720)), t, font=f, fill=(20, 22, 32, 255), anchor='mm')

big = img
out = sys.argv[2]
big.resize((1024, 1024), Image.LANCZOS).save(out + '/icon-1024.png')
big.resize((256, 256), Image.LANCZOS).save(out + '/icon.png')
sizes = [16, 24, 32, 48, 64, 128, 256]
big.resize((256, 256), Image.LANCZOS).save(out + '/icon.ico', sizes=[(s, s) for s in sizes])
big.resize((112, 112), Image.LANCZOS).save(out + '/preview-112.png')
print('ok')
