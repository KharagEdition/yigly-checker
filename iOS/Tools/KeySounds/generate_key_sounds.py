#!/usr/bin/env python3
"""Generates the keyboard's own key sounds (Settings > Key sound: Typewriter, Pop).

Every sample is made here from arithmetic: a seeded noise burst and a few sine
partials. Nothing is recorded or downloaded, so the files carry no licence but
Yigly's own. The output is the same bytes on every machine (no clock, no system
random source; float rounding could in theory differ on an unusual libm), so `--check` can compare the committed files with a fresh run.

    python3 iOS/Tools/KeySounds/generate_key_sounds.py            # writes iOS/Shared/KeySounds
    python3 iOS/Tools/KeySounds/generate_key_sounds.py --check    # exit 1 if a file differs

Format: WAV, mono, 16-bit PCM, 44.1 kHz, at most 60 ms (about 5 KB each). The
keyboard registers the three files of the chosen sound with
AudioServicesCreateSystemSoundID, which takes .wav/.caf/.aif of linear PCM.
"Soft click" has no files: it is the iPhone's own keyboard click.

Each sound has three variants, as the iPhone keyboard has: a letter, delete
(lower), and space/return/shift and the other function keys (lowest).
"""
import argparse
import io
import math
import struct
import sys
import wave
from pathlib import Path

RATE = 44100
PEAK = 0.5  # -6 dBFS: no louder than the system click at the same ringer volume
OUT = Path(__file__).resolve().parents[2] / "Shared" / "KeySounds"


class Noise:
    """A small linear congruential generator: the same noise on every machine."""

    def __init__(self, seed):
        self.state = seed & 0xFFFFFFFF

    def next(self):
        self.state = (self.state * 1664525 + 1013904223) & 0xFFFFFFFF
        return self.state / 0x7FFFFFFF - 1.0  # -1 ... 1


def envelope(i, total, decay):
    """1 ms attack, exponential decay, 3 ms fade to zero at the end (no click at either edge)."""
    t = i / RATE
    attack = min(1.0, i / (RATE * 0.001))
    tail = min(1.0, (total - 1 - i) / (RATE * 0.003))
    return attack * math.exp(-t / decay) * max(0.0, tail)


def typewriter(pitch, ms, seed):
    """A dry tick: high-passed noise that dies in a few ms, over a short metallic ring."""
    total = int(RATE * ms / 1000)
    noise = Noise(seed)
    previous = 0.0
    out = []
    for i in range(total):
        t = i / RATE
        raw = noise.next()
        hiss = raw - previous  # first difference = a simple high-pass
        previous = raw
        strike = 0.55 * hiss * envelope(i, total, 0.004)
        ring = (0.5 * math.sin(2 * math.pi * 2300 * pitch * t)
                + 0.3 * math.sin(2 * math.pi * 3700 * pitch * t)) * envelope(i, total, 0.009)
        body = 0.35 * math.sin(2 * math.pi * 320 * pitch * t) * envelope(i, total, 0.012)
        out.append(strike + ring + body)
    return out


def pop(start_hz, end_hz, ms):
    """A round pop: one sine that falls in pitch while it fades."""
    total = int(RATE * ms / 1000)
    out = []
    phase = 0.0
    for i in range(total):
        progress = i / total
        hz = end_hz + (start_hz - end_hz) * math.exp(-5 * progress)
        phase += 2 * math.pi * hz / RATE
        out.append(math.sin(phase) * envelope(i, total, 0.014))
    return out


def wav_bytes(samples):
    loudest = max(abs(s) for s in samples) or 1.0
    frames = b"".join(struct.pack("<h", round(s / loudest * PEAK * 32767)) for s in samples)
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(RATE)
        out.writeframes(frames)
    return buffer.getvalue()


# File names are the ones YiglyCore's KeySound.fileName(for:) returns.
SOUNDS = {
    "key_typewriter.wav": lambda: typewriter(1.0, 45, seed=11),
    "key_typewriter_delete.wav": lambda: typewriter(0.8, 50, seed=12),
    "key_typewriter_modifier.wav": lambda: typewriter(0.62, 60, seed=13),
    "key_pop.wav": lambda: pop(1050, 520, 45),
    "key_pop_delete.wav": lambda: pop(820, 400, 50),
    "key_pop_modifier.wav": lambda: pop(620, 300, 60),
}


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--check", action="store_true", help="compare with the files on disk; write nothing")
    args = parser.parse_args()
    different = []
    for name, make in SOUNDS.items():
        data = wav_bytes(make())
        path = args.out / name
        if args.check:
            if not path.exists() or path.read_bytes() != data:
                different.append(name)
        else:
            args.out.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
            print(f"{name}: {len(data)} bytes")
    if different:
        print("differs from a fresh run: " + ", ".join(different), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
