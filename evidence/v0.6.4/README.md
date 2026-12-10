# Evidence v0.6.4 (free local Ollama runs)

Three runs on 2026-12-10/11 of `qwen3:4b` in the owner's local Ollama server (loopback; no key, no cost, nothing left the machine): seed 101, `workshop-1`, 40 ticks, researcher a00 and producer a01 model-backed, prompt `genesis-prompt-2`, typed schema `genesis-ollama-typed-2`. They were published under the owner's rule, summary and hashes only, written by `tools/summarize_live_smoke.py`. The transcripts stay in git-ignored `data/ollama-smoke-{2,3,4}.sqlite`.

| File | Run |
|---|---|
| `local-ollama-smoke-2.json` | The Ollama server was not running: 14 requests failed as "connection refused" (not delivered, nothing charged) and every decision was a labelled fallback. The researcher's prompt also exceeded its 16,000-byte limit at tick 31. This led to the launcher preflight and the larger prompt limit. |
| `local-ollama-smoke-3.json` | With a 12,288-token context window, whole prompts were evaluated (up to 9,735 tokens). 18 requests; 4 answers gave `consume` parameters it does not take (fixed in `e97e34d`). 7 of 14 model actions accepted. |
| `local-ollama-smoke-4.json` | Engine 0.6.4 at `e97e34d`: 16 requests, 0 parse errors, 0 repairs, 0 fallbacks; 9 of 16 model actions accepted and 7 rejected by the engine; re-execution 16 of 16. |

Run 1 (v0.6.3) is corrected in [`../v0.6.3/README.md`](../v0.6.3/README.md#correction-added-in-v064): its prompts were cut by Ollama's default context window from tick 10 onward.

These are engineering runs with a small local model. They show the path works; they are not evidence about model competence.
