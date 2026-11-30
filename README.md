# 3d_avatar_development

研究室で開発している、対話できる 3D アバターの先生に向けたプロトタイプです。dev ブランチには Dify_3Davatar.zip のブラウザ版を取り込んでいます。

## ブラウザ版の画面

研究室で開発している「3D アバターの先生」をブラウザで表示し、同じ画面から録音・読み上げを操作するために作ったプロトタイプです。左下のパネルで WebSocket の接続状態、録音状態、文字起こし、AI の回答を確認できます。

![ブラウザ上の3Dアバターと録音操作パネル](docs/avatar-ui.png)

この画像は、AI 側を起動せずにアバターの表示と録音 UI を確認したときの画面です。

## 処理の流れ

1. ブラウザでマイク音声を録音し、Python サーバーの POST /stt に送信します。
2. faster-whisper の small モデルが CPU で日本語を文字起こしし、Dify のチャット API が回答を生成します。
3. Python が文字起こしと回答を WebSocket でブラウザへ返します。ブラウザが回答を読み上げ、VRM アバターの口を動かします。

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| [web/index.html](web/index.html) と [web/main.js](web/main.js) | VRM 表示、マイク録音、読み上げ、リップシンク |
| [src/Manual/run.py](src/Manual/run.py) | aiohttp で音声アップロードと WebSocket 接続を受け付ける |
| [src/Manual/stt_whisper.py](src/Manual/stt_whisper.py) | faster-whisper による日本語の文字起こし |
| [src/Manual/llm_client.py](src/Manual/llm_client.py) | Dify のチャット API クライアント |
| [src/Manual/testpot.py](src/Manual/testpot.py) | Dify に「こんにちは」を送る単体確認用スクリプト |
| [src/Manual/get_voicedata.py](src/Manual/get_voicedata.py) | VOICEVOX の音声合成関数。ブラウザ版の読み上げには speechSynthesis を使います |

## 起動手順

Python 3.10 と、接続できる Dify チャットアプリを用意します。利用許可のある VRM モデルを web/avatar.vrm に配置してください。ZIP のモデルはメタデータに再配布禁止と明記されています。初回は Whisper モデルやブラウザライブラリの取得にネット接続が必要です。

以下は Windows PowerShell でリポジトリ直下から実行する例です。

```powershell
py -3.10 -m venv .venv
.\.venv\Scripts\python.exe -m pip install aiohttp faster-whisper numpy requests sounddevice soundfile
$env:DIFY_API_KEY = Read-Host "Dify App API key" -MaskInput
$env:DIFY_BASE_URL = "http://localhost/v1"
.\.venv\Scripts\python.exe src/Manual/testpot.py
.\.venv\Scripts\python.exe src/Manual/run.py
```

DIFY_BASE_URL には末尾が /v1 のアプリ API ベース URL を指定します。macOS では python3.10 -m venv .venv で仮想環境を作り、.venv/bin/python を使います。環境変数は export で設定してください。

別のターミナルから web を静的配信します。

```powershell
.\.venv\Scripts\python.exe -m http.server 8000 --bind 127.0.0.1 --directory web
```

ブラウザで http://localhost:8000 を開いてマイクの利用を許可します。Python 側はローカルのポート 8765 を使います。Dify は別途起動してください。

## ブラウザでの使い方

1. ページを開き、WebSocket の接続を待ちます。
2. **Enable Audio** を押して、ブラウザの音声読み上げを有効にします。
3. **Record** を押し、初回はマイクの使用を許可します。日本語で話し終えたら **Stop** を押します。
4. **User** 欄に文字起こし、**AI** 欄に Dify の回答が表示されます。ブラウザが回答を読み上げます。

## つまずいたとき

| 症状 | 確認すること |
| --- | --- |
| WebSocket が接続しない、または音声を送れない | `run.py` が起動しているか、ポート `8765` が使われているかを確認します。マイクが使えない場合は、`http://localhost:8000` を開き、ブラウザのマイク権限も確認します。 |
| Dify の回答が返らない | `testpot.py` を実行し、Dify のチャットアプリの API キーとベース URL を確認します。 |
| アバターが出ない | `web/avatar.vrm` のファイル名と配置を確認します。ブラウザは Three.js と VRM ローダーを CDN から読み込みます。 |
| 回答は表示されるが音が出ない | **Enable Audio** を押し、ブラウザの音声読み上げ機能と出力デバイスを確認します。 |

## 動作確認

Python と JavaScript の構文チェックは実施済みです。ブラウザで録音してから Dify の回答を読み上げるまでの通し動作は未確認です。
