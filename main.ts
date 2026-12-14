const { readdirSync, readFileSync, writeFileSync } = require('node:fs');

const name = readdirSync('/input')[0];
const buf = readFileSync('/input/' + name);
const n = buf.length;

let out = '';

// Sample the head: long average words favour native split + Map counting;
// dense short words favour a byte scan with a hash table over the buffer.
const sampleEnd = n < 4096 ? n : 4096;
let letters = 0, words = 0, inWord = false;
for (let i = 0; i < sampleEnd; i++) {
  const isLetter = (buf[i] - 97) >>> 0 < 26;
  if (isLetter) {
    letters++;
    if (!inWord) { words++; inWord = true; }
  } else inWord = false;
}

if (words > 0 && letters > words * 20) {
  const parts = buf.toString('latin1').split(/[^a-z]+/);
  const counts = new Map();
  for (let i = 0; i < parts.length; i++) {
    const w = parts[i];
    if (w) counts.set(w, (counts.get(w) | 0) + 1);
  }
  const best = [];
  for (const [w, c] of counts) {
    if (best.length === 10) {
      const last = best[9];
      if (c < last[1] || (c === last[1] && w > last[0])) continue;
      best.pop();
    }
    let i = best.length;
    while (i > 0) {
      const b = best[i - 1];
      if (b[1] > c || (b[1] === c && b[0] < w)) break;
      i--;
    }
    best.splice(i, 0, [w, c]);
  }
  for (let i = 0; i < best.length; i++) out += best[i][0] + ' ' + best[i][1] + '\n';
} else {
  // Open-addressing hash table over word bytes: slot -> start/len/count in buf.
  let cap = 1024;
  while (cap < (n >> 2) && cap < 524288) cap <<= 1;
  let mask = cap - 1;
  let starts = new Int32Array(cap).fill(-1);
  let lens = new Int32Array(cap);
  let cnts = new Int32Array(cap);
  let slots = [];
  let used = 0;

  const grow = () => {
    const oldStarts = starts, oldLens = lens, oldCnts = cnts;
    cap <<= 1;
    mask = cap - 1;
    starts = new Int32Array(cap).fill(-1);
    lens = new Int32Array(cap);
    cnts = new Int32Array(cap);
    slots = [];
    for (let k = 0; k < oldStarts.length; k++) {
      const s = oldStarts[k];
      if (s === -1) continue;
      const len = oldLens[k];
      let h = 0;
      for (let j = 0; j < len; j++) h = ((h << 5) - h + buf[s + j]) | 0;
      let slot = (h ^ (h >>> 16)) & mask;
      while (starts[slot] !== -1) slot = (slot + 1) & mask;
      starts[slot] = s;
      lens[slot] = len;
      cnts[slot] = oldCnts[k];
      slots.push(slot);
    }
  };

  let i = 0;
  while (i < n) {
    let c = buf[i];
    if ((c - 97) >>> 0 >= 26) { i++; continue; }
    const start = i;
    let h = 0;
    do {
      h = ((h << 5) - h + c) | 0;
      i++;
      c = i < n ? buf[i] : 0;
    } while ((c - 97) >>> 0 < 26);
    const len = i - start;
    let slot = (h ^ (h >>> 16)) & mask;
    for (;;) {
      const s = starts[slot];
      if (s === -1) {
        starts[slot] = start;
        lens[slot] = len;
        cnts[slot] = 1;
        slots.push(slot);
        if (++used > (cap >> 1) + (cap >> 2)) grow();
        break;
      }
      if (lens[slot] === len) {
        let j = 0;
        while (j < len && buf[s + j] === buf[start + j]) j++;
        if (j === len) { cnts[slot]++; break; }
      }
      slot = (slot + 1) & mask;
    }
  }

  // Byte-order compare of two words in buf: negative if a < b.
  const cmpWord = (s1, l1, s2, l2) => {
    const m = l1 < l2 ? l1 : l2;
    for (let j = 0; j < m; j++) {
      const d = buf[s1 + j] - buf[s2 + j];
      if (d !== 0) return d;
    }
    return l1 - l2;
  };

  // Keep the best ten slots: count descending, ties by word ascending.
  const best = [];
  for (let k = 0; k < slots.length; k++) {
    const slot = slots[k];
    const c = cnts[slot];
    if (best.length === 10) {
      const last = best[9];
      if (c < cnts[last]) continue;
      if (c === cnts[last] &&
          cmpWord(starts[slot], lens[slot], starts[last], lens[last]) > 0) continue;
      best.pop();
    }
    let p = best.length;
    while (p > 0) {
      const b = best[p - 1];
      if (cnts[b] > c) break;
      if (cnts[b] === c &&
          cmpWord(starts[b], lens[b], starts[slot], lens[slot]) < 0) break;
      p--;
    }
    best.splice(p, 0, slot);
  }

  for (let k = 0; k < best.length; k++) {
    const slot = best[k];
    out += buf.toString('latin1', starts[slot], starts[slot] + lens[slot]) +
           ' ' + cnts[slot] + '\n';
  }
}

writeFileSync('/output/' + name.slice(0, name.length - 3) + '.out', out);
