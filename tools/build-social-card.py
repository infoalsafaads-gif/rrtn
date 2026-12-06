#!/usr/bin/env python3
"""Render the 1200 × 630 social card from the site's fonts and original artwork.

Build-time requirements: Pillow with RAQM, fontTools, DejaVu Sans and Node.js with sharp.
The static website has no runtime dependencies on these tools.
"""

from __future__ import annotations

import os
from pathlib import Path
import subprocess
import tempfile

from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont, features


ROOT = Path(__file__).resolve().parents[1]
SCALE = 2
WIDTH, HEIGHT = 1200, 630
COLORS = {
    "paper": "#ffffff",
    "coral": "#ff5e52",
    "violet": "#6434ee",
    "ink": "#251b35",
    "lime": "#e1ed9b",
    "warm_white": "#ffffff",
}


def unit(value: float) -> int:
    return round(value * SCALE)


def box(*values: float) -> tuple[int, ...]:
    return tuple(unit(value) for value in values)


def render_svg(source: Path, destination: Path, width: int, height: int) -> None:
    script = """
const [source, destination, width, height] = process.argv.slice(1);
const paths = [process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, process.cwd()].filter(Boolean);
const sharp = require(require.resolve('sharp', {paths}));
sharp(source, {density: 192})
  .resize(Number(width), Number(height), {fit: 'contain', background: '#00000000'})
  .png().toFile(destination).catch(error => {console.error(error); process.exitCode = 1;});
"""
    subprocess.run(
        [os.environ.get("CODEX_PRIMARY_RUNTIME_NODE", "node"), "-e", script,
         str(source), str(destination), str(width), str(height)],
        check=True,
        cwd=ROOT,
    )


def main() -> None:
    if not features.check("raqm"):
        raise RuntimeError("Pillow must support RAQM for correct Arabic shaping.")

    with tempfile.TemporaryDirectory(prefix="alsafa-social-") as temporary:
        scratch = Path(temporary)
        fonts: dict[str, Path] = {}
        for weight in ("regular", "bold"):
            source = ROOT / "assets" / "fonts" / f"noto-sans-arabic-{weight}.woff"
            output = scratch / f"noto-sans-arabic-{weight}.ttf"
            font = TTFont(source)
            font.flavor = None
            font.save(output)
            font.close()
            fonts[weight] = output

        def arabic(size: float, weight: str = "bold") -> ImageFont.FreeTypeFont:
            return ImageFont.truetype(
                str(fonts[weight]), unit(size), layout_engine=ImageFont.Layout.RAQM
            )

        # The site's self-hosted Noto files are Arabic subsets; use a Latin font
        # explicitly rather than rendering missing-glyph boxes for the brand/URL.
        def latin(size: float) -> ImageFont.FreeTypeFont:
            return ImageFont.truetype(
                os.environ.get("SAFA_LATIN_FONT", "DejaVuSans-Bold.ttf"), unit(size)
            )

        card = Image.new("RGBA", (unit(WIDTH), unit(HEIGHT)), COLORS["paper"])
        draw = ImageDraw.Draw(card)
        draw.rounded_rectangle(box(20, 20, 1180, 610), radius=unit(26), fill=COLORS["coral"])

        art_path = scratch / "hero.png"
        render_svg(ROOT / "assets" / "hero-sculpture.svg", art_path, unit(450), unit(450))
        card.alpha_composite(Image.open(art_path).convert("RGBA"), (unit(69), unit(100)))

        logo_path = scratch / "symbol.png"
        render_svg(ROOT / "assets" / "safa-symbol.svg", logo_path, unit(62), unit(40))
        card.alpha_composite(Image.open(logo_path).convert("RGBA"), (unit(65), unit(59)))

        draw = ImageDraw.Draw(card)
        draw.text(box(140, 66), "AL SAFA", font=latin(24), fill=COLORS["ink"], anchor="lt")
        draw.text(box(1120, 57), "صفا أبو صفا", font=arabic(30), fill=COLORS["ink"],
                  direction="rtl", language="ar", anchor="rt")
        draw.line(box(65, 120, 1135, 120), fill="#d94f49", width=unit(1))

        headline_font = arabic(84)
        draw.text(box(1120, 177), "أصمّم هويتك.", font=headline_font, fill=COLORS["ink"],
                  direction="rtl", language="ar", anchor="rt")

        # The fine oval echoes the emphasis around "حضورك" in the homepage hero.
        emphasis = Image.new("RGBA", card.size, (0, 0, 0, 0))
        emphasis_draw = ImageDraw.Draw(emphasis)
        emphasis_draw.ellipse(box(574, 322, 924, 452), outline=COLORS["warm_white"], width=unit(2))
        emphasis = emphasis.rotate(6, resample=Image.Resampling.BICUBIC, center=box(749, 387))
        card.alpha_composite(emphasis)
        draw = ImageDraw.Draw(card)
        draw.text(box(1120, 312), "وأبني حضورك.", font=headline_font, fill=COLORS["warm_white"],
                  direction="rtl", language="ar", anchor="rt")

        draw.line(box(65, 533, 1135, 533), fill="#d94f49", width=unit(1))
        draw.rounded_rectangle(box(65, 550, 285, 589), radius=unit(20), fill=COLORS["ink"])
        draw.text(box(175, 560), "alsafa.online", font=latin(18), fill=COLORS["warm_white"], anchor="mt")
        # Draw the middle-dot separators as circles; the Arabic font subset does
        # not contain U+00B7. This preserves the exact visual service-label order.
        footer_font = arabic(24, "regular")
        cursor = unit(1120)
        services = ("تصميم جرافيك", "تطوير مواقع", "تسويق إلكتروني")
        for index, service in enumerate(services):
            draw.text((cursor, unit(550)), service, font=footer_font,
                      fill=COLORS["ink"], direction="rtl", language="ar", anchor="rt")
            cursor -= round(draw.textlength(service, font=footer_font, direction="rtl", language="ar"))
            if index < len(services) - 1:
                cursor -= unit(17)
                draw.ellipse((cursor - unit(1.8), unit(563.2), cursor + unit(1.8), unit(566.8)), fill=COLORS["ink"])
                cursor -= unit(17)

        output = ROOT / "assets" / "alsafa-social.png"
        card.convert("RGB").resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS).save(
            output, format="PNG", optimize=True
        )
        print(f"Created {output.relative_to(ROOT)} ({WIDTH} × {HEIGHT})")


if __name__ == "__main__":
    main()
