// Reads a data file in the Lua syntax subset (return { ... }) like scenario.lua and
// style.lua (D38: nothing is executed, only literal tables, strings, numbers, booleans).
"use strict";
function parseLuaData(src) {
  let i = 0;
  const err = (m) => { throw new Error("luadata: " + m + " at " + i); };
  function ws() {
    for (;;) {
      while (i < src.length && /\s/.test(src[i])) i++;
      if (src.startsWith("--", i)) {
        if (src.startsWith("--[[", i)) { const e = src.indexOf("]]", i); i = e < 0 ? src.length : e + 2; }
        else { const e = src.indexOf("\n", i); i = e < 0 ? src.length : e + 1; }
      } else return;
    }
  }
  function value() {
    ws();
    const c = src[i];
    if (c === "{") return table();
    if (c === '"' || c === "'") return string();
    if (/[-0-9.]/.test(c)) {
      const m = /^-?(0x[0-9a-fA-F]+|\d*\.?\d+(e[-+]?\d+)?)/.exec(src.slice(i));
      if (!m) err("number");
      i += m[0].length;
      return Number(m[0]);
    }
    const m = /^[A-Za-z_]\w*/.exec(src.slice(i));
    if (!m) err("value");
    i += m[0].length;
    if (m[0] === "true") return true;
    if (m[0] === "false") return false;
    if (m[0] === "nil") return null;
    err("name " + m[0]);
  }
  function string() {
    const q = src[i++];
    let s = "";
    while (src[i] !== q) {
      if (i >= src.length) err("string");
      if (src[i] === "\\") { i++; const e = src[i++]; s += e === "n" ? "\n" : e === "t" ? "\t" : e; }
      else s += src[i++];
    }
    i++;
    return s;
  }
  function table() {
    i++;
    const arr = [], obj = {};
    let keyed = false;
    for (;;) {
      ws();
      if (src[i] === "}") { i++; break; }
      const m = /^([A-Za-z_]\w*)\s*=/.exec(src.slice(i));
      if (m && !/^==/.test(src.slice(i + m[0].length - 1))) {
        i += m[0].length;
        obj[m[1]] = value();
        keyed = true;
      } else if (src[i] === "[") {
        i++;
        const k = value(); ws();
        if (src[i] !== "]") err("]");
        i++; ws();
        if (src[i] !== "=") err("=");
        i++;
        obj[k] = value();
        keyed = true;
      } else arr.push(value());
      ws();
      if (src[i] === "," || src[i] === ";") i++;
    }
    if (!keyed) return arr;
    arr.forEach((v, k) => { obj[k + 1] = v; });
    return obj;
  }
  ws();
  if (!src.startsWith("return", i)) err("return");
  i += 6;
  return value();
}
