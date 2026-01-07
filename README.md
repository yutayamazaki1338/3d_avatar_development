### 3d_avatar_developme
研究室で開発している、3Dアバターの先生機能の開発。DifyとAIAvatarなど。

最小構成について
[Mic]
  ↓
AIAvatarKit
  ├─ STT (文字起こし, speech to text )（内部 or OpenAI）
  ├─ LLM → Dify → OpenAI
  └─ TTS（音声出力　text to speech） → VOICEVOX

### 使用しているライブラリとバージョン
ライブラリ管理: pip

・AIAvatar 　　　　　 0.6.5
・PyAudio           0.2.14
・


### run.pyの構造と役割
ボタンを押してから、stt(speech to text)を作動し、待機状態のAIAvatarKitにテキストを挿入し、返事を出させる。

待機
 ↓
キー押下を検知
 ↓
録音スタート
 ↓
キー離す
 ↓
Whisperで文字起こし
 ↓
AIAvatarKitにテキストを渡す
 ↓
待機に戻る

