"""Apply a short directional shutter before the display LUT, one Cycles picture per time.

Use the companion C++17 kernel built as a shared library. Supply a directory of
3840 × 2160 RGB PNGs numbered by output picture (0001 to 3600) and a new
output directory. Optional shot numbers select complete shots from Tour.csv.
"""
from pathlib import Path
from functools import lru_cache
import argparse
import csv
import ctypes
import hashlib
import json
import sys
import time

import cv2 as cv
import numpy as np


def kernel():
    suffix = '.dylib' if sys.platform == 'darwin' else '.so'
    fn = ctypes.CDLL(str(Path(__file__).resolve().with_name('expose' + suffix))).expose
    fn.argtypes = [ctypes.c_void_p] * 3 + [ctypes.c_int] * 2 + [ctypes.c_float] * 2
    fn.restype = None
    return fn


def digest(buf):
    return hashlib.sha256(buf).hexdigest()


def transform(frame, velocity, integrate):
    out = np.empty_like(frame)
    integrate(frame.ctypes.data, velocity.ctypes.data, out.ctypes.data, 3840, 2160, 1 / 3, 9.)
    return out


def flow_estimator():
    opt = cv.DISOpticalFlow_create(cv.DISOPTICAL_FLOW_PRESET_MEDIUM)
    opt.setFinestScale(0)
    opt.setVariationalRefinementIterations(3)
    grid = np.indices((720, 1280), 'f')[::-1].transpose(1, 2, 0).copy()

    def estimate(center, other):
        v = opt.calc(center, other, None)
        mapped = cv.remap(other, grid + v, None, cv.INTER_LINEAR, borderMode=cv.BORDER_REPLICATE)
        error = cv.GaussianBlur(cv.absdiff(mapped, center).astype('f'), (5, 5), .91)
        return v, error

    def direction(prev, center, following):
        # Reject local matches with opposing velocity or a poor brightness match.
        # The shot boundaries have only one valid neighbour.
        if prev is None or following is None:
            velocity, err = estimate(center, following if prev is None else prev)
            uncertainty = 0.
        else:
            u, q = estimate(center, prev)
            v, r = estimate(center, following)
            velocity = (v - u) * .5
            uncertainty = ((u + v) ** 2).sum(axis=2) / (1.04 + .126 * (velocity ** 2).sum(axis=2))
            err = (q + r) * .5
        confidence = 1. / (1. + uncertainty + np.square(np.clip(err - 4, 0, 60) / 13.))
        velocity *= confidence[:, :, None] * 3.
        if not np.isfinite(velocity).all():
            raise ValueError('Non-finite displacement')
        return cv.resize(velocity, (3840, 2160), interpolation=cv.INTER_LINEAR)

    return direction


def run(src, dest, shots):
    src = src.resolve()
    dest = dest.resolve()
    if not src.is_dir() or src == dest:
        raise ValueError('Use a separate directory for the finished sequence')
    dest.mkdir(exist_ok=True, parents=True)
    cv.setNumThreads(1)
    integrate = kernel()
    velocities = flow_estimator()
    with Path(__file__).with_name('Tour.csv').open(encoding='utf-8-sig', newline='') as file:
        spans = {int(row['Shot']): (int(row['First picture']), int(row['Last picture']))
                 for row in csv.DictReader(file)}

    @lru_cache(maxsize=3)
    def load(n):
        raw = (src / f'{n:04d}.png').read_bytes()
        im = cv.imdecode(np.frombuffer(raw, np.uint8), cv.IMREAD_COLOR)
        if im is None or im.shape != (2160, 3840, 3):
            raise ValueError(f'Invalid UHD exposure {n}')
        proxy = cv.resize(cv.cvtColor(im, cv.COLOR_BGR2GRAY), (1280, 720), interpolation=cv.INTER_AREA)
        return im, proxy, digest(raw)

    for shot in shots or spans:
        first, last = spans[shot]
        start = time.monotonic()
        log = dest / f'pass-{shot:02d}.jsonl'
        done = {}
        if log.exists():
            for row in log.read_text().splitlines():
                r = json.loads(row)
                done[r['frame']] = r
        with log.open('a', encoding='utf-8') as out:
            for n in range(first, last + 1):
                name = dest / f'{n:04d}.png'
                a = load(n - 1) if n > first else None
                color, center, source = load(n)
                c = load(n + 1) if n < last else None
                inputs = [a and a[2], source, c and c[2]]
                if name.exists():
                    if n not in done or done[n]['inputs'] != inputs or done[n]['output'] != digest(name.read_bytes()):
                        raise FileExistsError(f'Unverified output {name}. Use a new directory.')
                    continue
                vel = velocities(a and a[1], center, c and c[1])
                result = transform(color, vel, integrate)
                change = cv.absdiff(color, result)
                delta = float(np.mean(cv.mean(change)[:3]))
                peak = int(cv.cvtColor(change, cv.COLOR_BGR2GRAY).max())
                shift = float(np.mean(np.subtract(result[::4, ::4], color[::4, ::4], dtype=np.int16)))
                if delta > 10 or abs(shift) > 2.5:
                    raise ValueError(f'Review {n} before continuing, delta {delta} and shift {shift}')
                ok, buf = cv.imencode('.png', result, [cv.IMWRITE_PNG_COMPRESSION, 1])
                if not ok:
                    raise RuntimeError('PNG compression failed')
                report = dict(frame=n, inputs=inputs, output=digest(buf), delta=round(delta, 6),
                              shift=round(shift, 6), peak=peak, size=buf.nbytes)
                temp = name.with_suffix('.pending')
                with temp.open('xb') as stream:
                    stream.write(buf)
                temp.replace(name)
                print(json.dumps(report), file=out, flush=True)
                if n == first or not (n - first + 1) % 40 or n == last:
                    print(shot, n, last, '%.2fs' % (time.monotonic() - start), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('shots', nargs='*', type=int, choices=None)
    args = parser.parse_args()
    run(args.source, args.output, args.shots)
