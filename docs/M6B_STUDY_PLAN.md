# M6b study plan: the model controller on the M5c paired manifests

> **Status: prepared offline, not run.** No request has been sent to any provider for this study. Everything below was built and rehearsed against a loopback mock Gemini server with scripted responses. The live run needs the owner's decisions in [§4](#4-decisions-only-the-owner-can-make), the [live-run checklist](LIVE_RUN_CHECKLIST.md) and a freshly frozen protocol.

## 1. What the study asks

Does a model-backed researcher change the final pick, compared with the two offline reference policies from M5c?

| | |
|---|---|
| Worlds | The 12 evaluation blocks of the M5c world manifest (`evidence/v0.5.2/manifest/world-manifest.json`). Each block keeps its own hidden combination, terrain seed and controller seed. |
| Fixed settings | The M5c base: 8 agents, 3 cohorts of 60 ticks, `workshop-1`, 48 search credits, fixed admission (validation-24), and the shared selection-panel final selection. |
| Conditions | `first-improvement/fixed` and `beam/fixed`, both re-run fresh on the current engine. `model/fixed` uses the same world configuration as `first-improvement/fixed`, and every researcher in every cohort is model-backed. |
| Primary endpoint | The sealed-5 score of the final freeze's `selection_panel_best`, paired by block: `model/fixed` vs `first-improvement/fixed`. |
| Secondary | `model/fixed` vs `beam/fixed`; the selection-panel score; production energy per alloy; decisions by mode; model action kinds, rejections, repairs and fallbacks; requests and tokens per world. |
| Final cases | A fresh **sealed-5** set, drawn from the OS at protocol freeze and disjoint from development, validation, the admission panels, `selection-0` and sealed-1 to sealed-4. It is drawn only once the decisions are final, because a commitment made earlier would have to be thrown away if anything changed. |
| Paired rule | Unchanged from M5c (descriptive, 75% / 75%). Model worlds are never pooled with offline ones. |
| Degraded worlds | A model world with any fallback decision or uncertain request is reported in full but left out of the primary pairs. A sensitivity table includes it. |

## 2. What the model can and cannot do in this design

- **Hybrid control.** The scheduler (ADR-008) asks the model at most once every 5 ticks per researcher. Between deliberations the researcher either repeats its standing model choice or uses the underlay policy, `first-improvement`, which is also what proposes new programs. Every decision carries its true source label, and the report counts decisions by mode.
- **No program writing.** Under `genesis-gemini-wire-2`, `propose_artifact` is excluded from the constrained schema, because a free-form program cannot be expressed in Gemini's documented schema subset. The model chooses among the other actions: testing, submitting, using and withdrawing artifacts, plus the ordinary physical actions. Letting the model write programs would need a new wire schema or unconstrained JSON mode. Either is an engineering change, and neither is part of this plan.
- **Producers are never model-backed.** In every condition they keep the deterministic baseline.

## 3. What preparation found and fixed

1. **Prompt size.** The smoke profile's 16,000-byte input cap is too small for researchers in cohort worlds. In a first mocked world, 83 of 360 researcher decisions fell back because even the essential prompt content was too large. That content is the instructions, the action contract, the agent's own state and held artifacts with their programs. Uncapped prompts reached 59 KB, with a median of 35 KB. The biggest parts are memories, which are truncated first, then artifacts and own state. At a 32,000-byte cap, the mocked rehearsal (§5) had no prompt-size fallbacks. The template uses 32,000.
2. **Designation by role.** Listing researcher ids (`a00, a04, a08, …`) is wrong. If an agent dies before its cohort ends, no successor is created for it, so later ids shift. In the first rehearsal a researcher died in cohort 1 and `a20` turned out to be a producer that the model was controlling. Profiles can now say `"agents": ["role:researcher"]`, which designates every agent with that role, whatever id the lifecycle gives it. Existing profiles and their hashes are unchanged. The study harness also refuses to finish a world in which any non-researcher made a model-labelled decision.
3. **Budgets are reserved in bytes.** The runtime reserves prompt bytes as input tokens, an upper bound. The per-world input ceiling must therefore be at least worst-case requests × `max_input_bytes`. Otherwise a budget stop turns later decisions into fallbacks and degrades the world. `plan` checks this.

## 4. Decisions only the owner can make

These are listed under `decisions` in [`config/m6b-study.disabled.json`](../config/m6b-study.disabled.json). `plan` prints whichever are still open.

| Decision | What it means | Prepared default |
|---|---|---|
| `blocks_confirmed` | All 12 evaluation blocks, or fewer. Fewer blocks mean fewer requests and a weaker paired comparison. | All 12 |
| `request_ceiling_and_quota` | The study-wide request ceiling and the project's daily quota. Worst case is 144 requests per world and 1,728 for 12 blocks (§5). A model world starts only if its full per-world ceiling still fits under the study ceiling, so no world is cut short. | Not set |
| `prompt_size_cap_accepted` | 32,000 bytes per request. That is more input per call than the smoke run (§3.1). | 32,000 |
| `model_cannot_write_programs_accepted` | The model cannot propose programs (§2). | — |
| `hybrid_underlay_accepted` | The model decides at most every 5 ticks, and `first-improvement` acts in between (§2). | — |
| `transcript_publication` | Whether prompts and responses may be committed, or only summaries and hashes as in v0.6.2. The world exports also contain the model's generated explanations, which are labelled. | Summary and hashes only |

The checklist's operator confirmations still apply: free tier with billing disabled, model available, quota sufficient, and simulation data only. So do explicit authorization for the exact profile hash and `live_authorized: true`.

## 5. Rehearsal (loopback mock, scripted responses)

REHEARSAL_RESULTS

## 6. Commands

```
python tools/m6b_study.py plan     --config data/m6b-study.json                           # contacts nothing
python tools/m6b_study.py rehearse --config data/m6b-study.json --out data/m6b-rehearsal-2   # loopback mock only
python tools/m6b_study.py freeze   --config data/m6b-study.json --out data/m6b-live          # draws sealed-5; refuses while anything is missing
$env:GENESIS_LIVE_MODEL_CALLS = "1"                                                       # in the shell that runs it only
python tools/m6b_study.py live     --config data/m6b-study.json --out data/m6b-live --profile-hash <hash from plan>
python tools/m6b_study.py score    --out data/m6b-live                                    # sealed-5 scoring and the paired summary
```

`live` keeps completed worlds and never resumes a started or failed one. If a day's quota runs out, running `live` again the next day continues with the next world. Afterwards the frozen protocol, sealed manifest, reports and summary are published as decided. Run databases stay in `data/`.
