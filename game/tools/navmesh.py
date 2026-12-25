"""Trace the shared, walkable part of the exported street in game metres.

Run python3 game/tools/navmesh.py /tmp/yx-game/raw. This uses the unmerged
geometry dump, before visual LOD, and only updates the contour data in nav.js.
"""
from functools import lru_cache
import json
from pathlib import Path
import sys

import cv2
import numpy as np


SCALE = 16
NORTH, SOUTH, WEST, EAST = 92, -77, -92, 106
SIZE = ((NORTH - SOUTH) * SCALE, (EAST - WEST) * SCALE)
LOW, HIGH = .12, 1.78


def plane(points):
    px = points[..., [2, 0]] * (SCALE, -SCALE) + (-WEST * SCALE, NORTH * SCALE)
    return np.rint(px).astype(np.int32)


def raster(layer, triangles, obstacles):
    """Clip the triangles to player height, preserving doors and both vaults."""
    y = triangles[:, :, 1]
    inside = (y >= LOW) & (y <= HIGH) if obstacles else np.ones(y.shape, bool)
    points = plane(triangles)
    valid = points[inside]
    layer[valid[:, 1], valid[:, 0]] = 255
    large = np.max(np.ptp(points, axis=1), axis=1) > 1
    full = inside.all(axis=1)
    for poly in points[large & full]:
        cv2.fillConvexPoly(layer, poly, 255)
    if not obstacles or full.all():
        return
    edges = triangles[~full]
    valid = inside[~full]
    pieces = [points[~full]]
    masks = [valid]
    other = np.roll(edges, -1, axis=1)
    delta = other - edges
    for height in (LOW, HIGH):
        crossed = (edges[:, :, 1] < height) != (other[:, :, 1] < height)
        t = np.zeros(crossed.shape, dtype=np.float32)
        np.divide(height - edges[:, :, 1], delta[:, :, 1], out=t, where=crossed)
        pieces.append(plane(edges + t[:, :, None] * delta))
        masks.append(crossed)
    for p, mask in zip(np.concatenate(pieces, axis=1), np.concatenate(masks, axis=1)):
        if mask.any():
            cv2.fillConvexPoly(layer, cv2.convexHull(p[mask]), 255)


def project(raw):
    @lru_cache(maxsize=12)
    def mesh(index):
        with np.load(raw / f'{index}.npz') as archive:
            return archive['v'], archive['f']

    floor = np.zeros(SIZE, np.uint8)
    solid = np.zeros_like(floor)
    instances = json.loads((raw / 'world.json').read_text())['instances']
    for index, name, group, matrix in sorted(instances):
        m = np.asarray(matrix, np.float32)
        v, faces = mesh(index)
        v = np.einsum('ij,kj->ki', m[:3, :3], v) + m[:3, 3]
        if not len(v) or v[:, 1].min() > HIGH or v[:, 1].max() < -.06:
            continue
        # Surrounding skyline solids are outside the playable pavements.
        if group.startswith('08b'):
            continue
        paving = name.startswith('Paving') or group.startswith(('08a', 'Arcades'))
        y = v[faces, 1]
        lo, hi = y.min(axis=1), y.max(axis=1)
        # Clip to the bitmap, including the four deliberately shortened exits.
        np.clip(v[:, 0], SOUTH + .125, NORTH - .125, out=v[:, 0])
        np.clip(v[:, 2], WEST + .125, EAST - .125, out=v[:, 2])
        if paving:
            below = (hi < LOW) & (lo >= -.06)
            if below.any():
                raster(floor, v[faces[below]], False)
        hits = (lo <= HIGH) & (hi >= LOW)
        if hits.any():
            raster(solid, v[faces[hits]], True)

    # The floor-level glass has a belt along each long edge. Do not route over it.
    def patch(image, x0, x1, z0, z1, value):
        image[round((NORTH-x1)*SCALE):round((NORTH-x0)*SCALE),
              round((z0-WEST)*SCALE):round((z1-WEST)*SCALE)] = value
    for a, b in ((13.2, 24.8), (35.2, 53.8)):
        patch(solid, a, b, 74.42, 79.58, 255)
    # Joined counters form four staffed, two-sided runs. Keep the cross-aisles.
    for a, b in ((15, 22), (-4, 10), (-30, -9), (-76, -55)):
        patch(solid, -1.55, 1.55, a, b, 255)
    patch(solid, -2.35, 2.35, 54.2, 62.2, 255)
    cv2.circle(solid, tuple(plane(np.array([0, 0, -43]))), 53, 255, -1)
    cv2.ellipse(solid, tuple(plane(np.array([6.85, 0, 77]))), (44, 52), 0, 0, 360, 255, -1)
    # Stop within the last complete façades, before the film set ends.
    patch(floor, -77, -73, 48, EAST, 0)
    patch(floor, 88, NORTH, 48, EAST, 0)
    patch(floor, SOUTH, -45, -53, -33, 0)
    patch(floor, 45, NORTH, -53, -33, 0)
    patch(floor, SOUTH, NORTH, WEST, -88, 0)
    return floor, solid


def outlines(floor, solid):
    def disk(diameter):
        return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (diameter, diameter))
    floor = cv2.morphologyEx(floor, cv2.MORPH_CLOSE, disk(5))
    solid = cv2.morphologyEx(solid, cv2.MORPH_CLOSE, disk(7))
    free = cv2.subtract(floor, solid)
    # Erode before flood filling so enclosed stock rooms never become destinations.
    body = disk(11)
    connected = cv2.erode(free, body)
    cv2.floodFill(connected, None, tuple(plane(np.array([4, 0, 46]))), 128)
    space = cv2.bitwise_and(cv2.dilate(cv2.inRange(connected, 128, 128), body), free)
    rings, _ = cv2.findContours(space, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    contours = []
    for ring in rings:
        poly = cv2.approxPolyDP(ring, .95, True)[:, 0]
        if len(poly) < 3:
            # Thin obstructions, including posts, must not disappear.
            u, v, w, h = cv2.boundingRect(ring)
            poly = np.array([[u,v],[u+w,v],[u+w,v+h],[u,v+h]])
        contours.append([[NORTH*SCALE-int(y), WEST*SCALE+int(x)] for x, y in poly])
    return sorted(contours, key=len, reverse=True)


def encode(rings):
    # Five payload bits per character keeps small outline deltas to one byte.
    alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
    stream = []
    def push(v):
        while v > 31:
            stream.append(alphabet[32 | (v & 31)])
            v >>= 5
        stream.append(alphabet[v])
    for ring in rings:
        push(len(ring))
        prev = (0, 0)
        for p in ring:
            for v, a in zip(p, prev):
                d = v - a
                push(d * 2 if d >= 0 else -2 * d - 1)
            prev = p
    return "const contours = '" + ''.join(stream) + "';"


if __name__ == '__main__':
    cv2.setNumThreads(1)
    path = Path(__file__).resolve().parents[1] / 'src/nav.js'
    prefix, _, suffix = path.read_text().partition('const contours = ')
    assert suffix and ';' in suffix
    data = outlines(*project(Path(sys.argv[1])))
    print(len(data), 'rings,', sum(map(len, data)), 'points')
    path.write_text(prefix + encode(data) + suffix.split(';', 1)[1])
