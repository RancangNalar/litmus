"""Word timings for the narration clips, written to promo/words.json.

ffmpeg does the decoding, because faster-whisper's own decoder fails with newer PyAV.
Usage: python scripts/transcribe.py [clip folder] [model]
"""
import json
import pathlib
import subprocess
import sys

import numpy as np
from faster_whisper import WhisperModel

root = pathlib.Path(__file__).resolve().parent.parent
clips = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root.parent / "Scratch" / "promo" / "vo-v2"
model = WhisperModel(sys.argv[2] if len(sys.argv) > 2 else "small.en", device="cpu", compute_type="int8")

words = {}
for i in range(1, 7):
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(clips / f"scene{i}.mp3"), "-f", "f32le", "-ac", "1", "-ar", "16000", "-"],
        check=True, capture_output=True).stdout
    segments, _ = model.transcribe(np.frombuffer(raw, np.float32), language="en", word_timestamps=True)
    found = [w for s in segments for w in s.words]
    words[f"scene{i}"] = [{"word": w.word.strip(), "start": round(w.start, 2), "end": round(w.end, 2)} for w in found]
    print(f"scene{i}:", " ".join(w.word.strip() for w in found))
    for w in words[f"scene{i}"]:
        if w["end"] - w["start"] < 0.03:
            print(f"  check by ear: '{w['word']}' at {w['start']} has no length")

(root / "words.json").write_text(json.dumps(words, indent=1), encoding="utf-8")
