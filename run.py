# run.py
from pynput import keyboard
import threading
import time
from stt_whisper import record_streaming, transcribe
#from aiavatar import AIAvatar
from llm_client import DifyClient


llm = DifyClient(
    api_key="app-KVTuQ1uSZCrUWGw680OFDf0U",
    base_url="http://localhost/v1",
)




RECORD_KEY = keyboard.Key.space
recording = False

def on_press(key):         
    global recording
    if key == RECORD_KEY and not recording:
        recording = True
        print("Recording...")

def on_release(key):
    global recording
    if key == RECORD_KEY and recording:
        recording = False
        print("Recording stopped.")

print("Ready. Hold SPACE to speak.")

while True:
    recording = False

    listener = keyboard.Listener(on_press=on_press, on_release=on_release)
    listener.start()

    # Spaceが押されるまで待つ
    while not recording:
        time.sleep(0.05)

    wav_path = f"input_{int(time.time())}.wav"

    # 録音を別スレッドで開始
    record_thread = threading.Thread(
        target=record_streaming,
        args=(wav_path, lambda: not recording)
    )
    record_thread.start()

    # Spaceが離されるまで待つ
    while recording:
        time.sleep(0.05)

    record_thread.join()
    listener.stop()

    text = transcribe(wav_path)
    print(">>", text)
    reply = llm.chat(text)

    print("AI:", response)

    if text == "終了":
        break





  
"""
考えうるリッチ構成
[Mic]
  ↓
AIAvatarKit
  ├─ STT（音声→テキスト）
  ├─ LLM（Dify/OpenAI）
  ├─ 応答テキスト生成
  └─ TTS（テキスト→音声）

[TTS音声] ───────────┐
                      ▼
[Audio Analysis] → [Avatar Runtime] → [3D Model]
                      ▲
[emotion / action] ───┘

"""



"""
llmについては、どのようなサービスを利用するかに関わらずopnenaiのAPI仕様に準拠していれば良い。
DifyServiceはOpenAIのAPI仕様に準拠しているため、以下のように書き込めばいい。
"""




"""
#AIAvatarの関数の呼び出し
aiavatar_app = AIAvatar(
    openai_api_key="app-KVTuQ1uSZCrUWGw680OFDf0U",          # ← DifyのApp Key
    openai_base_url="http://localhost/v1", # ← nginx経由のDify
    openai_model="phi4:latest",             # ← Dify側で設定したモデル名
    user="aiavatarkit_user",
    debug=True
)




# AIAvatar
aiavatar_app = AIAvatar(
    llm=llm,
    tts=tts,
    #openai_api_key=OPENAI_API_KEY,
    volume_db_threshold=-20,
    debug=True
)

asyncio.run(aiavatar_app.start_listening())

"""