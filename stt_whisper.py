# stt_whisper.py
import sounddevice as sd
import soundfile as sf
import numpy as np
import os
from faster_whisper import WhisperModel


_model = None

def get_model():
    global _model
    if _model is None:
        print("Loading Whisper model...")
        _model = WhisperModel("small", device="cpu")
    return _model


def record_streaming(path, stop_flag, samplerate=16000):
    frames = []

    def callback(indata, frames_count, time, status):
        frames.append(indata.copy())

    with sd.InputStream(
        samplerate=samplerate,
        channels=1,
        callback=callback
    ):
        while not stop_flag():
            sd.sleep(50)  # CPUを焼かないため

    audio = np.concatenate(frames, axis=0)
    sf.write(path, audio, samplerate)


def transcribe(path):
    print("モデルの読み込み")
    model = get_model()
    print("モデルの読み込み完了")
    segments, _ = model.transcribe(path, language="ja")
    print("stt終了")
    if os.path.exists(path):
        os.remove(path)
        print("音声ファイル削除:", path)


    return "".join(seg.text for seg in segments)

    
