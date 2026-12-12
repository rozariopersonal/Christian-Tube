"""Device selection helpers for the Parakeet ASR runner."""


def configure_model_for_device(model, device: str):
    """Keep CPU behavior unchanged; configure the tested Arc-compatible path."""
    normalized = device.strip().lower()
    if normalized == "cpu":
        return model
    if normalized != "xpu":
        raise ValueError(f"Unsupported ASR_DEVICE '{device}'. Use 'cpu' or 'xpu'.")

    import torch

    xpu = getattr(torch, "xpu", None)
    if xpu is None or not xpu.is_available():
        raise RuntimeError("ASR_DEVICE=xpu was requested, but PyTorch XPU is unavailable")

    # The Arc Pro in the worker host has a constrained memory budget. FP16 fits,
    # and NeMo's batched TDT decoder currently fails on this XPU backend. The
    # single-item greedy decoder is supported and preserves word timestamps.
    model.eval().half().to("xpu")
    decoding_cfg = model.cfg.decoding.copy()
    decoding_cfg.strategy = "greedy"
    model.change_decoding_strategy(decoding_cfg, verbose=False)
    xpu.synchronize()
    return model
