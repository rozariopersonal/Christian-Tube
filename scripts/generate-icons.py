import os
import sys
from PIL import Image, ImageChops, ImageDraw, ImageFont


def _recolor_bluish(img):
    """Shift warm/red hues to a rich royal-blue palette while preserving white & alpha."""
    alpha = img.split()[3]
    hsv = img.convert('RGB').convert('HSV')
    h, s, v = hsv.split()
    h = h.point(lambda p: (p + 155) % 256)
    v = v.point(lambda p: min(255, int(p * 1.18)))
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


def _apply_beta_badge(img):
    """Recolor icon bluish and add a tilted BETA ribbon at the top-left corner."""
    img = _recolor_bluish(img)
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
        fill=(0, 12, 40, 140),
    )

    # Bright electric/sky-blue ribbon with crisp white edge borders
    sdraw.rectangle([0, bar_y0, ribbon_w, bar_y1], fill=(37, 99, 235, 250))
    border_w = max(2, int(w * 0.006))
    sdraw.line([(0, bar_y0), (ribbon_w, bar_y0)], fill=(255, 255, 255, 235), width=border_w)
    sdraw.line([(0, bar_y1), (ribbon_w, bar_y1)], fill=(255, 255, 255, 235), width=border_w)

    font = _load_bold_font(max(10, int(ribbon_h * 0.62)))
    text = 'BETA'
    bbox = sdraw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    tx = (ribbon_w - tw) // 2 - bbox[0]
    ty = bar_y0 + (ribbon_h - th) // 2 - bbox[1]
    sdraw.text((tx, ty), text, font=font, fill=(255, 255, 255, 255))

    rotated = strip.rotate(45, resample=Image.Resampling.BICUBIC, expand=True)

    overlay = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    cx = int(w * 0.19)
    cy = int(h * 0.19)
    overlay.paste(rotated, (cx - rotated.width // 2, cy - rotated.height // 2), rotated)

    # Clip ribbon to the icon's rounded-square alpha mask
    clipped_alpha = ImageChops.multiply(overlay.split()[3], icon_alpha)
    overlay.putalpha(clipped_alpha)

    return Image.alpha_composite(img, overlay)


def main():
    if len(sys.argv) < 5:
        print("Usage: python generate-icons.py <src_icon> <res_dir> <logo_dst> <is_beta>")
        sys.exit(1)

    src = sys.argv[1]
    res_dir = sys.argv[2]
    logo_dst = sys.argv[3]
    is_beta = sys.argv[4].lower() == 'true'

    img = Image.open(src).convert('RGBA')

    if is_beta:
        img = _apply_beta_badge(img)

    # Save to mobile assets logo.png
    os.makedirs(os.path.dirname(logo_dst), exist_ok=True)
    img.save(logo_dst, 'PNG')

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
        canvas.save(os.path.join(target_dir, 'ic_launcher.png'), 'PNG')

if __name__ == '__main__':
    main()
