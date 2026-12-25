"""Pack the game's ambient audio and the emitter positions from export.py.

Usage: python3 game/tools/life_assets.py [--raw /tmp/yx-game/raw]
Requires the film's original WAV sources, NumPy, SciPy and FFmpeg with libmp3lame.
The field recordings represent other venues. See film-2027/Credits.md for credits.

CC0 Freesound IDs: 790958 Liuzhou (lastraindrop), 91392 Wan Chai (polymorpheva),
586146 Hong Kong restaurant (ho52nest), 563719 Cantonese hawker (martian),
205817 wet pavement (Yuval), 568757 crockery (bowlingballout), 847157 guzheng
(nanliu_music). Hand chime, woodblocks, frame drum and shaker are CC0 VCSL.
03-Spring is the original Yuexiu instrumental stem. No network calls.
"""
import argparse
import gzip
import json
import math
import os
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
import warnings

import numpy as np
from scipy import signal
from scipy.io import wavfile


RATE = 32000
BASE = Path('/tmp/yx-game')


def emitters(raw):
    """Use actual transformed crowns and steam outlets, including linked instances."""
    plants, pots, vertices = [], [], {}
    for index, name, group, matrix in json.loads((raw / 'world.json').read_text())['instances']:
        x, y, z = (round(row[3], 3) for row in matrix[:3])
        if name.startswith('Arcades · Drifting steam'):
            scale = math.sqrt(sum(row[1] ** 2 for row in matrix[:3]))
            pots.append([x, y, z, round(scale, 3)])
            continue
        if name.startswith('Leaves •') and ('Ficus •' in group or 'Bauhinia •' in group):
            kind = 'leaf' if 'Ficus •' in group else 'pink'
        elif name.startswith('Market | Peach in bloom'):
            kind = 'pink'
        elif name.startswith('Market | Peach branches') and abs(x) > 1:
            kind = 'cut'
        else:
            continue
        if index not in vertices:
            vertices[index] = np.load(raw / f'{index}.npz')['v']
        heights = np.einsum('ij,j->i', vertices[index], matrix[1][:3])
        plants.append([kind, x, round(y + float(np.percentile(heights, 41)), 3), z])
    assert len(pots) == 12 and len(plants) > 100, 'Check the film model and emitter names'
    return {'plants': plants, 'pots': pots}


def read(audio, name, start, length, stereo=False):
    with warnings.catch_warnings():
        warnings.simplefilter('ignore', wavfile.WavFileWarning)
        sr, data = wavfile.read(audio / f'{name}.wav')
    data = data[round(sr * start):round(sr * (start + length))]
    div = 2 ** (8 * data.dtype.itemsize - 1) if data.dtype.kind == 'i' else 1
    data = data.astype('f') / float(div)
    if data.ndim == 2 and not stereo:
        data = data.mean(axis=1)
    step = math.gcd(sr, RATE)
    return signal.resample_poly(data, RATE // step, sr // step, axis=0)


def shape(data, low, high, rms=.105, attack=.006, release=.08):
    band = signal.butter(2, (low, high), btype='bandpass', fs=RATE, output='sos')
    x = signal.sosfilt(band, data, axis=0)
    x *= rms / math.sqrt(float(np.mean(x * x)))
    x = .79 * np.tanh(x / .79)
    for view, seconds in ((x, attack), (x[::-1], release)):
        n = round(RATE * seconds)
        if n:
            fade = np.sin(np.linspace(0, np.pi / 2, n)) ** 2
            view[:n] *= fade if x.ndim == 1 else fade[:, None]
    return x


def loop(data, seconds):
    """Crossfade the seam, then protect both loop points from MP3 encoder padding."""
    n = round(RATE * seconds)
    if n:
        theta = np.linspace(0, np.pi / 2, n)
        if data.ndim == 2:
            theta = theta[:, None]
        data[:n] = data[-n:] * np.cos(theta) + data[:n] * np.sin(theta)
        data = data[:-n]
    guard = RATE // 4
    return np.concatenate((data[-guard:], data, data[:guard])), len(data) / RATE


def water():
    """Small irregular drips under the bronze water clock."""
    rng = np.random.default_rng(227)
    bed = rng.normal(0, .069, RATE * 9)
    t = np.arange(RATE // 7) / RATE
    for _ in range(144):
        start = rng.integers(len(bed) - len(t))
        freq = rng.uniform(550, 2120)
        wave = np.sin(2 * np.pi * freq * t * (1.08 - .08 * np.exp(-t / .022)))
        bed[start:start + len(t)] += wave * np.exp(-t / rng.uniform(.011, .034)) * rng.uniform(.1, .66)
    return shape(bed, 480, 6600, attack=0, release=0)


def tracks(audio):
    # Different durations avoid a repeating sync between the near and distant crowds.
    for name, source, start, length, bass, treble, seam, kbps in (
        ('spring', '03-Spring', 0, 60, 44, 12900, 0, 112),
        ('street', 790958, 63, 29, 96, 4500, 1.25, 80),
        ('market', 91392, 22.7, 25, 158, 6500, 1.6, 64),
        ('tea', 586146, 27.98, 15.2, 176, 7010, 1.05, 64),
    ):
        data = read(audio, source, start, length, name in ('spring', 'street'))
        data, span = loop(shape(data, bass, treble, attack=0, release=0), seam)
        yield name, data, span, kbps
    data, span = loop(water(), .75)
    yield 'clock', data, span, 56

    for name, source, start, length, bass, treble, attack, release in (
        ('call', 563719, 1.34, 1.98, 262, 5100, .065, .24),
        ('cup', 568757, .04, .35, 370, 11200, .004, .055),
        ('chime', 'bell', 0, 2.45, 155, 8380, .001, .54),
        ('pluck', 847157, .055, 1.72, 68, 8500, .001, .35),
        ('block', 'finger', 0, .265, 165, 9200, .002, .072),
        ('snap', 'finger2', .014, .235, 211, 9900, .001, .066),
        ('stamp', 'muffled', 0, .51, 93, 8810, .002, .103),
        ('brush', 'shake1', 0, .169, 590, 11300, .002, .047),
    ):
        data = read(audio, source, start, length)
        yield name, shape(data, bass, treble, .115, attack, release), 0, 80
    steps = read(audio, 205817, 0, 35.6)
    for i, hit in enumerate((3.75, 5.68, 8.78, 11.97, 15.10, 18.80, 23.10, 34.23)):
        # The game fires the sample at sole contact. Keep only a short lead-in.
        data = steps[round((hit - .013) * RATE):round((hit + .335) * RATE)]
        yield 'step' + str(i), shape(data, 136, 7630, .096, .004, .137), 0, 64


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--raw', type=Path, default=BASE / 'raw')
    parser.add_argument('--audio', type=Path, default=Path('/tmp/yuexiu26/audio'))
    parser.add_argument('--out', type=Path, default=BASE / 'assets/life.bin')
    parser.add_argument('--ffmpeg', default=os.environ.get('FFMPEG') or shutil.which('ffmpeg'))
    args = parser.parse_args()
    if not args.ffmpeg:
        parser.error('Install FFmpeg with libmp3lame or pass --ffmpeg PATH.')
    manifest = emitters(args.raw)
    manifest['clips'] = []
    streams = bytearray()
    (BASE / 'life').mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=BASE / 'life') as tmp:
        for name, wave, span, kbps in tracks(args.audio):
            assert np.isfinite(wave).all() and abs(wave).max() < 1, name
            dst = Path(tmp) / (name + '.mp3')
            subprocess.run([args.ffmpeg, '-hide_banner', '-loglevel', 'error', '-f', 's16le',
                            '-ar', str(RATE), '-ac', str(wave.ndim), '-i', 'pipe:0',
                            '-codec:a', 'libmp3lame', '-b:a', f'{kbps}k', '-map_metadata', '-1',
                            '-write_xing', '1', '-threads', '1', str(dst)],
                           input=np.rint(wave * 32767).astype('<i2').tobytes(), check=True)
            data = dst.read_bytes()
            manifest['clips'].append([name, len(data), span])
            streams += data
    header = json.dumps(manifest, separators=(',', ':')).encode()
    packed = struct.pack('<I', len(header)) + header + streams
    compressed = len(gzip.compress(packed, compresslevel=6, mtime=0))
    assert compressed < 3_000_000
    args.out.parent.mkdir(exist_ok=True, parents=True)
    args.out.write_bytes(packed)
    print(len(manifest['plants']), 'trees and branches,', len(manifest['pots']), 'steam outlets,',
          len(manifest['clips']), 'clips,', len(packed), 'bytes,', compressed, 'after gzip')


if __name__ == '__main__':
    main()
