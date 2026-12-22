import unittest
from unittest.mock import MagicMock, patch

import adopt_prod_v2_moments as adoption


class AdoptionTests(unittest.TestCase):
    def test_reuse_requires_identical_text_and_complete_vectors(self):
        record = {"id": "v:0", "data": "text", "vector": [0.1] * 1024,
                  "sparseVector": {"indices": [1], "values": [0.5]}}
        metadata = {"videoId": "v"}
        self.assertIsNone(adoption.reusable(record, "changed", metadata))
        self.assertIsNone(adoption.reusable({**record, "vector": []}, "text", metadata))
        self.assertIsNone(adoption.reusable({**record, "sparseVector": {}}, "text", metadata))
        self.assertEqual(adoption.reusable(record, "text", metadata)["metadata"], metadata)

    @patch.object(adoption, "request", return_value="Success")
    def test_writes_only_to_requested_namespace_in_bounded_batches(self, request):
        state = MagicMock()
        adoption.write(adoption.TARGET, list(range(101)), ["new"], state)
        self.assertEqual([c.args[0] for c in state.reserve.call_args_list], [100, 1, 1])
        self.assertEqual([call.args[0] for call in request.call_args_list],
                         ["/upsert/" + adoption.TARGET, "/upsert/" + adoption.TARGET,
                          "/upsert-data/" + adoption.TARGET])
        self.assertEqual([len(call.args[1]) for call in request.call_args_list], [100, 1, 1])

    @patch.object(adoption, "request", return_value="Failure")
    def test_write_failure_is_reported(self, _request):
        with self.assertRaises(RuntimeError):
            adoption.write(adoption.TARGET, ["record"], [], MagicMock())


if __name__ == "__main__":
    unittest.main()
