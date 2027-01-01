"""Export aligned stereo score layers outside public/. Requires FFmpeg, NumPy and SciPy."""
from pathlib import Path
import subprocess
import sys
import numpy as np
from scipy import ndimage, signal

RATE = 44100
WINDOW = 4096
HOP = 1024
SONGS = ["water-tower", "back-street", "cerveza", "nawf-ave", "glass"]


def layers(audio):
    # A linked stereo mask keeps the image steady. Time-persistent partials go to
    # the pitched bus, wideband attacks to percussion. Split lows with a soft knee.
    args = dict(fs=RATE, nperseg=WINDOW, noverlap=WINDOW-HOP)
    hz, _, spec = signal.stft(audio.T, **args)
    power = np.mean(np.abs(spec)**2, axis=0)
    tonal = ndimage.median_filter(power, size=(1, 17))
    attack = ndimage.median_filter(power, size=(17, 1))
    sustain = tonal / (tonal + attack + 1e-16)
    low = 1 / (1 + (hz[:, None] / 155)**6)
    def render(mask):
        return signal.istft(spec * mask, **args)[1].T[:len(audio)]
    bass = render(sustain * low)
    chords = render(sustain * (1-low))
    return {"bass": bass, "harmony": chords, "percussion": audio - bass - chords}


def export(song, target):
    source = Path("public/assets/sound") / (song + ".mp3")
    pcm = subprocess.check_output(["ffmpeg", "-v", "error", "-i", source,
                                   "-ar", str(RATE), "-ac", "2", "-f", "f32le", "-"])
    audio = np.frombuffer(pcm, dtype="<f4").reshape(-1, 2)
    # 6 dB of common headroom for isolated peaks. Sum at unity and double to restore.
    buses = layers(audio)
    rebuilt = np.zeros_like(audio)
    target.mkdir(parents=True, exist_ok=True)
    for label, samples in buses.items():
        if np.max(np.abs(samples)) >= 2:
            raise ValueError(f"{song}/{label} exceeds headroom")
        file = target / f"{song}-{label}.flac"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE),
                        "-ac", "2", "-i", "-", "-sample_fmt", "s32", file],
                       input=(samples * 0.5).astype("<f4").tobytes(), check=True)
        restored = subprocess.check_output(["ffmpeg", "-v", "error", "-i", file, "-f", "f32le", "-"])
        rebuilt += np.frombuffer(restored, dtype="<f4").reshape(audio.shape) * 2
    error = np.max(np.abs(rebuilt - audio))
    print(song, len(audio), "frames, peak reconstruction error", error, flush=True)
    if error > 1e-6:
        raise ValueError("Layers no longer sum to the master")


if __name__ == "__main__":
    for name in SONGS:
        export(name, Path(sys.argv[1]))
