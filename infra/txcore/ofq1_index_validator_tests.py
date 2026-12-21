#!/usr/bin/env python3
"""Adversarial unit tests for the Python OFQ-1 index catalog validator."""
from __future__ import annotations

import copy
import sys
import types
import unittest

# The catalog validator itself is DB-driver agnostic. Keep this unit suite
# runnable without installing a PostgreSQL driver or opening a database.
sys.modules.setdefault("psycopg", types.SimpleNamespace(Error=Exception))
import ofq1_corrective_wave as wave


VALID_ROW = (
    True,   # indisunique
    True,   # indisvalid
    True,   # indisready
    True,   # indislive
    "enabled AND retired_at IS NULL",
    "enabled",
    "btree",
    1,      # indnkeyatts
    1,      # indnatts
    1,      # indkey[0]
    "enabled",
    "bool_ops",
)


class FakeResult:
    def __init__(self, rows):
        self._rows = rows

    def fetchall(self):
        return self._rows


class FakeConnection:
    def __init__(self, rows):
        self.rows = rows
        self.query = None

    def execute(self, query, params):
        self.query = (query, params)
        return FakeResult(self.rows)


class IndexValidatorTests(unittest.TestCase):
    def test_accepts_exact_expected_index_shape(self):
        conn = FakeConnection([VALID_ROW])
        self.assertEqual(wave._index_state(conn), VALID_ROW)
        self.assertEqual(conn.query[1], (wave.INDEX_NAME,))

    def test_absent_index_is_reported_as_absent(self):
        self.assertIsNone(wave._index_state(FakeConnection([])))

    def test_duplicate_catalog_rows_fail_closed(self):
        with self.assertRaisesRegex(wave.WaveError, "duplicate expected index"):
            wave._index_state(FakeConnection([VALID_ROW, VALID_ROW]))

    def test_every_security_relevant_catalog_field_is_enforced(self):
        mutations = {
            "non_unique": (0, False),
            "invalid": (1, False),
            "not_ready": (2, False),
            "not_live": (3, False),
            "wrong_predicate": (4, "enabled"),
            "wrong_index_key": (5, "enabled DESC"),
            "wrong_access_method": (6, "hash"),
            "multiple_key_columns": (7, 2),
            "include_column": (8, 2),
            "invalid_attribute_number": (9, 0),
            "wrong_attribute": (10, "key_id"),
            "wrong_operator_class": (11, "text_ops"),
        }
        for name, (position, value) in mutations.items():
            row = list(VALID_ROW)
            row[position] = value
            with self.subTest(field=name), self.assertRaises(wave.WaveError):
                wave._index_state(FakeConnection([tuple(row)]))


if __name__ == "__main__":
    unittest.main(verbosity=2)
