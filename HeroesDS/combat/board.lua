-- HeroesDS combat: the board a battle is fought on (H18). Two kinds with one set of
-- functions, so battle.lua, ai.lua and abilities.lua need not know which:
--   board.square -- the H4 field (grid.lua: 102 x 102 diamonds, footprints of 1 or 2 cells,
--                   the exe's deployment); moves in cells; behaves exactly as before H18
--   board.hex    -- hexes (hex.lua): one stack a hex, sides deployed left and right, moves in
--                   quarters of a hex (a hex = H.CELLS H4 cells), terrain, heights and facing
--                   count in the damage; H.configure takes a scenario's tuning
-- board.of(field) picks the kind from the field.

local num = require("combat.num")
local grid = require("combat.grid")
local hex = require("combat.hex")
local f32 = num.f32

local board = {}

---------------------------------------------------------------------------------------------
-- The H4 square field

local S = { hex = false, N = grid.N, key = grid.key, xy = grid.xy, tick = grid.tick }
board.square = S

function S.new_field() return grid.new_field() end

-- May a stack of size s stand at (x, y)?
function S.free(b, x, y, s, except_id)
  return b.field:fits(x, y, s) and not grid.overlaps(b.units, x, y, s, except_id)
end

-- Move budgets and costs are cells already
function S.budget(cells) return cells end
function S.cells(cost) return cost end

function S.reachable(field, units, m) return grid.reachable(field, units, m) end
function S.flight(m, x, y) return grid.flight(m, x, y) end

-- Facing after a step from (px, py) to (x, y), and toward another stack
function S.step_facing(px, py, x, y) return grid.facing(x - px, y - py) end
function S.face(u, t) return grid.facing(grid.delta2(u, t)) end

-- Does a stack of size s at (x, y) reach t with `reach` extra cells (Long Weapon)?
function S.in_reach(x, y, s, t, reach)
  return x <= t.x + t.size + reach and t.x <= x + s + reach
     and y <= t.y + t.size + reach and t.y <= y + s + reach
end

S.adjacent = grid.adjacent
S.dist4 = grid.dist4

-- Keys of the places around t that u might strike it from (the box where in_reach can hold)
function S.around(u, t, r)
  local out, N = {}, grid.N
  for x = math.max(0, t.x - u.size - r), math.min(N - 1, t.x + t.size + r) do
    for y = math.max(0, t.y - u.size - r), math.min(N - 1, t.y + t.size + r) do
      out[#out + 1] = x * N + y
    end
  end
  return out
end

-- The exe's deployment cells (battle.DEPLOYMENT), searched outward for room
function S.deploy(b, u, side, slot, formation, deployment)
  local cell = deployment[formation][side][math.min(slot, 6) + 1]
  local tx, ty = cell[1] - (u.size - 1) // 2, cell[2] - (u.size - 1) // 2
  for r = 0, 23 do
    for dx = -r, r do
      for dy = -r, r do
        if math.max(math.abs(dx), math.abs(dy)) == r then
          local x, y = tx + dx, ty + dy
          if S.free(b, x, y, u.size, nil) then return x, y end
        end
      end
    end
  end
end
S.start_facing = { [0] = "ne", [1] = "sw" }

-- No terrain or facing in the H4 rules
function S.modifier() return nil end

---------------------------------------------------------------------------------------------
-- Hexes

local H = { hex = true, N = hex.N, key = hex.key, xy = hex.xy, tick = grid.tick }
board.hex = H

function H.new_field(w, h) return hex.new_field(w or 24, h or 18) end

function H.free(b, x, y, _, except_id)
  return b.field:is_open(x, y) and not hex.at(b.units, x, y, except_id)
end

-- The scenario's tuning (H18; scenario `battle`, world.lua): H4 cells a hex (4: moves of
-- 18..27 cells are 4.5..7 hexes), who turns to face an attacker ("retaliated": only a stack
-- that struck back; "always"), the bonuses ({ num, den } by name, see BONUS below; also
-- `defender`: on all the damage the defending side deals, none unless a scenario or a
-- battlefield gives it)
H.CELLS, H.TURN = 4, "retaliated"
local DEFAULT_BONUS = {
  higher_shot = { 5, 4 }, lower_shot = { 4, 5 }, downhill = { 11, 10 },
  forest_shot = { 3, 4 }, forest_melee = { 9, 10 },
  flank = { 5, 4 }, rear = { 3, 2 },
}
H.BONUS = {}
function H.configure(rules)
  rules = rules or {}
  H.CELLS = rules.cells_per_hex or 4
  H.TURN = rules.turn_to_attacker or "retaliated"
  H.BONUS = {}
  for k, v in pairs(DEFAULT_BONUS) do H.BONUS[k] = v end
  for k, v in pairs(rules.bonus or {}) do H.BONUS[k] = v end
end
H.configure()

-- H4 cells to quarters of a hex (H.CELLS cells a hex), rounded to the nearest; cells come in
-- 1/32 (grid.lua)
function H.budget(cells)
  local q32 = math.tointeger(cells * 32) or error("move not in 1/32 of a cell: " .. cells)
  return (q32 * 4 + 16 * H.CELLS) // (32 * H.CELLS)
end
-- Quarters of a hex back to H4 cells (what Charge and the move bonus count)
function H.cells(cost) return f32(cost * H.CELLS / 4) end

function H.reachable(field, units, m) return hex.reachable(field, units, m) end

function H.flight(m, x, y)
  local line = hex.line(m.x, m.y, x, y)
  table.remove(line, 1)
  return line
end

function H.step_facing(px, py, x, y) return hex.facing(hex.dir(px, py, x, y)) end
function H.face(u, t) return hex.facing(hex.dir(u.x, u.y, t.x, t.y)) end

function H.in_reach(x, y, _, t, reach)
  return hex.distance(x, y, t.x, t.y) <= 1 + reach
end

function H.adjacent(a, b) return hex.distance(a.x, a.y, b.x, b.y) == 1 end

-- The H4 measure: (2 x distance in cells)^2, a hex being H.CELLS cells
function H.dist4(a, b)
  local d = 2 * H.CELLS * hex.distance(a.x, a.y, b.x, b.y)
  return d * d
end

function H.around(_, t, r)
  local out = {}
  for _, p in ipairs(hex.area(t.x, t.y, 1 + r)) do
    if p[1] >= 0 and p[2] >= 0 and p[1] < hex.N and p[2] < hex.N then
      out[#out + 1] = hex.key(p[1], p[2])
    end
  end
  return out
end

-- The free hex nearest (x, y) (ring by ring), or nil
local function nearest_free(b, x, y, taken)
  local f = b.field
  for r = 0, math.max(f.w, f.h) do
    for _, p in ipairs(hex.area(x, y, r, f)) do
      if hex.distance(x, y, p[1], p[2]) == r and H.free(b, p[1], p[2])
          and not taken[hex.key(p[1], p[2])] then
        return p[1], p[2]
      end
    end
  end
end

-- A side's deployment (H18), all its stacks at once. Its zone: columns { x0, x1 } (default:
-- three columns from its edge, 1..3 on the left, w - 4 .. w - 2 on the right). The strongest
-- stack picks first: one that fights hand to hand the front column, near the middle;
-- a shooter the back, as high as it can (hills); woods only when nothing better is left.
-- `cells` = { { x, y }, ... } puts the stacks there instead, in their order.
H.ZONE_COLUMNS = 3
function H.deploy_side(b, list, side, zone, cells)
  local f = b.field
  local taken = {}
  local order = {}
  for i = 1, #list do order[i] = i end
  if not cells then
    local stats = require("combat.stats")
    local function power(u) return stats.total_health(u) * (u.attack + u.defense) end
    table.sort(order, function(i, j)
      local pi, pj = power(list[i]), power(list[j])
      if pi ~= pj then return pi > pj end
      return i < j
    end)
  end
  local x0, x1
  if zone then x0, x1 = zone[1], zone[2]
  elseif side == 0 then x0, x1 = 1, H.ZONE_COLUMNS
  else x0, x1 = f.w - 1 - H.ZONE_COLUMNS, f.w - 2 end
  local front = side == 0 and x1 or x0
  local mid = f.h // 2
  for _, i in ipairs(order) do
    local u = list[i]
    local x, y
    if cells and cells[i] then
      x, y = nearest_free(b, cells[i][1], cells[i][2], taken)
    else
      local best, bs
      for hx = x0, x1 do
        for hy = 0, f.h - 1 do
          local k = hex.key(hx, hy)
          if f:is_open(hx, hy) and not taken[k] and not hex.at(b.units, hx, hy) then
            local depth = math.abs(hx - front)   -- 0 in the front column
            local score
            if u.shooter then score = depth * 4 + f:level(hx, hy) * 6
            else score = -depth * 10 + f:level(hx, hy) end
            score = score - math.abs(hy - mid) * 2
            if f:kind(hx, hy) == "forest" or f:kind(hx, hy) == "rough" then score = score - 20 end
            if bs == nil or score > bs then best, bs = k, score end
          end
        end
      end
      if best then x, y = hex.xy(best)
      else x, y = nearest_free(b, side == 0 and x0 or x1, mid, taken) end
    end
    assert(x, "no room to deploy " .. tostring(u.name))
    u.x, u.y = x, y
    taken[hex.key(x, y)] = true
  end
end
H.start_facing = { [0] = "e", [1] = "w" }

local DIR = {}
for i, name in ipairs(hex.DIRS) do DIR[name] = i end

-- Terrain and facing on a blow of a on t (H18; H.BONUS): a list of { what, num, den } that
-- multiply the damage, or nil
function H.modifier(b, a, t, ranged)
  local f, B = b.field, H.BONUS
  local out = {}
  local la, lt = f:level(a.x, a.y), f:level(t.x, t.y)
  if ranged then
    if la > lt then out[#out + 1] = "higher_shot" elseif la < lt then out[#out + 1] = "lower_shot" end
    if f:kind(t.x, t.y) == "forest" then out[#out + 1] = "forest_shot" end
  else
    if la > lt then out[#out + 1] = "downhill" end
    if f:kind(t.x, t.y) == "forest" then out[#out + 1] = "forest_melee" end
  end
  local side = hex.side(t.x, t.y, DIR[t.facing] or 1, a.x, a.y)
  if side ~= "front" then out[#out + 1] = side end
  if B.defender and b.defender_side ~= nil and a.side == b.defender_side then out[#out + 1] = "defender" end
  if #out == 0 then return nil end
  for i = 1, #out do out[i] = { out[i], B[out[i]][1], B[out[i]][2] } end
  return out
end

---------------------------------------------------------------------------------------------

function board.of(field) return field and field.hex and H or S end

return board
