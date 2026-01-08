"""
DifyのLLMの呼び出しのテスト。
"""
from llm_client import DifyClient


print("test")
llm = DifyClient(
    api_key="app-KVTuQ1uSZCrUWGw680OFDf0U",
    base_url="http://localhost/v1",
)



reply = llm.chat("こんにちは")

print(reply)
