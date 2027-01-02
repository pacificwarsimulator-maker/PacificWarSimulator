// UIスモーク用DOMスタブ（Nodeで ui/strategic-app.js・ui/tactical-app.js 本体を実行するため）
// 方針: 実HTML（strategic.html / index.html）の静的id・data属性を種付けし、
// innerHTML 代入で生成された要素も id 登録する。HTMLに無いidは null を返すため、
// 「appが参照するidが画面に存在しない」欠陥も検出できる。描画は canvas ctx の
// no-op プロキシで受ける（ピクセル検証はしない。表示条件・配線の検証が目的）。
// parseHtml は親子関係を保持し、要素の querySelector(All) は子孫だけを返す。
// セレクタは タグ/#id/.class/[attr]/[attr="値"]/:checked と子孫・子結合子に対応する。
'use strict';
const fs = require('fs');
const path = require('path');

const registry = new Map();
let bodyEl = null;

const ctxStub = new Proxy({
  canvas: null,
  measureText: () => ({ width: 10 }),
  createLinearGradient: () => ({ addColorStop() {} }),
  createRadialGradient: () => ({ addColorStop() {} }),
  getImageData: () => ({ data: [] })
}, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true });

const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const VOID_TAGS = new Set(['BR', 'INPUT', 'IMG', 'HR', 'META', 'LINK', 'SOURCE', 'WBR', 'COL', 'AREA', 'BASE', 'EMBED', 'TRACK']);
const decodeEntities = (s) => String(s)
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&');

function parseStyleAttr(el, cssText) {
  for (const decl of String(cssText).split(';')) {
    const i = decl.indexOf(':');
    if (i <= 0) continue;
    el.style[camel(decl.slice(0, i).trim())] = decl.slice(i + 1).trim();
  }
}

// ---- セレクタエンジン ----
function splitTopLevel(sel, onComma) {
  const parts = [];
  let depth = 0, quote = null, cur = '';
  for (const ch of sel) {
    if (quote) { cur += ch; if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '[' || ch === '(') depth++;
    if (ch === ']' || ch === ')') depth--;
    if (depth === 0 && onComma && ch === ',') { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}

function parseCompound(text) {
  const compound = { tag: null, id: null, classes: [], attrs: [], pseudos: [] };
  let rest = text;
  const tagMatch = rest.match(/^(\*|[a-zA-Z][\w-]*)/);
  if (tagMatch) { compound.tag = tagMatch[1].toUpperCase(); rest = rest.slice(tagMatch[1].length); }
  while (rest) {
    let m;
    if ((m = rest.match(/^#([\w-]+)/))) compound.id = m[1];
    else if ((m = rest.match(/^\.([\w-]+)/))) compound.classes.push(m[1]);
    else if ((m = rest.match(/^\[([\w-]+)(?:\s*([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]]+?)))?\]/))) {
      compound.attrs.push({ name: m[1], op: m[2] || null, value: m[3] ?? m[4] ?? (m[5] !== undefined ? m[5].trim() : null) });
    } else if ((m = rest.match(/^:([\w-]+)(?:\(([^)]*)\))?/))) compound.pseudos.push({ name: m[1], arg: m[2] });
    else throw new Error(`dom-stub: 未対応セレクタ "${text}"`);
    rest = rest.slice(m[0].length);
  }
  return compound;
}

function parseComplex(sel) {
  // 子孫（空白）と子（>）結合子で分割する（[]・()・引用符の中の空白は除く）
  const tokens = [];
  let depth = 0, quote = null, cur = '';
  const push = () => { if (cur.trim()) tokens.push(cur.trim()); cur = ''; };
  for (const ch of sel) {
    if (quote) { cur += ch; if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '[' || ch === '(') depth++;
    if (ch === ']' || ch === ')') depth--;
    if (depth === 0 && ch === '>') { push(); tokens.push('>'); continue; }
    if (depth === 0 && /\s/.test(ch)) { push(); continue; }
    cur += ch;
  }
  push();
  const parts = [];
  let combinator = null;
  for (const tok of tokens) {
    if (tok === '>') { combinator = '>'; continue; }
    parts.push({ compound: parseCompound(tok), combinator: parts.length ? (combinator || ' ') : null });
    combinator = null;
  }
  return parts;
}

function matchCompound(el, compound) {
  if (compound.tag && compound.tag !== '*' && el.tagName !== compound.tag) return false;
  if (compound.id !== null && el.id !== compound.id) return false;
  if (!compound.classes.every((c) => el._cls.has(c))) return false;
  for (const attr of compound.attrs) {
    const v = el.getAttribute(attr.name);
    if (v === null) return false;
    if (!attr.op) continue;
    const val = String(v);
    if (attr.op === '=' && val !== attr.value) return false;
    if (attr.op === '~=' && !val.split(/\s+/).includes(attr.value)) return false;
    if (attr.op === '|=' && val !== attr.value && !val.startsWith(`${attr.value}-`)) return false;
    if (attr.op === '^=' && !val.startsWith(attr.value)) return false;
    if (attr.op === '$=' && !val.endsWith(attr.value)) return false;
    if (attr.op === '*=' && !val.includes(attr.value)) return false;
  }
  for (const pseudo of compound.pseudos) {
    if (pseudo.name === 'checked') { if (!el.checked) return false; }
    else if (pseudo.name === 'disabled') { if (!el.disabled) return false; }
    else if (pseudo.name === 'enabled') { if (el.disabled) return false; }
    else if (pseudo.name === 'not') { if (matchCompound(el, parseCompound(pseudo.arg))) return false; }
    else throw new Error(`dom-stub: 未対応の疑似クラス :${pseudo.name}`);
  }
  return true;
}

function matchComplex(el, parts) {
  let i = parts.length - 1;
  if (!matchCompound(el, parts[i].compound)) return false;
  let cur = el;
  while (i > 0) {
    const combinator = parts[i].combinator;
    i--;
    if (combinator === '>') {
      cur = cur.parentElement;
      if (!cur || !matchCompound(cur, parts[i].compound)) return false;
    } else {
      let anc = cur.parentElement;
      while (anc && !matchCompound(anc, parts[i].compound)) anc = anc.parentElement;
      if (!anc) return false;
      cur = anc;
    }
  }
  return true;
}

function matchesSelector(el, sel) {
  return splitTopLevel(String(sel), true).some((complex) => matchComplex(el, parseComplex(complex)));
}

function descendantsOf(el) {
  const out = [];
  const walk = (node) => { for (const c of node.children) { out.push(c); walk(c); } };
  walk(el);
  return out;
}

class El {
  constructor(tag = 'div', id = '') {
    this.tagName = String(tag).toUpperCase();
    this.id = id;
    this._html = '';
    this._htmlSet = false;
    this._innerRaw = null;
    this._outerRaw = null;
    this._text = '';
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.hidden = false;
    this.selected = false;
    this.style = {};
    this.dataset = {};
    this._attrs = {};
    this._listeners = {};
    this.parentElement = null;
    this.children = [];
    this.scrollTop = 0;
    this.scrollLeft = 0;
    this.offsetTop = 0;
    this.offsetLeft = 0;
    this.offsetWidth = 0;
    this.offsetHeight = 0;
    this.clientWidth = 800;
    this.clientHeight = 500;
    this.scrollWidth = 800;
    this.scrollHeight = 500;
    this.selectionStart = 0;
    this.selectionEnd = 0;
    this.options = [];
    this.width = 0;
    this.height = 0;
    this._cls = new Set();
    this.className = '';
  }
  get className() { return [...this._cls].join(' '); }
  set className(v) {
    this._cls = new Set(String(v || '').split(/\s+/).filter(Boolean));
    const s = this._cls;
    this.classList = {
      add: (...c) => c.forEach((x) => s.add(x)),
      remove: (...c) => c.forEach((x) => s.delete(x)),
      toggle: (c, f) => { const on = f === undefined ? !s.has(c) : Boolean(f); if (on) s.add(c); else s.delete(c); return on; },
      contains: (c) => s.has(c)
    };
  }
  get _desc() { return descendantsOf(this); }
  get childNodes() { return this.children; }
  get firstChild() { return this.children[0] || null; }
  get lastChild() { return this.children[this.children.length - 1] || null; }
  get parentNode() { return this.parentElement; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) {
    // 実ブラウザでは削除された要素のフォーカスはbodyへ落ちる（監査2026-12-31）
    if (global.document?.activeElement && global.document.activeElement !== this
      && descendantsOf(this).includes(global.document.activeElement)) {
      global.document.activeElement = bodyEl;
    }
    for (const el of descendantsOf(this)) if (el.id && registry.get(el.id) === el) registry.delete(el.id);
    this.children = [];
    this._text = String(v ?? '');
    this._html = '';
    this._htmlSet = false;
    this._innerRaw = null;
  }
  set innerHTML(v) {
    if (global.document?.activeElement && global.document.activeElement !== this
      && descendantsOf(this).includes(global.document.activeElement)) {
      global.document.activeElement = bodyEl;
    }
    // 旧描画のid登録を外す（消えたボタンが残って配線先になる誤検出防止）
    for (const el of descendantsOf(this)) if (el.id && registry.get(el.id) === el) registry.delete(el.id);
    this._html = String(v);
    this._htmlSet = true;
    this._innerRaw = null;
    this._text = '';
    this.children = parseHtml(this._html, this);
    const desc = descendantsOf(this);
    this.options = desc.filter((e) => e.tagName === 'OPTION').map((e) => ({ value: e.value }));
    if (this.tagName === 'SELECT' && this.options.length && !this.options.some((o) => o.value === this.value)) {
      const sel = desc.find((e) => e.tagName === 'OPTION' && 'selected' in e._attrs);
      this.value = sel ? sel.value : this.options[0].value;
    }
  }
  get innerHTML() {
    if (this._htmlSet) return this._html;
    if (this._innerRaw !== null) return this._innerRaw;
    return this.children.map((c) => c.outerHTML).join('');
  }
  get outerHTML() {
    if (this._outerRaw !== null && !this._htmlSet) return this._outerRaw;
    const tag = this.tagName.toLowerCase();
    const attrs = { ...this._attrs };
    if (this.id) attrs.id = this.id;
    if (this.className) attrs.class = this.className;
    const attrText = Object.entries(attrs).map(([k, v]) => ` ${k}="${v}"`).join('');
    if (VOID_TAGS.has(this.tagName)) return `<${tag}${attrText}>`;
    return `<${tag}${attrText}>${this.innerHTML || this._text}</${tag}>`;
  }
  setAttribute(k, v) {
    const value = String(v);
    this._attrs[k] = value;
    if (k === 'id') { this.id = value; registry.set(this.id, this); }
    else if (k === 'class') this.className = value;
    else if (k === 'style') parseStyleAttr(this, value);
    else if (k === 'hidden') this.hidden = true;
    else if (k === 'disabled') this.disabled = true;
    else if (k === 'checked') this.checked = true;
    else if (k === 'value') this.value = value;
    else if (k.startsWith('data-')) this.dataset[camel(k.slice(5))] = value;
  }
  getAttribute(k) {
    if (k in this._attrs) return this._attrs[k];
    if (k === 'id') return this.id || null;
    if (k === 'class') return this.className || null;
    if (k === 'style') {
      const entries = Object.entries(this.style).filter(([key]) => key !== 'cssText');
      if (this.style.cssText) return this.style.cssText;
      return entries.length ? entries.map(([key, v]) => `${key}: ${v};`).join(' ') : null;
    }
    if (k.startsWith('data-')) { const v = this.dataset[camel(k.slice(5))]; return v === undefined ? null : String(v); }
    return null;
  }
  hasAttribute(k) { return this.getAttribute(k) !== null; }
  removeAttribute(k) {
    delete this._attrs[k];
    if (k === 'id') { if (registry.get(this.id) === this) registry.delete(this.id); this.id = ''; }
    else if (k === 'class') this.className = '';
    else if (k === 'hidden') this.hidden = false;
    else if (k === 'disabled') this.disabled = false;
    else if (k === 'checked') this.checked = false;
    else if (k.startsWith('data-')) delete this.dataset[camel(k.slice(5))];
  }
  addEventListener(t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); }
  removeEventListener(t, fn) {
    if (this._listeners[t]) this._listeners[t] = this._listeners[t].filter((f) => f !== fn);
  }
  dispatch(t, props = {}) {
    const ev = {
      type: t, target: this, currentTarget: null, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this._stopped = true; },
      stopImmediatePropagation() { this._stopped = true; this._immediate = true; },
      ...props
    };
    // バブリング: 自分→祖先の順に on<type> と addEventListener を呼ぶ
    let node = this;
    while (node) {
      ev.currentTarget = node;
      const handler = node[`on${t}`];
      if (typeof handler === 'function') handler.call(node, ev);
      if (!ev._immediate) {
        for (const fn of [...(node._listeners[t] || [])]) {
          fn.call(node, ev);
          if (ev._immediate) break;
        }
      }
      if (ev._stopped) break;
      node = node.parentElement;
    }
    return ev;
  }
  dispatchEvent(ev) { return this.dispatch(ev?.type || 'click', ev || {}); }
  isHiddenChain() {
    let node = this;
    while (node) {
      if (node.hidden) return true;
      if (node._cls?.has('hidden')) return true;
      // style.display への明示代入（''で解除含む）を静的style属性より優先する
      let display;
      if (node.style?.cssText !== undefined) display = node.style.cssText.match(/display\s*:\s*([^;]+)/)?.[1]?.trim();
      else if (node.style && 'display' in node.style) display = node.style.display;
      else display = node._attrs.style?.match(/display\s*:\s*([^;]+)/)?.[1]?.trim();
      if (display === 'none') return true;
      node = node.parentElement;
    }
    return false;
  }
  click() {
    if (this.disabled || this.isHiddenChain()) return;
    const type = String(this.type || this._attrs.type || '').toLowerCase();
    const isCheckbox = this.tagName === 'INPUT' && type === 'checkbox';
    const isRadio = this.tagName === 'INPUT' && type === 'radio';
    if (isCheckbox) this.checked = !this.checked;
    if (isRadio) this.checked = true;
    const ev = this.dispatch('click');
    if ((isCheckbox || isRadio) && !ev.defaultPrevented) {
      this.dispatch('input');
      this.dispatch('change');
    }
  }
  appendChild(c) {
    if (c.parentElement) c.parentElement.children = c.parentElement.children.filter((x) => x !== c);
    this.children.push(c);
    c.parentElement = this;
    if (c.id) registry.set(c.id, c);
    for (const el of descendantsOf(c)) if (el.id) registry.set(el.id, el);
    return c;
  }
  append(...nodes) { nodes.forEach((n) => this.appendChild(n)); }
  prepend(...nodes) { nodes.reverse().forEach((n) => this.insertBefore(n, this.children[0] || null)); }
  insertBefore(c, ref) {
    if (!ref) return this.appendChild(c);
    if (c.parentElement) c.parentElement.children = c.parentElement.children.filter((x) => x !== c);
    const i = this.children.indexOf(ref);
    this.children.splice(i < 0 ? this.children.length : i, 0, c);
    c.parentElement = this;
    if (c.id) registry.set(c.id, c);
    return c;
  }
  removeChild(c) {
    this.children = this.children.filter((x) => x !== c);
    if (c.parentElement === this) c.parentElement = null;
    return c;
  }
  replaceChildren(...nodes) {
    for (const el of descendantsOf(this)) if (el.id && registry.get(el.id) === el) registry.delete(el.id);
    this.children = [];
    nodes.forEach((n) => this.appendChild(n));
  }
  remove() {
    if (this.id && registry.get(this.id) === this) registry.delete(this.id);
    for (const el of descendantsOf(this)) if (el.id && registry.get(el.id) === el) registry.delete(el.id);
    if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
    this.parentElement = null;
  }
  contains(el) { return el === this || descendantsOf(this).includes(el); }
  matches(sel) { return matchesSelector(this, sel); }
  closest(sel) { let el = this; while (el) { if (matchesSelector(el, sel)) return el; el = el.parentElement; } return null; }
  querySelectorAll(sel) { return descendantsOf(this).filter((el) => matchesSelector(el, sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  getBoundingClientRect() { return { width: 800, height: 500, left: 0, top: 0, right: 800, bottom: 500 }; }
  getContext() { return ctxStub; }
  focus() { if (this.disabled) return; if (global.document) global.document.activeElement = this; }
  blur() { if (global.document?.activeElement === this) global.document.activeElement = bodyEl; }
  scrollIntoView() {}
  scrollTo(x, y) {
    if (x && typeof x === 'object') {
      if (typeof x.top === 'number') this.scrollTop = x.top;
      if (typeof x.left === 'number') this.scrollLeft = x.left;
    } else {
      if (typeof x === 'number') this.scrollLeft = x;
      if (typeof y === 'number') this.scrollTop = y;
    }
  }
  scrollBy(x, y) {
    if (x && typeof x === 'object') { this.scrollTop += x.top || 0; this.scrollLeft += x.left || 0; }
    else { this.scrollLeft += x || 0; this.scrollTop += y || 0; }
  }
  setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; }
  select() { this.selectionStart = 0; this.selectionEnd = String(this.value || '').length; }
  setRangeText() {}
}

// HTML断片を親子ツリーとして解析し、最上位要素の配列を返す。
// id付き要素は registry へ登録する（実ブラウザの getElementById 相当）。
function parseHtml(html, parent) {
  const roots = [];
  const stack = []; // { el, openStart, openEnd }
  const re = /<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  let m, lastIndex = 0;
  const addText = (text) => {
    if (text && stack.length) stack[stack.length - 1].el._text += decodeEntities(text);
  };
  while ((m = re.exec(html))) {
    addText(html.slice(lastIndex, m.index));
    lastIndex = re.lastIndex;
    const [, closing, rawTag, attrText, selfClosing] = m;
    const tag = rawTag.toUpperCase();
    if (closing) {
      const i = stack.map((s) => s.el.tagName).lastIndexOf(tag);
      if (i >= 0) {
        while (stack.length > i) {
          const entry = stack.pop();
          entry.el._innerRaw = html.slice(entry.openEnd, m.index);
          entry.el._outerRaw = html.slice(entry.openStart, re.lastIndex);
        }
      }
      continue;
    }
    const el = new El(tag);
    const host = stack.length ? stack[stack.length - 1].el : parent;
    el.parentElement = host || null;
    if (stack.length) stack[stack.length - 1].el.children.push(el);
    else roots.push(el);
    for (const am of attrText.matchAll(/([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
      const k = am[1], v = am[2] ?? am[3] ?? am[4] ?? '';
      el._attrs[k] = v;
      if (k === 'id') { el.id = v; registry.set(v, el); }
      else if (k === 'class') el.className = v;
      else if (k === 'style') parseStyleAttr(el, v);
      else if (k === 'disabled') el.disabled = true;
      else if (k === 'checked') el.checked = true;
      else if (k === 'hidden') el.hidden = true;
      else if (k === 'selected') el.selected = true;
      else if (k === 'value') el.value = v;
      else if (k === 'type') el.type = v;
      else if (k.startsWith('data-')) el.dataset[camel(k.slice(5))] = v;
    }
    if (VOID_TAGS.has(tag) || selfClosing) {
      el._innerRaw = '';
      el._outerRaw = m[0];
    } else {
      stack.push({ el, openStart: m.index, openEnd: re.lastIndex });
    }
  }
  addText(html.slice(lastIndex));
  while (stack.length) {
    const entry = stack.pop();
    entry.el._innerRaw = html.slice(entry.openEnd);
    entry.el._outerRaw = html.slice(entry.openStart);
  }
  // value属性のない option はテキストが値になる
  const fixOptions = (els) => els.forEach((el) => {
    if (el.tagName === 'OPTION' && !('value' in el._attrs)) el.value = el.textContent.trim();
    fixOptions(el.children);
  });
  fixOptions(roots);
  return roots;
}

function makeStore() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear()
  };
}

let documentListeners = {};

// 実HTMLの静的要素を種付けして画面を初期状態へ戻す（シナリオごとの再起動用）
function resetDom(root, htmlFile) {
  registry.clear();
  documentListeners = {};
  bodyEl = new El('body');
  const html = fs.readFileSync(path.join(root, htmlFile), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
  bodyEl.children = parseHtml(html, bodyEl);
  for (const el of bodyEl.children) el.parentElement = bodyEl;
  global.document.body = bodyEl;
  global.document.activeElement = bodyEl;
  return registry;
}

function installDomStub(root) {
  global.window = globalThis;
  global.localStorage = makeStore();
  global.sessionStorage = makeStore();
  global.location = { href: '', hash: '', pathname: '/strategic.html', search: '',
    replace(u) { this.href = u; } };
  global.history = { replaceState(_state, _title, url) {
    if (typeof url === 'string') {
      global.location.href = url;
      const hashIdx = url.indexOf('#');
      global.location.hash = hashIdx >= 0 ? url.slice(hashIdx) : '';
    }
  } };
  // requestAnimationFrame のキュー消化は harness.js が差し替えて実行する
  global.requestAnimationFrame = () => 0;
  global.cancelAnimationFrame = () => {};
  global.devicePixelRatio = 1;
  global.innerWidth = 800;
  global.innerHeight = 500;
  global.addEventListener = () => {};
  global.removeEventListener = () => {};
  global.scrollTo = () => {};
  bodyEl = new El('body');
  global.document = {
    getElementById: (id) => registry.get(id) || null,
    querySelector: (sel) => global.document.querySelectorAll(sel)[0] || null,
    querySelectorAll: (sel) => {
      const pool = bodyEl ? descendantsOf(bodyEl) : [];
      const seen = new Set(pool);
      // id登録済みだが body 配下に無い要素（未接続コンテナ内の描画等）も拾う
      for (const el of registry.values()) {
        if (!seen.has(el)) { pool.push(el); seen.add(el); }
        for (const d of descendantsOf(el)) if (!seen.has(d)) { pool.push(d); seen.add(d); }
      }
      return pool.filter((el) => matchesSelector(el, sel));
    },
    addEventListener: (t, fn) => { (documentListeners[t] = documentListeners[t] || []).push(fn); },
    removeEventListener: (t, fn) => {
      if (documentListeners[t]) documentListeners[t] = documentListeners[t].filter((f) => f !== fn);
    },
    dispatchEvent: (ev) => { (documentListeners[ev?.type] || []).forEach((fn) => fn(ev)); return true; },
    createElement: (tag) => new El(tag),
    body: bodyEl,
    documentElement: new El('html'),
    activeElement: bodyEl,
    visibilityState: 'visible',
    fullscreenElement: null
  };
  return { resetDom: (htmlFile) => resetDom(root, htmlFile), registry, El };
}

module.exports = { installDomStub };
