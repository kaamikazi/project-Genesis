# Implementation status, v0.6.4 (2026-12-11)

Engine `0.6.4` · rules `phase-world-5.2` (unchanged) · prompts `genesis-prompt-1` (default), `genesis-prompt-2` · typed schemas `genesis-gemini-wire-2`, `genesis-gemini-wire-3`, `genesis-ollama-typed-1`, `genesis-ollama-typed-2`.

- **Evidence:** [`evidence/v0.6.4/`](../evidence/v0.6.4/README.md) (three free local runs), with a [correction to v0.6.3](../evidence/v0.6.3/README.md#correction-added-in-v064)
- **Previous status:** [v0.6.3](history/IMPLEMENTATION_STATUS-v0.6.3.md) and earlier in [history](history/)

## What changed

| Change | Why |
|---|---|
| **Typed programs for researchers**: `genesis-ollama-typed-2` and `genesis-gemini-wire-3` include `propose_artifact` with a typed workshop-1 program (a workflow or a component, per-field value ranges, `if_lt` nesting to depth 2 via non-recursive `$defs`, about 19 KB) | Before this, a model-backed researcher could not propose anything under structured output. A sampler shows that every program the schema admits passes the engine's own validator. |
| **Explanation cap** at 200 characters in `typed-2` (Ollama's grammar honours `maxLength`; Gemini's documented subset does not, so `wire-3` omits it) | In the v0.6.3 local run, 3 of 11 answers needed a repair for over-long explanations. |
| **Explicitly empty `params`** for parameter-free kinds in the new schemas | In local run 3, `qwen3:4b` added `amount`/`resource` to `consume` four times: a bare object schema lets llama.cpp emit any keys. |
| **Explicit Ollama context window** (`context_tokens` → `options.num_ctx`), and **cut-prompt detection**: an answer produced after the server dropped prompt text is recorded but becomes a labelled fallback, never a decision | Correction: in the v0.6.3 run, Ollama's default window silently cut 8 of 11 prompts to 2,050 tokens. |
| **Launcher preflight**: a live Ollama run refuses to start when the local server is not reachable | Local run 2 ran while the server was stopped (handled correctly, but wasted). |
| Local template: `a00` (researcher) and `a01` model-backed, typed-2, 12,288-token context, 24,000-byte prompts | Researcher prompts outgrew 16,000 bytes |

Released schemas (`wire-2`, `typed-1`) and prompt 1 are byte-identical to before, and every earlier config hash recomputes (tests).

## Free local runs (qwen3:4b on the owner's laptop, seed 101, `workshop-1`, 40 ticks; nothing left the machine)

| | Run 2 | Run 3 | Run 4 |
|---|---|---|---|
| Engine / schema | 0.6.4 · typed-2, 16 KB prompts, default context | 0.6.4 · typed-2, 12,288 context | 0.6.4 (`e97e34d`) · typed-2 with empty params fixed |
| Outcome | Server not running: 14 × "connection refused", every decision a labelled fallback, nothing charged. The researcher's prompt also outgrew 16,000 bytes at tick 31. | 18 requests (2 repairs). 4 parse errors: `consume` with parameters. 14 proposals: 7 accepted, 7 rejected. | 16 requests, **0 parse errors, 0 repairs, 0 fallbacks**. 16 proposals: 9 accepted, 7 rejected. |
| Prompt tokens evaluated | — | up to 9,735 (whole prompts) | up to 9,735 |
| Median latency | — | 15.6 s | 14.9 s |
| Reconciliation · re-execution | yes · — | yes · 14/14 | yes · 16/16 |

**Reading it honestly.** The plumbing now works end to end with a real local model: typed parameters, empty parameters, whole prompts, labelled failures. The 4B model's play is weak. Of its 16 actions in run 4, 7 were rejected, 4 of them for moving more than one tile. The researcher tested workflows it did not hold and never proposed a program, so the typed program path is proven only offline. These runs say nothing general about model ability.

## Verification

| Check | Result |
|---|---|
| `python -m pytest -q` | **261 passed** on runtime commit `e97e34d` (254 earlier + 7 new in `tests/test_v064.py`) |
| Model-layer tests (`test_v060`–`test_v064`) | all pass |

## Next

- Tell the model the movement rule and what it can test. Most rejections were moves of more than one tile and tests of workflows it did not hold; both rules are in the engine but not stated in the prompt (a new prompt version, offline-testable).
- Compare `qwen3:8b` (already installed, slower) on the same run.
- Then the local pilot study on M5c paired worlds.
