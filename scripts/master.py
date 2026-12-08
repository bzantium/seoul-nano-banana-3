"""Paint whole-scroll master candidates at 8:1. Usage: master.py <style_key> [size] [suffix]"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 2 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)  # usage, before any work
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import nb

LAYOUT = """One continuous horizontal hand-scroll painting (두루마리) titled "서울의 하루" (A Day in Seoul), in the tradition of the Korean and Chinese panoramic scroll 「청명상하도」: an elevated oblique bird's-eye view of a living city, read from LEFT to RIGHT, and time flows with it: pre-dawn blue on the far left, morning, bright noon, golden afternoon, sunset, and deep night with neon and moonlight on the far right. The light and sky change gradually and continuously across the width, never in blocks.
A single river and its riverside road wind through the whole scroll from left to right and tie every district together; drifting bands of soft mist and cloud (운무) separate the districts, as in classical scroll painting.
Left to right:
1. Pre-dawn: misty Bukhansan granite peaks, the curved tiled roofs of a hanok village, a street sweeper, a baker opening his shop, a small calligraphy title "서울의 하루" with a red seal in the upper left corner.
2. Early morning: Gwanghwamun gate and Gyeongbokgung palace with the guard-changing ceremony in colourful robes, commuters at a bus stop, school children with yellow hats.
3. Late morning: the Cheonggyecheon stream with stepping stones running between glass office towers, herons, office workers.
4. Noon: a packed traditional market and its alleys: food stalls, awnings, fruit crates, steam, delivery scooters, many small Hangul shop signboards; a grey rain shower drifting in.
5. Afternoon: the wide Han river with a long bridge, a subway train crossing it, cyclists, picnic tents on the grass, a small ferry.
6. Golden hour sunset: Namsan hill with N Seoul Tower, hillside alleys of small houses and rooftop rooms (옥탑방), stairways, laundry lines.
7. Evening: a neon nightlife district: orange pojangmacha tents, karaoke and PC-bang signs, crowds, food carts.
8. Late night: quiet streets, a glowing convenience store, a lone taxi, apartment windows lit, the last subway, a full moon over the river; a red seal at the far right end.
Hundreds of tiny people, each doing something specific; dozens of small Hangul signboards with fictional shop names (no real brands, no logos); no real identifiable people. Fill the whole height edge to edge with the city: no empty margins, no frame, no borders, no text captions outside the painting."""

STYLES = {
    "ink": "Style: traditional Korean ink-and-colour painting on aged silk (수묵채색), the brushwork of 진경산수 landscapes and Kim Hong-do's genre scenes: fine ink outlines, soft mineral pigments (malachite green, azurite blue, cinnabar, ochre), ink-wash mist, subtle silk texture. Even the neon night is painted in this classical manner.",
    # ink2: the master the windows were refined from (out/master/ink2_4K.png, chosen from four style candidates)
    "ink2": "Style: a genuine antique-looking Korean court scroll painting, ink and light colour on aged golden-brown silk (견본채색), as if painted by a Joseon-era master like Kim Hong-do and Jeong Seon but depicting today's Seoul. Everything is drawn with fine black ink brush lines and texture strokes (준법) for mountains, then washed with thin translucent mineral colours: malachite green, azurite blue, cinnabar red, ochre, pale white. No photographic rendering, no hard gradients, no glossy glass: skyscrapers, buses and neon are translated into brush and ink. The silk ground shows through faintly, with gentle age toning. Time of day is shown by the colour of the washes: cool grey-blue dawn, warm gold noon, rose sunset, and an indigo-ink night with lantern and neon colours dabbed in.",
    "minhwa": "Style: a modern illustrated take on Korean folk painting (민화): bold clean outlines, flat saturated colours, decorative patterned clouds, stylised waves and mountains, playful charm, crisp details like a contemporary picture-book panorama on hanji paper.",
    "painterly": "Style: a richly detailed painterly realistic panorama, gouache and oil feel, cinematic natural light, believable perspective and atmosphere, like a museum-grade matte painting with visible but fine brushwork.",
}

if __name__ == "__main__":
    style = sys.argv[1]; size = sys.argv[2] if len(sys.argv) > 2 else "4K"; suf = sys.argv[3] if len(sys.argv) > 3 else ""
    nb.call(f"master_{style}{suf}", nb.ROOT / f"out/master/{style}_{size}{suf}", LAYOUT + "\n" + STYLES[style],
            size=size, ar="8:1", timeout=600)
