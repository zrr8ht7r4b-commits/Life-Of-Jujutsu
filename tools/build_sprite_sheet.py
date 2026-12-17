#!/usr/bin/env python3
"""Extract Yuji's source head and rasterize an aligned, keyframed pose atlas."""

import struct
import zlib
from collections import deque
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets" / "yuji-idle.png"
CUTOUT = ROOT / "assets" / "yuji-cutout.png"
SHEET = ROOT / "assets" / "yuji-spritesheet.png"
CELL_W = 128
CELL_H = 192
POSES = (
    "idle",
    "walk-a",
    "walk-b",
    "walk-c",
    "walk-d",
    "dash-a",
    "dash-b",
    "dash-c",
    "jump-start",
    "jump",
    "fall",
    "land",
    "crouch-block",
    "block",
    "block-hit",
    "jab-right-windup",
    "jab-right",
    "jab-left-windup",
    "jab-left",
    "kick-left-windup",
    "kick-left",
    "kick-left-recover",
    "kick-right-windup",
    "kick-right",
    "kick-right-recover",
    "uppercut",
    "crouch-kick",
    "crouch-sweep",
    "crouch-uppercut",
    "hit-a",
    "hit-b",
    "knockback",
    "knockdown",
    "recovery",
    "triple-windup",
    "triple-kick-1",
    "triple-kick-2",
    "triple-kick-3",
    "pounce-charge",
    "pounce-grab",
    "pounce-slam",
    "pounce-crouch",
    "pounce-air",
    "divergent-windup",
    "divergent-strike",
    "divergent-blast",
    "divergent-air",
    "divergent-uppercut",
    "aerial-kick",
    "aerial-grab",
    "aerial-knee",
    "aerial-downkick",
    "axe-windup",
    "axe-slam",
    "zone",
    "black-flash",
)
POSES_PER_ROW = 6
POSES_PER_COLUMN = (len(POSES) + POSES_PER_ROW - 1) // POSES_PER_ROW


POSE_DATA = {
    "idle": {},
    "walk-a": {"upper_y": -2, "lean": 3, "left_leg_x": -15, "left_leg_y": -8, "right_leg_x": 12, "right_leg_y": 5, "left_arm_x": -5, "left_arm_y": 6, "right_arm_x": 7, "right_arm_y": -5},
    "walk-b": {"upper_y": 1, "lean": -2, "left_leg_x": 12, "left_leg_y": 5, "right_leg_x": -14, "right_leg_y": -6, "left_arm_x": 7, "left_arm_y": -5, "right_arm_x": -5, "right_arm_y": 6},
    "walk-c": {"upper_y": -1, "lean": 2, "left_leg_x": -10, "left_leg_y": -4, "right_leg_x": 9, "right_leg_y": 3, "left_arm_x": -3, "left_arm_y": 4, "right_arm_x": 4, "right_arm_y": -4},
    "walk-d": {"upper_y": 1, "lean": -2, "left_leg_x": 9, "left_leg_y": 3, "right_leg_x": -10, "right_leg_y": -4, "left_arm_x": 4, "left_arm_y": -4, "right_arm_x": -3, "right_arm_y": 4},
    "dash-a": {"upper_y": -5, "lean": 12, "left_leg_x": -15, "left_leg_y": -10, "right_leg_x": 18, "right_leg_y": -2, "left_arm_x": -8, "left_arm_y": -8, "right_arm_x": 10, "right_arm_y": 5},
    "dash-b": {"upper_y": -3, "lean": 10, "left_leg_x": 15, "left_leg_y": -2, "right_leg_x": -12, "right_leg_y": -8, "left_arm_x": 8, "left_arm_y": 5, "right_arm_x": -6, "right_arm_y": -8},
    "dash-c": {"upper_y": -6, "lean": 14, "left_leg_x": -7, "left_leg_y": -12, "right_leg_x": 10, "right_leg_y": -6, "left_arm_x": -5, "left_arm_y": -10, "right_arm_x": 7, "right_arm_y": 7},
    "jump-start": {"upper_y": 7, "lean": 2, "left_leg_x": -8, "left_leg_y": 2, "right_leg_x": 8, "right_leg_y": 2, "left_arm_x": -4, "left_arm_y": -6, "right_arm_x": 4, "right_arm_y": -5},
    "jump": {"upper_y": -14, "left_leg_x": -12, "left_leg_y": -12, "right_leg_x": 12, "right_leg_y": -8, "left_arm_x": -5, "left_arm_y": -11, "right_arm_x": 3, "right_arm_y": -10},
    "fall": {"lean": -5, "upper_y": -7, "left_leg_x": -14, "left_leg_y": -6, "right_leg_x": 13, "right_leg_y": -10, "left_arm_x": -5, "left_arm_y": -7, "right_arm_x": 6, "right_arm_y": -7},
    "land": {"upper_y": 13, "left_leg_x": 10, "left_leg_y": -4, "right_leg_x": -10, "right_leg_y": -4, "left_arm_x": -3, "left_arm_y": 3, "right_arm_x": 3, "right_arm_y": 3},
    "crouch-block": {"upper_y": 17, "lean": -3, "left_leg_x": 7, "left_leg_y": -3, "right_leg_x": -7, "right_leg_y": -3, "left_arm_x": 5, "left_arm_y": -4, "right_arm_x": -2, "right_arm_y": -9},
    "block": {"lean": -3, "left_arm_x": 5, "left_arm_y": -8, "right_arm_x": -1, "right_arm_y": -11},
    "block-hit": {"lean": -8, "upper_y": 4, "head_x": -4, "left_arm_x": -3, "left_arm_y": -3, "right_arm_x": -4, "right_arm_y": -4},
    "jab-right-windup": {"lean": -4, "right_arm_x": -5, "right_arm_y": 3, "left_arm_y": -2},
    "jab-right": {"lean": 7, "right_arm_x": 18, "right_arm_y": -7, "left_arm_y": -3},
    "jab-left-windup": {"lean": -3, "left_arm_x": -4, "left_arm_y": 2, "right_arm_y": -3},
    "jab-left": {"lean": 6, "left_arm_x": 13, "left_arm_y": -7, "right_arm_y": 2},
    "kick-left-windup": {"lean": -4, "left_leg_x": -7, "left_leg_y": 1, "right_leg_x": 4, "left_arm_y": -4},
    "kick-left": {"lean": -4, "left_leg_x": 17, "left_leg_y": -8, "right_leg_x": 2, "right_leg_y": 1, "left_arm_y": -7},
    "kick-left-recover": {"lean": -1, "left_leg_x": -7, "left_leg_y": -3, "right_leg_x": 2},
    "kick-right-windup": {"lean": -3, "right_leg_x": -6, "right_leg_y": 1, "left_leg_x": 3, "right_arm_y": -3},
    "kick-right": {"lean": 5, "right_leg_x": 20, "right_leg_y": -10, "left_leg_x": -2, "left_leg_y": 2, "left_arm_y": -6},
    "kick-right-recover": {"lean": 1, "right_leg_x": 7, "right_leg_y": -3, "left_leg_x": -2},
    "uppercut": {"lean": 7, "upper_y": -7, "right_arm_x": 8, "right_arm_y": -18, "left_arm_y": -6, "left_leg_x": -4, "right_leg_x": 5},
    "crouch-kick": {"upper_y": 14, "lean": 2, "right_leg_x": 17, "right_leg_y": -5, "left_leg_x": -7, "left_leg_y": -2},
    "crouch-sweep": {"upper_y": 14, "lean": -4, "left_leg_x": 16, "left_leg_y": 2, "right_leg_x": 8, "right_leg_y": -5},
    "crouch-uppercut": {"upper_y": 8, "lean": 5, "right_arm_x": 10, "right_arm_y": -20, "left_arm_y": -5, "left_leg_x": -6, "right_leg_x": 6},
    "hit-a": {"lean": -10, "upper_y": 5, "head_x": -5, "left_arm_x": -7, "right_arm_x": -9, "left_leg_x": -3, "right_leg_x": 4},
    "hit-b": {"lean": -14, "upper_y": 8, "head_x": -7, "left_arm_x": -11, "right_arm_x": -12, "left_leg_x": -7, "right_leg_x": 8, "left_leg_y": -3},
    "knockback": {"lean": -10, "upper_y": 3, "head_x": -5, "left_arm_x": -7, "right_arm_x": -8, "left_leg_x": -5, "right_leg_x": 6, "left_leg_y": -4},
    "knockdown": {"lean": -12, "upper_y": 24, "head_x": -8, "left_arm_x": -12, "left_arm_y": 7, "right_arm_x": -14, "right_arm_y": 4, "left_leg_x": -14, "left_leg_y": 5, "right_leg_x": 14, "right_leg_y": -3},
    "recovery": {"upper_y": 12, "lean": -4, "left_leg_x": 7, "right_leg_x": -7, "left_arm_y": -4, "right_arm_y": -7},
    "triple-windup": {"lean": -3, "left_arm_y": -5, "right_arm_y": -4, "right_leg_x": -3},
    "triple-kick-1": {"lean": 3, "right_leg_x": 18, "right_leg_y": -8, "left_leg_x": -3, "left_arm_y": -6},
    "triple-kick-2": {"lean": 6, "upper_y": -5, "right_leg_x": 22, "right_leg_y": -13, "left_leg_x": -4, "left_arm_y": -9},
    "triple-kick-3": {"lean": 7, "right_leg_x": 17, "right_leg_y": -17, "left_leg_x": -5, "left_leg_y": 2, "left_arm_y": -8},
    "pounce-charge": {"lean": 12, "upper_y": 2, "left_arm_x": 7, "left_arm_y": -5, "right_arm_x": 8, "right_arm_y": -4, "left_leg_x": -5, "right_leg_x": 5},
    "pounce-grab": {"lean": 10, "upper_y": 2, "left_arm_x": 12, "left_arm_y": 2, "right_arm_x": 14, "right_arm_y": 3, "left_leg_x": -4, "right_leg_x": 4},
    "pounce-slam": {"lean": 8, "upper_y": 4, "right_arm_x": 15, "right_arm_y": 8, "left_arm_x": 10, "left_arm_y": 2, "left_leg_x": -6, "right_leg_x": 8, "right_leg_y": 4},
    "pounce-crouch": {"upper_y": 14, "lean": -5, "left_arm_x": 8, "left_arm_y": -1, "right_arm_x": 12, "right_arm_y": 2, "left_leg_x": 7, "right_leg_x": -8},
    "pounce-air": {"lean": 4, "upper_y": -18, "right_leg_x": 20, "right_leg_y": -17, "left_leg_x": -7, "left_leg_y": -9, "left_arm_y": -11, "right_arm_y": -8},
    "divergent-windup": {"lean": -5, "right_arm_x": -8, "right_arm_y": -10, "left_arm_x": 6, "left_arm_y": -5, "upper_y": 3},
    "divergent-strike": {"lean": 12, "right_arm_x": 20, "right_arm_y": -4, "left_arm_x": 4, "left_arm_y": -7},
    "divergent-blast": {"lean": -7, "upper_y": 3, "right_arm_x": 15, "right_arm_y": 2, "left_arm_x": -7, "left_arm_y": -6},
    "divergent-air": {"lean": 4, "upper_y": -15, "right_arm_x": 8, "right_arm_y": -1, "left_leg_x": -7, "left_leg_y": -8, "right_leg_x": 8, "right_leg_y": -7},
    "divergent-uppercut": {"lean": 6, "upper_y": -5, "right_arm_x": 9, "right_arm_y": -14, "left_arm_y": -5, "left_leg_x": -3, "right_leg_x": 4},
    "aerial-kick": {"upper_y": -17, "lean": 3, "right_leg_x": 13, "right_leg_y": -14, "left_leg_x": -7, "left_leg_y": -7, "left_arm_y": -10},
    "aerial-grab": {"upper_y": -20, "lean": 5, "right_arm_x": 10, "right_arm_y": -1, "left_arm_x": 10, "left_arm_y": 1, "left_leg_x": -5, "right_leg_x": 4},
    "aerial-knee": {"upper_y": -19, "lean": 6, "left_leg_x": -5, "left_leg_y": -5, "right_leg_x": 14, "right_leg_y": -10, "right_arm_y": -8},
    "aerial-downkick": {"upper_y": -18, "lean": -3, "left_leg_x": -6, "right_leg_x": 17, "right_leg_y": -2, "left_arm_y": -10},
    "axe-windup": {"upper_y": -23, "lean": -7, "left_leg_x": -10, "left_leg_y": -5, "right_leg_x": 5, "right_leg_y": -18, "left_arm_y": -11},
    "axe-slam": {"upper_y": -9, "lean": 10, "right_leg_x": 20, "right_leg_y": -3, "left_leg_x": -6, "left_arm_y": -5},
    "zone": {"lean": 3, "left_arm_y": -6, "right_arm_y": -5},
    "black-flash": {"lean": 14, "right_arm_x": 22, "right_arm_y": -5, "upper_y": -3, "left_leg_x": -6, "right_leg_x": 7},
}


def decode_png(path):
    data = path.read_bytes()
    offset = 8
    compressed = []
    while offset < len(data):
        length = struct.unpack(">I", data[offset : offset + 4])[0]
        kind = data[offset + 4 : offset + 8]
        payload = data[offset + 8 : offset + 8 + length]
        offset += length + 12
        if kind == b"IHDR":
            width, height, depth, color_type, _, _, interlace = struct.unpack(">IIBBBBB", payload)
        elif kind == b"IDAT":
            compressed.append(payload)
        elif kind == b"IEND":
            break
    if depth != 8 or color_type != 6 or interlace:
        raise ValueError("Expected a non-interlaced, 8-bit RGBA PNG")

    raw = zlib.decompress(b"".join(compressed))
    stride = width * 4
    rows = []
    previous = bytearray(stride)
    position = 0
    for _ in range(height):
        filter_type = raw[position]
        position += 1
        row = bytearray(raw[position : position + stride])
        position += stride
        for i in range(stride):
            left = row[i - 4] if i >= 4 else 0
            above = previous[i]
            upper_left = previous[i - 4] if i >= 4 else 0
            if filter_type == 1:
                row[i] = (row[i] + left) & 255
            elif filter_type == 2:
                row[i] = (row[i] + above) & 255
            elif filter_type == 3:
                row[i] = (row[i] + (left + above) // 2) & 255
            elif filter_type == 4:
                estimate = left + above - upper_left
                distances = (abs(estimate - left), abs(estimate - above), abs(estimate - upper_left))
                predictor = (left, above, upper_left)[distances.index(min(distances))]
                row[i] = (row[i] + predictor) & 255
            elif filter_type != 0:
                raise ValueError(f"Unsupported PNG filter: {filter_type}")
        rows.append(row)
        previous = row
    pixels = [
        [tuple(row[x * 4 : x * 4 + 4]) for x in range(width)]
        for row in rows
    ]
    return width, height, pixels


def encode_png(path, width, height, pixels):
    raw = bytearray()
    for row in pixels:
        raw.append(0)
        for red, green, blue, alpha in row:
            raw.extend((red, green, blue, alpha))

    def chunk(kind, payload):
        return (
            struct.pack(">I", len(payload))
            + kind
            + payload
            + struct.pack(">I", zlib.crc32(kind + payload) & 0xFFFFFFFF)
        )

    png = bytearray(b"\x89PNG\r\n\x1a\n")
    png.extend(chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)))
    png.extend(chunk(b"IDAT", zlib.compress(bytes(raw), 9)))
    png.extend(chunk(b"IEND", b""))
    path.write_bytes(png)


def extract_character(width, height, pixels):
    background = [[False] * width for _ in range(height)]
    queue = deque()

    def enqueue(x, y):
        if not (0 <= x < width and 0 <= y < height) or background[y][x]:
            return
        red, green, blue, alpha = pixels[y][x]
        if alpha == 0 or (max(red, green, blue) - min(red, green, blue) <= 35 and min(red, green, blue) > 105):
            background[y][x] = True
            queue.append((x, y))

    for x in range(width):
        enqueue(x, 0)
        enqueue(x, height - 1)
    for y in range(height):
        enqueue(0, y)
        enqueue(width - 1, y)
    while queue:
        x, y = queue.popleft()
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            enqueue(nx, ny)

    foreground = [[not background[y][x] for x in range(width)] for y in range(height)]
    seen = [[False] * width for _ in range(height)]
    main_component = []
    for y in range(height):
        for x in range(width):
            if not foreground[y][x] or seen[y][x]:
                continue
            component = []
            queue.append((x, y))
            seen[y][x] = True
            while queue:
                px, py = queue.popleft()
                component.append((px, py))
                for nx, ny in ((px - 1, py), (px + 1, py), (px, py - 1), (px, py + 1)):
                    if 0 <= nx < width and 0 <= ny < height and foreground[ny][nx] and not seen[ny][nx]:
                        seen[ny][nx] = True
                        queue.append((nx, ny))
            if len(component) > len(main_component):
                main_component = component
    if not main_component:
        raise ValueError("No character pixels found; background removal failed")
    character_mask = [[False] * width for _ in range(height)]
    for x, y in main_component:
        character_mask[y][x] = True
    left = min(x for x, _ in main_component)
    right = max(x for x, _ in main_component) + 1
    top = min(y for _, y in main_component)
    bottom = max(y for _, y in main_component) + 1

    cutout = []
    for y in range(top, bottom):
        row = []
        for x in range(left, right):
            row.append(pixels[y][x] if character_mask[y][x] else (0, 0, 0, 0))
        cutout.append(row)
    return right - left, bottom - top, cutout


OUTLINE = (8, 12, 19, 255)
UNIFORM = (19, 27, 41, 255)
UNIFORM_LIGHT = (39, 50, 67, 255)
UNIFORM_SHADE = (12, 18, 30, 255)
RED = (180, 51, 67, 255)
RED_LIGHT = (218, 75, 86, 255)
SKIN = (216, 167, 133, 255)
SHOE = (174, 48, 57, 255)
SHOE_LIGHT = (225, 77, 80, 255)


def paint_line(image, start, end, color, width):
    x1, y1 = start
    x2, y2 = end
    low_x = max(0, min(x1, x2) - width)
    high_x = min(CELL_W - 1, max(x1, x2) + width)
    low_y = max(0, min(y1, y2) - width)
    high_y = min(CELL_H - 1, max(y1, y2) + width)
    vx = x2 - x1
    vy = y2 - y1
    length_squared = vx * vx + vy * vy
    radius_squared = (width / 2) ** 2
    for y in range(low_y, high_y + 1):
        for x in range(low_x, high_x + 1):
            if length_squared == 0:
                distance_squared = (x - x1) ** 2 + (y - y1) ** 2
            else:
                amount = max(0, min(1, ((x - x1) * vx + (y - y1) * vy) / length_squared))
                closest_x = x1 + amount * vx
                closest_y = y1 + amount * vy
                distance_squared = (x - closest_x) ** 2 + (y - closest_y) ** 2
            if distance_squared <= radius_squared:
                image[y][x] = color


def paint_polygon(image, points, fill, outline=OUTLINE, width=3):
    low_y = max(0, min(point[1] for point in points))
    high_y = min(CELL_H - 1, max(point[1] for point in points))
    for y in range(low_y, high_y + 1):
        crossings = []
        for index, (x1, y1) in enumerate(points):
            x2, y2 = points[(index + 1) % len(points)]
            if y1 == y2 or not (min(y1, y2) <= y < max(y1, y2)):
                continue
            crossings.append(round(x1 + (y - y1) * (x2 - x1) / (y2 - y1)))
        crossings.sort()
        for index in range(0, len(crossings) - 1, 2):
            for x in range(max(0, crossings[index]), min(CELL_W, crossings[index + 1] + 1)):
                image[y][x] = fill
    if outline is not None:
        for index, point in enumerate(points):
            paint_line(image, point, points[(index + 1) % len(points)], outline, width)


def paint_ellipse(image, center, rx, ry, fill, outline=None):
    cx, cy = center
    for y in range(max(0, cy - ry - 2), min(CELL_H, cy + ry + 3)):
        for x in range(max(0, cx - rx - 2), min(CELL_W, cx + rx + 3)):
            ratio = ((x - cx) / max(1, rx)) ** 2 + ((y - cy) / max(1, ry)) ** 2
            if ratio <= 1:
                image[y][x] = fill
            elif outline and ratio <= 1.27:
                image[y][x] = outline


def draw_limb(image, points, width, color=UNIFORM):
    for start, end in zip(points, points[1:]):
        paint_line(image, start, end, OUTLINE, width + 4)
        paint_line(image, start, end, color, width)
        midpoint = ((start[0] + end[0]) // 2, (start[1] + end[1]) // 2)
        paint_line(image, (midpoint[0] - 1, midpoint[1] - 2), (midpoint[0] + 1, midpoint[1] + 1), UNIFORM_LIGHT, 2)


def draw_fist(image, center):
    x, y = center
    paint_polygon(
        image,
        [(x - 5, y - 5), (x + 3, y - 6), (x + 7, y - 2), (x + 6, y + 4), (x, y + 6), (x - 5, y + 2)],
        SKIN,
        OUTLINE,
        2,
    )
    paint_line(image, (x - 2, y - 1), (x + 3, y - 1), (240, 203, 174, 255), 2)


def draw_shoe(image, x, y, facing=1):
    points = [(x - 9 * facing, y - 5), (x + 5 * facing, y - 6), (x + 14 * facing, y), (x + 13 * facing, y + 5), (x - 7 * facing, y + 4)]
    paint_polygon(image, points, SHOE, OUTLINE, 3)
    paint_line(image, (x - 3 * facing, y - 2), (x + 8 * facing, y - 2), SHOE_LIGHT, 2)


def make_pose(source_width, source_height, source, pose):
    frame = [[(0, 0, 0, 0) for _ in range(CELL_W)] for _ in range(CELL_H)]
    origin_x = (CELL_W - source_width) // 2
    origin_y = CELL_H - source_height - 2
    if pose == "idle":
        for y, row in enumerate(source):
            frame[origin_y + y][origin_x : origin_x + source_width] = row
        return frame

    values = POSE_DATA[pose]
    lean = values.get("lean", 0)
    upper_y = values.get("upper_y", 0)
    hip_x = round(lean * 0.2)
    hip_y = round(upper_y * 0.15)

    left_hip = (59 + hip_x, 111 + hip_y)
    right_hip = (69 + hip_x, 111 + hip_y)
    left_knee = (
        44 + round(values.get("left_leg_x", 0) * 0.58),
        140 + hip_y + round(values.get("left_leg_y", 0) * 0.58),
    )
    left_ankle = (
        36 + values.get("left_leg_x", 0),
        174 + round(values.get("left_leg_y", 0) * 0.5),
    )
    right_knee = (
        79 + round(values.get("right_leg_x", 0) * 0.58),
        140 + hip_y + round(values.get("right_leg_y", 0) * 0.58),
    )
    right_ankle = (
        88 + values.get("right_leg_x", 0),
        174 + round(values.get("right_leg_y", 0) * 0.5),
    )

    draw_limb(frame, [left_hip, left_knee, left_ankle], 15, UNIFORM_SHADE)
    draw_limb(frame, [right_hip, right_knee, right_ankle], 16, UNIFORM)
    draw_shoe(frame, *left_ankle)
    draw_shoe(frame, *right_ankle)

    head_x = 35 + round(lean * 0.7 + values.get("head_x", 0))
    head_y = 23 + round(upper_y * 0.5)
    for y in range(min(38, source_height)):
        for x in range(min(source_width, 64)):
            color = source[y][x]
            if color[3] and 16 <= x < 64:
                target_x = head_x + x - 16
                target_y = head_y + y
                if 0 <= target_x < CELL_W and 0 <= target_y < CELL_H:
                    frame[target_y][target_x] = color

    shoulder_y = 68 + round(upper_y * 0.5)
    waist_y = 112 + hip_y
    paint_polygon(
        frame,
        [(59 + lean, 56 + round(upper_y * 0.35)), (71 + lean, 56 + round(upper_y * 0.35)),
         (74 + lean, shoulder_y + 7), (56 + lean, shoulder_y + 7)],
        SKIN,
        OUTLINE,
        2,
    )
    top_left = (48 + lean, shoulder_y + 2)
    top_right = (77 + lean, shoulder_y)
    torso_points = [
        top_left,
        (58 + lean, shoulder_y - 4),
        top_right,
        (81 + lean, shoulder_y + 18),
        (77 + hip_x, waist_y - 5),
        (69 + hip_x, waist_y + 3),
        (54 + hip_x, waist_y),
        (48 + lean, shoulder_y + 20),
    ]
    paint_polygon(frame, torso_points, UNIFORM, OUTLINE, 4)
    paint_polygon(frame, [(52 + lean, shoulder_y + 6), (69 + lean, shoulder_y + 8), (73 + hip_x, waist_y - 10), (57 + hip_x, waist_y - 8)], UNIFORM_LIGHT, None)
    paint_polygon(frame, [(54 + lean, shoulder_y - 1), (70 + lean, shoulder_y - 2), (77 + lean, shoulder_y + 6), (72 + lean, shoulder_y + 14), (58 + lean, shoulder_y + 9)], RED, OUTLINE, 2)
    paint_polygon(frame, [(58 + lean, shoulder_y + 2), (69 + lean, shoulder_y + 3), (66 + lean, shoulder_y + 11)], RED_LIGHT, None)
    paint_line(frame, (59 + lean, shoulder_y + 8), (65 + lean, shoulder_y + 16), OUTLINE, 2)
    paint_line(frame, (73 + lean, shoulder_y + 8), (68 + lean, shoulder_y + 17), UNIFORM_LIGHT, 2)
    paint_line(frame, (53 + lean, shoulder_y + 22), (57 + lean, waist_y - 8), UNIFORM_LIGHT, 2)
    paint_line(frame, (76 + lean, shoulder_y + 21), (73 + hip_x, waist_y - 12), UNIFORM_SHADE, 2)
    paint_line(frame, (53 + hip_x, waist_y - 6), (76 + hip_x, waist_y - 8), UNIFORM_SHADE, 5)
    paint_line(frame, (58 + hip_x, waist_y - 7), (75 + hip_x, waist_y - 8), UNIFORM_LIGHT, 2)
    paint_polygon(
        frame,
        [(71 + hip_x, waist_y - 3), (77 + hip_x, waist_y - 4), (77 + hip_x, waist_y + 6), (71 + hip_x, waist_y + 6)],
        UNIFORM_SHADE,
        UNIFORM_LIGHT,
        1,
    )

    left_arm_dx = values.get("left_arm_x", 0)
    left_arm_dy = values.get("left_arm_y", 0)
    right_arm_dx = values.get("right_arm_x", 0)
    right_arm_dy = values.get("right_arm_y", 0)
    left_shoulder = (52 + lean, shoulder_y + 6)
    left_elbow = (43 + lean + round(left_arm_dx * 0.55), 84 + shoulder_y - 68 + round(left_arm_dy * 0.55))
    left_wrist = (50 + lean + left_arm_dx, 96 + shoulder_y - 68 + left_arm_dy)
    right_shoulder = (74 + lean, shoulder_y + 6)
    right_elbow = (83 + lean + round(right_arm_dx * 0.55), 82 + shoulder_y - 68 + round(right_arm_dy * 0.55))
    right_wrist = (76 + lean + right_arm_dx, 95 + shoulder_y - 68 + right_arm_dy)
    draw_limb(frame, [left_shoulder, left_elbow, left_wrist], 12, UNIFORM)
    draw_limb(frame, [right_shoulder, right_elbow, right_wrist], 13, UNIFORM_SHADE)
    paint_line(frame, (left_elbow[0] - 2, left_elbow[1]), (left_elbow[0] + 2, left_elbow[1] + 2), UNIFORM_LIGHT, 2)
    paint_line(frame, (right_elbow[0] - 2, right_elbow[1]), (right_elbow[0] + 2, right_elbow[1] + 2), UNIFORM_LIGHT, 2)
    draw_fist(frame, left_wrist)
    draw_fist(frame, right_wrist)

    for hip, knee, ankle in ((left_hip, left_knee, left_ankle), (right_hip, right_knee, right_ankle)):
        paint_line(frame, (knee[0] - 2, knee[1] - 3), (knee[0] + 2, knee[1] - 1), UNIFORM_LIGHT, 2)
        paint_line(frame, (ankle[0] - 4, ankle[1] - 8), (ankle[0] + 3, ankle[1] - 8), UNIFORM_SHADE, 2)
    return frame


def main():
    width, height, pixels = decode_png(SOURCE)
    source_width, source_height, cutout = extract_character(width, height, pixels)
    encode_png(CUTOUT, source_width, source_height, cutout)

    sheet_width = CELL_W * POSES_PER_ROW
    sheet_height = CELL_H * POSES_PER_COLUMN
    sheet = [[(0, 0, 0, 0) for _ in range(sheet_width)] for _ in range(sheet_height)]
    for index, pose in enumerate(POSES):
        frame = make_pose(source_width, source_height, cutout, pose)
        origin_x = (index % POSES_PER_ROW) * CELL_W
        origin_y = (index // POSES_PER_ROW) * CELL_H
        for y, row in enumerate(frame):
            sheet[origin_y + y][origin_x : origin_x + CELL_W] = row
    encode_png(SHEET, sheet_width, sheet_height, sheet)
    print(f"Extracted {source_width}x{source_height} character from {width}x{height} source")
    print(f"Built {sheet_width}x{sheet_height} sheet with frames: {', '.join(POSES)}")


if __name__ == "__main__":
    main()
