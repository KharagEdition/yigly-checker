#!/usr/bin/env python3
"""Makes the Yigly keyboard's key sounds (Android "Key sound" setting).

Every sample is computed here from sines and a fixed pseudo-random noise table, so the files are
Yigly's own work: nothing is recorded, downloaded or taken from another keyboard. The script uses
only the Python standard library and always writes the same bytes.

    python tools/key-sounds/generate.py

writes six mono 16-bit 44.1 kHz WAV files (at most 60 ms, about 5 kB each) into
Android/YiglyChecker/app/src/main/res/raw/:

    key_<style>.wav       letters, digits and symbols
    key_<style>_mod.wav   space, delete and return (a lower, slightly longer variant)

for the three styles the user can pick: soft, typewriter, pop. KeySoundTest (Android) checks that
all six exist and are no longer than 60 ms.
"""
import math
import os
import struct
import wave

RATE = 44100
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "Android", "YiglyChecker", "app", "src", "main", "res", "raw")


def noise_table(n, seed=0x59494759):
    """Fixed white noise in [-1, 1] (a linear congruential generator, so runs are identical)."""
    out, state = [], seed
    for _ in range(n):
        state = (state * 1664525 + 1013904223) & 0xFFFFFFFF
        out.append((state >> 8) / float(1 << 23) - 1.0)
    return out


def high_pass(samples, alpha=0.85):
    out, prev_in, prev_out = [], 0.0, 0.0
    for s in samples:
        prev_out = alpha * (prev_out + s - prev_in)
        prev_in = s
        out.append(prev_out)
    return out


def fade(samples, attack_ms=0.5, release_ms=4.0):
    """A short ramp at both ends, so a sample never starts or stops with a step (an audible tick)."""
    n, a, r = len(samples), int(RATE * attack_ms / 1000), int(RATE * release_ms / 1000)
    for i in range(min(a, n)):
        samples[i] *= i / a
    for i in range(min(r, n)):
        samples[n - 1 - i] *= i / r
    return samples


def soft(freq, ms):
    """A soft click: one quickly damped sine with a breath of noise at the start."""
    n = int(RATE * ms / 1000)
    noise = noise_table(n)
    out = []
    for i in range(n):
        t = i / RATE
        tone = math.sin(2 * math.pi * freq * t) * math.exp(-t / 0.006)
        air = noise[i] * math.exp(-t / 0.0015) * 0.25
        out.append(tone + air)
    return fade(out)


def typewriter(freq, ms, second_at_ms):
    """A mechanical tick: a sharp noise burst ringing at `freq`, and a quieter second strike."""
    n = int(RATE * ms / 1000)
    noise = high_pass(noise_table(n))
    second = second_at_ms / 1000
    out = []
    for i in range(n):
        t = i / RATE
        strike = noise[i] * math.exp(-t / 0.0025)
        ring = math.sin(2 * math.pi * freq * t) * math.exp(-t / 0.007) * 0.6
        late = 0.0
        if t >= second:
            u = t - second
            late = (noise[i] * 0.5 + math.sin(2 * math.pi * freq * 0.62 * u) * 0.5) * math.exp(-u / 0.004) * 0.55
        out.append(strike + ring + late)
    return fade(out, attack_ms=0.2)


def pop(start, end, ms):
    """A pop: a sine that falls from `start` to `end` Hz under a round envelope."""
    n = int(RATE * ms / 1000)
    out, phase = [], 0.0
    for i in range(n):
        t = i / RATE
        freq = end + (start - end) * math.exp(-t / 0.010)
        phase += 2 * math.pi * freq / RATE
        out.append(math.sin(phase) * math.exp(-t / 0.012))
    return fade(out, attack_ms=1.5)


def write(name, samples, peak=0.7):
    top = max(abs(s) for s in samples) or 1.0
    frames = b"".join(struct.pack("<h", int(max(-1.0, min(1.0, s / top * peak)) * 32767)) for s in samples)
    path = os.path.join(OUT, name + ".wav")
    with wave.open(path, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(RATE)
        f.writeframes(frames)
    print(f"{name}.wav  {len(samples) * 1000 / RATE:.0f} ms  {os.path.getsize(path)} bytes")


def main():
    os.makedirs(OUT, exist_ok=True)
    write("key_soft", soft(1500, 30))
    write("key_soft_mod", soft(950, 40))
    write("key_typewriter", typewriter(3400, 45, 14))
    write("key_typewriter_mod", typewriter(2300, 58, 20))
    write("key_pop", pop(950, 420, 45))
    write("key_pop_mod", pop(640, 280, 55))


if __name__ == "__main__":
    main()
