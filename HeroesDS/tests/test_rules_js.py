"""html/rules.js against combat/*.lua: the same blows, shot divisors, luck and army morale, to
the digit, over random creatures. Needs node and lupa (Lua 5.4), skipped without them.

  python -m unittest discover -s HeroesDS/tests
"""
import json
import os
import random
import shutil
import subprocess
import unittest

try:
    import lupa.lua54 as lua54
except ImportError:
    lua54 = None

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
ALIGNMENTS = ["life", "order", "death", "chaos", "nature", "might"]
ABILITIES = ["charging", "giantslayer", "insubstantial", "skeletal", "fire_attack", "breath_attack", "fire_resistance", "cold_attack", "cold_resistance",
             "life_protection", "death_protection", "chaos_protection", "order_protection", "nature_protection", "undead", "long_range", "short_range", "siege_machine"]

JS = """
const fs = require("fs"), vm = require("vm");
const rules = vm.runInThisContext(fs.readFileSync(process.argv[1], "utf8") + ";H4");
const cases = JSON.parse(fs.readFileSync(0, "utf8"));
const c = (x) => ({ ...x, shy: x.shooter && !x.normal_melee, abilities: new Set(x.abilities) });
console.log(JSON.stringify(cases.map((k) => {
  const a = c(k.a), b = c(k.b);
  return [rules.blow(a, b, k.base, { ranged: k.ranged, cells: k.cells, guard: k.defending ? 2 : 1 }), rules.divisor(a, k.hexes * 4, false),
    rules.lucky(k.luck, k.base, k.roll), rules.armyMorale(a, k.army.map(c))];
})));
"""

LUA = """
package.path = ROOT .. "/?.lua;" .. package.path
local damage, stats, battle = require("combat.damage"), require("combat.stats"), require("combat.battle")
local hex = require("combat.hex")
local function stack(a, d, speed, level, alignment, abilities, shooter, normal)
  local set = {}
  for k in abilities:gmatch("[^,]+") do set[k] = true end
  return { attack = a, defense = d, level = level, alignment = alignment, abilities = set, effects = {},
           shooter = shooter, normal_melee = normal, count = 1 }
end
return stack,
  function(a, b, base, ranged, cells, defending)
    b.defending = defending
    return damage.blow(a, b, base, { ranged = ranged, moved = cells })
  end,
  function(a, hexes)
    local f = hex.new_field(24, 18)
    a.x, a.y, a.id = 0, 3, 1
    return damage.range_divisor(f, a, { x = hexes, y = 3, id = 2, abilities = {}, effects = {} })
  end,
  function(luck, dmg, roll) return (damage.lucky({ next = function() return roll end }, luck, dmg)) end,
  function(own, army) return battle.army_morale(own, army) end
"""


@unittest.skipIf(lua54 is None or not shutil.which("node"), "lupa or node is not installed")
class RulesJs(unittest.TestCase):
    def test_same_as_lua(self):
        rnd = random.Random(4)

        def creature():
            return {"attack": rnd.randint(5, 45), "defense": rnd.randint(5, 45), "level": rnd.randint(1, 4), "alignment": rnd.choice(ALIGNMENTS),
                    "abilities": rnd.sample(ABILITIES, rnd.randint(0, 5)), "shooter": rnd.random() < 0.4, "normal_melee": rnd.random() < 0.3}
        cases = [{"a": creature(), "b": creature(), "base": rnd.randint(1, 5000), "ranged": rnd.random() < 0.4, "cells": rnd.randint(0, 30),
                  "defending": rnd.random() < 0.3, "hexes": rnd.randint(1, 14), "luck": rnd.randint(-10, 10), "roll": rnd.randint(0, 9),
                  "army": [creature() for _ in range(rnd.randint(1, 4))]} for _ in range(3000)]
        out = subprocess.run(["node", "-e", JS, os.path.join(ROOT, "html", "rules.js")], input=json.dumps(cases), capture_output=True, text=True, check=True).stdout
        lua = lua54.LuaRuntime()
        lua.globals().ROOT = ROOT.replace("\\", "/")
        stack, blow, divisor, lucky, morale = lua.execute(LUA)

        def st(c):
            return stack(c["attack"], c["defense"], 0, c["level"], c["alignment"], ",".join(c["abilities"]), c["shooter"], c["normal_melee"])
        for k, js in zip(cases, json.loads(out)):
            a, b = st(k["a"]), st(k["b"])
            army = lua.table_from([st(c) for c in k["army"]])
            want = [blow(a, b, k["base"], k["ranged"], k["cells"], k["defending"]), divisor(a, k["hexes"]),
                    lucky(k["luck"], k["base"], k["roll"]), morale(k["a"]["alignment"], army)]
            self.assertEqual(js, want, k)


if __name__ == "__main__":
    unittest.main()
