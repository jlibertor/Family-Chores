#!/usr/bin/env python3
"""Level-match and trim aquarium sound clips.

Every clip the tank plays sits at the same loudness (-16 LUFS integrated,
true peak <= -1 dBFS) so the per-cue `volume` in
frontend/src/components/aquarium/tankSounds.ts is a real mix decision rather
than a correction for a loud or quiet file. This script is how a new batch of
ElevenLabs takes gets there.

Usage (needs ffmpeg + ffprobe on PATH):

  python scripts/level-match-tank-sounds.py --takes TankSounds --out frontend/public/sounds/fish

`--takes` is a folder of sub-folders, one per cue base name, each holding the
raw takes (any file names):

  TankSounds/
    tank-grumble/  A_grumpy_cartoon_fis_#1-....mp3  A_grumpy_cartoon_fis_#2-....mp3
    coin-clink/    ...

Takes are sorted by file name and written as <base>-1.mp3, <base>-2.mp3, ...
Add `--existing <dir>` to re-level clips that are already named (they keep
their names; `small_creature_happy_#N` is renamed to `small-creature-happy-N`).

What it does to each clip: trims leading/trailing silence below -50 dB (keeps
40 ms of air in front, 80 ms behind), applies a single gain to hit -16 LUFS,
and runs a fast peak limiter at -1 dBFS. Pure gain, no dynamic loudness
processing, so the takes keep their shape. Output is 48 kHz stereo 192 kbps
MP3, matching the original set. A report.json lands next to the output.

Transient-heavy clips (a coin clink) can land a few LU under target because
the limiter is protecting the peak; that is correct for a click and is
reported, not "fixed".
"""
import argparse
import glob
import json
import os
import re
import subprocess
import sys

TARGET_I = -16.0
CEILING_DB = -1.0


def measure(path):
    proc = subprocess.run(
        ['ffmpeg', '-nostats', '-i', path, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'],
        capture_output=True, text=True)
    text = proc.stderr
    data = json.loads(text[text.rfind('{'):text.rfind('}') + 1])
    return float(data['input_i']), float(data['input_tp'])


def duration(path):
    out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path],
                         capture_output=True, text=True).stdout.strip()
    return float(out)


def render(src, dst, gain_db):
    limit = 10 ** (CEILING_DB / 20)
    chain = ','.join([
        'silenceremove=start_periods=1:start_silence=0.04:start_threshold=-50dB',
        'areverse',
        'silenceremove=start_periods=1:start_silence=0.08:start_threshold=-50dB',
        'areverse',
        f'volume={gain_db:.2f}dB',
        f'alimiter=limit={limit:.4f}:attack=3:release=60:level=false',
    ])
    subprocess.run(['ffmpeg', '-y', '-nostats', '-loglevel', 'error', '-i', src, '-af', chain,
                    '-ar', '48000', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '192k', dst], check=True)


def existing_target_name(name):
    match = re.match(r'small_creature_happy_#(\d)\.mp3', name)
    if match:
        return f'small-creature-happy-{match.group(1)}.mp3'
    return name


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--takes', help='folder of per-cue sub-folders holding raw takes')
    parser.add_argument('--existing', help='folder of already-named clips to re-level in place')
    parser.add_argument('--out', required=True, help='output folder (frontend/public/sounds/fish)')
    args = parser.parse_args()
    if not args.takes and not args.existing:
        parser.error('give --takes and/or --existing')

    os.makedirs(args.out, exist_ok=True)
    jobs = []
    if args.takes:
        for group_dir in sorted(glob.glob(os.path.join(args.takes, '*'))):
            if not os.path.isdir(group_dir):
                continue
            group = os.path.basename(group_dir)
            if not re.fullmatch(r'[a-z0-9-]+', group):
                sys.exit(f'cue folder {group!r} must be lower-case letters, digits and hyphens')
            files = sorted(f for f in glob.glob(os.path.join(group_dir, '*')) if f.lower().endswith(('.mp3', '.wav', '.m4a', '.ogg', '.flac')))
            for index, src in enumerate(files, start=1):
                jobs.append((src, f'{group}-{index}.mp3'))
    if args.existing:
        for src in sorted(glob.glob(os.path.join(args.existing, '*.mp3'))):
            jobs.append((src, existing_target_name(os.path.basename(src))))

    report = []
    for src, out_name in jobs:
        in_i, in_tp = measure(src)
        gain = TARGET_I - in_i
        dst = os.path.join(args.out, out_name)
        render(src, dst, gain)
        out_i, out_tp = measure(dst)
        report.append(dict(name=out_name, src_s=duration(src), out_s=duration(dst), in_lufs=in_i, gain_db=gain, out_lufs=out_i, out_tp=out_tp))
        print(f"{out_name:34s} {report[-1]['src_s']:4.2f}s->{report[-1]['out_s']:4.2f}s  in {in_i:6.1f}  gain {gain:+6.1f}  out {out_i:6.1f} LUFS  tp {out_tp:5.1f}", flush=True)

    if not report:
        sys.exit('no clips found')
    worst = max(abs(r['out_lufs'] - TARGET_I) for r in report)
    print(f"\n{len(report)} clips; worst deviation from target {worst:.1f} LU; max true peak {max(r['out_tp'] for r in report):.1f} dBFS")
    with open(os.path.join(args.out, 'report.json'), 'w') as fh:
        json.dump(report, fh, indent=1)
    return 0


if __name__ == '__main__':
    sys.exit(main())
