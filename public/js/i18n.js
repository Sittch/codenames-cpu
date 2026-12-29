// The interface in other languages. The English text is the key, so a missing translation
// shows in English. public/i18n/ has one file per language: { "English": "translation" }.

/** code: [own name, the word pack that goes with it] */
export const MENUS = {
  en: ['English', 'eng'], ar: ['العربية', 'ara'], de: ['Deutsch', 'deu'],
  es: ['Español', 'spa'], fr: ['Français', 'fra'],
  hi: ['हिन्दी', 'hin'], id: ['Bahasa Indonesia', 'ind'], it: ['Italiano', 'ita'], ja: ['日本語', 'jpn'],
  ko: ['한국어', 'kor'], pl: ['Polski', 'pol'], pt: ['Português', 'por'],
  ru: ['Русский', 'rus'], tr: ['Türkçe', 'tur'],
  uk: ['Українська', 'ukr'], vi: ['Tiếng Việt', 'vie'], 'zh-Hans': ['简体中文', 'zho-Hans'], 'zh-Hant': ['繁體中文', 'zho-Hant'],
};
const RTL = new Set(['ar']);

let dict = {};
export let menu = 'en';

/** Translate, filling in {name}s. The result is not escaped. */
export function t(text, vars = {}) {
  return (dict[text] ?? text).replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
}

/** The menu language that suits a browser or word language, or null. */
export function menuFor(tag) {
  const byPack = Object.keys(MENUS).find((k) => MENUS[k][1] === tag);
  if (byPack) return byPack;
  const [base, ...rest] = tag.split('-');
  if (base === 'zh') return rest.some((r) => /^(hant|tw|hk|mo)$/i.test(r)) ? 'zh-Hant' : 'zh-Hans';
  if (base === 'zho') return null;
  return base in MENUS ? base : null;
}
export const browserMenu = () => (navigator.languages ?? [navigator.language]).map(menuFor).find(Boolean) ?? 'en';

const cache = new Map([['en', {}]]);
export async function setMenu(code) {
  if (!cache.has(code)) {
    const r = await fetch(`i18n/${code}.json`);
    if (!r.ok) throw new Error(`Could not load ${code} (${r.status})`);
    cache.set(code, await r.json());
  }
  dict = cache.get(code);
  menu = code;
  document.documentElement.lang = code;
  document.documentElement.dir = RTL.has(code) ? 'rtl' : 'ltr';
  for (const [key, set] of fixed) set(t(key));
}

const fixed = []; // [English, setter] for text that is part of the page itself
/** Remember the page's own text. Elements marked data-t are one message, markup and all; data-own fill themselves in. */
export function collect(root) {
  const tidy = (s) => s.replace(/\s+/g, ' ').trim();
  (function walk(el) {
    if (el.nodeType === 3) {
      const key = tidy(el.data);
      if (!/\p{L}/u.test(key)) return;
      const [, before, after] = el.data.match(/^(\s*)[^]*?(\s*)$/);
      fixed.push([key, (s) => { el.data = before + s + after; }]);
      return;
    }
    if (el.nodeType !== 1 || el.matches('svg, script')) return;
    for (const a of ['aria-label', 'placeholder']) {
      if (el.hasAttribute(a)) { const key = el.getAttribute(a); fixed.push([key, (s) => el.setAttribute(a, s)]); }
    }
    if ('own' in el.dataset) return;
    if ('t' in el.dataset) { fixed.push([tidy(el.innerHTML), (s) => { el.innerHTML = s; }]); return; }
    for (const c of el.childNodes) walk(c);
  }(root));
  return fixed.map(([key]) => key);
}
