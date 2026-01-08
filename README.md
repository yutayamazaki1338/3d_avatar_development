
### 3d_avatar_development

研究室で開発している、3Dアバターの先生機能の開発。DifyとAIAvatarなど。
現状では、aiavatorは使用せずに、独自でDifyをSTTとして接続し、VoiceVoxをTTSとして使用。
のちにUnityとWebsocketで接続予定。

### 環境について
pyenv local 3.10

source venv/bin/activate 

#### 最小構成

```text
[Mic]
  ↓
AIAvatarKit
  ├─ STT (文字起こし / speech to text)（内部 or OpenAI）
  ├─ LLM → Dify → OpenAI
  └─ TTS（音声出力 / text to speech） → VOICEVOX
```

### 使用しているライブラリとバージョン

ライブラリ管理: `pip`

- AIAvatar: 0.6.5
- PyAudio: 0.2.14


### run.pyの構造と役割

ボタンを押してから STT (speech to text) を作動し、待機状態の AIAvatarKit にテキストを挿入し、返事を出させる。

```text
待機
 ↓
キー押下を検知
 ↓
録音スタート
 ↓
キーを離す
 ↓
Whisperで文字起こし
 ↓
AIAvatarKitにテキストを渡す
 ↓
待機に戻る
```