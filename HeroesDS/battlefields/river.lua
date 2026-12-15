-- HeroesDS battlefield (H18): tools/h4hexview.py --export from walka-mapaTestowa.h4c
-- Rows of hexes (odd rows half a hex right): . open , road = bridge T forest
-- r rough ~ water # blocked; levels: height 0..9. Loaded by combat/hex.lua load_field.
return {
  name = "walka-mapaTestowa.h4c", w = 17, h = 17,
  -- over the scenario's `battle` for this field (world.lua W.fight): attacker = "left" |
  -- "right", deploy = { attacker = { { x, y }, ... }, defender = { ... } }, cells_per_hex,
  -- turn_to_attacker, bonus = { defender = { 23, 20 }, ... }, zones = { attacker = { x0, x1 },
  -- defender = { x0, x1 } } (columns; default: three from each edge)
  rules = { attacker = "left" },
  kinds = {
    "#.....~~.........",
    "#.....~..........",
    "#.....~~.........",
    "......~~.T.......",
    "#......~.TT......",
    "#.....==.........",
    "#......~.........",
    "#.....~....r.....",
    "#......~.........",
    "#......~..#......",
    "#......~.........",
    "......~..........",
    "#.....~..........",
    "#.....~..........",
    "#.....~~.........",
    "#....~~..........",
    "#....~~~.........",
  },
  levels = {
    "00000000000000000",
    "00000000000000000",
    "00000000000000000",
    "11100000000000000",
    "02211000000000000",
    "03210000000000000",
    "03321000000000000",
    "04321000000000000",
    "04332100000000000",
    "04321000000000000",
    "04322100000000000",
    "33321000000000000",
    "03321000000000000",
    "02210000000000000",
    "02110000000000000",
    "01100000000000000",
    "00000000000000000",
  },
}
