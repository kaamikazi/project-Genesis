# Evidence v0.6.3 (free local Ollama run)

`local-ollama-smoke-1.json` comes from a run on 2026-12-10 of `qwen3:4b` in the owner's local Ollama server (loopback; no key, no cost, no data left the machine), with engine 0.6.3 at runtime commit `df1d604`. It used profile `config/ollama-smoke.disabled.json` with `live_authorized` set in a git-ignored local copy. The configuration is seed 101, `workshop-1`, one model-backed inhabitant (a01), 40 ticks, typed schema `genesis-ollama-typed-1`, prompt `genesis-prompt-2`, and thinking off.

The run is published under the same rule as the live Gemini runs: summary and hashes only. The file contains counts, statuses, finish reasons, action kinds and parameter names, parse-error classes, usage, latency, reconciliation and re-execution results, and SHA-256 hashes of each prompt and response. It contains no prompt or response text. The transcripts stay in `data/ollama-smoke-1.sqlite` (git-ignored).

Results: 11 requests, all valid after at most one repair; 8 model proposals; 6 accepted and 2 engine-rejected actions; 0 fallbacks; ledger reconciled; re-execution 8 of 8. See [IMPLEMENTATION_STATUS](../../docs/IMPLEMENTATION_STATUS.md).

## Correction (added in v0.6.4)

This run's prompts were **silently cut by Ollama's default context window** from tick 10 onward. For 8 of the 11 requests (prompts of 15.2–16.0 KB), the server reported exactly 2,050 prompt tokens, against about 5,000 for the full text. In those requests the model did not see the whole instructions and observation, so this run says even less about the model than stated above. Only the requests at ticks 0 and 5 were intact. The file above is unchanged. v0.6.4 sends an explicit context window (`context_tokens`) and turns any answer produced from a cut prompt into a labelled fallback; see [evidence/v0.6.4](../v0.6.4/README.md).

