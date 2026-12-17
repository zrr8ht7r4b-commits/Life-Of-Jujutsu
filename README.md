# Jujutsu Battlegrounds — Early Yuji

A standalone, browser-playable 2D fighting-game prototype. It uses an extracted transparent Yuji sprite and a generated pose sheet, with no external runtime dependencies.

## Run

Open `index.html` in a current desktop or mobile browser. For local-network/mobile testing, serve this folder from a computer on the same network, for example:

```sh
python3 -m http.server 8000
```

Then open `http://<computer-address>:8000` on the computer or mobile device. Mobile play is best in landscape orientation.

## Controls

| Action | Default |
| --- | --- |
| Move | A / D or Left / Right |
| Jump / crouch | W / S or Up / Down |
| M1 | J |
| Triple Impact / Tiger Pounce / Divergent Fist | K / L / U |
| Block / dash | I / Shift |
| Zone / RCT | E / H |
| Pause | Escape |

Use the **Settings** menu to remap keyboard keys and gamepad button indices. Gamepads use the browser Gamepad API; left-stick horizontal movement and the D-pad are supported. Standard button indices are shown in How to Play and can be changed in Settings. Touch controls appear in Training.

## Included in this version

- Main menu, character selection, How to Play, Settings, and a resettable Training mode with a passive dummy.
- Extracted Yuji cutout and a 56-frame pose sheet used in-game across movement, multi-phase M1s, skills, aerial combos, hit reactions, blocking, and recovery.
- Attack-specific contact frames (including blue Divergent Fist and Black Flash impacts), hit-stop, restrained sparks, three connected areas, and stage transitions.
- Standing, crouching, uppercut, and aerial M1 sequences; Triple Impact, Tiger Pounce variants, and two-hit Divergent Fist.
- Cursed Energy, Focus/Zone, Black Flash timing, blocking, perfect block, Break Meter, Positive Energy, test hits, and configurable RCT/Tiger Pounce damage.
- Character art detail pass: source sprite retained for idle, with outlined pixel limbs, uniform seams/highlights, red collar details, and action-specific key poses.
- Short, localized impact frames and hit-stop on selected strikes; cursed-energy impact frames remain blue and do not obscure the full screen.

## Animation principles in the prototype

| Principle | Implementation |
| --- | --- |
| Squash and stretch | Brief, subtle scale changes on takeoff, landing, hit, and heavy attacks |
| Anticipation | Wind-up key poses before jabs, kicks, Triple Impact, Tiger Pounce, and Divergent Fist |
| Staging | Attacks and impact frames focus around the contact point |
| Straight ahead / pose to pose | Named key poses grouped into explicit move sequences |
| Follow through / overlapping action | Dash cloth accents and short afterimages trail the main pose |
| Slow in / slow out | Eased pose-phase timing |
| Arcs | Curved attack trails and ballistic jump motion |
| Secondary action | Cloth accents, aura particles, and restrained hit sparks |
| Timing | Per-move durations, attack windows, QTE slow motion, and brief hit-stop |
| Exaggeration | Larger anticipation and contact silhouettes for selected heavy strikes |
| Solid drawing | Consistent cell size, grounded alignment, and stable proportions |
| Appeal | Character-specific hair, red collar, uniform details, and blue cursed energy |

## Sprite assets

- `assets/yuji-idle.png` is the supplied source image.
- `assets/yuji-cutout.png` is the background-removed character extraction.
- `assets/yuji-spritesheet.png` is a transparent 6×10 sheet, with frames ordered left-to-right, top-to-bottom. The last row contains two poses.
- `tools/build_sprite_sheet.py` regenerates the cutout and sheet using only Python's standard library.

The pose frames follow a key-pose sprite workflow: each cel is rasterized from a shared articulated model and aligned to a common ground line, then grouped into action sequences. The idle frame preserves the supplied sprite; other poses use its extracted head and matching costume colors, but are generated rather than hand-painted. Mechanics whose values were not specified remain unset or configurable in Settings. This prototype does not yet include audio, persistent environmental destruction, or a full production animation set.
