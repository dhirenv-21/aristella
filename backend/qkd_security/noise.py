"""Channel / detector noise for BB84 photon streams."""

from __future__ import annotations

import random
from dataclasses import replace
from typing import List, Tuple, Union

from .models import NoiseConfig, Photon, SimEvent


def _as_config(noise: Union[float, NoiseConfig, None]) -> NoiseConfig:
    """Accept legacy float bit-flip probability or full NoiseConfig. O(1)."""
    if noise is None:
        return NoiseConfig()
    if isinstance(noise, (int, float)):
        return NoiseConfig(bit_flip=float(noise))
    return noise


def apply_noise(
    photons: List[Photon],
    error_probability: Union[float, NoiseConfig] = 0.0,
    rng: random.Random | None = None,
    config: NoiseConfig | None = None,
) -> Tuple[List[Photon], List[SimEvent]]:
    """Apply channel/detector noise models. O(n).

    Supports legacy `error_probability: float` (bit-flip only) or `NoiseConfig`.
    Effects (simplified):
      - photon_loss / attenuation / detector_inefficiency → mark lost
      - bit_flip → flip bit
      - depolarizing → randomize bit+basis
      - basis_drift → flip basis label Z↔X
      - dark_count → if lost, maybe fake a random detection again
    """
    cfg = config if config is not None else _as_config(error_probability)
    for name, val in (
        ("bit_flip", cfg.bit_flip),
        ("photon_loss", cfg.photon_loss),
        ("depolarizing", cfg.depolarizing),
        ("dark_count", cfg.dark_count),
        ("basis_drift", cfg.basis_drift),
        ("attenuation", cfg.attenuation),
        ("detector_inefficiency", cfg.detector_inefficiency),
    ):
        if not 0.0 <= val <= 1.0:
            raise ValueError(f"{name} must be in [0, 1]")

    rng = rng or random.Random()
    loss_p = cfg.effective_loss
    out: List[Photon] = []
    lost_n = noisy_n = 0

    for p in photons:
        bit, basis = p.bit, p.basis
        kinds: List[str] = list(p.noise_kinds)
        lost = p.lost
        noise_applied = p.noise_applied
        detected = p.detected

        if not lost and rng.random() < loss_p:
            lost = True
            detected = False
            noise_applied = True
            kinds.append("loss")
            lost_n += 1

        if not lost and cfg.depolarizing > 0 and rng.random() < cfg.depolarizing:
            bit = rng.randint(0, 1)
            basis = rng.choice(("Z", "X"))
            noise_applied = True
            kinds.append("depolarizing")

        if not lost and cfg.bit_flip > 0 and rng.random() < cfg.bit_flip:
            bit = 1 - bit
            noise_applied = True
            kinds.append("bit_flip")

        if not lost and cfg.basis_drift > 0 and rng.random() < cfg.basis_drift:
            basis = "X" if basis == "Z" else "Z"
            noise_applied = True
            kinds.append("basis_drift")

        # Dark counts: fake click when photon was lost
        if lost and cfg.dark_count > 0 and rng.random() < cfg.dark_count:
            lost = False
            detected = True
            bit = rng.randint(0, 1)
            basis = rng.choice(("Z", "X"))
            noise_applied = True
            kinds.append("dark_count")
            lost_n = max(0, lost_n - 1)

        if noise_applied:
            noisy_n += 1

        out.append(
            replace(
                p,
                bit=bit,
                basis=basis,
                lost=lost,
                detected=detected,
                noise_applied=noise_applied,
                noise_kinds=kinds,
            )
        )

    events = [
        SimEvent(
            "noise",
            "noise_introduced",
            f"Noise applied: lost~={lost_n}, touched~={noisy_n}/{len(photons)}.",
            details={
                "lost": lost_n,
                "noisy": noisy_n,
                "bit_flip": cfg.bit_flip,
                "effective_loss": loss_p,
                "depolarizing": cfg.depolarizing,
                "dark_count": cfg.dark_count,
                "basis_drift": cfg.basis_drift,
            },
        )
    ]
    return out, events
