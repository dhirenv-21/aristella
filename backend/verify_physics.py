"""Sanity check: do the simulated statistics match BB84 theory?

Run with: .venv/Scripts/python verify_physics.py
"""

from __future__ import annotations

from statistics import mean

from app.quantum.attacks import AttackStrategy
from app.quantum.bb84 import SimulationParams, run_simulation
from app.quantum.crypto import decrypt_message

TRIALS = 40
PHOTONS = 512


def sweep(attack: AttackStrategy, strength: float = 1.0, noise: float = 0.0):
    qbers, rates, auths, secures = [], [], [], []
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
        qbers.append(s["true_qber"])
        rates.append(s["secure_key_rate"])
        auths.append(s["authenticated"])
        secures.append(s["secure"])
    return mean(qbers), mean(rates), all(auths), sum(secures)


print(f"{'scenario':<34}{'QBER':>9}{'expect':>9}{'keyrate':>9}{'auth':>7}{'secure':>8}")
print("-" * 76)

cases = [
    ("no attack, clean channel", AttackStrategy.NONE, 1.0, 0.0, 0.00),
    ("no attack, 2% noise", AttackStrategy.NONE, 1.0, 0.02, 0.02),
    ("intercept-resend 100%", AttackStrategy.INTERCEPT_RESEND, 1.0, 0.0, 0.25),
    ("fractional intercept 40%", AttackStrategy.FRACTIONAL_INTERCEPT, 0.4, 0.0, 0.10),
    ("fractional intercept 20%", AttackStrategy.FRACTIONAL_INTERCEPT, 0.2, 0.0, 0.05),
    ("beam splitting 100%", AttackStrategy.BEAM_SPLITTING, 1.0, 0.0, 0.00),
    # A scrambled photon is a coin flip regardless of basis, so QBER is half
    # the scrambled fraction — twice as loud as intercept-resend per photon.
    ("noise injection 100%", AttackStrategy.NOISE_INJECTION, 1.0, 0.0, 0.50),
    ("noise injection 40%", AttackStrategy.NOISE_INJECTION, 0.4, 0.0, 0.20),
    ("man-in-the-middle", AttackStrategy.MITM, 1.0, 0.0, 0.00),
]

for label, attack, strength, noise, expected in cases:
    q, rate, auth, secure = sweep(attack, strength, noise)
    print(
        f"{label:<34}{q * 100:>8.2f}%{expected * 100:>8.2f}%"
        f"{rate * 100:>8.2f}%{str(auth):>7}{secure:>5}/{TRIALS}"
    )

print("\nEnd-to-end message round trip:")
r = run_simulation(
    SimulationParams(
        photon_count=1024,
        attack=AttackStrategy.NONE,
        channel_noise=0.01,
        message="Rendezvous at grid 44-21 at 0300. Confirm on receipt.",
        seed=7,
    )
)
assert r.encrypted and not r.encrypted.get("blocked"), "clean channel should encrypt"
out = decrypt_message(
    r.encrypted["ciphertext"],
    r.encrypted["nonce"],
    r.encrypted["tag"],
    r.final_key,
    r.session_id,
)
print(f"  key bits: {len(r.final_key)}  secure={r.summary['secure']}")
print(f"  recovered: {out!r}")
assert out == "Rendezvous at grid 44-21 at 0300. Confirm on receipt."

print("\nCompromised channel blocks the message:")
for atk in (AttackStrategy.INTERCEPT_RESEND, AttackStrategy.MITM):
    r = run_simulation(
        SimulationParams(
            photon_count=512, attack=atk, message="top secret", seed=3
        )
    )
    print(
        f"  {atk.value:<20} secure={r.summary['secure']!s:<6} "
        f"auth={r.summary['authenticated']!s:<6} "
        f"threat={r.summary['threat_level']:<9} key_bits={len(r.final_key)} "
        f"blocked={bool(r.encrypted and r.encrypted.get('blocked'))}"
    )
    assert not r.summary["secure"], f"{atk.value} must be detected"
    assert len(r.final_key) == 0

print("\nAll physics assertions passed.")
