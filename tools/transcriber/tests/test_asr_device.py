import unittest
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from src.asr_device import configure_model_for_device


class FakeModel:
    def __init__(self):
        self.calls = []
        self.cfg = SimpleNamespace(decoding=FakeDecoding("greedy_batch"))

    def eval(self):
        self.calls.append("eval")
        return self

    def half(self):
        self.calls.append("half")
        return self

    def to(self, device):
        self.calls.append(("to", device))
        return self

    def change_decoding_strategy(self, config, verbose=True):
        self.calls.append(("strategy", config.strategy, verbose))


class FakeDecoding:
    def __init__(self, strategy):
        self.strategy = strategy

    def copy(self):
        return FakeDecoding(self.strategy)


class AsrDeviceTests(unittest.TestCase):
    def test_cpu_keeps_model_unchanged(self):
        model = FakeModel()
        self.assertIs(configure_model_for_device(model, "cpu"), model)
        self.assertEqual(model.calls, [])

    def test_rejects_unknown_device(self):
        with self.assertRaisesRegex(ValueError, "cpu.*xpu"):
            configure_model_for_device(FakeModel(), "cuda")

    def test_xpu_uses_half_precision_single_item_greedy(self):
        model = FakeModel()
        fake_torch = SimpleNamespace(
            xpu=SimpleNamespace(is_available=lambda: True, synchronize=lambda: None)
        )
        with patch.dict("sys.modules", {"torch": fake_torch}):
            self.assertIs(configure_model_for_device(model, "XPU"), model)

        self.assertEqual(model.calls, [
            "eval",
            "half",
            ("to", "xpu"),
            ("strategy", "greedy", False),
        ])
        self.assertEqual(model.cfg.decoding.strategy, "greedy_batch")

    def test_xpu_fails_closed_when_backend_is_unavailable(self):
        fake_torch = SimpleNamespace(
            xpu=SimpleNamespace(is_available=lambda: False, synchronize=lambda: None)
        )
        with patch.dict("sys.modules", {"torch": fake_torch}):
            with self.assertRaisesRegex(RuntimeError, "XPU is unavailable"):
                configure_model_for_device(FakeModel(), "xpu")


if __name__ == "__main__":
    unittest.main()
