"""
DifyのLLMの呼び出しのテスト。
"""
import os

from llm_client import DifyClient


print("test")
llm = DifyClient(
    api_key=os.environ["DIFY_API_KEY"],
    base_url=os.getenv("DIFY_BASE_URL", "http://localhost/v1"),
)



reply = llm.chat("こんにちは")

print(reply)
