"""v0.6.5: prompt 3 states the world rules behind most local-run rejections. Offline only."""
import hashlib

from genesis.model.fixtures import FixtureResponder, in_process_transport
from genesis.model.profile import AdapterConfig, Ceilings, ModelProfile, config_hash
from genesis.model.prompt import instructions
from genesis.model.recorded import reexecute
from genesis.models import Scenario
from genesis.storage import Store

BIG = Ceilings(requests=500, input_tokens=10**8, output_tokens=10**7, controller_time_ms=10**8)


def test_prompts_1_and_2_are_unchanged_and_3_extends_2():
    assert hashlib.sha256(instructions("genesis-prompt-1").encode()).hexdigest().startswith("6f59cc2449914ccb")
    assert hashlib.sha256(instructions("genesis-prompt-2").encode()).hexdigest().startswith("58f7dd50ed444b56")
    p2, p3 = instructions("genesis-prompt-2"), instructions("genesis-prompt-3")
    rules = p3[p3.index("\nWorld rules"):p3.index("same budget).") + len("same budget).")]
    assert p3.replace(rules, "").replace("(genesis-prompt-3)", "(genesis-prompt-2)") == p2
    for fact in ("exactly one tile", "distance 0 or 1", "reach 2 tiles", "listed in your known", "rules.search_budget"):
        assert fact in rules


def test_prompt_3_enters_hash_and_identity_and_reexecutes(tmp_path):
    base = AdapterConfig(model="qwen3:4b", wire_schema="genesis-ollama-typed-2", prompt_version="genesis-prompt-2")
    p3 = base.model_copy(update={"prompt_version": "genesis-prompt-3"})
    mk = lambda a: ModelProfile(mode="fixture", agents=["a01"], adapter=a, run_budget=BIG, agent_budget=BIG, lease_grace_ms=0)  # noqa: E731
    assert config_hash(mk(base)) != config_hash(mk(p3))
    store = Store(tmp_path / "p3.sqlite")
    rid = store.create(Scenario(seed=101, task="workshop-1", ore_per_site=900), model_profile=mk(p3))
    store.model_transports[rid] = in_process_transport(FixtureResponder(constrain=True))
    for _ in range(20):
        store.step(rid)
    rows = store.model_calls(rid)
    assert rows and all(r["identity"]["prompt_version"] == "genesis-prompt-3" for r in rows) and "exactly one tile" in rows[0]["prompt"]
    assert reexecute(store, rid)["all_matched"]
