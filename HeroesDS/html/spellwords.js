// What a spell does, in Polish, read from its line of spelltable.js, so that it tells the truth
// after the sandbox has changed the numbers. Used by starcie.html and piaskownica.html.
"use strict";

const SPELL_WHAT = { attack: "atak", melee: "atak wręcz", ranged: "strzały", defense: "obrona", missiles: "obrona przed pociskami", guard: "obrona przy „broń się”", dmg: "obrażenia", hp: "życie", slayer: "atak przeciw jednostkom 4. poziomu" };
const SPELL_GIVES = { first_strike: "bije pierwszy", cold_resistance: "odporność na zimno", fire_resistance: "odporność na ogień", long_range: "strzela dalej i bez kary z daleka", siege_machine: "", life_protection: "osłona przed Życiem",
  order_protection: "osłona przed Porządkiem", death_protection: "osłona przed Śmiercią", chaos_protection: "osłona przed Chaosem", nature_protection: "osłona przed Naturą" };
const SPELL_ON = { foe: "pułk wroga", friend: "swój pułk", any: "dowolny pułk", hex: "heks", body: "polegli", self: "rzucający", foes: "wszyscy wrogowie", friends: "wszystkie swoje pułki", all: "wszyscy na polu" };
// numbers of a spell the sandbox can change: [key, label, min, max]; those it has not are not shown
const SPELL_FIELDS = [["cost", "koszt (punkty czarów)", 1, 100], ["level", "poziom", 1, 5], ["base", "siła", 0, 10000], ["increase", "siła + za poziom maga", 0, 500], ["pct", "zmiana, %", -100, 500], ["turns", "ile tur (0: cała bitwa)", 0, 30], ["ward", "osłona przed czarami, %", 0, 100]];
const turnsWord = (n) => (n === 1 ? "1 turę" : n < 5 ? `${n} tury` : `${n} tur`);
const schoolOf = (a) => ({ life: "Życia", order: "Porządku", death: "Śmierci", chaos: "Chaosu", nature: "Natury", might: "Mocy" }[a]);

// power: of the one who casts it, or null: as a formula
function spellWords(key, power = null) {
  const s = SPELLS[key], out = [], n = power ?? (s.base ? `${s.base}${s.increase ? ` + ${s.increase} za poziom` : ""} (× siła czarów)` : ""), pct = (v) => `${v > 0 ? "+" : "−"}${Math.abs(v)}%`;
  const hexes = (cells) => Math.max(1, Math.round(cells / HEXES.cells));
  if (isHarm(s)) {
    out.push(`obrażenia: ${n}`);
    if (s.area) out.push(`wybrany heks ×${String(s.area[0]).replace(".", ",")}${s.area.slice(1).map((v, i) => `, ${i + 1} dalej ×${String(v).replace(".", ",")}`).join("")}${s.foes ? ", tylko wrogów" : ", swoich też"}`);
    if (s.chain) out.push(`przeskakuje na następnych, razem ${s.chain}, za każdym razem o połowę słabsza`);
    if (s.drains) out.push(`rzucający leczy się o ${Math.round(s.drains * 100)}% obrażeń`);
    if (s.ash) out.push("zabitych nie da się wskrzesić");
  }
  if (s.do === "heal") out.push(`leczy rany: do ${n}`, ...(s.cures ? ["zdejmuje truciznę i ogłuszenie"] : []), ...(s.frees ? ["zdejmuje wszystkie złe czary"] : []));
  if (s.do === "summon") out.push(`przywołuje pomoc: doświadczenie ${n}, podzielone przez doświadczenie jednego; rusza w następnej rundzie`);
  if (s.do === "raise") out.push(s.unit ? `z poległych wstaje do ${n} nowych, po twojej stronie` : `polegli wstają po twojej stronie: ${n} życia`);
  if (s.do === "revive") out.push(`przywraca poległych: ${n} życia`);
  if (s.do === "copy") out.push(`kopia pułku po twojej stronie: ${n} życia`);
  if (s.do === "dispel") out.push(`zdejmuje ${{ good: "dobre", bad: "złe", all: "wszystkie" }[s.kind]} czary`);
  if (s.do === "steal") out.push(s.whole ? "zabiera wrogom wszystkie dobre czary i daje twoim" : "zabiera jeden dobry czar i daje go twoim");
  if (s.do === "banish") out.push(`odsyła przywołanych: ${n} życia`);
  if (s.do === "kill") out.push(`zabija ${power ?? `${s.base} (więcej z poziomem)`}, bez względu na życie`);
  if (s.do === "mana") out.push(`punkty czarów: +${n}`);
  if (s.do === "move") out.push(s.then === "beside" ? "przesuwa pułk na wolny heks obok" : "przenosi pułk na dowolny wolny heks");
  if (s.do === "sand") out.push("lotne piaski: kto wejdzie, staje; latającym nie wadzą");
  if (s.do === "smoke") out.push("dym: strzały przez niego o połowę słabsze");
  if (s.do === "martyr") out.push("wskazany pułk przyjmuje obrażenia za drugi");
  if (s.do === "sacrifice") out.push("poświęca pułk, a drugi odzyskuje dwa razy tyle życia w poległych");
  if (s.what) out.push(`${s.what.map((w) => SPELL_WHAT[w]).join(", ")} ${pct(s.pct)}`);
  if (s.best) out.push(s.best === "most" ? "zawsze największe obrażenia" : "zawsze najmniejsze obrażenia");
  for (const g of s.gives || []) if (SPELL_GIVES[g]) out.push(SPELL_GIVES[g]);
  if (s.half) out.push("ruch i szybkość o połowę mniejsze");
  if (s.move) out.push(`ruch +${hexes(s.move)} heks.`);
  if (s.speed) out.push(`szybkość ${s.speed > 0 ? "+" : "−"}${Math.abs(s.speed)}`);
  if (s.fly !== undefined) out.push(s.fly ? "lata" : "nie może latać");
  if (s.treads) out.push("teren nie spowalnia");
  if (s.twice) out.push("atakuje z podwójną siłą");
  if (s.noAnswer) out.push("wróg im nie oddaje");
  if (s.mood) out.push(s.mood > 0 ? "najwyższe morale" : "najniższe morale");
  if (s.spirit) out.push(`morale ${s.spirit > 0 ? "+" : "−"}${Math.abs(s.spirit)}`);
  if (s.scare) out.push(`odbiera ${s.scare} morale`);
  if (s.fate) out.push(s.fate > 0 ? "największe szczęście" : "największy pech");
  if (s.held) out.push(s.wakes ? "traci tury, aż ktoś go zrani" : "traci tury");
  if (s.peace) out.push("nie może atakować");
  if (s.coward) out.push("nie atakuje silniejszych od siebie");
  if (s.unshot) out.push("nie może strzelać");
  if (s.rage) out.push("rzuca się na najbliższych, także swoich");
  if (s.rules) out.push("walczy po twojej stronie");
  if (s.hits) out.push({ harm: `kogo uderzy, dostaje jeszcze ${n}`, poison: `jego ciosy zatruwają: ${n} na turę`, freeze: `jego ciosy zamrażają: ${s.pct}% szans`, drain: `jego ciosy leczą go i wskrzeszają: ${s.pct}% obrażeń`, answer: `kto go uderzy, dostaje ${n}`,
    back: `kto go uderzy, dostaje ${s.pct}% swoich obrażeń`, mirror: `kto go zrani, dostaje ${s.pct}% tego, co zadał`, turn: `traci ${n} życia co turę`, healed: `leczy się o ${n} co turę` }[s.hits]);
  if (s.ward) out.push(s.ward >= 100 ? "żadne czary na nich nie działają" : `czary słabsze o ${s.ward}%`);
  if (s.clears) out.push("zdejmuje wszystkie czary");
  if (s.mirror) out.push(`odbija ${Math.round(s.mirror * 100)}% czaru w rzucającego`);
  if (s.safe) out.push("nikt ich nie może tknąć, póki sami nie ruszą");
  if (s.soaks) out.push(`tarcza pochłania ${n} obrażeń`);
  if (s.lives) out.push(`${power ?? "kilku"} z tych, co mieli zginąć, przeżyje`);
  if (s.calm) out.push("z ich poległych nikt nie wstanie");
  if (s.dearer) out.push(`czary droższe ${s.dearer + 1} razy`);
  if (s.cheaper) out.push(`czary tańsze o ${s.cheaper}`);
  if (s.leech) out.push(`rzucający przejmuje ${Math.round(s.leech * 100)}% punktów wydanych na czary`);
  if (s.burns) out.push(`za każdy wydany punkt czarów dostaje ${s.burns} obrażeń`);
  if (!s.do && !isHarm(s)) out.push(s.turns ? `na ${turnsWord(s.turns)}` : "do końca bitwy");
  if (s.only) out.push(`działa tylko na jednostki ${s.only.map(schoolOf).join(", ")}${s.only.includes("death") ? " i nieumarłych" : ""}`);
  if (s.close) out.push("można rzucić z wrogiem obok");
  return out.filter(Boolean).join("; ");
}
