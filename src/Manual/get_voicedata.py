import requests
import sounddevice as sd
import numpy as np
import io
import soundfile as sf



def ProvaidData(text,base_url,speaker_id):
    # audio_query
    query = requests.post(
        f"{base_url}/audio_query",
        params={"text": text, "speaker": speaker_id}
    ).json()


    # synthesis
    wav_bytes = requests.post(
        f"{base_url}/synthesis",
        params={"speaker": speaker_id},
        json=query
    ).content

    # wavをメモリ上で読み込む
    data, samplerate = sf.read(io.BytesIO(wav_bytes), dtype="float32")

    return data, samplerate
