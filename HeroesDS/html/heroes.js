// A hero in a battle: he stands in the middle of a regiment, his guard, and goes and fights
// with it. The guards fall before him; a blow from the flank, the rear or an ambush may wound
// him too. His own regiments near him are braver and, after a warrior or an archer, strike or
// shoot harder. Without a guard, or badly wounded, he runs from the field and lives; his army
// loses heart. Used by battle.js, turns.js, hexbattle.js (regiment.hero).
"use strict";

const HERO = {
  near: 2, free: 12,                              // how far he commands: hexes; world units for men of size 1
  brave: 0.7,                                     // what is left of fear near him
  skill: 0.02,                                    // harder near a warrior or an archer, so much a level
  spirit: 2, gone: 3,                             // Heroes IV's morale near him; when he has run
  hit: 0.2,                                       // of the blows from the flank, the rear, an ambush fall on him
  fear: 20,                                       // his army's morale when he runs
  range: 5,                                       // an archer's, hexes
};
const HERO_KINDS = { fighter: "wojownik", archer: "łucznik", mage: "mag" };

// his numbers by his level (an archer strikes with half of what he shoots with); hit points and damage are Heroes IV's (docs/MECHANICS.md 9)
// own: those the sandbox has changed, { hp, dmg0, dmg1, attack, defense, shots, range }
function heroNumbers(kind, level, own = {}) {
  const skill = Math.min(40, 10 + level), lo = own.dmg0 ?? Math.floor(16 * (level - 1) / 10) + 16, dmg = [lo, Math.max(lo, own.dmg1 ?? Math.floor(24 * (level - 1) / 10) + 24)];
  return { hp: own.hp ?? 10 * level + 90, dmg: kind === "archer" ? dmg.map((v) => v / 2) : dmg, attack: own.attack ?? skill, defense: own.defense ?? skill,
    shoot: kind === "archer" ? { range: (own.range ?? HERO.range) * 5.7, dmg, shots: own.shots ?? 12, salvo: Infinity, speed: 15, reload: 2, look: "bolt" } : null };
}

// his pictures (tools/make_web_units.py, heroes)
const heroUnit = (h) => `hero_${h.alignment}_${h.kind}_${h.female ? "female" : "male"}`;

// spec: { name, kind, level, female, numbers (changed), spells (a mage's, when not his school's) } and unit, his pictures. The same shape as a soldier's
// (Regiment.resize), with `creature`: his own numbers in place of the regiment's.
function makeHero(r, spec, unit = null) {
  const own = spec.numbers || {}, n = heroNumbers(spec.kind, spec.level, own);
  return { ...spec, mana: spec.mana ?? own.mana, magic: spec.magic ?? own.magic, hero: true, unit, r, full: n.hp, hp: n.hp, creature: { ...n, abilities: new Set(), alignment: spec.alignment, level: 0 },
    x: r.x, z: r.z, vx: 0, vz: 0, hx: r.dx, hz: r.dz, phase: Math.random(), jx: 0, jz: 0, zeal: 1,
    anim: "wait", since: 0, still: 0, fidget: 4 + Math.random() * 16, dir: -1, foe: null, rest: Math.random(), shots: n.shoot ? n.shoot.shots : 0, salvo: n.shoot ? Infinity : 0 };
}
