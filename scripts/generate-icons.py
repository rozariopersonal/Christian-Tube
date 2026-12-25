import os
import sys
from PIL import Image, ImageChops, ImageDraw, ImageFont


def _recolor_hue(img, hue_shift, val_mult=1.18):
    """Shift warm/red hues while preserving white & alpha."""
    alpha = img.split()[3]
    hsv = img.convert('RGB').convert('HSV')
    h, s, v = hsv.split()
    h = h.point(lambda p: (p + hue_shift) % 256)
    v = v.point(lambda p: min(255, int(p * val_mult)))
    recolored = Image.merge('HSV', (h, s, v)).convert('RGBA')
    recolored.putalpha(alpha)
    return recolored


def _load_bold_font(font_size):
    for fn in ['arialbd.ttf', 'DejaVuSans-Bold.ttf', 'seguiui.ttf', 'arial.ttf']:
        try:
            return ImageFont.truetype(fn, font_size)
        except Exception:
            pass
    return ImageFont.load_default()


def _apply_channel_badge(img, channel):
    """Recolor icon and add a tilted ALPHA or BETA ribbon at the top-left corner."""
    if channel == 'alpha':
        img = _recolor_hue(img, hue_shift=195, val_mult=1.15)
        ribbon_fill = (124, 58, 237, 250)  # Vibrant purple
        shadow_fill = (35, 10, 70, 140)
        label = 'ALPHA'
    else:
        img = _recolor_hue(img, hue_shift=155, val_mult=1.18)
        ribbon_fill = (37, 99, 235, 250)   # Royal blue
        shadow_fill = (0, 12, 40, 140)
        label = 'BETA'

    w, h = img.size
    icon_alpha = img.split()[3]

    # Draw horizontal ribbon then rotate +45 deg for a clean top-left diagonal banner
    ribbon_w = int(w * 0.90)
    ribbon_h = max(16, int(h * 0.145))
    shadow_pad = max(4, int(ribbon_h * 0.14))
    strip = Image.new('RGBA', (ribbon_w, ribbon_h + shadow_pad * 2), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(strip)

    bar_y0 = shadow_pad
    bar_y1 = shadow_pad + ribbon_h

    # Drop shadow
    sdraw.rectangle(
        [0, bar_y0 + shadow_pad // 2, ribbon_w, bar_y1 + shadow_pad // 2],
        fill=shadow_fill,
    )

    # Ribbon with crisp white edge borders
    sdraw.rectangle([0, bar_y0, ribbon_w, bar_y1], fill=ribbon_fill)
    border_w = max(2, int(w * 0.006))
    sdraw.line([(0, bar_y0), (ribbon_w, bar_y0)], fill=(255, 255, 255, 235), width=border_w)
    sdraw.line([(0, bar_y1), (ribbon_w, bar_y1)], fill=(255, 255, 255, 235), width=border_w)

    font = _load_bold_font(max(10, int(ribbon_h * 0.62)))
    bbox = sdraw.textbbox((0, 0), label, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    tx = (ribbon_w - tw) // 2 - bbox[0]
    ty = bar_y0 + (ribbon_h - th) // 2 - bbox[1]
    sdraw.text((tx, ty), label, font=font, fill=(255, 255, 255, 255))

    rotated = strip.rotate(45, resample=Image.Resampling.BICUBIC, expand=True)

    overlay = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    cx = int(w * 0.19)
    cy = int(h * 0.19)
    overlay.paste(rotated, (cx - rotated.width // 2, cy - rotated.height // 2), rotated)

    # Clip ribbon to the icon's rounded-square alpha mask
    clipped_alpha = ImageChops.multiply(overlay.split()[3], icon_alpha)
    overlay.putalpha(clipped_alpha)

    return Image.alpha_composite(img, overlay)


def _write_web_assets(img, web_dir):
    os.makedirs(web_dir, exist_ok=True)
    img.save(os.path.join(web_dir, 'logo.png'), 'PNG', optimize=True)
    fav_png = img.resize((64, 64), Image.Resampling.LANCZOS)
    fav_png.save(os.path.join(web_dir, 'favicon.png'), 'PNG', optimize=True)
    img.save(os.path.join(web_dir, 'favicon.ico'), format='ICO', sizes=[(16, 16), (32, 32), (48, 48)])


def _write_mobile_web_assets(img, web_dir):
    """Generate Flutter web PWA icons from the production logo source."""
    icon_dir = os.path.join(web_dir, 'icons')
    os.makedirs(icon_dir, exist_ok=True)
    for size in (192, 512):
        resized = img.resize((size, size), Image.Resampling.LANCZOS)
        resized.save(os.path.join(icon_dir, f'Icon-{size}.png'), 'PNG', optimize=True)
        resized.save(os.path.join(icon_dir, f'Icon-maskable-{size}.png'), 'PNG', optimize=True)
    img.resize((64, 64), Image.Resampling.LANCZOS).save(
        os.path.join(web_dir, 'favicon.png'), 'PNG', optimize=True)


def _overlay_icon_on_qr(qr_path, icon_img, out_path):
    qr = Image.open(qr_path).convert('RGBA')
    qw, qh = qr.size
    badge_size = int(min(qw, qh) * 0.22)
    pad = max(6, int(badge_size * 0.12))
    box_size = badge_size + pad * 2

    # White rounded-square backing for high contrast & reliable scanning
    backing = Image.new('RGBA', (box_size, box_size), (0, 0, 0, 0))
    bdraw = ImageDraw.Draw(backing)
    radius = max(8, int(box_size * 0.18))
    bdraw.rounded_rectangle([0, 0, box_size - 1, box_size - 1], radius=radius, fill=(255, 255, 255, 255))

    resized_icon = icon_img.resize((badge_size, badge_size), Image.Resampling.LANCZOS)
    backing.paste(resized_icon, (pad, pad), resized_icon)

    ox = (qw - box_size) // 2
    oy = (qh - box_size) // 2
    qr.paste(backing, (ox, oy), backing)
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    qr.save(out_path, 'PNG')


def main():
    if '--qr-overlay' in sys.argv:
        # Usage: python generate-icons.py --qr-overlay <qr_png> <src_icon> <channel> <out_png>
        idx = sys.argv.index('--qr-overlay')
        if len(sys.argv) < idx + 5:
            print("Usage: python generate-icons.py --qr-overlay <qr_png> <src_icon> <channel> <out_png>")
            sys.exit(1)
        qr_path = sys.argv[idx + 1]
        src_icon = sys.argv[idx + 2]
        raw_channel = sys.argv[idx + 3].strip().lower()
        out_path = sys.argv[idx + 4]
        channel = 'beta' if raw_channel == 'true' else ('prod' if raw_channel in ('false', 'prod', 'production', '') else raw_channel)
        icon_img = Image.open(src_icon).convert('RGBA')
        if channel in ('alpha', 'beta'):
            icon_img = _apply_channel_badge(icon_img, channel)
        _overlay_icon_on_qr(qr_path, icon_img, out_path)
        return

    if '--web-dir' in sys.argv:
        # Usage: python generate-icons.py <src_icon> <channel> --web-dir <web_dir>
        idx = sys.argv.index('--web-dir')
        if len(sys.argv) < 5 or idx + 1 >= len(sys.argv):
            print("Usage: python generate-icons.py <src_icon> <channel> --web-dir <web_dir>")
            sys.exit(1)
        src = sys.argv[1]
        raw_channel = sys.argv[2].strip().lower()
        web_dir = sys.argv[idx + 1]
        channel = 'beta' if raw_channel == 'true' else ('prod' if raw_channel in ('false', 'prod', 'production', '') else raw_channel)
        img = Image.open(src).convert('RGBA')
        if channel in ('alpha', 'beta'):
            img = _apply_channel_badge(img, channel)
        _write_web_assets(img, web_dir)
        return

    if '--mobile-web-dir' in sys.argv:
        # Usage: python generate-icons.py <src_icon> <channel> --mobile-web-dir <web_dir>
        idx = sys.argv.index('--mobile-web-dir')
        if len(sys.argv) < 5 or idx + 1 >= len(sys.argv):
            print("Usage: python generate-icons.py <src_icon> <channel> --mobile-web-dir <web_dir>")
            sys.exit(1)
        src = sys.argv[1]
        raw_channel = sys.argv[2].strip().lower()
        web_dir = sys.argv[idx + 1]
        channel = 'beta' if raw_channel == 'true' else ('prod' if raw_channel in ('false', 'prod', 'production', '') else raw_channel)
        img = Image.open(src).convert('RGBA')
        if channel in ('alpha', 'beta'):
            img = _apply_channel_badge(img, channel)
        _write_mobile_web_assets(img, web_dir)
        return

    if len(sys.argv) < 5:
        print("Usage: python generate-icons.py <src_icon> <res_dir> <logo_dst> <channel_or_is_beta>")
        sys.exit(1)

    src = sys.argv[1]
    res_dir = sys.argv[2]
    logo_dst = sys.argv[3]
    raw_channel = sys.argv[4].strip().lower()
    if raw_channel == 'true':
        channel = 'beta'
    elif raw_channel in ('false', 'prod', 'production', ''):
        channel = 'prod'
    else:
        channel = raw_channel

    img = Image.open(src).convert('RGBA')

    if channel in ('alpha', 'beta'):
        img = _apply_channel_badge(img, channel)

    # Save to mobile assets logo.png
    os.makedirs(os.path.dirname(logo_dst), exist_ok=True)
    img.save(logo_dst, 'PNG', optimize=True)

    # Generate Android mipmaps
    sizes = {
        'mipmap-mdpi': 48,
        'mipmap-hdpi': 72,
        'mipmap-xhdpi': 96,
        'mipmap-xxhdpi': 144,
        'mipmap-xxxhdpi': 192
    }
    for folder, sz in sizes.items():
        target_dir = os.path.join(res_dir, folder)
        os.makedirs(target_dir, exist_ok=True)
        scale = sz * 0.84 / max(img.width, img.height)
        nw, nh = max(1, int(img.width * scale)), max(1, int(img.height * scale))
        resized = img.resize((nw, nh), Image.Resampling.LANCZOS)
        canvas = Image.new('RGBA', (sz, sz), (0, 0, 0, 0))
        canvas.paste(resized, ((sz - nw) // 2, (sz - nh) // 2), resized)
        canvas.save(os.path.join(target_dir, 'ic_launcher.png'), 'PNG', optimize=True)

if __name__ == '__main__':
    main()
