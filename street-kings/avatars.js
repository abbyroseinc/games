/* Stepzone avatars: original flat-style characters drawn in SVG.
   An avatar is {s: skin, h: hair style, c: hair colour, hat, top, x: extra}. Items are skins: some free,
   some earned with tokens or season tiers, some Pro, some in paid packs. */
(function () {
  const SKIN = ['#f9d7b9', '#f1c19c', '#e0a979', '#c98b5b', '#a86c43', '#7a4b2c'];
  const HAIRC = ['#1f1a17', '#3d2a1e', '#6b4226', '#a8642f', '#d9a441', '#8f8f99', '#c0392b', '#5b3fa8'];
  const HAIR = ['short', 'spiky', 'long', 'bun', 'curly', 'buzz', 'ponytail'];
  // id: [name, category, price kind, amount]  kinds: free | tokens | season | pro | pack:<packId>
  const ITEMS = {
    none: ['None', 'hat', 'free'], cap: ['Cap', 'hat', 'free'], beanie: ['Beanie', 'hat', 'free'], band: ['Headband', 'hat', 'tokens', 150],
    helmet: ['Bike helmet', 'hat', 'tokens', 300], bunny: ['Bunny ears', 'hat', 'tokens', 400], halo: ['Halo', 'hat', 'season', 10], crown: ['Crown', 'hat', 'pro'],
    flame: ['Flame hair', 'hat', 'pack:legends'], viking: ['Horned helm', 'hat', 'pack:legends'], tophat: ['Top hat', 'hat', 'pack:city'], chef: ['Chef hat', 'hat', 'pack:city'],
    tee: ['Crew tee', 'top', 'free'], hoodie: ['Hoodie', 'top', 'free'], jersey: ['Jersey', 'top', 'tokens', 250], track: ['Track jacket', 'top', 'tokens', 500],
    vest: ['Hi-vis vest', 'top', 'tokens', 200], cape: ['Hero cape', 'top', 'pro'], armor: ['Knight armour', 'top', 'pack:legends'], suit: ['Sharp suit', 'top', 'pack:city'],
    nox: ['None', 'x', 'free'], shades: ['Sunglasses', 'x', 'free'], phones: ['Headphones', 'x', 'tokens', 200], medal: ['Gold medal', 'x', 'season', 20],
    bottle: ['Water bottle', 'x', 'tokens', 120], wings: ['Wings', 'x', 'pack:legends'], scarf: ['Scarf', 'x', 'pack:city'],
    classic: ['Classic', 'tr', 'free'], steps: ['Footsteps', 'tr', 'free'], neon: ['Neon glow', 'tr', 'tokens', 300], flow: ['Comet flow', 'tr', 'season', 15],
    rainbow: ['Rainbow', 'tr', 'pro'], fire: ['Fire trail', 'tr', 'pack:legends'], chain: ['Gold chain', 'tr', 'pack:city'],
    plain: ['Classic', 'zs', 'free'], glow: ['Glow', 'zs', 'tokens', 400], pulse: ['Pulse', 'zs', 'season', 25], gold: ['Gold edge', 'zs', 'pro'],
    lava: ['Lava', 'zs', 'pack:legends'], marble: ['Marble', 'zs', 'pack:city']
  };
  const PACKS = {
    legends: {name: 'Legends pack', price: '$2.99', id: 'com.clinkgame.streetkings.pack.legends', items: ['flame', 'viking', 'armor', 'wings', 'fire', 'lava']},
    city: {name: 'City style pack', price: '$1.99', id: 'com.clinkgame.streetkings.pack.city', items: ['tophat', 'chef', 'suit', 'scarf', 'chain', 'marble']}
  };
  const hsh = (str) => { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  function forName(name) { // stable avatar for a computer player from its name
    const h = hsh(name), pick = (a, k) => a[(h >>> k) % a.length];
    return {s: h % SKIN.length, h: HAIR[(h >>> 3) % HAIR.length], c: (h >>> 6) % HAIRC.length, hat: pick(['none', 'none', 'cap', 'beanie', 'band', 'helmet', 'none', 'cap'], 9), top: pick(['tee', 'hoodie', 'jersey', 'tee', 'track', 'vest'], 12), x: pick(['nox', 'nox', 'shades', 'phones', 'nox', 'bottle'], 15)};
  }
  const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, m = v => Math.max(0, Math.min(255, Math.round(v * f))); return '#' + [m(r), m(g), m(b)].map(v => v.toString(16).padStart(2, '0')).join(''); };

  function hair(av, c) {
    const back = {long: `<path d="M23 44c0-20 12-31 27-31s27 11 27 31v26c-6 3-12 3-15 0V48H38v22c-3 3-9 3-15 0z" fill="${c}"/>`, ponytail: `<path d="M70 34c10 2 14 14 9 26-2-8-6-13-11-15z" fill="${c}"/>`, bun: `<circle cx="50" cy="12" r="9" fill="${c}"/>`}[av.h] || '';
    const front = {
      short: `<path d="M24 40c-1-17 11-27 26-27s27 9 26 27c-6-8-14-12-26-12S30 32 24 40z" fill="${c}"/>`,
      spiky: `<path d="M23 41 26 24l6 4 4-12 7 8 7-11 6 11 7-7 3 11 7-3-2 17c-6-8-15-12-27-12S30 33 23 41z" fill="${c}"/>`,
      long: `<path d="M24 40c-1-17 11-27 26-27s27 10 26 27c-8-6-12-14-14-19-6 7-20 13-38 19z" fill="${c}"/>`,
      bun: `<path d="M24 40c-1-17 11-26 26-26s27 9 26 26c-6-7-14-11-26-11S30 33 24 40z" fill="${c}"/>`,
      curly: `<g fill="${c}"><circle cx="30" cy="30" r="9"/><circle cx="41" cy="22" r="9"/><circle cx="54" cy="20" r="9"/><circle cx="66" cy="25" r="9"/><circle cx="72" cy="35" r="7"/><circle cx="26" cy="38" r="6"/></g>`,
      buzz: `<path d="M26 38c0-14 10-23 24-23s24 9 24 23c-6-6-14-9-24-9s-18 3-24 9z" fill="${c}" opacity=".85"/>`,
      ponytail: `<path d="M24 40c-1-17 11-27 26-27s27 9 26 27c-6-8-14-12-26-12S30 32 24 40z" fill="${c}"/>`
    }[av.h] || '';
    return [back, front];
  }
  function hatSvg(id, crew) {
    switch (id) {
      case 'cap': return `<path d="M24 34c0-13 11-21 26-21s26 8 26 21z" fill="${crew}"/><path d="M48 32h32c3 0 3 5-1 5H48z" fill="${shade(crew, .75)}"/><circle cx="50" cy="13" r="2.5" fill="${shade(crew, .7)}"/>`;
      case 'beanie': return `<path d="M24 36c0-14 11-23 26-23s26 9 26 23z" fill="${crew}"/><rect x="22" y="31" width="56" height="8" rx="4" fill="${shade(crew, .75)}"/><circle cx="50" cy="11" r="6" fill="#fff"/>`;
      case 'band': return `<rect x="23" y="28" width="54" height="7" rx="3.5" fill="${crew}"/><path d="M75 31l9 3-8 4z" fill="${crew}"/>`;
      case 'helmet': return `<path d="M22 37c0-15 12-25 28-25s28 10 28 25z" fill="${crew}"/><path d="M33 17l4 18M45 13l1 21M57 13l-1 21M68 17l-4 18" stroke="${shade(crew, .7)}" stroke-width="3"/><rect x="20" y="34" width="60" height="5" rx="2.5" fill="#333"/>`;
      case 'bunny': return `<path d="M36 22c-6-14-4-24 1-24s7 10 5 24z" fill="#fff" stroke="#e6d7e0" stroke-width="2"/><path d="M60 22c-2-14 0-24 5-24s7 10 1 24z" fill="#fff" stroke="#e6d7e0" stroke-width="2"/><path d="M38 20c-2-8-2-14 0-16M62 20c2-8 2-14 0-16" stroke="#f4b6cc" stroke-width="3"/>`;
      case 'halo': return `<ellipse cx="50" cy="9" rx="17" ry="5" fill="none" stroke="#ffd54a" stroke-width="4"/>`;
      case 'crown': return `<path d="M30 30 33 10l9 10 8-13 8 13 9-10 3 20z" fill="#f6c12d" stroke="#d99a00" stroke-width="2" stroke-linejoin="round"/><circle cx="50" cy="20" r="3" fill="#e5484d"/><circle cx="38" cy="22" r="2" fill="#3b82f6"/><circle cx="62" cy="22" r="2" fill="#22b573"/>`;
      case 'flame': return `<path d="M26 36c-4-14 4-22 8-26 0 7 3 9 5 9-1-9 6-15 11-19-1 8 3 11 6 12 1-6 5-9 9-10-2 6 1 9 4 12 3 6 1 14-1 22-6-7-14-10-24-10s-17 4-18 10z" fill="#ff6a2a"/><path d="M34 34c0-8 6-12 8-16 1 5 4 6 6 6 1-5 5-8 8-10-1 6 2 9 4 11 2 4 1 8 0 11-5-4-10-5-14-5s-9 1-12 3z" fill="#ffc14a"/>`;
      case 'viking': return `<path d="M24 36c0-14 11-23 26-23s26 9 26 23z" fill="#8d97a3"/><rect x="22" y="31" width="56" height="7" rx="3" fill="#6b7480"/><path d="M24 30C14 26 10 16 12 6c4 8 9 13 16 16zM76 30c10-4 14-14 12-24-4 8-9 13-16 16z" fill="#f3ead7" stroke="#cbbf9f" stroke-width="2"/>`;
      case 'tophat': return `<rect x="34" y="-2" width="32" height="28" rx="3" fill="#1f1d24"/><rect x="34" y="18" width="32" height="5" fill="${crew}"/><rect x="24" y="25" width="52" height="6" rx="3" fill="#1f1d24"/>`;
      case 'chef': return `<g fill="#fff" stroke="#e5e2dc" stroke-width="2"><circle cx="38" cy="14" r="9"/><circle cx="50" cy="9" r="10"/><circle cx="62" cy="14" r="9"/><rect x="31" y="16" width="38" height="16" rx="3"/></g>`;
      default: return '';
    }
  }
  function topSvg(id, crew, skin) {
    const neck = `<rect x="44" y="62" width="12" height="8" fill="${shade(skin, .9)}"/>`;
    switch (id) {
      case 'hoodie': return neck + `<path d="M18 100c0-20 13-32 32-32s32 12 32 32z" fill="${crew}"/><path d="M34 70c4 8 10 11 16 11s12-3 16-11" fill="none" stroke="${shade(crew, .7)}" stroke-width="4"/><path d="M45 80v10M55 80v10" stroke="#fff" stroke-width="2"/>`;
      case 'jersey': return neck + `<path d="M18 100c0-20 13-32 32-32s32 12 32 32z" fill="#fff"/><path d="M18 100c0-12 5-21 12-26l4 26z M82 100c0-12-5-21-12-26l-4 26z" fill="${crew}"/><text x="50" y="96" text-anchor="middle" font-size="16" font-weight="900" fill="${crew}" font-family="system-ui">7</text>`;
      case 'track': return neck + `<path d="M18 100c0-20 13-32 32-32s32 12 32 32z" fill="${shade(crew, .8)}"/><path d="M50 68v32" stroke="#fff" stroke-width="2"/><path d="M27 78l-5 22M73 78l5 22" stroke="#fff" stroke-width="4"/>`;
      case 'vest': return neck + `<path d="M18 100c0-20 13-32 32-32s32 12 32 32z" fill="#7a8794"/><path d="M30 74l6 26h28l6-26c-6-4-12-6-20-6s-14 2-20 6z" fill="#d6f23a"/><path d="M33 88h34" stroke="#c4c9cf" stroke-width="4"/>`;
      case 'cape': return `<path d="M24 74c-8 10-10 20-12 26h76c-2-6-4-16-12-26z" fill="#e5484d"/>` + neck + `<path d="M22 100c0-19 12-31 28-31s28 12 28 31z" fill="${crew}"/><path d="M42 82l8-6 8 6-8 10z" fill="#f6c12d"/>`;
      case 'armor': return neck + `<path d="M18 100c0-20 13-32 32-32s32 12 32 32z" fill="#a9b3bf"/><path d="M18 100c0-14 6-24 14-28l6 28zM82 100c0-14-6-24-14-28l-6 28z" fill="#8792a0"/><path d="M50 74v26M40 84h20" stroke="#6b7480" stroke-width="3"/>`;
      case 'suit': return neck + `<path d="M18 100c0-20 13-32 32-32s32 12 32 32z" fill="#232733"/><path d="M42 69l8 14 8-14z" fill="#fff"/><path d="M47 76h6l-1 12h-4z" fill="${crew}"/>`;
      default: return neck + `<path d="M18 100c0-20 13-32 32-32s32 12 32 32z" fill="${crew}"/><path d="M40 69c3 5 6 7 10 7s7-2 10-7" fill="none" stroke="${shade(crew, .75)}" stroke-width="3"/>`;
    }
  }
  function extraSvg(id, crew) {
    switch (id) {
      case 'shades': return `<rect x="31" y="40" width="15" height="9" rx="4" fill="#1b1b1f"/><rect x="54" y="40" width="15" height="9" rx="4" fill="#1b1b1f"/><path d="M46 43h8" stroke="#1b1b1f" stroke-width="2"/><path d="M34 42l4 0" stroke="#fff" stroke-width="1.5" opacity=".6"/>`;
      case 'phones': return `<path d="M22 46c0-18 12-28 28-28s28 10 28 28" fill="none" stroke="#1b1b1f" stroke-width="4"/><rect x="17" y="40" width="9" height="14" rx="4" fill="${crew}"/><rect x="74" y="40" width="9" height="14" rx="4" fill="${crew}"/>`;
      case 'medal': return `<path d="M44 68l6 12 6-12" fill="none" stroke="#3b82f6" stroke-width="4"/><circle cx="50" cy="86" r="7" fill="#f6c12d" stroke="#d99a00" stroke-width="2"/>`;
      case 'bottle': return `<rect x="76" y="74" width="10" height="20" rx="4" fill="#5bc0f8"/><rect x="78" y="70" width="6" height="5" rx="1" fill="#2a7fb8"/>`;
      case 'wings': return `<path d="M20 80C4 74 0 60 4 52c6 8 12 12 20 14zM80 80c16-6 20-20 16-28-6 8-12 12-20 14z" fill="#fff" stroke="#dfe6ee" stroke-width="2"/>`;
      case 'scarf': return `<path d="M34 66c10 6 22 6 32 0l2 7c-12 6-24 6-36 0z" fill="#e5484d"/><path d="M58 70l4 18-7 1-3-17z" fill="#c23a3e"/>`;
      default: return '';
    }
  }
  function svg(av, crew = '#f2692a', opts = {}) {
    av = Object.assign({s: 1, h: 'short', c: 0, hat: 'none', top: 'tee', x: 'nox'}, av || {});
    const skin = SKIN[av.s % SKIN.length], hc = HAIRC[av.c % HAIRC.length], [hb, hf] = hair(av, hc);
    const hidesHair = ['helmet', 'beanie', 'viking', 'tophat', 'chef', 'flame'].includes(av.hat);
    const face = `<ellipse cx="50" cy="44" rx="26" ry="25" fill="${skin}"/><ellipse cx="24" cy="46" rx="4" ry="6" fill="${shade(skin, .92)}"/><ellipse cx="76" cy="46" rx="4" ry="6" fill="${shade(skin, .92)}"/>
      <ellipse cx="40" cy="45" rx="5.5" ry="6.5" fill="#fff"/><ellipse cx="60" cy="45" rx="5.5" ry="6.5" fill="#fff"/><circle cx="41" cy="46" r="3.6" fill="#2b2230"/><circle cx="61" cy="46" r="3.6" fill="#2b2230"/><circle cx="42.3" cy="44.6" r="1.3" fill="#fff"/><circle cx="62.3" cy="44.6" r="1.3" fill="#fff"/>
      <ellipse cx="33" cy="54" rx="4" ry="2.5" fill="#ff8a8a" opacity=".35"/><ellipse cx="67" cy="54" rx="4" ry="2.5" fill="#ff8a8a" opacity=".35"/><path d="M44 57c3 3.5 9 3.5 12 0" fill="none" stroke="#7a3b2e" stroke-width="2.4" stroke-linecap="round"/>`;
    const bg = opts.bg === false ? '' : `<circle cx="50" cy="50" r="50" fill="${opts.bg || shade(crew, 1.0)}" opacity="${opts.bg ? 1 : .16}"/>`;
    return `<svg viewBox="0 ${opts.full ? -8 : 0} 100 ${opts.full ? 108 : 100}" xmlns="http://www.w3.org/2000/svg" class="avsvg">${bg}${av.x === 'wings' ? extraSvg('wings', crew) : ''}${topSvg(av.top, crew, skin)}${hidesHair ? '' : hb}${face}${hidesHair ? '' : hf}${hatSvg(av.hat, crew)}${av.x !== 'wings' ? extraSvg(av.x, crew) : ''}</svg>`;
  }
  function random() { const h = Math.floor(Math.random() * 1e9); return {s: h % 6, h: HAIR[(h >> 3) % HAIR.length], c: (h >> 6) % 5, hat: ['none', 'cap', 'beanie'][(h >> 9) % 3], top: ['tee', 'hoodie'][(h >> 12) % 2], x: ['nox', 'shades'][(h >> 14) % 2]}; }
  window.AV = {SKIN, HAIRC, HAIR, ITEMS, PACKS, svg, forName, random};
})();
