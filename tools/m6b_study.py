"""M6b paired-manifest model study launcher (prepared offline; the live path has never been run).

  python tools/m6b_study.py plan      --config PATH
      Validate the study config and print the per-world and study-wide worst-case request, token and wall-time
      figures, the budget checks and every decision or confirmation still missing. Contacts nothing.
  python tools/m6b_study.py rehearse  --config PATH --out DIR [--blocks e01,e02]
      The whole study pipeline against a loopback mock Gemini server with a synthetic key (mode mock-http):
      the three conditions per block, a THROWAWAY sealed set drawn in DIR (never the real one), sealed scoring and the
      paired summary. Scripted responses: this tests plumbing, budgets and sizes, not model behaviour.
  python tools/m6b_study.py freeze    --config PATH --out DIR
      Only once every decision is made: draws the fresh sealed-5 final cases from the OS and writes the frozen protocol.
      Refuses to overwrite, and refuses while any decision, confirmation or authorization is missing.
  python tools/m6b_study.py live      --config PATH --out DIR --profile-hash HASH
      The single live command. Needs the frozen protocol from `freeze` for this exact profile, every live guard
      (live_authorized, GENESIS_LIVE_MODEL_CALLS=1, operator confirmations, GEMINI_API_KEY) and the reviewed hash.
      Completed worlds are kept; a started or failed world is never resumed.
  python tools/m6b_study.py score     --out DIR        sealed scoring of closed worlds, then the paired summary.

Reports are sanitized (no prompts, responses or keys). Transcripts stay in DIR/study.sqlite, which is git-ignored.
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from genesis.experiments5c import BASE, block_scenario  # noqa: E402
from genesis.experiments6b import CONDITIONS, MODEL_CONDITION, UNDERLAY_POLICY, UNDERLAY_TWIN, wall_bound  # noqa: E402
from genesis.models import digest  # noqa: E402
from genesis.model.profile import GEMINI_ORIGIN, ModelProfile, config_hash  # noqa: E402

SYNTHETIC_KEY = "synthetic-rehearsal-key-not-a-secret"
EARLIER_SEALED = ("evidence/v0.4.0/protected/sealed-manifest.json", "evidence/v0.5.0/protected/sealed-2-manifest.json",
                  "evidence/v0.5.1/protected/sealed-3-manifest.json", "evidence/v0.5.2/protected/sealed-4-manifest.json")
PAIRS = [(MODEL_CONDITION, "first-improvement/fixed"), (MODEL_CONDITION, "beam/fixed"), ("beam/fixed", "first-improvement/fixed")]


def _json(path) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def load(path: str) -> dict:
    cfg = _json(path)
    cfg["profile_model"] = ModelProfile.model_validate(cfg["profile"])
    if cfg["profile_model"].adapter.provider != "gemini":
        raise SystemExit("this launcher is for Gemini profiles only")
    return cfg


def blocks_of(cfg: dict, only: str | None = None) -> list[dict]:
    manifest = _json(ROOT / cfg["study"]["world_manifest"])
    chosen = cfg["study"]["blocks"]
    blocks = [b for b in manifest["blocks"] if b["role"] == "evaluation" and (chosen == "evaluation" or b["block"] in chosen)]
    if only:
        wanted = only.split(",")
        blocks = [b for b in blocks if b["block"] in wanted]
    if not blocks:
        raise SystemExit("no evaluation blocks selected")
    return blocks


def plan(cfg: dict) -> dict:
    p: ModelProfile = cfg["profile_model"]
    a, s = p.adapter, cfg["study"]
    blocks = blocks_of(cfg)
    config = block_scenario(blocks[0], dict(CONDITIONS)[MODEL_CONDITION])
    bound = wall_bound(config, p.scheduler.min_interval, p.repair_limit, p.scheduler.max_calls_per_tick)
    per_world = {"requests": bound["requests_max"],
                 # the runtime reserves prompt BYTES as input tokens (budget.reservation), so ceilings are checked in bytes
                 "input_tokens_reserved": bound["requests_max"] * a.max_input_bytes,
                 "output_tokens_reserved": bound["requests_max"] * a.max_output_tokens,
                 "dispatch_wall_seconds_min": round(bound["requests_max"] * a.min_dispatch_interval_s)}
    checks = {
        "agents_are_the_researchers": p.agents == ["role:researcher"],
        "run_budget_covers_worst_case": p.run_budget.requests >= per_world["requests"] and p.run_budget.input_tokens >= per_world["input_tokens_reserved"]
                                        and p.run_budget.output_tokens >= per_world["output_tokens_reserved"],
        "agent_budget_covers_worst_case": p.agent_budget.requests >= bound["per_agent_requests_max"]
                                          and p.agent_budget.input_tokens >= bound["per_agent_requests_max"] * a.max_input_bytes
                                          and p.agent_budget.output_tokens >= bound["per_agent_requests_max"] * a.max_output_tokens,
        "max_input_bytes_covers_rehearsed_prompts": a.max_input_bytes >= int(s.get("rehearsed_max_input_bytes") or 0),
        "run_deadline_covers_pacing": p.run_deadline_s is not None and p.run_deadline_s >= per_world["dispatch_wall_seconds_min"],
        "study_ceiling_set": isinstance(s.get("study_request_ceiling"), int),
        "study_ceiling_covers_all_worlds": isinstance(s.get("study_request_ceiling"), int) and s["study_request_ceiling"] >= per_world["requests"] * len(blocks),
        "official_origin": a.base_url.rstrip("/") == GEMINI_ORIGIN, "wire_2": a.wire_schema == "genesis-gemini-wire-2", "free_tier_only": not p.paid,
    }
    auth = cfg.get("authorization") or {}
    missing = [f"decision: {k}" for k, v in (cfg.get("decisions") or {}).items() if v in (None, "", "TBD")]
    missing += [f"operator confirmation: {k}" for k in (p.operator_confirmations.missing() if p.operator_confirmations else ["operator_confirmations"])]
    missing += [] if p.live_authorized else ["profile.live_authorized"]
    missing += [f"authorization: {k}" for k in ("authorized_by", "authorized_on", "profile_hash") if not auth.get(k)]
    if auth.get("profile_hash") and auth["profile_hash"] != digest(p.model_dump()):
        missing.append("authorization: profile_hash does not match this profile")
    missing += [f"check: {k}" for k, ok in checks.items() if not ok]
    return {"model": a.model, "profile_hash": digest(p.model_dump()), "config_hash": config_hash(p), "blocks": [b["block"] for b in blocks],
            "conditions": [n for n, _ in CONDITIONS], "model_condition": MODEL_CONDITION, "underlay_policy": UNDERLAY_POLICY,
            "designated_agents": "role:researcher", "researchers_if_none_die": bound["researchers"], "scheduler": p.scheduler.model_dump(), "repair_limit": p.repair_limit,
            "per_world_worst_case": per_world, "study_worst_case": {k: v * len(blocks) for k, v in per_world.items()},
            "study_request_ceiling": s.get("study_request_ceiling"), "checks": checks, "missing": missing, "ready_to_freeze": not missing,
            "key_env_present": bool(os.environ.get("GEMINI_API_KEY", "").strip())}


def _profile_for(p: ModelProfile):
    if p.agents != ["role:researcher"]:
        raise SystemExit('the study designates model-backed agents by role: profile.agents must be ["role:researcher"]')
    return lambda config: p


def rehearse(cfg: dict, out: Path, only: str | None) -> dict:
    from genesis.experiments6b import run_study
    from genesis.model.fixtures import GeminiFixtureResponder, MockGeminiServer
    from genesis.model.transport import GeminiTransport
    from genesis.sealed import create_manifest
    if (out / "study.json").exists():
        raise SystemExit(f"{out} already holds a study; choose a new --out")
    os.environ["GEMINI_API_KEY"] = SYNTHETIC_KEY             # this process only; a synthetic value
    blocks = blocks_of(cfg, only)
    responder = GeminiFixtureResponder(constrain=True)       # imitates schema-constrained decoding
    started = time.time()
    with MockGeminiServer(responder) as server:
        p: ModelProfile = cfg["profile_model"]
        rehearsal = p.model_copy(update={"mode": "mock-http", "live_authorized": False, "endpoint_label": "loopback mock Gemini (rehearsal)",
                                         "adapter": p.adapter.model_copy(update={"base_url": server.base_url, "min_dispatch_interval_s": 0.0})})
        report = run_study(blocks, str(out), "REHEARSAL (loopback mock Gemini; scripted responses; not model behaviour)", _profile_for(rehearsal),
                           lambda c: GeminiTransport.for_loopback_test(server.base_url), keep_exports=True,
                           request_ceiling=cfg["study"].get("study_request_ceiling"))
    earlier = [_json(ROOT / q) for q in EARLIER_SEALED]
    create_manifest(out / "protected" / "sealed-rehearsal-manifest.json", "workshop-sealed-rehearsal-THROWAWAY", earlier, exclude_panels=True, exclude_selection=True)
    score(out, out / "protected" / "sealed-rehearsal-manifest.json")
    return {"rehearsal_dir": str(out), "mock_requests_received": responder.calls, "wall_seconds": round(time.time() - started, 1), **digest_of(report)}


def digest_of(report: dict) -> dict:
    model = [w for w in report["worlds"] if w["condition"] == MODEL_CONDITION]
    done = [w for w in model if w["status"] == "completed"]
    agg = lambda f: [f(w["model"]) for w in done]  # noqa: E731
    return {"worlds": {s: sum(1 for w in report["worlds"] if w["status"] == s) for s in {w["status"] for w in report["worlds"]}},
            "failures": [{"block": w["block"], "condition": w["condition"], "failure": w.get("failure") or w.get("reason")} for w in report["worlds"] if w["status"] != "completed"],
            "model_worlds": {"completed": len(done), "degraded": sum(1 for w in done if w["model"]["degraded"]),
                             "requests_per_world": agg(lambda m: m["requests"]["total_rows"]),
                             "max_input_bytes_seen": max(agg(lambda m: m["input_bytes"]["max"] or 0), default=None),
                             "median_input_bytes_per_world": agg(lambda m: m["input_bytes"]["median"]),
                             "decisions_by_mode_total": {k: sum(w["model"]["decisions_by_mode"].get(k, 0) for w in done)
                                                         for k in ("model-proposal", "model-intent-execution", "offline-policy", "fallback")},
                             "fallback_reasons": sorted({r for w in done for r in w["model"]["fallback_reasons"]}),
                             "reexecution_all_matched": all(w["model"]["reexecution"].get("all_matched") for w in done),
                             "reducer_model_reconciled": all(w["model"]["reducer_model_reconciled"] for w in done)},
            "parity_all_matched": all(p["matched_initial_physical_state"] for p in report.get("parity", []))}


def freeze(cfg: dict, out: Path) -> dict:
    from genesis import ENGINE_VERSION, EVALUATOR_VERSION, RULE_VERSION
    from genesis.metrics_dictionary import METRICS_VERSION
    from genesis.sealed import SealedEvaluator, create_manifest
    from tools.generate_evidence_m5b import source_fingerprint
    from tools.summarize_m5b import RULE
    path = out / "protocol" / "protocol.json"
    if path.exists():
        raise SystemExit("protocol already frozen; refusing to overwrite")
    pl = plan(cfg)
    if not pl["ready_to_freeze"]:
        raise SystemExit("not ready to freeze; missing: " + "; ".join(pl["missing"]))
    sealed_path = out / "protected" / "sealed-5-manifest.json"
    create_manifest(sealed_path, "workshop-sealed-5", [_json(ROOT / q) for q in EARLIER_SEALED], exclude_panels=True, exclude_selection=True)
    sealed = SealedEvaluator(sealed_path)
    protocol = {
        "milestone": "M6b", "frozen_at": datetime.now(timezone.utc).isoformat(), "source": source_fingerprint(),
        "versions": {"engine": ENGINE_VERSION, "rules": RULE_VERSION, "evaluator": EVALUATOR_VERSION, "sealed": sealed.manifest["version"], "metrics": METRICS_VERSION},
        "world_manifest": cfg["study"]["world_manifest"], "blocks": pl["blocks"], "base_settings": BASE,
        "conditions": {n: c for n, c in CONDITIONS}, "model_condition": MODEL_CONDITION, "underlay_policy": UNDERLAY_POLICY,
        "underlay_twin": UNDERLAY_TWIN, "designated_agents": "every researcher of every cohort (role designation)",
        "profile_hash": pl["profile_hash"], "config_hash": pl["config_hash"], "authorization": cfg["authorization"], "decisions": cfg.get("decisions"),
        "question": "does a model-backed researcher (hybrid with the declared underlay) change the final pick compared with the two offline reference policies?",
        "primary_endpoint": "sealed-5 score of the final freeze's selection_panel_best, paired by block: model/fixed vs first-improvement/fixed",
        "secondary": ["model/fixed vs beam/fixed", "selection-panel score of the final pick", "production energy per alloy and alloy",
                      "decisions by mode, model action kinds, rejections, repairs, fallbacks", "requests and tokens per world"],
        "missing_data": RULE["text"] + " Missing picks are never scored as zero; failed or not-started worlds are reported and excluded from pairs.",
        "degraded_worlds": "a model world with any fallback decision or uncertain request is DEGRADED: reported in full, excluded from the primary pairs, "
                           "and shown in a sensitivity table that includes it",
        "exclusions_and_stopping": "all frozen blocks run in manifest order; no replacement of worlds; no early stopping on results; "
                                   "the study request ceiling may leave later worlds not started (recorded)",
        "not_claimed": ["intelligence or general capability of the model", "pooling with any offline result", "generalisation beyond the 45-combination task family"],
        "sealed_commitment": sealed.commitment, "sealed_disjoint_from": sealed.manifest["disjoint_from"]}
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(protocol, indent=2), encoding="utf-8")
    return {"protocol": str(path), "sealed_commitment": sealed.commitment, "profile_hash": pl["profile_hash"]}


def live(cfg: dict, out: Path, profile_hash: str) -> dict:
    from genesis.experiments6b import run_study
    from genesis.model.runtime import live_guard
    from genesis.model.transport import GeminiTransport
    p: ModelProfile = cfg["profile_model"]
    protocol_path = out / "protocol" / "protocol.json"
    if not protocol_path.exists():
        raise SystemExit("no frozen protocol in --out; run 'freeze' first")
    protocol = _json(protocol_path)
    expected = digest(p.model_dump())
    if profile_hash != expected or protocol["profile_hash"] != expected:
        raise SystemExit("--profile-hash, the frozen protocol and this profile must all match; run 'plan' and review it")
    if p.mode != "live" or p.adapter.base_url.rstrip("/") != GEMINI_ORIGIN:
        raise SystemExit("live mode needs a profile with mode 'live' and the official Gemini origin")
    live_guard(p, GeminiTransport("live"))                    # raises before anything is created
    blocks = [b for b in blocks_of(cfg) if b["block"] in protocol["blocks"]]
    deadline = time.time() + int(cfg["study"]["study_deadline_s"]) if cfg["study"].get("study_deadline_s") else None
    report = run_study(blocks, str(out), "M6b live study", _profile_for(p), None, keep_exports=True,
                       request_ceiling=cfg["study"]["study_request_ceiling"], deadline=deadline)
    return digest_of(report)


def score(out: Path, sealed_path: Path | None = None) -> dict:
    from genesis.sealed import SealedEvaluator
    sealed_path = sealed_path or out / "protected" / "sealed-5-manifest.json"
    evaluator = SealedEvaluator(sealed_path)
    report = _json(out / "study.json")
    results = {"version": evaluator.manifest["version"], "commitment": evaluator.commitment, "worlds": []}
    for w in report["worlds"]:
        if w["status"] != "completed" or "export" not in w:
            results["worlds"].append({"block": w["block"], "condition": w["condition"], "status": w["status"]})
            continue
        export = json.loads(gzip.decompress((out / w["export"]["file"]).read_bytes()))
        results["worlds"].append({"block": w["block"], "condition": w["condition"], "status": "scored", **evaluator.evaluate_closed_run(export)})
    (out / "sealed-results.json").write_text(json.dumps(results, indent=2), encoding="utf-8")
    return summarize(out, report, results)


def summarize(out: Path, report: dict, sealed: dict) -> dict:
    from tools.summarize_m5b import RULE
    from tools.summarize_m5c import md_pairs, pair_table, rows_of
    rows = rows_of(report, sealed)
    degraded = {(w["block"], w["condition"]) for w in report["worlds"] if (w.get("model") or {}).get("degraded")}
    primary_rows = [{**r, "status": "degraded"} if (r["block"], r["condition"]) in degraded else r for r in rows]
    tables = {"primary (degraded model worlds excluded)": primary_rows, "sensitivity (degraded model worlds included)": rows}
    out_json, md = {}, [f"# M6b study summary ({report['label']})", "", f"Paired rule (descriptive): {RULE['text']}", ""]
    for title, rs in tables.items():
        comps = [pair_table(rs, a, b, k) for a, b in PAIRS for k in ("final_sealed", "final_selection_panel", "production_energy_per_alloy")]
        out_json[title] = comps
        md += [f"## {title}", ""] + md_pairs(comps) + [""]
    model = [w for w in report["worlds"] if w["condition"] == MODEL_CONDITION and w["status"] == "completed"]
    md += ["## Model worlds", "", "| block | requests | repairs | parse errors | model-proposal | intent | offline | fallback | accepted / rejected | max input bytes | re-execution | degraded |",
           "|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for w in model:
        m, d = w["model"], w["model"]["decisions_by_mode"]
        md.append(f"| {w['block']} | {m['requests']['total_rows']} | {m['requests']['repairs']} | {m['requests']['parse_errors']} | {d.get('model-proposal', 0)} | "
                  f"{d.get('model-intent-execution', 0)} | {d.get('offline-policy', 0)} | {d.get('fallback', 0)} | {m['model_actions']['accepted']} / {m['model_actions']['rejected']} | "
                  f"{m['input_bytes']['max']} | {'all matched' if m['reexecution'].get('all_matched') else 'MISMATCH'} | {'yes' if m['degraded'] else 'no'} |")
    (out / "summary.json").write_text(json.dumps({"comparisons": out_json, "rows": rows}, indent=2), encoding="utf-8")
    (out / "SUMMARY.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    return {"summary": str(out / "SUMMARY.md")}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("mode", choices=("plan", "rehearse", "freeze", "live", "score"))
    ap.add_argument("--config")
    ap.add_argument("--out")
    ap.add_argument("--blocks")
    ap.add_argument("--profile-hash")
    args = ap.parse_args(argv)
    if args.mode == "score":
        print(json.dumps(score(Path(args.out)), indent=2))
        return 0
    cfg = load(args.config)
    if args.mode == "plan":
        print(json.dumps(plan(cfg), indent=2))
        return 0
    if not args.out:
        raise SystemExit("--out is required")
    out = Path(args.out)
    if args.mode == "rehearse":
        result = rehearse(cfg, out, args.blocks)
    elif args.mode == "freeze":
        result = freeze(cfg, out)
    else:
        result = live(cfg, out, args.profile_hash or "")
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
