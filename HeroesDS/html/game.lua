-- The browser's bridge to the strategic map's rules (world/world.lua, unchanged): what the
-- 3DS's main.c asked of them, handed to JavaScript as JSON strings. Numbers stay 0-based
-- as in world.lua (realm f, county c; heroes from 1).
local W = require("world.world")
local G = {}
local st

-- JSON: a table with 1..n and nothing else is an array; numbers as integers when whole
local function enc(v)
  local t = type(v)
  if t == "nil" then return "null" end
  if t == "boolean" then return tostring(v) end
  if t == "number" then
    if v ~= v or v == math.huge or v == -math.huge then return "null" end
    if math.type(v) == "integer" or v == math.floor(v) and math.abs(v) < 2^53 then
      return string.format("%d", math.floor(v))
    end
    return string.format("%.6g", v)
  end
  if t == "string" then
    return '"' .. v:gsub('[%c"\\]', function(c)
      return ({ ['"'] = '\\"', ["\\"] = "\\\\", ["\n"] = "\\n", ["\t"] = "\\t" })[c]
        or string.format("\\u%04x", c:byte())
    end) .. '"'
  end
  if t ~= "table" then return '"' .. tostring(v) .. '"' end
  local n, count = #v, 0
  for _ in pairs(v) do count = count + 1 end
  local out = {}
  if count == n then
    for i = 1, n do out[i] = enc(v[i]) end
    return "[" .. table.concat(out, ",") .. "]"
  end
  local keys = {}
  for k in pairs(v) do keys[#keys + 1] = k end
  table.sort(keys, function(a, b) return tostring(a) < tostring(b) end)
  for _, k in ipairs(keys) do out[#out + 1] = enc(tostring(k)) .. ":" .. enc(v[k]) end
  return "{" .. table.concat(out, ",") .. "}"
end
G.enc = enc

-- m: the map for W.new; starts: { { realm, county }, ... } (a hero each); creatures and
-- battlefield: the data battles need (nil: no battles)
function G.start(m, starts, creatures, battlefield)
  W.creatures, W.battlefield = creatures, battlefield
  st = W.new(m)
  for _, s in ipairs(starts) do W.add_hero(st, s[1], s[2]) end
  return G.state()
end

function G.set_player(f) st.player = f; return G.state() end

-- everything the screen draws: turn, player, every county's owner, heroes, the player's
-- treasury and income, reputations, relations with the player, the turn's news
function G.state()
  local owners = {}
  for i, c in ipairs(st.map.counties) do owners[i] = c.owner end
  local heroes = {}
  for i, h in ipairs(st.heroes) do
    local army = {}
    for k, s in ipairs(h.army) do army[k] = { s[1], s[2] } end
    heroes[i] = { realm = h.realm, county = h.county, moves = h.moves, dead = h.dead == true,
                  army = army, strength = W.strength(st, i) }
  end
  local realms = {}
  for f = 0, #st.map.realms - 1 do
    local r = { counties = W.counties(st, f), reputation = W.reputation(st, f),
                treasury = st.treasury[f + 1], income = W.income(st, f), capital = st.capital[f + 1] }
    if f ~= st.player then
      local rel = W.relation(st, st.player, f)
      r.war, r.hostility = rel.war, rel.hostility
      r.cause = W.cause(st, st.player, f)
      r.peace = rel.war and W.peace_wanted(st, st.player, f) or false
    end
    realms[f + 1] = r
  end
  local deposits = {}
  for i, c in ipairs(st.map.counties) do
    if #c.deposits > 0 then deposits[#deposits + 1] = { i - 1, c.deposits[1].res, c.deposits[1].mine } end
  end
  return enc({ turn = st.turn, player = st.player, owners = owners, heroes = heroes,
               realms = realms, news = st.news, resources = W.RESOURCES, deposits = deposits })
end

-- before a march: { why = "..." } (may not), { ask = "treachery" | "battle", text = "..." }, or {}
function G.prompt(h, c)
  local why = W.why_not(st, h, c)
  if why then return enc({ why = why }) end
  local kind, text = W.prompt(st, h, c)
  return enc({ ask = kind, text = text })
end

function G.march(h, c, surprise)
  local ok, ev = W.march(st, h, c, surprise)
  if not ok then return enc({ why = ev }) end
  return enc({ ok = true, ev = ev })
end

function G.end_turn()
  local got, done, news = W.end_turn(st)
  return enc({ got = got, done = done, news = news })
end

function G.declare_war(f) local ok, t = W.declare_war(st, st.player, f); return enc({ ok = ok, text = t }) end
function G.offer_peace(f) local ok, t = W.offer_peace(st, st.player, f); return enc({ ok = ok, text = t }) end
function G.ultimatum(f) local ok, t = W.ultimatum(st, st.player, f); return enc({ ok = ok, text = t }) end
function G.county_income(c) return enc(W.county_income(st, c)) end

return G
