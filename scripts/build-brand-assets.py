#!/usr/bin/env python3
"""
Penjana aset jenama BBK — BERITA BUKIT KEPAYANG.

Prinsip: SEMUA aset dihasilkan dengan MEMOTONG piksel logo asal yang dimuat naik.
Tiada huruf dilukis semula, tiada warna diubah, tiada bentuk diubah suai.
Satu-satunya operasi ialah:
  • crop pada sempadan yang diukur
  • buang latar putih (alpha) dengan ambang lembut — piksel logo kekal sama
  • letak pada kanvas putih/brand dengan padding sedia terukur untuk ikon kecil
"""

from pathlib import Path
import base64
import io
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = next((ROOT / 'uploads').glob('*.jpg'))
OUT = ROOT / 'public' / 'brand'
OUT.mkdir(parents=True, exist_ok=True)

# --- Sempadan yang diukur daripada fail asal (kanvas 1600×1600) --------------
BOX_TOP, BOX_BOTTOM = 416, 845      # jalur tiga kotak B B K
FULL_BBOX = (98, 415, 1504, 1242)   # seluruh logo (kotak + dua baris teks)

WHITE = (255, 255, 255)


def load():
    return Image.open(SRC).convert('RGB')


def crop_full(im):
    """Logo penuh: tiga kotak + MEDIA RASMI + KRT TAMAN BUKIT KEPAYANG."""
    return im.crop(FULL_BBOX)


def crop_icon(im):
    """Ikon ringkas: tiga kotak huruf BBK sahaja, tanpa baris teks."""
    return im.crop((FULL_BBOX[0], BOX_TOP, FULL_BBOX[2], BOX_BOTTOM + 1))


def knockout_white(img, soft=(238, 250)):
    """
    Jadikan latar putih telus tanpa menyentuh piksel logo.
    Piksel yang lebih cerah daripada `soft[1]` menjadi telus sepenuhnya;
    antara `soft[0]` dan `soft[1]` diberi alpha berperingkat untuk tepi licin.
    Warna piksel logo tidak diubah sama sekali.
    """
    rgb = np.array(img.convert('RGB')).astype(np.float32)
    lum = rgb.mean(axis=2)
    lo, hi = soft
    alpha = np.clip((hi - lum) / (hi - lo), 0.0, 1.0)
    out = np.dstack([rgb, alpha * 255]).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def pad_square(img, size, margin_ratio=0.14, bg=WHITE):
    """
    Letak imej pada kanvas segi empat sama dengan padding berkadar.

    Untuk saiz kecil (≤48px) guna penapis BOX + unsharp ringan: ia mengekalkan
    tiga kotak BBK sebagai bentuk berasingan, manakala LANCZOS melunturkan
    huruf. Ini penting kerana favicon mesti masih boleh dikenali pada 16px.
    """
    inner = int(size * (1 - margin_ratio * 2))
    w, h = img.size
    scale = min(inner / w, inner / h)
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    fitted = img.resize((nw, nh), Image.BOX if size <= 48 else Image.LANCZOS)
    if size <= 48:
        fitted = fitted.filter(ImageFilter.UnsharpMask(radius=1.0, percent=210, threshold=0))
    canvas = Image.new('RGBA' if img.mode == 'RGBA' else 'RGB', (size, size), bg)
    canvas.paste(fitted, ((size - nw) // 2, (size - nh) // 2), fitted if fitted.mode == 'RGBA' else None)
    return canvas


def save(img, name, **kwargs):
    path = OUT / name
    img.save(path, **kwargs)
    print(f"  ✓ {name:38s} {img.size[0]}×{img.size[1]}  {path.stat().st_size/1024:6.1f} KB")
    return path


def _tulis_ico(frames, sizes):
    """Tulis fail ICO dengan berbilang frame PNG (PIL hanya menyimpan satu)."""
    import struct
    from io import BytesIO
    entries, blobs, offset = [], [], 6 + 16 * len(frames)
    for im, sz in zip(frames, sizes):
        buf = BytesIO()
        im.save(buf, format='PNG')
        blob = buf.getvalue()
        entries.append(struct.pack('<BBBBHHII', sz % 256, sz % 256, 0, 0, 1, 32, len(blob), offset))
        blobs.append(blob)
        offset += len(blob)
    return struct.pack('<HHH', 0, 1, len(frames)) + b''.join(entries) + b''.join(blobs)


def main():
    im = load()

    print("Logo penuh")
    full = crop_full(im)
    save(full, 'bbk-logo-full.jpg', quality=95, subsampling=0, optimize=True)
    save(full, 'bbk-logo-full.png', optimize=True)
    transparent = knockout_white(full)
    save(transparent, 'bbk-logo-full-transparent.png', optimize=True)

    print("\nIkon ringkas (tiga kotak BBK)")
    icon = crop_icon(im)
    save(icon, 'bbk-icon.png', optimize=True)
    save(knockout_white(icon), 'bbk-icon-transparent.png', optimize=True)

    print("\nFavicon & ikon peranti")
    # Margin mengecil mengikut saiz supaya tiga kotak BBK kekal jelas pada 16px.
    # Pada saiz kecil, ikon hampir memenuhi kanvas — padding besar menjadikan
    # huruf tidak dapat dibaca.
    icon_targets = [
        ('icon-512.png', 512, 0.09), ('icon-192.png', 192, 0.07), ('icon-96.png', 96, 0.04),
        ('apple-touch-icon-180.png', 180, 0.07), ('favicon-48.png', 48, 0.02),
        ('favicon-32.png', 32, 0.0), ('favicon-16.png', 16, 0.0),
    ]
    for name, size, margin in icon_targets:
        save(pad_square(icon, size, margin_ratio=margin), name, optimize=True)

    # favicon.ico berbilang saiz — Next.js menghidangkannya dari app/favicon.ico
    # PENTING: PIL hanya menulis SATU frame untuk format ICO. Skrip ini menulis
    # ICO secara manual supaya 16/32/48 semuanya hadir dalam satu fail.
    app_dir = ROOT / 'app'
    ico_sizes = [16, 32, 48]
    # Frame ICO MESTI RGBA — penjana imej Next.js menolak ICO berasaskan PNG-RGB.
    ico_frames = [pad_square(icon, sz, margin_ratio=0.0 if sz <= 32 else 0.02).convert('RGBA')
                  for sz in ico_sizes]
    ico_path = app_dir / 'favicon.ico'
    ico_path.write_bytes(_tulis_ico(ico_frames, ico_sizes))
    print(f"  ✓ app/favicon.ico                      {'/'.join(map(str, ico_sizes)):<16}{ico_path.stat().st_size/1024:6.1f} KB")
    save(pad_square(icon, 512, margin_ratio=0.09), str(app_dir / 'icon.png'), optimize=True)
    save(pad_square(icon, 180, margin_ratio=0.07), str(app_dir / 'apple-icon.png'), optimize=True)

    print("\nImej profil media & watermark")
    save(pad_square(icon, 800, margin_ratio=0.17), 'social-youtube-800.png', optimize=True)
    save(pad_square(icon, 400, margin_ratio=0.17), 'social-profile-400.png', optimize=True)
    save(pad_square(icon, 320, margin_ratio=0.15), 'social-facebook-320.png', optimize=True)

    # Watermark: ikon + label organisasi, latar telus untuk tindihan video.
    wm_icon_h = 132
    wm = Image.new('RGBA', (760, 202), (0, 0, 0, 0))
    ic = knockout_white(crop_icon(im))
    ic = ic.resize((round(ic.width * wm_icon_h / ic.height), wm_icon_h), Image.LANCZOS)
    bbk = knockout_white(full)
    bbk = bbk.resize((round(bbk.width * 96 / bbk.height), 96), Image.LANCZOS)
    pad = 34
    wm.alpha_composite(ic, (pad, (wm.height - ic.height) // 2))
    wm.alpha_composite(bbk, (pad + ic.width + 26, (wm.height - bbk.height) // 2))
    wm_trimmed = wm.crop(wm.getbbox())
    save(wm_trimmed, 'watermark-transparent.png', optimize=True)
    save(wm_trimmed, 'watermark-white.png')

    # SVG: bekas vektor yang membenamkan ikon raster asal (identiti tidak diubah).
    buf = io.BytesIO()
    pad_square(icon, 512, margin_ratio=0.09).convert('RGB').save(buf, format='PNG', optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode()
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" '
        'role="img" aria-label="BBK — Media Rasmi KRT Taman Bukit Kepayang">\n'
        '  <title>BBK — Media Rasmi KRT Taman Bukit Kepayang</title>\n'
        '  <image href="data:image/png;base64,' + b64 + '" x="0" y="0" width="512" height="512"/>\n'
        '</svg>\n'
    )
    (OUT / 'bbk-icon.svg').write_text(svg)
    print(f"  ✓ bbk-icon.svg                         512×512           {(OUT / 'bbk-icon.svg').stat().st_size/1024:6.1f} KB")

    # Ringkasan warna rasmi
    (OUT / 'PALET-JENAMA.md').write_text(
        "# Palet jenama BBK\n\n"
        "| Peranan | Warna | Hex |\n| --- | --- | --- |\n"
        "| Kotak logo | Hitam | `#000000` |\n"
        "| Huruf & latar logo | Putih | `#FFFFFF` |\n"
        "| Teks 'MEDIA RASMI' & 'KRT TAMAN BUKIT KEPAYANG' | Hijau gelap | `#00311E` |\n\n"
        "Warna portal akhbar (berasingan daripada logo):\n\n"
        "| Peranan | Hex |\n| --- | --- |\n"
        "| Forest Green | `#174D38` |\n| Dark Green | `#103B2C` |\n| Soft Gold | `#D6B56D` |\n"
        "| Pale Grey | `#F3F6F3` |\n| Charcoal | `#252A27` |\n\n"
        "> Logo BBK tidak menggunakan warna portal. Jangan tukar tema portal kepada hitam/merah "
        "atau hijau gelap logo; portal kekal hijau hutan, putih dan emas.\n",
        encoding='utf-8',
    )


if __name__ == '__main__':
    print(f"Sumber: {SRC.name}\n")
    main()
    print(f"\nSelesai → {OUT}")
