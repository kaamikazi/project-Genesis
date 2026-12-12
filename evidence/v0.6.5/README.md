# Evidence v0.6.5 (free local Ollama runs on prompt 3)

Two runs on 2026-12-12 in the owner's local Ollama server (loopback; no key, no cost, nothing left the machine), engine 0.6.5 at runtime commit `e7f55b0`. Both used seed 101, `workshop-1`, 40 ticks, researcher a00 and producer a01 model-backed, prompt `genesis-prompt-3`, typed schema `genesis-ollama-typed-2`, and a 12,288-token context. They were published under the owner's rule, summary and hashes only (`tools/summarize_live_smoke.py`). The transcripts stay in git-ignored `data/ollama-smoke-{5,6}.sqlite`.

| File | Model | Result |
|---|---|---|
| `local-ollama-smoke-5.json` | `qwen3:4b`, 120 s per request | 14 requests, 0 format errors; 13 proposals, all `move`; 9 accepted, 4 rejected (multi-tile moves); 1 request past its deadline became "outcome unknown" and was not resent |
| `local-ollama-smoke-6.json` | `qwen3:8b`, 300 s per request | 16 requests, 0 format errors; 16 proposals and 7 standing-choice executions; 16 accepted, 7 rejected (insufficient energy or ore for a batch); 0 movement errors |

Engineering runs, not evidence about model competence.
