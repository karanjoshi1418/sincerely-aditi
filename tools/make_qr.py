# Makes the QR code pictures. Run from the project folder: python3 tools/make_qr.py
import os
import qrcode
from qrcode.constants import ERROR_CORRECT_H
from PIL import Image, ImageDraw, ImageFont

URL = 'https://karanjoshi1418.github.io/sincerely-aditi/'
ROSE, PLUM = '#d1336b', '#5a1636'


def code(size, quiet=4):
    q = qrcode.QRCode(error_correction=ERROR_CORRECT_H, border=0)
    q.add_data(URL)
    q.make(fit=True)
    m = q.get_matrix()
    n = len(m)
    u = 32
    im = Image.new('RGB', (u * (n + 2 * quiet),) * 2, 'white')
    d = ImageDraw.Draw(im)
    o = quiet * u
    on = lambda r, c: 0 <= r < n and 0 <= c < n and m[r][c]
    for r in range(n):
        for c in range(n):
            if m[r][c]:
                x, y = o + c * u, o + r * u
                up, down, left, right = on(r - 1, c), on(r + 1, c), on(r, c - 1), on(r, c + 1)
                corners = (not up and not left, not up and not right, not down and not right, not down and not left)
                d.rounded_rectangle((x, y, x + u, y + u), u * .45, fill=PLUM, corners=corners)
    for r, c in ((0, 0), (0, n - 7), (n - 7, 0)):
        x, y = o + (c + 2) * u, o + (r + 2) * u
        d.rounded_rectangle((x, y, x + 3 * u, y + 3 * u), u * .6, fill='#a51d50')
    k = 7 * u  # the app icon covers a small patch that the error correction can rebuild
    p = o + (n * u - k) // 2
    d.rectangle((p - u, p - u, p + k + u, p + k + u), fill='white')
    icon = Image.open('tools/icon-1024.png').convert('RGB').resize((k, k), Image.LANCZOS)
    mask = Image.new('L', (k, k), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, k, k), int(k * .23), fill=255)
    im.paste(icon, (p, p), mask)
    return im.resize((size, size), Image.LANCZOS)


code(720).quantize(32).save('docs/qr.png', optimize=True)
card = Image.new('RGB', (1080, 1300), '#fff4f8')
d = ImageDraw.Draw(card)
d.rounded_rectangle((70, 70, 1010, 1010), 60, fill='white')
card.paste(code(900), (90, 90))
font = lambda w, s: ImageFont.truetype(os.path.expanduser(f'~/Library/Fonts/DMSans_18pt-{w}.ttf'), s)
d.text((540, 1100), 'Sincerely Aditi', font=font('Medium', 76), fill=ROSE, anchor='mm')
d.text((540, 1185), 'Scan with your phone camera', font=font('Regular', 40), fill='#85596d', anchor='mm')
card.save('qr-code.png', optimize=True)
