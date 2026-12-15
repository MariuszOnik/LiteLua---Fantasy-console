-- The strategic map's rules (H12, H15, H16), without any drawing: heroes march county by
-- county, entering a county held by someone else takes that county (only it: a province
-- is a name and a group of counties); at the end of a turn (a week) every realm gets the
-- income of its counties. A hero marching on an enemy hero fights a battle (H18): the
-- combat engine (HeroesDS/combat) plays it out on hexes, the computer leading both sides. The 3DS (3ds/source/main.c) only draws what these say; tests:
-- tests/world_test.lua.
--
-- Numbers are 0-based, as on the 3DS: region r is m.regions[r + 1], county c is
-- m.counties[c + 1], realm f is m.realms[f + 1]; no owner = -1.
--   m.regions[i]  = { kind = "land" | "sea" | "neutral", owner = f, name = "..." }
--                   (owner: who held it at the start; its counties begin as that realm's)
--   m.counties[i] = { region = r, next = { c, ... } }   (counties side by side)
--                   set here: owner = f, deposits = { { res = "wood", mine = true }, ... }
--   m.realms[i]   = { id = "order", name = "...", city = true | nil }
--                   (id: one of H4's six factions -- life order death chaos nature might --
--                   gives its place on the wheel; city-states have none)
--   m.player      = f
--   m.relations   = { { "order", "chaos", war = true, hostility = 80 }, ... }   (optional:
--                   the scenario's start; every other pair: peace, hostility from the wheel)
--   m.battle      = the scenario's battle tuning (optional, H18): { cells_per_hex = 4,
--                   turn_to_attacker = "retaliated" | "always", bonus = { flank = { 5, 4 },
--                   ... } (combat/board.lua), armies = { life = { { "squire", 20 }, ... },
--                   ... } (over W.ARMIES), battlefield = "river" (battlefields/<name>.lua) }
--                   A battlefield's own `rules` go over these (the terrain matters): the same
--                   keys, and attacker = "left" | "right" (where the attacker deploys),
--                   deploy = { attacker = { { x, y }, ... }, defender = { ... } } (its hexes),
--                   zones = { attacker = { x0, x1 }, defender = { x0, x1 } } (the columns each
--                   deploys in, by the terrain: combat/board.lua deploy_side)
--   m.diplomacy   = the scenario's diplomacy tuning (optional, H19): the keys of
--                   W.DIPLOMACY, each over its default

local W = {}

W.MOVES = 3          -- counties a hero may march a turn

-- The resources, in the order the 3DS shows them (docs/ECONOMY.md)
W.RESOURCES = { "gold", "wood", "ore", "crystal", "sulfur", "mercury", "gems" }

-- What a mine gives a week: H4's daily output x 7 (docs/ECONOMY.md)
W.MINE = { gold = 7000, wood = 14, ore = 14, crystal = 7, sulfur = 7, mercury = 7, gems = 7 }

W.CAPITAL = 3500     -- gold a week from the capital county (H4's village hall, 500 a day)
W.TAX = 60           -- gold a week from every other county (for now: before population)
W.START = { gold = 10000, wood = 20, ore = 20, crystal = 5, sulfur = 5, mercury = 5, gems = 5 }

-- Diplomacy (DESIGN.md: Dyplomacja; the model: Imperial Glory, IMPERIAL_GLORY.md 5-6):
-- between every two realms peace or war, and a hostility 0..100
W.WHEEL = { "life", "order", "death", "chaos", "nature" }   -- H4's alignments, in a ring
W.HOSTILITY = { same = 10, next = 25, across = 60, might = 40, city = 30 }   -- at the start
W.WAR_SPILL = 15     -- every other realm's hostility towards one who declares war
W.EARLY_WAR = 5      -- turns a peace needs to be firm; a war sooner costs more
W.EARLY_SPILL = 20   -- (that much more, everywhere)
W.AFTER_PEACE = 60   -- hostility right after a peace
W.DRIFT = 2          -- a turn of peace brings hostility this much back towards its start
W.REFUSED = 1        -- a peace refused: hostility up
W.AI_WAR = 55        -- the computer declares war on a neighbour this hostile...
W.AI_STRENGTH = 0.8  -- ...holding at least this part of the neighbour's counties

-- Battles (H18). A hero's army: { { creature key, count }, ... }, at the start by its
-- realm's faction (H4's level 1 and 2 creatures of the faction's town)
W.ARMIES = {
  life = { { "squire", 20 }, { "crossbowman", 15 }, { "pikeman", 10 } },
  order = { { "dwarf", 18 }, { "halfling", 20 }, { "gold golem", 6 } },
  death = { { "skeleton", 25 }, { "imp", 20 }, { "cerberus", 6 } },
  chaos = { { "bandit", 25 }, { "orc", 15 }, { "minotaur", 5 } },
  nature = { { "wolf", 15 }, { "sprite", 20 }, { "elf", 8 } },
  might = { { "berserker", 15 }, { "centaur", 12 }, { "nomad", 6 } },
  city = { { "peasant", 40 }, { "pikeman", 8 } },
}
W.AI_ATTACK = 1.2    -- the computer attacks a hero next to it when this much stronger

-- Reputation, treachery, causes for war, ultimatums (H19); a scenario's `diplomacy` goes
-- over these, key by key
W.DIPLOMACY = {
  reputation = 50,       -- every realm's at the start (0..100), and where it drifts back to
  recover = 1,           -- a turn
  treachery = 25,        -- reputation lost by an attack without a declaration of war...
  treachery_spill = 30,  -- ...everyone else's hostility towards the traitor (a war: WAR_SPILL)
  unjust_morale = 2,     -- ...its armies' morale down in battles against the victim
  defend_morale = 1,     -- ...the victim's up against it
  unjust_turns = 5,      -- ...for this many turns
  no_cause = 5,          -- reputation lost by a war declared without a casus belli
  cause_turns = 10,      -- a casus belli lasts this long
  tribute = 25,          -- an ultimatum demands this percent of the other's gold
  ultimatum_hostility = 10,   -- an ultimatum, taken or not, makes the other this much more hostile
  bad_name = 2,          -- the computer's war threshold drops a point for each this much
                         -- reputation under the start (the bad name of whom it looks at)
}
-- Set by W.data (or a test): creatures (extracted/rules/creatures.lua, from the player's
-- copy of the game: H17) and the battlefield (battlefields/*.lua)
W.creatures, W.battlefield = nil, nil

local function region_of(st, c) return st.map.regions[st.map.counties[c + 1].region + 1] end

local function meet(st, a, b)
  for _, n in ipairs(st.map.counties[a + 1].next) do
    if n == b then return true end
  end
  return false
end

-- A county's deposits, for now from its number (the same on every start of the same
-- map) until the map has terrain (DESIGN.md: forests -> wood, hills -> ore, ...): about
-- one county in four has one, a working mine or a vein still to be built. The numbers
-- stay under 2^31: the 3DS's Lua has 32-bit integers (LUA_32BITS)
local function deposits(c)
  local x = (c * 7919 + 13) % 65537
  local function roll(n)
    for _ = 1, 3 do x = (x * 75 + 74) % 65537 end
    return x % n
  end
  local kinds = { "wood", "wood", "wood", "ore", "ore", "ore", "gold", "crystal", "sulfur", "mercury", "gems" }
  if roll(4) ~= 0 then return {} end
  return { { res = kinds[roll(#kinds) + 1], mine = roll(2) == 0 } }
end

function W.new(m)
  local st = { map = m, player = m.player, turn = 1, heroes = {}, treasury = {}, capital = {},
                battle = m.battle or {} }
  for i, c in ipairs(m.counties) do
    local reg = m.regions[c.region + 1]
    c.owner = reg.kind == "land" and reg.owner or -1
    c.deposits = reg.kind == "land" and deposits(i - 1) or {}
  end
  for f = 0, #m.realms - 1 do
    local t = {}
    for k, v in pairs(W.START) do t[k] = v end
    st.treasury[f + 1] = t
  end
  st.rel, st.news = {}, {}
  st.dip = {}
  for k, v in pairs(W.DIPLOMACY) do st.dip[k] = v end
  for k, v in pairs(m.diplomacy or {}) do st.dip[k] = v end
  st.reputation, st.cause, st.unjust = {}, {}, {}
  for f = 1, #m.realms do st.reputation[f] = st.dip.reputation end
  local id = {}
  for f, r in ipairs(m.realms) do
    if r.id then id[r.id] = f - 1 end
  end
  for a = 0, #m.realms - 1 do
    for b = a + 1, #m.realms - 1 do
      local h = W.start_hostility(m.realms[a + 1], m.realms[b + 1])
      st.rel[a * 256 + b] = { hostility = h, base = h, war = false, since = 1, took = { [a] = 0, [b] = 0 } }
    end
  end
  for _, e in ipairs(m.relations or {}) do
    local a, b = id[e[1]], id[e[2]]
    local r = a and b and a ~= b and W.relation(st, a, b)
    if r then
      if e.hostility then r.hostility, r.base = e.hostility, e.hostility end
      if e.war then r.war, r.hostility = true, math.max(r.hostility, 90) end
    end
  end
  return st
end

-- How hostile two realms begin, from their places on H4's wheel: one faction 10, side by
-- side 25, across 60; Might with anyone 40; a city-state 30
function W.start_hostility(ra, rb)
  local function at(r)
    for i, f in ipairs(W.WHEEL) do
      if r.id == f then return i end
    end
  end
  if ra.city or rb.city then return W.HOSTILITY.city end
  if ra.id == "might" or rb.id == "might" then return ra.id == rb.id and W.HOSTILITY.same or W.HOSTILITY.might end
  local i, j = at(ra), at(rb)
  if not i or not j then return W.HOSTILITY.city end
  local d = math.abs(i - j)
  d = math.min(d, #W.WHEEL - d)
  return d == 0 and W.HOSTILITY.same or d == 1 and W.HOSTILITY.next or W.HOSTILITY.across
end

-- Two realms' relation: { hostility, base, war, since (the turn it began), took = { [f] =
-- counties f took from the other in this war } }
function W.relation(st, a, b)
  if a > b then a, b = b, a end
  return st.rel[a * 256 + b]
end

function W.at_war(st, a, b)
  if a == b or a < 0 or b < 0 then return false end
  local r = W.relation(st, a, b)
  return r ~= nil and r.war
end

local function name(st, f) return st.map.realms[f + 1].name end

local function news(st, text) st.news[#st.news + 1] = text end

-- A realm's reputation (0..100)
function W.reputation(st, f) return st.reputation[f + 1] end
local function lose_name(st, f, n)
  st.reputation[f + 1] = math.max(0, math.min(100, st.reputation[f + 1] - n))
end

-- Has realm a a casus belli against realm b now (turns left, or nil)?
function W.cause(st, a, b)
  local t = st.cause[a * 256 + b]
  return t and t > st.turn and t - st.turn or nil
end
local function give_cause(st, a, b) st.cause[a * 256 + b] = st.turn + st.dip.cause_turns end

-- Realm a declares war on realm b: everyone else likes a less (more if the peace was
-- young; half as much with a casus belli, H19), and without a cause a's reputation drops.
-- Returns true and the news, or nil and why not
function W.declare_war(st, a, b)
  if a == b or a < 0 or b < 0 then return nil, "Not a realm" end
  local r = W.relation(st, a, b)
  if r.war then return nil, "Already at war" end
  local early = st.turn - r.since < W.EARLY_WAR
  local cause = W.cause(st, a, b)
  r.war, r.hostility, r.since, r.took = true, 100, st.turn, { [a] = 0, [b] = 0 }
  local spill = W.WAR_SPILL + (early and W.EARLY_SPILL or 0)
  if cause then spill = spill // 2 else lose_name(st, a, st.dip.no_cause) end
  for o = 0, #st.map.realms - 1 do
    if o ~= a and o ~= b then
      local ro = W.relation(st, o, a)
      ro.hostility = math.min(100, ro.hostility + spill)
    end
  end
  st.cause[a * 256 + b] = nil   -- used
  local text = ("%s declared war on %s%s"):format(name(st, a), name(st, b), cause and " (a just cause)" or "")
  news(st, text)
  return true, text
end

-- Realm a attacks realm b without declaring war (H19): the war, a worse name and more
-- hostility everywhere than a declared war, a's armies fight b's with lower morale for a
-- while, b's higher; b gets a casus belli (for its friends to come, later)
function W.surprise_war(st, a, b)
  local cause = W.cause(st, a, b)
  local ok, err = W.declare_war(st, a, b)
  if not ok then return nil, err end
  local d = st.dip
  lose_name(st, a, d.treachery - (cause and 0 or d.no_cause))   -- treachery in all
  for o = 0, #st.map.realms - 1 do
    if o ~= a and o ~= b then
      local ro = W.relation(st, o, a)
      ro.hostility = math.min(100, ro.hostility + math.max(0, d.treachery_spill - W.WAR_SPILL))
    end
  end
  st.unjust[#st.unjust + 1] = { by = a, victim = b, till = st.turn + d.unjust_turns }
  give_cause(st, b, a)
  st.news[#st.news] = nil   -- the declaration's news: there was none
  local text = ("%s attacked %s without declaring war!"):format(name(st, a), name(st, b))
  news(st, text)
  return true, text
end

-- The morale a realm's armies get fighting another's: down for a traitor, up for its victim
function W.war_morale(st, f, e)
  local m = 0
  for _, u in ipairs(st.unjust) do
    if u.till > st.turn then
      if u.by == f and u.victim == e then m = m - st.dip.unjust_morale end
      if u.by == e and u.victim == f then m = m + st.dip.defend_morale end
    end
  end
  return m
end

-- Realm a sends realm b an ultimatum (H19): pay a tribute (dip.tribute percent of its gold)
-- or give a a casus belli. b pays when it holds at most half of a's counties. Once a turn
-- for a pair, not in a war. Returns true / false and the news, or nil and why not
function W.ultimatum(st, a, b)
  if a == b or a < 0 or b < 0 then return nil, "Not a realm" end
  local r = W.relation(st, a, b)
  if r.war then return nil, "At war already" end
  if r.ultimatum == st.turn then return nil, "One ultimatum a turn" end
  r.ultimatum = st.turn
  r.hostility = math.min(100, r.hostility + st.dip.ultimatum_hostility)
  if W.counties(st, b) * 2 <= W.counties(st, a) then
    local tb, ta = st.treasury[b + 1], st.treasury[a + 1]
    local gold = tb.gold * st.dip.tribute // 100
    tb.gold, ta.gold = tb.gold - gold, ta.gold + gold
    local text = ("%s paid %s a tribute of %d gold"):format(name(st, b), name(st, a), gold)
    news(st, text)
    return true, text
  end
  give_cause(st, a, b)
  local text = ("%s refused %s's ultimatum: a just cause for war"):format(name(st, b), name(st, a))
  news(st, text)
  return false, text
end

-- Would realm b take a peace from realm a now? Yes when b has lost more counties to a than
-- it took, or the war has gone on long enough for its hostility (8 turns from 100)
function W.peace_wanted(st, a, b)
  local r = W.relation(st, a, b)
  if not r.war then return false end
  local score = (r.took[a] - r.took[b]) + (st.turn - r.since) / 2 - (r.hostility - W.AFTER_PEACE) / 10
  -- a realm with a bad name is trusted less (H19)
  score = score - math.max(0, st.dip.reputation - W.reputation(st, a)) / 10
  return score >= 0
end

-- Realm a offers realm b peace: true and the news when b takes it, false and the news
-- when not (and a little more hostility), nil and why when there is no war
function W.offer_peace(st, a, b)
  if not W.at_war(st, a, b) then return nil, "Not at war" end
  local r = W.relation(st, a, b)
  if W.peace_wanted(st, a, b) then
    r.war, r.since, r.hostility = false, st.turn, W.AFTER_PEACE
    local text = ("Peace between %s and %s"):format(name(st, a), name(st, b))
    news(st, text)
    return true, text
  end
  r.hostility = math.min(100, r.hostility + W.REFUSED)
  return false, ("%s refused peace"):format(name(st, b))
end

-- A hero of realm f in county c with its realm's army; returns its number (from 1). A
-- realm's first hero's county is its capital
function W.add_hero(st, f, c)
  local r = st.map.counties[c + 1].region
  local realm = st.map.realms[f + 1]
  local army = {}
  local kind = realm.city and "city" or realm.id
  local armies = st.battle.armies or {}
  for _, s in ipairs(armies[kind] or W.ARMIES[kind] or {}) do army[#army + 1] = { s[1], s[2] } end
  st.heroes[#st.heroes + 1] = { realm = f, county = c, region = r, moves = W.MOVES, army = army }
  if st.capital[f + 1] == nil then st.capital[f + 1] = c end
  return #st.heroes
end

-- The hero standing in county c, if any (a fallen hero stands nowhere: county -1)
function W.hero_at(st, c)
  for i, h in ipairs(st.heroes) do
    if h.county == c and not h.dead then return h, i end
  end
end

-- The data battles need, from a folder (the 3DS: "romfs:/"): false when it is not there
function W.data(st, dir)
  local ok, cr = pcall(dofile, dir .. "rules/creatures.lua")
  local ok2, bf = pcall(dofile, dir .. "battlefields/" .. (st.battle.battlefield or "river") .. ".lua")
  if ok and ok2 then W.creatures, W.battlefield = cr, bf end
  return ok and ok2
end

-- How strong a hero's army is (the computer's measure): creatures x hit points x
-- (attack + defense), 0 without creature data
function W.strength(st, h)
  local n = 0
  for _, s in ipairs(st.heroes[h].army or {}) do
    local cr = W.creatures and W.creatures[s[1]]
    if cr then n = n + s[2] * cr.hp * (cr.attack + cr.defense) end
  end
  return n
end

local function army_text(list)
  local out = {}
  for _, s in ipairs(list) do
    if s[2] > 0 then out[#out + 1] = s[2] .. " " .. s[1] end
  end
  return #out > 0 and table.concat(out, ", ") or "nobody"
end

-- The realm hero h would fall on without a declaration of war by marching to county c: the
-- county's owner or the hero there when at peace with them, or nil
function W.victim(st, h, c)
  local f = st.heroes[h].realm
  local other = W.hero_at(st, c)
  if other and other.realm ~= f and not W.at_war(st, f, other.realm) then return other.realm end
  local owner = st.map.counties[c + 1].owner
  if owner >= 0 and owner ~= f and not W.at_war(st, f, owner) then return owner end
end

-- What the screen asks before hero h marches to county c (H19): "treachery" (an attack
-- without a declaration of war) or "battle" (an enemy hero there), with the question; nil:
-- nothing to ask
function W.prompt(st, h, c)
  if W.why_not(st, h, c) then return nil end
  local victim = W.victim(st, h, c)
  if victim then
    return "treachery", ("Attack %s without declaring war? Your reputation drops by %d and your "
      .. "armies fight %s with %d less morale for %d turns."):format(name(st, victim), st.dip.treachery,
      name(st, victim), st.dip.unjust_morale, st.dip.unjust_turns)
  end
  local other, o = W.hero_at(st, c)
  if other then
    return "battle", ("A hero of %s stands in %s with %s. Attack?")
      :format(name(st, other.realm), region_of(st, c).name or "?", army_text(other.army))
  end
end

-- Hero h (the attacker) fights the hero standing in county c. The combat engine plays the
-- battle on hexes (the computer leading both sides, the attacker on the left); the
-- survivors stay in the armies, the loser falls (dead: out of the game, for now). Returns
-- { winner = h', loser = h', attacker = h, county = c, rounds = n, lost = { [h'] = { { key,
-- n } } }, text = "..." }, or nil and why not.
-- by_hand (H20): the player leads the attacker on the battle screen. Only in a coroutine
-- (the 3DS); it hands the screen (st.fighting = { b = the battle, hand = the player's side,
-- attacker = its side, field = the battlefield's name, county, round, why = why the last
-- command failed }):
--   yield("begin")            the battle is set: the screen loads it and shows it
--   yield("ask")              the player's stack is up: resume with x, y (a hex: W.battle_tap
--                             says what a tap does) or "wait", "defend", "auto" (the computer
--                             leads the rest)
--   yield("events", list)     what an action did (combat/battle.lua events): the screen plays it
--   yield("over", text, won)  the end: the screen shows it until the player goes on
-- Without by_hand it yields nothing but after every action (the screen shows the round).
function W.fight(st, h, c, by_hand)
  local a = st.heroes[h]
  local d, dh = W.hero_at(st, c)
  if not d then return nil, "Nobody to fight" end
  if not (W.creatures and W.battlefield) then return nil, "No creature data for battles" end
  local stats = require("combat.stats")
  local battle = require("combat.battle")
  local ai = require("combat.ai")
  local hex = require("combat.hex")
  if not W.abilities_in then
    require("combat.abilities").install(battle)
    W.abilities_in = true
  end
  -- the tuning: the scenario's, then the battlefield's over it (bonuses one by one)
  local rules, bonus = {}, {}
  for _, t in ipairs({ st.battle, W.battlefield.rules or {} }) do
    for k, v in pairs(t) do if k ~= "bonus" then rules[k] = v end end
    for k, v in pairs(t.bonus or {}) do bonus[k] = v end
  end
  rules.bonus = bonus
  require("combat.board").hex.configure(rules)
  local att = rules.attacker == "right" and 1 or 0   -- the attacker's side (0: left)
  local deploy = rules.deploy or {}
  local function stacks(hero)
    local out, slots = {}, {}
    for i, s in ipairs(hero.army) do
      local cr = W.creatures[s[1]]
      if cr and s[2] > 0 then
        out[#out + 1] = stats.creature(s[1], cr, s[2])
        slots[#out] = i
      end
    end
    return out, slots
  end
  local sa, slot_a = stacks(a)
  local sd, slot_d = stacks(d)
  -- treachery's morale (H19)
  for _, x in ipairs({ { sa, W.war_morale(st, a.realm, d.realm) }, { sd, W.war_morale(st, d.realm, a.realm) } }) do
    for _, u in ipairs(x[1]) do u.morale_bonus = (u.morale_bonus or 0) + x[2] end
  end
  local winner, rounds = 0, 0
  local before = { [h] = {}, [dh] = {} }
  for _, x in ipairs({ { h, a }, { dh, d } }) do
    for i, s in ipairs(x[2].army) do before[x[1]][i] = s[2] end
  end
  if #sd == 0 then winner = 0
  elseif #sa == 0 then winner = 1
  else
    -- the same battle for the same turn and heroes on every machine
    local zones = rules.zones or {}
    local sides = { [att] = { stacks = sa, cells = deploy.attacker, zone = zones.attacker },
                    [1 - att] = { stacks = sd, cells = deploy.defender, zone = zones.defender } }
    local b = battle.new({ seed = (st.turn * 7919 + h * 131 + c) % 2147483647,
                           field = hex.load_field(W.battlefield), creatures = W.creatures,
                           sides = sides, defender = 1 - att })
    b:take_events()
    -- the computer plays both sides (or the side the player does not lead); run in a
    -- coroutine (the 3DS), it yields after every action, so the screen keeps moving and can
    -- show how far the battle is (st.fighting)
    local shown = by_hand and coroutine.isyieldable() or false
    local f = { county = c, round = 1, b = shown and b or nil, hand = shown and att or nil, attacker = att,
                field = st.battle.battlefield or "river" }
    st.fighting = f
    if shown then coroutine.yield("begin") end
    local acts = 0
    while not b.finished and acts < 3000 do
      local ev
      if f.hand and b:side_of(b:current()) == f.hand then
        local cmd, why = W.battle_command(st, coroutine.yield("ask"))
        f.why = why
        if cmd == "auto" then f.hand = nil
        elseif cmd then ev, f.why = b:act(cmd) end
      else
        ev = assert(ai.act(b))
      end
      if ev then acts = acts + 1 end
      f.round = b.round
      if shown then
        if ev then coroutine.yield("events", ev) end
      elseif coroutine.isyieldable() then coroutine.yield() end
    end
    winner, rounds = (b.winner or 0) == att and 0 or 1, b.round
    for i, u in ipairs(sa) do a.army[slot_a[i]][2] = math.max(0, u.count) end
    for i, u in ipairs(sd) do d.army[slot_d[i]][2] = math.max(0, u.count) end
  end
  local win, lose = winner == 0 and h or dh, winner == 0 and dh or h
  local res = { winner = win, loser = lose, attacker = h, county = c, rounds = rounds, lost = {} }
  for _, x in ipairs({ { h, a }, { dh, d } }) do
    local lost = {}
    for i, s in ipairs(x[2].army) do lost[#lost + 1] = { s[1], before[x[1]][i] - s[2] } end
    res.lost[x[1]] = lost
  end
  local loser = st.heroes[lose]
  loser.dead, loser.county, loser.moves = true, -1, 0
  res.text = ("Battle in %s: %s won (lost %s); the hero of %s fell"):format(
    region_of(st, c).name or "?", name(st, st.heroes[win].realm), army_text(res.lost[win]),
    name(st, loser.realm))
  if st.fighting and st.fighting.b then coroutine.yield("over", res.text, win == h) end
  st.fighting = nil
  return res
end

-- The battle screen (H20) asks these while W.fight waits for the player (st.fighting.b).

-- What the player's command means: x, y = a hex (W.battle_tap), or "wait", "defend",
-- "auto". Returns the command for b:act, "auto", or nil and why not
function W.battle_command(st, x, y)
  if x == "auto" then return "auto" end
  if x == "wait" or x == "defend" then return { type = x } end
  if math.type(x) ~= "integer" or math.type(y) ~= "integer" then return nil, "" end
  local cmd, text = W.battle_tap(st, x, y)
  if cmd then return cmd end
  return nil, text
end

local function plural(u)
  local cr = W.creatures and W.creatures[u.kind]
  return (cr and (u.count == 1 and cr.name or cr.plural)) or u.name or u.kind
end

-- What a tap on hex (x, y) does for the stack whose turn it is: the command and its
-- description ("Attack 20 orcs: 12-18 damage, 1-2 killed"), or nil and why not
function W.battle_tap(st, x, y)
  local f = st.fighting
  local b = f and f.b
  local u = b and not b.finished and b:current()
  if not u then return nil, "" end
  local o = b:options()
  local t = require("combat.hex").at(b.units, x, y)
  local function preview(cmd, verb)
    local p = b:preview(cmd)
    local text = ("%s %d %s"):format(verb, t.count, plural(t))
    if p then
      text = text .. (": %d-%d damage, %d-%d killed"):format(p.min, p.max, p.kills_min, p.kills_max)
      if p.back_max and p.back_max > 0 then text = text .. (" (back: %d-%d)"):format(p.back_min, p.back_max) end
    end
    return cmd, text
  end
  if t and t.id == u.id then return nil, ("%d %s: tap a hex to move, an enemy to attack"):format(u.count, plural(u)) end
  if t and o.shoot[t.id] then
    local cmd, text = preview({ type = "shoot", target = t.id }, "Shoot")
    if o.shoot[t.id] > 1 then text = text .. " (far: less)" end
    return cmd, text
  end
  if t and o.melee[t.id] ~= nil then
    if o.melee[t.id] == false then
      return { type = "melee", target = t.id }, ("Out of reach: march towards the %s"):format(plural(t))
    end
    return preview({ type = "melee", target = t.id }, "Attack")
  end
  if t then return nil, ("%d %s"):format(t.count, plural(t)) end
  local cost = o.move[b.board.key(x, y)]
  if cost then
    local n = (cost + 3) // 4
    return { type = "move", x = x, y = y }, ("Move here (%d hex%s)"):format(n, n == 1 and "" or "es")
  end
  return nil, "Out of reach"
end

-- The stacks for the screen: { { id, side, key, count, x, y, dir (1..6: e se sw w nw ne),
-- name }, ... } and the id of the one whose turn it is
function W.battle_units(st)
  local b = st.fighting and st.fighting.b
  if not b then return {}, 0 end
  local hex = require("combat.hex")
  local dir = {}
  for i, d in ipairs(hex.DIRS) do dir[d] = i end
  local out = {}
  for _, u in ipairs(b.units) do
    out[#out + 1] = { u.id, b:side_of(u), u.kind, math.max(0, u.count), u.x, u.y, dir[u.facing] or 1, plural(u) }
  end
  local cur = not b.finished and b:current()
  return out, cur and cur.id or 0
end

-- What the stack whose turn it is can do, for the screen to light up: the hexes it can
-- reach { x1, y1, x2, y2, ... } and the stacks it can strike { id1, how1, ... } (how:
-- 1 melee, 2 melee but out of reach this turn, 3 shoot)
function W.battle_marks(st)
  local b = st.fighting and st.fighting.b
  local o = b and not b.finished and b:options()
  if not o then return {}, {} end
  local reach, targets, keys = {}, {}, {}
  for k in pairs(o.move) do keys[#keys + 1] = k end
  table.sort(keys)
  for _, k in ipairs(keys) do
    local x, y = b.board.xy(k)
    reach[#reach + 1] = x
    reach[#reach + 1] = y
  end
  for _, t in ipairs(b.units) do
    local how = o.shoot[t.id] and 3 or o.melee[t.id] and 1 or o.melee[t.id] == false and 2
    if how then
      targets[#targets + 1] = t.id
      targets[#targets + 1] = how
    end
  end
  return reach, targets
end

-- Why hero h may not march to county c now: nil = it may; "" = it stands there
function W.why_not(st, h, c)
  local hero = st.heroes[h]
  if not hero or c == nil or c < 0 or c == hero.county then return "" end
  if hero.dead then return "This hero has fallen" end
  local r = region_of(st, c)
  if r.kind ~= "land" then return "Not over the sea (no ships yet)" end
  if not meet(st, hero.county, c) then return "Too far: one county a step" end
  if hero.moves <= 0 then return "No moves left this turn (A: next turn)" end
  local other = W.hero_at(st, c)
  if other and other.realm == hero.realm then return "Another of your heroes stands there" end
  if other and not (W.creatures and W.battlefield) then return "An enemy hero: no creature data for battles" end
  -- someone at peace (the county's owner, a hero there): only by treachery (W.prompt asks)
  return nil
end

-- Hero h marches to county c. Returns true and what happened, or nil and why not.
-- Taking a county (someone else's, or nobody's) ends the hero's turn:
--   { county = c, from = f }   -- county c was f's (-1: nobody's)
-- An enemy hero there means a battle first (W.fight): { battle = result, ... }; the winner
-- marches on, a fallen attacker stays where it fell (dead). Into a realm at peace only with
-- surprise = true: an attack without a declaration of war (W.surprise_war), { surprise = f }.
-- by_hand: the player leads the battle on the screen (W.fight).
function W.march(st, h, c, surprise, by_hand)
  local why = W.why_not(st, h, c)
  if why then return nil, why end
  local hero = st.heroes[h]
  local cty = st.map.counties[c + 1]
  local victim = W.victim(st, h, c)
  if victim then
    if not surprise then return nil, ("At peace with %s: declare war first (Y)"):format(name(st, victim)) end
    W.surprise_war(st, hero.realm, victim)
    local ok, ev = W.march(st, h, c, nil, by_hand)
    if ok then ev.surprise = victim end
    return ok, ev
  end
  if W.hero_at(st, c) then
    local res, err = W.fight(st, h, c, by_hand)
    if not res then return nil, err end
    if res.winner ~= h then return true, { battle = res } end
    local ok, ev = W.march(st, h, c)
    ev = ok and ev or {}
    ev.battle = res
    hero.moves = 0   -- a battle ends the turn
    return true, ev
  end
  hero.county, hero.region = c, cty.region
  hero.moves = hero.moves - 1
  if cty.owner == hero.realm then return true, {} end
  local from = cty.owner
  cty.owner = hero.realm
  hero.moves = 0
  if from >= 0 then
    local r = W.relation(st, hero.realm, from)
    r.took[hero.realm] = r.took[hero.realm] + 1
  end
  return true, { county = c, from = from }
end

-- What county c gives its owner a week: { gold = n, wood = n, ... } (only what it gives)
function W.county_income(st, c)
  local cty = st.map.counties[c + 1]
  local out = {}
  if cty.owner < 0 then return out end
  out.gold = st.capital[cty.owner + 1] == c and W.CAPITAL or W.TAX
  for _, d in ipairs(cty.deposits) do
    if d.mine then out[d.res] = (out[d.res] or 0) + W.MINE[d.res] end
  end
  return out
end

-- What realm f gets a week, every resource (0s too)
function W.income(st, f)
  local out = {}
  for _, k in ipairs(W.RESOURCES) do out[k] = 0 end
  for i, cty in ipairs(st.map.counties) do
    if cty.owner == f then
      for k, v in pairs(W.county_income(st, i - 1)) do out[k] = out[k] + v end
    end
  end
  return out
end

-- The deposits in province r's counties: { { res =, mine =, county =, owner = }, ... }
function W.region_deposits(st, r)
  local out = {}
  for i, cty in ipairs(st.map.counties) do
    if cty.region == r then
      for _, d in ipairs(cty.deposits) do
        out[#out + 1] = { res = d.res, mine = d.mine, county = i - 1, owner = cty.owner }
      end
    end
  end
  return out
end

-- The first step of hero h towards the nearest county it may take -- nobody's, or of a
-- realm it is at war with -- through its own land, round other heroes; nil: none it can reach
function W.ai_step(st, h)
  local hero = st.heroes[h]
  -- an enemy hero next to it, when it is this much stronger: a battle
  local mine = W.strength(st, h)
  for _, c in ipairs(st.map.counties[hero.county + 1].next) do
    local other, o = W.hero_at(st, c)
    if other and other.realm ~= hero.realm and W.at_war(st, hero.realm, other.realm)
        and mine > 0 and mine >= W.AI_ATTACK * W.strength(st, o) then
      return c
    end
  end
  local from, queue, head = { [hero.county] = -1 }, { hero.county }, 1
  while head <= #queue do
    local a = queue[head]
    head = head + 1
    for _, c in ipairs(st.map.counties[a + 1].next) do
      if from[c] == nil and region_of(st, c).kind == "land" and not W.hero_at(st, c) then
        from[c] = a
        local owner = st.map.counties[c + 1].owner
        if owner == hero.realm then
          queue[#queue + 1] = c
        elseif owner < 0 or W.at_war(st, hero.realm, owner) then
          while from[c] ~= hero.county do c = from[c] end   -- back to the first step
          return c
        end
      end
    end
  end
end

-- The realms whose counties touch realm f's, in their order (a list: pairs over a set
-- goes in no fixed order, and the computer's choice of a war must be the same everywhere)
local function neighbours(st, f)
  local set, out = {}, {}
  for _, cty in ipairs(st.map.counties) do
    if cty.owner == f then
      for _, n in ipairs(cty.next) do
        local o = st.map.counties[n + 1].owner
        if o >= 0 and o ~= f and not set[o] then set[o] = true; out[#out + 1] = o end
      end
    end
  end
  table.sort(out)
  return out
end

-- The computer's diplomacy, before its heroes march: a realm at peace with everyone
-- declares war on its most hostile neighbour when hostile and strong enough; realms at
-- war with each other (not the player) make peace when the one asked wants it
function W.ai_diplomacy(st)
  for f = 0, #st.map.realms - 1 do
    if f ~= st.player and not st.map.realms[f + 1].city then
      local warring, best, target = false, W.AI_WAR - 1, nil
      for _, o in ipairs(neighbours(st, f)) do
        if W.at_war(st, f, o) then warring = true end
      end
      for _, o in ipairs(neighbours(st, f)) do
        -- a bad name (H19) draws wars: the hostility counts more
        local h = W.relation(st, f, o).hostility
          + math.max(0, st.dip.reputation - W.reputation(st, o)) // st.dip.bad_name
        if not warring and h > best and W.counties(st, f) >= W.AI_STRENGTH * W.counties(st, o) then
          best, target = h, o
        end
      end
      if target then W.declare_war(st, f, target) end
      for o = 0, #st.map.realms - 1 do
        if o ~= st.player and W.at_war(st, f, o) then W.offer_peace(st, f, o) end
      end
    end
  end
end

-- The computer's heroes (every realm but the player's) march: each as far as its moves
-- go, towards the nearest county not its realm's, or into a battle with a weaker enemy hero
-- next to it. Returns what they did, for drawing:
--   { { hero = h, steps = { c, ... }, taken = { c, ... }, battles = { result, ... } }, ... }
-- (a battle the player's hero was in goes into the news)
function W.ai_turn(st)
  W.ai_diplomacy(st)
  local out = {}
  for h, hero in ipairs(st.heroes) do
    if hero.realm ~= st.player and not hero.dead then
      local did = { hero = h, steps = {}, taken = {}, battles = {} }
      while hero.moves > 0 do
        local c = W.ai_step(st, h)
        if not c then break end
        local ok, ev = W.march(st, h, c)
        if not ok then break end
        if ev.battle then
          did.battles[#did.battles + 1] = ev.battle
          local r = ev.battle
          if st.heroes[r.winner].realm == st.player or st.heroes[r.loser].realm == st.player then
            news(st, r.text)
          end
          if hero.dead then break end
        end
        did.steps[#did.steps + 1] = c
        if ev.county then did.taken[#did.taken + 1] = c end
      end
      if #did.steps > 0 then out[#out + 1] = did end
    end
  end
  return out
end

-- The next turn (a week): the computer's diplomacy and heroes, every realm gets its
-- income, peace calms hostility, every hero may march again. Returns what the player got,
-- what the computer's heroes did (ai_turn) and the turn's news (texts)
function W.end_turn(st)
  st.news = {}
  local done = W.ai_turn(st)
  local got
  for f = 0, #st.map.realms - 1 do
    local inc, t = W.income(st, f), st.treasury[f + 1]
    for k, v in pairs(inc) do t[k] = t[k] + v end
    if f == st.player then got = inc end
  end
  for _, r in pairs(st.rel) do
    if not r.war and r.hostility ~= r.base then
      local step = math.min(W.DRIFT, math.abs(r.hostility - r.base))
      r.hostility = r.hostility + (r.hostility > r.base and -step or step)
    end
  end
  for _, h in ipairs(st.heroes) do h.moves = h.dead and 0 or W.MOVES end
  for f = 1, #st.reputation do   -- names mend slowly, towards the start (H19)
    local r, base = st.reputation[f], st.dip.reputation
    if r ~= base then
      st.reputation[f] = r + (r < base and math.min(st.dip.recover, base - r) or -math.min(st.dip.recover, r - base))
    end
  end
  st.turn = st.turn + 1
  return got, done, st.news
end

-- Counties realm f holds
function W.counties(st, f)
  local n = 0
  for _, c in ipairs(st.map.counties) do
    if c.owner == f then n = n + 1 end
  end
  return n
end

return W
