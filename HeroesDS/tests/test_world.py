"""Tests of the strategic map's rules in Lua (HeroesDS/world): runs world_test.lua with Lua
5.4 from the lupa package (skipped when it is not installed: pip install lupa).

Run from the repo root:  python -m unittest discover -s HeroesDS/tests
"""
import unittest

from test_combat import lua54, run_lua


@unittest.skipIf(lua54 is None, "lupa (Lua 5.4 for Python) is not installed")
class WorldTest(unittest.TestCase):
    def test_rules(self):
        self.assertGreater(run_lua("world_test.lua"), 20)


if __name__ == "__main__":
    unittest.main()
