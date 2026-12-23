import unittest

from versions import INDEX, ROOT, apply_changes, build, price, read, resolve


class VersionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.index = build()

    def test_sources_and_digests(self):
        self.assertEqual(read(INDEX), self.index)

    def test_observed_price_ignores_option_order_and_fallback_is_declared(self):
        direct = price(self.index, "1.5.0.2", 3, [473, 469])
        self.assertEqual((direct["kind"], direct["cost"], direct["fallback"]), ("observed", 85, False))
        older = price(self.index, "1.5.0.2", 712, [])
        self.assertEqual((older["source"], older["cost"], older["fallback"]), ("1.5.0.1", 50, True))
        with self.assertRaises(ValueError):
            price(self.index, "1.5.0.1", 44, [7])
        with self.assertRaises(ValueError):
            price(self.index, "1.5.0.1", 22, [7, 8])

    def test_observed_option_owners(self):
        catalog = read(ROOT / "1.5.0.1" / "catalog.json")
        for key in ["1.3.0", "1.3.0.1", "1.5.0", "1.5.0.1", "1.5.0.2"]:
            for row in read(ROOT / key / "observed-loadouts.json")["loadouts"]:
                unit = row["UnitId"]
                parts = [catalog["options"][str(i)] for i in row["Options"]]
                self.assertTrue(all(p[0] == unit for p in parts))
                self.assertEqual(len({p[1] for p in parts}), len(parts))
                cost = catalog["units"][str(unit)]["base_cost"] + sum(p[3] for p in parts)
                self.assertEqual(cost, row["Cost"])

    def test_balance_adjustments_do_not_leak_into_earlier_versions(self):
        def ammo(version):
            report = resolve(self.index, version, "Ammunitions")
            return report, {v["Id"]: v for v in report["rows"]}

        self.assertEqual(ammo("1.2.2.1")[1][66]["SupplyCost"], 60)
        old, baseline = ammo("1.3.0")
        self.assertFalse(old["fallback"])
        self.assertEqual(baseline[66]["SupplyCost"], 85)
        self.assertEqual(baseline[73]["SmokeDuration"], 60)
        later, changed = ammo("1.5.0.2")
        self.assertTrue(later["fallback"])
        self.assertEqual(later["patches"], ["1.5.0"])
        self.assertEqual(changed[73]["SmokeDuration"], 40)
        self.assertEqual(changed[73]["ResupplyTime"], baseline[73]["ResupplyTime"])
        with self.assertRaises(ValueError):
            ammo("1.0.0")

    def test_fails_closed_when_rebasing_on_an_already_changed_row(self):
        with self.assertRaises(ValueError):
            apply_changes({73: {"SmokeDuration": 40}}, [
                {"table": "Ammunitions", "ids": [73], "field": "SmokeDuration", "before": 60, "after": 40}
            ], "Ammunitions")
