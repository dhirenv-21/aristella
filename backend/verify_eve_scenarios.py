"""Run every Eve attack scenario in the catalogue and report the outcome.

Sweeps all canonical AttackStrategy values (skipping legacy aliases that are
just other names for the same strategy) through the full BB84 engine at full
strength on a clean channel, averaged over many seeds, and reports the same
kind of numbers the Attack Lab predicts: QBER, key rate, authentication,
whether the run is judged secure, and how much Eve actually learns.

Run from the `backend` directory:

    .venv/Scripts/python verify_eve_scenarios.py
"""

from __future__ import annotations

import sys
from statistics import mean

for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8", errors="replace")

from app.quantum.attacks import AttackStrategy, PROFILES  # noqa: E402
from app.quantum.bb84 import SimulationParams, run_simulation  # noqa: E402

TRIALS = 40
PHOTONS = 512

# Canonical strategies only — NONE/FRACTIONAL_INTERCEPT/MITM/PNS are legacy
# aliases for NO_EVE/FRACTIONAL/MAN_IN_THE_MIDDLE/PHOTON_NUMBER_SPLITTING.
SCENARIOS = [
    AttackStrategy.NO_EVE,
    AttackStrategy.INTERCEPT_RESEND,
    AttackStrategy.FRACTIONAL,
    AttackStrategy.BEAM_SPLITTING,
    AttackStrategy.PHOTON_NUMBER_SPLITTING,
    AttackStrategy.NOISE_INJECTION,
    AttackStrategy.MAN_IN_THE_MIDDLE,
    AttackStrategy.DETECTOR_BLINDING,
    AttackStrategy.TIME_SHIFT,
    AttackStrategy.ADAPTIVE_EVE,
    AttackStrategy.BREIDBART,
    AttackStrategy.ANCILLA_ENTANGLE,
]


def sweep(attack: AttackStrategy, strength: float = 1.0, noise: float = 0.0):
    qbers, rates, auths, secures, eve_info, intercepted = [], [], [], [], [], []
    for seed in range(TRIALS):
        r = run_simulation(
            SimulationParams(
                photon_count=PHOTONS,
                attack=attack,
                attack_strength=strength,
                channel_noise=noise,
                seed=seed,
            )
        )
        s = r.summary
        qbers.append(s["true_qber"] or 0.0)
        rates.append(s["secure_key_rate"] or 0.0)
        auths.append(s["authenticated"])
        secures.append(s["secure"])
        # eve_information is the fraction (0-1) of the sifted key Eve is
        # credited with knowing; scale by sifted length for a bit count.
        eve_info.append((s.get("eve_information", 0.0) or 0.0) * (s.get("sifted_length", 0) or 0))
        intercepted.append(s.get("photons_intercepted", 0) or 0)
    return {
        "qber": mean(qbers),
        "rate": mean(rates),
        "auth_rate": sum(1 for a in auths if a) / TRIALS,
        "secure_count": sum(1 for s in secures if s),
        "bits_learned": mean(eve_info),
        "intercepted": mean(intercepted),
    }


print(f"Sweeping {len(SCENARIOS)} scenarios, {TRIALS} seeded runs each, {PHOTONS} photons, full strength, clean channel\n")

header = (
    f"{'scenario':<26}{'QBER':>8}{'expected':>10}{'stealth':>18}"
    f"{'keyrate':>9}{'auth ok':>9}{'secure':>10}{'intercepted':>13}{'bits leaked':>13}"
)
print(header)
print("-" * len(header))

rows = []
for strategy in SCENARIOS:
    profile = PROFILES[strategy]
    result = sweep(strategy)
    rows.append((strategy, profile, result))
    print(
        f"{strategy.value:<26}"
        f"{result['qber'] * 100:>7.2f}%"
        f"{profile.expected_qber * 100:>9.2f}%"
        f"{profile.stealth:>18}"
        f"{result['rate'] * 100:>8.2f}%"
        f"{result['auth_rate'] * 100:>8.0f}%"
        f"{result['secure_count']:>7}/{TRIALS}"
        f"{result['intercepted']:>13.1f}"
        f"{result['bits_learned']:>13.1f}"
    )

print()
print("Notes:")
print("  - 'secure' counts runs where the channel was judged safe (key distilled, not aborted).")
print("  - 'auth ok' is the share of runs where the classical authentication tag still verified —")
print("    MITM is the only strategy that should ever fail it.")
print("  - 'intercepted' is the average number of photons Eve physically touched.")
print("  - 'bits leaked' is eve_information scaled by the sifted key length — her effective")
print("    information gain on the final key, per the same Holevo-style bound the app reports.")
print()

FAILURES = []


def check(label: str, condition: bool) -> None:
    print(("  ok   " if condition else "  FAIL ") + label)
    if not condition:
        FAILURES.append(label)


print("Sanity assertions against each scenario's own documented behaviour:")
by_key = {s.value: r for s, _, r in rows}

check("no_eve is error-free", by_key["no_eve"]["qber"] < 0.005)
check("no_eve authenticates every run", by_key["no_eve"]["auth_rate"] == 1.0)
check("intercept_resend lands near the textbook 25%", 0.20 < by_key["intercept_resend"]["qber"] < 0.30)
check("beam_splitting stays invisible to QBER", by_key["beam_splitting"]["qber"] < 0.01)
check("beam_splitting still intercepts photons", by_key["beam_splitting"]["intercepted"] > 0)
check("beam_splitting still leaks information to Eve", by_key["beam_splitting"]["bits_learned"] > 0)
check("photon_number_splitting stays invisible to QBER", by_key["photon_number_splitting"]["qber"] < 0.01)
check("man_in_the_middle stays invisible to QBER", by_key["man_in_the_middle"]["qber"] < 0.01)
check("man_in_the_middle fails authentication", by_key["man_in_the_middle"]["auth_rate"] < 0.05)
check("noise_injection is the loudest strategy", by_key["noise_injection"]["qber"] > by_key["intercept_resend"]["qber"])
check("adaptive_eve stays under the naive intercept-resend rate", by_key["adaptive_eve"]["qber"] < by_key["intercept_resend"]["qber"])
check("breidbart is quieter than plain intercept-resend", by_key["breidbart"]["qber"] < by_key["intercept_resend"]["qber"])

print()
if FAILURES:
    print(f"{len(FAILURES)} check(s) FAILED: {FAILURES}")
    sys.exit(1)
print("All Eve attack scenarios ran and matched their documented behaviour.")
