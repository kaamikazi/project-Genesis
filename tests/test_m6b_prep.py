"""M6b study preparation: the study harness and launcher work offline, and the shipped template refuses to run live."""
import json
from pathlib import Path

import pytest

from genesis.experiments5c import block_scenario
from genesis.experiments6b import CONDITIONS, MODEL_CONDITION, UNDERLAY_TWIN, researcher_ids, run_study, run_world, wall_bound
from genesis.model.fixtures import GeminiFixtureResponder, gemini_in_process_transport
from genesis.model.profile import ModelProfile
from genesis.storage import Store
from genesis.world import new_world
from tools import m6b_study

ROOT = Path(__file__).resolve().parent.parent
TEMPLATE = ROOT / "config/m6b-study.disabled.json"


def block():
    manifest = json.loads((ROOT / "evidence/v0.5.2/manifest/world-manifest.json").read_text(encoding="utf-8"))
    return next(b for b in manifest["blocks"] if b["role"] == "evaluation")


def short(config):
    # same design, shortened: three cohorts of 10 ticks
    return config.model_copy(update={"cohort_ticks": 10, "max_ticks": 30})


def fixture_profile(config):
    cfg = json.loads(TEMPLATE.read_text(encoding="utf-8"))["profile"]
    cfg.update(mode="fixture", operator_confirmations=None, run_deadline_s=None, lease_grace_ms=0)
    cfg["adapter"]["base_url"] = "http://127.0.0.1:9"
    return ModelProfile.model_validate(cfg)


def test_model_condition_shares_its_twins_world_configuration():
    conds = dict(CONDITIONS)
    assert conds[MODEL_CONDITION] == conds[UNDERLAY_TWIN]
    assert block_scenario(block(), conds[MODEL_CONDITION]) == block_scenario(block(), conds[UNDERLAY_TWIN])


def test_researcher_ids_follow_the_world_rules(tmp_path):
    config = short(block_scenario(block(), dict(CONDITIONS)[MODEL_CONDITION]))
    initial = sorted(a["id"] for a in new_world(config)["agents"].values() if a["role"] == "researcher")
    assert initial == researcher_ids(config)[:2] == ["a00", "a04"]
    store = Store(tmp_path / "w.sqlite")
    rid = store.create(config)
    for _ in range(config.max_ticks):
        store.step(rid)
    every = sorted(a["id"] for a in store.load(rid)["agents"].values() if a["role"] == "researcher")
    assert every == researcher_ids(config) == ["a00", "a04", "a08", "a12", "a16", "a20"]


def test_worst_case_bound_and_template_budgets_agree():
    config = block_scenario(block(), dict(CONDITIONS)[MODEL_CONDITION])
    bound = wall_bound(config, 5, 1, 1)
    assert bound["requests_max"] == 144 and bound["per_agent_requests_max"] == 24
    plan = m6b_study.plan(m6b_study.load(str(TEMPLATE)))
    for k in ("agents_are_the_researchers", "run_budget_covers_worst_case", "agent_budget_covers_worst_case", "run_deadline_covers_pacing", "wire_2", "free_tier_only"):
        assert plan["checks"][k], k


def test_shipped_template_is_not_ready_and_cannot_freeze_or_run(tmp_path):
    cfg = m6b_study.load(str(TEMPLATE))
    plan = m6b_study.plan(cfg)
    assert not plan["ready_to_freeze"]
    assert "profile.live_authorized" in plan["missing"] and any(m.startswith("decision:") for m in plan["missing"])
    with pytest.raises(SystemExit, match="not ready to freeze"):
        m6b_study.freeze(cfg, tmp_path)
    assert not (tmp_path / "protected").exists() and not (tmp_path / "protocol").exists()
    with pytest.raises(SystemExit, match="no frozen protocol"):
        m6b_study.live(cfg, tmp_path, plan["profile_hash"])


def test_short_model_world_runs_labels_and_reexecutes(tmp_path):
    config = short(block_scenario(block(), dict(CONDITIONS)[MODEL_CONDITION]))
    item = run_world(Store(tmp_path / "s.sqlite"), tmp_path, block(), MODEL_CONDITION, config, False, fixture_profile(config),
                     gemini_in_process_transport(GeminiFixtureResponder(constrain=True)))
    assert item["status"] == "completed", item.get("failure")
    m = item["model"]
    assert m["designated"] == researcher_ids(config)       # nobody died in this short world
    assert m["requests"]["total_rows"] > 0 and m["reexecution"]["all_matched"] and m["reducer_model_reconciled"]
    assert m["input_bytes"]["max"] <= 32000 and not m["degraded"]


def test_study_ceiling_skips_a_model_world_instead_of_cutting_it_short(tmp_path):
    b = block()
    out = tmp_path / "study"
    report = run_study([b], str(out), "test", lambda c: fixture_profile(c), conditions=(CONDITIONS[2],), request_ceiling=10, keep_exports=False)
    (w,) = report["worlds"]
    assert w["status"] == "not-started" and "ceiling" in w["reason"]


def test_role_designation_follows_successors_whatever_their_ids():
    from genesis.model.profile import designated
    config = short(block_scenario(block(), dict(CONDITIONS)[MODEL_CONDITION]))
    state = new_world(config)
    profile = fixture_profile(config)
    assert designated(profile, state) == ["a00", "a04"]
    state["agents"]["a08"] = {**state["agents"]["a01"], "id": "a08", "role": "producer"}       # ids shift after a death
    state["agents"]["a09"] = {**state["agents"]["a00"], "id": "a09", "role": "researcher"}
    assert designated(profile, state) == ["a00", "a04", "a09"]
    with pytest.raises(ValueError, match="unknown role designation"):
        ModelProfile.model_validate({**profile.model_dump(), "agents": ["role:mayor"]})
