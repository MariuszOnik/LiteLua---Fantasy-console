-- HeroesDS combat: the hex battlefield (H18), the board that replaces grid.lua's H4 diamonds.
--
-- Pointy-topped hexes in rows ("odd-r": odd rows sit half a hex to the right), drawn on the
-- H4 ground squashed 2:1, so the six neighbours fall on six of the eight H4 sprite
-- directions: e, se, sw, w, nw, ne. A stack takes one hex whatever its H4 size; 1 hex is
-- 4 H4 cells (moves 18..27 cells -> 4.5..7 hexes, range penalties at 5 and 10 hexes).
--
-- Everything is integers (the same answers on the PC and with LUA_32BITS): move costs in
-- quarters of a hex, lines of sight by integer cube rounding.

local hex = {}

local N = 64            -- keys: x * N + y; fields up to 64 x 64
hex.N = N

function hex.key(x, y) return x * N + y end
function hex.xy(k) return k // N, k % N end

-- Directions, clockwise from east (screen y runs down); the names are the sprite facings
hex.DIRS = { "e", "se", "sw", "w", "nw", "ne" }
-- neighbour steps (dx, dy) for even and odd rows, in the order of DIRS
local EVEN = { { 1, 0 }, { 0, 1 }, { -1, 1 }, { -1, 0 }, { -1, -1 }, { 0, -1 } }
local ODD = { { 1, 0 }, { 1, 1 }, { 0, 1 }, { -1, 0 }, { 0, -1 }, { 1, -1 } }

-- Cube coordinates of a hex (q + r + s = 0)
local function cube(x, y)
  local q = x - (y - (y & 1)) // 2
  return q, y, -q - y
end
hex.cube = cube

local function from_cube(q, r)
  return q + (r - (r & 1)) // 2, r
end

-- The hex one step from (x, y) in direction d (1..6)
function hex.step(x, y, d)
  local s = (y & 1 == 1 and ODD or EVEN)[d]
  return x + s[1], y + s[2]
end

function hex.distance(ax, ay, bx, by)
  local aq, ar, as = cube(ax, ay)
  local bq, br, bs = cube(bx, by)
  return math.max(math.abs(aq - bq), math.abs(ar - br), math.abs(as - bs))
end

-- Cube steps of the six directions (the same order as DIRS)
local CUBE = { { 1, 0, -1 }, { 0, 1, -1 }, { -1, 1, 0 }, { -1, 0, 1 }, { 0, -1, 1 }, { 1, -1, 0 } }

-- The direction (1..6) nearest to the line from a to b: the cube step with the largest dot
-- product (ties to the lower index; a == b gives 1)
function hex.dir(ax, ay, bx, by)
  local aq, ar, as = cube(ax, ay)
  local bq, br, bs = cube(bx, by)
  local dq, dr, ds = bq - aq, br - ar, bs - as
  local best, bd = 1, nil
  for d = 1, 6 do
    local c = CUBE[d]
    local v = c[1] * dq + c[2] * dr + c[3] * ds
    if bd == nil or v > bd then best, bd = d, v end
  end
  return best
end

function hex.facing(d) return hex.DIRS[d] end

-- Where an attack from (ax, ay) hits a stack at (tx, ty) facing f: "front" (the facing
-- side and the two next to it), "flank" (the two sides behind those) or "rear"
function hex.side(tx, ty, f, ax, ay)
  local d = (hex.dir(tx, ty, ax, ay) - f) % 6
  if d == 0 or d == 1 or d == 5 then return "front" end
  if d == 3 then return "rear" end
  return "flank"
end

-- Hexes on the straight line from a to b, both ends included, by cube rounding in
-- integers. The line is nudged a little (the usual 1e-6 trick, here 1/1000 of a hex in
-- fixed point), so a line along hex edges always picks the same side.
function hex.line(ax, ay, bx, by)
  local n = hex.distance(ax, ay, bx, by)
  local aq, ar = cube(ax, ay)
  local bq, br = cube(bx, by)
  local out = { { ax, ay } }
  if n == 0 then return out end
  local D = n * 1000
  for i = 1, n do
    -- numerators over D; q + r + s = 0 holds for the nudge too (1 + 2 - 3)
    local q = (aq * (n - i) + bq * i) * 1000 + 1
    local r = (ar * (n - i) + br * i) * 1000 + 2
    local s = -q - r
    local rq, rr, rs = (2 * q + D) // (2 * D), (2 * r + D) // (2 * D), (2 * s + D) // (2 * D)
    local eq, er, es = math.abs(rq * D - q), math.abs(rr * D - r), math.abs(rs * D - s)
    if eq > er and eq > es then rq = -rr - rs
    elseif er > es then rr = -rq - rs end
    out[#out + 1] = { from_cube(rq, rr) }
  end
  return out
end

-- Hexes within r steps of (x, y) (the centre first, then ring by ring, each ring clockwise
-- from the west), inside the field when one is given
function hex.area(x, y, r, field)
  local out = {}
  local function add(px, py)
    if not field or field:on_field(px, py) then out[#out + 1] = { px, py } end
  end
  add(x, y)
  for k = 1, r do
    -- k steps west, then k steps in each direction: ne, e, se, sw, w, nw
    local px, py = x, y
    for _ = 1, k do px, py = hex.step(px, py, 4) end
    for d = 6, 11 do
      for _ = 1, k do
        add(px, py)
        px, py = hex.step(px, py, (d - 1) % 6 + 1)
      end
    end
  end
  return out
end

---------------------------------------------------------------------------------------------
-- Field: size, terrain and heights of the hexes

-- Terrain kinds: move cost in quarters of a hex (nil = impassable), and whether the hex
-- blocks shots. "water" is a river or a lake; a bridge over it is "bridge".
hex.TERRAIN = {
  open = { cost = 4 },
  road = { cost = 4 },
  bridge = { cost = 4 },
  forest = { cost = 8, cover = true },
  rough = { cost = 8 },
  water = {},
  blocked = { sight = true },          -- an object: rocks, a building
}
-- Extra cost (quarters) of climbing one height level into a hex
hex.CLIMB = 2

local Field = {}
Field.__index = Field

-- w x h hexes, all open and flat. smoke, quicksand and moat stay empty (the H4 spells that
-- make them are not on hexes yet); the battle looks at them as on grid.lua's field.
function hex.new_field(w, h)
  assert(w <= N and h <= N, "field too big")
  return setmetatable({ hex = true, w = w, h = h, terrain = {}, height = {},
                        smoke = {}, quicksand = {}, moat = {} }, Field)
end

function Field:on_quicksand() return false end

-- One character a hex in battlefield files (battlefields/*.lua, tools/h4hexview.py --export)
hex.CHARS = { ["."] = "open", [","] = "road", ["="] = "bridge", ["T"] = "forest", ["r"] = "rough",
              ["~"] = "water", ["#"] = "blocked" }

-- A field from a battlefield file: { w, h, kinds = { row, ... }, levels = { row, ... } },
-- a row being a string of one character a hex (CHARS; levels: digits 0..9)
function hex.load_field(data)
  local f = hex.new_field(data.w, data.h)
  for y = 0, data.h - 1 do
    local kinds, levels = data.kinds[y + 1], data.levels and data.levels[y + 1]
    for x = 0, data.w - 1 do
      local kind = hex.CHARS[kinds:sub(x + 1, x + 1)] or error("bad hex at " .. x .. "," .. y)
      f:set(x, y, kind, levels and tonumber(levels:sub(x + 1, x + 1)) or 0)
    end
  end
  return f
end

function Field:on_field(x, y)
  return x >= 0 and y >= 0 and x < self.w and y < self.h
end

function Field:set(x, y, kind, height)
  assert(hex.TERRAIN[kind], "unknown terrain " .. tostring(kind))
  local k = x * N + y
  self.terrain[k] = kind ~= "open" and kind or nil
  if height then self.height[k] = height ~= 0 and height or nil end
end

function Field:kind(x, y) return self.terrain[x * N + y] or "open" end
function Field:level(x, y) return self.height[x * N + y] or 0 end

-- Can a stack stand there (on the field, passable ground)?
function Field:is_open(x, y)
  return self:on_field(x, y) and hex.TERRAIN[self:kind(x, y)].cost ~= nil
end

-- Cost in quarters of stepping from (x, y) into (nx, ny), nil when impassable
function Field:step_cost(x, y, nx, ny)
  local c = hex.TERRAIN[self:kind(nx, ny)].cost
  if c == nil then return nil end
  local up = self:level(nx, ny) - self:level(x, y)
  if up > 0 then c = c + up * hex.CLIMB end
  return c
end

-- Is the line between two hexes cut by a hex that blocks shots (not the ends)? Forest
-- gives cover to the stack in it, it does not stop shots over it.
function Field:obstructed(ax, ay, bx, by)
  local line = hex.line(ax, ay, bx, by)
  for i = 2, #line - 1 do
    local p = line[i]
    if hex.TERRAIN[self:kind(p[1], p[2])].sight then return true end
  end
  return false
end

---------------------------------------------------------------------------------------------
-- Stacks on the board: anything with x, y, id, count (alive while count > 0)

-- The living stack on (x, y) other than except_id, or nil
function hex.at(stacks, x, y, except_id)
  for i = 1, #stacks do
    local u = stacks[i]
    if u.count > 0 and u.id ~= except_id and u.x == x and u.y == y then return u end
  end
end

function hex.adjacent(a, b) return hex.distance(a.x, a.y, b.x, b.y) == 1 end

---------------------------------------------------------------------------------------------
-- Movement: Dijkstra over hexes, costs in quarters

-- Binary heap of (cost, key): the same code gives the same order on every machine
local function heap_push(hc, hk, n, c, k)
  n = n + 1
  hc[n], hk[n] = c, k
  while n > 1 do
    local p = n // 2
    if hc[p] < hc[n] or (hc[p] == hc[n] and hk[p] <= hk[n]) then break end
    hc[p], hc[n] = hc[n], hc[p]
    hk[p], hk[n] = hk[n], hk[p]
    n = p
  end
end

local function heap_pop(hc, hk, n)
  local c, k = hc[1], hk[1]
  local lc, lk = hc[n], hk[n]
  hc[n], hk[n] = nil, nil
  n = n - 1
  if n > 0 then
    hc[1], hk[1] = lc, lk
    local i = 1
    while true do
      local l, r, m = 2 * i, 2 * i + 1, i
      if l <= n and (hc[l] < hc[m] or (hc[l] == hc[m] and hk[l] < hk[m])) then m = l end
      if r <= n and (hc[r] < hc[m] or (hc[r] == hc[m] and hk[r] < hk[m])) then m = r end
      if m == i then break end
      hc[i], hc[m] = hc[m], hc[i]
      hk[i], hk[m] = hk[m], hk[i]
      i = m
    end
  end
  return c, k
end

-- Where a mover can go this turn.
-- m = { id, x, y, budget (quarters of a hex), flies, teleport, zoc = { enemy stacks } }
-- A walker may not pass through other stacks; stepping into a hex next to an enemy of zoc
-- ends its move there (the H4 extra cost becomes the usual hex rule). A flyer ignores
-- terrain and stacks on the way and lands on a free hex within budget / 4 steps.
-- Returns cost[key] (quarters) of each hex it can stop at and parent[key] of the paths.
function hex.reachable(field, stacks, m)
  local out, parent = {}, {}
  local start = m.x * N + m.y
  local function free(x, y) return field:is_open(x, y) and not hex.at(stacks, x, y, m.id) end
  if m.teleport or m.flies then
    local reach = m.teleport and math.huge or m.budget // 4
    out[start] = 0
    for x = 0, field.w - 1 do
      for y = 0, field.h - 1 do
        local d = hex.distance(m.x, m.y, x, y)
        if d > 0 and d <= reach and free(x, y) then out[x * N + y] = d * 4 end
      end
    end
    return out, parent
  end
  local held = {}     -- [key] = true: hexes next to a living enemy of zoc
  for _, e in ipairs(m.zoc or {}) do
    if e.count > 0 then
      for d = 1, 6 do
        local x, y = hex.step(e.x, e.y, d)
        held[x * N + y] = true
      end
    end
  end
  local dist = { [start] = 0 }
  local hc, hk, hn = { 0 }, { start }, 1
  while hn > 0 do
    local c, k = heap_pop(hc, hk, hn)
    hn = hn - 1
    if c <= dist[k] then
      out[k] = c
      -- a stack that starts next to an enemy may leave; one that steps next to one stops
      if k == start or not held[k] then
        local x, y = k // N, k % N
        for d = 1, 6 do
          local nx, ny = hex.step(x, y, d)
          if free(nx, ny) then
            local sc = field:step_cost(x, y, nx, ny)
            local nk = nx * N + ny
            local nc = c + sc
            local old = dist[nk]
            if nc <= m.budget and (old == nil or nc < old) then
              dist[nk], parent[nk] = nc, k
              heap_push(hc, hk, hn, nc, nk)
              hn = hn + 1
            end
          end
        end
      end
    end
  end
  return out, parent
end

-- The path to (gx, gy) as a list of { x, y } (without the start), or nil when out of reach.
-- Flyers and teleports go straight (hex.line).
function hex.path(field, stacks, m, gx, gy)
  local cost, parent = hex.reachable(field, stacks, m)
  local goal = gx * N + gy
  if cost[goal] == nil then return nil end
  if m.teleport then return { { gx, gy } } end
  if m.flies then
    local line = hex.line(m.x, m.y, gx, gy)
    table.remove(line, 1)
    return line
  end
  local out, k, start = {}, goal, m.x * N + m.y
  while k ~= start do
    table.insert(out, 1, { k // N, k % N })
    k = parent[k]
  end
  return out
end

return hex
