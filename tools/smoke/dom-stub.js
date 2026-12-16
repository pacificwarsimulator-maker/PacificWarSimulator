// UIスモーク用DOMスタブ（Nodeで ui/strategic-app.js・ui/tactical-app.js 本体を実行するため）
// 方針: 実HTML（strategic.html / index.html）の静的id・data属性を種付けし、
// innerHTML 代入で生成された要素も id 登録する。HTMLに無いidは null を返すため、
// 「appが参照するidが画面に存在しない」欠陥も検出できる。描画は canvas ctx の
// no-op プロキシで受ける（ピクセル検証はしない。表示条件・配線の検証が目的）。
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

class El {
  constructor(tag = 'div', id = '') {
    this.tagName = String(tag).toUpperCase();
    this.id = id;
    this._html = '';
    this.textContent = '';
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.style = {};
    this.dataset = {};
    this._attrs = {};
    this._desc = [];
    this._listeners = {};
    this.parentElement = null;
    this.scrollTop = 0;
    this.onclick = null;
    this.onchange = null;
    this.options = [];
    this.children = [];
    this.width = 0;
    this.height = 0;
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
  set innerHTML(v) {
    // 旧描画のid登録を外す（消えたボタンが残って配線先になる誤検出防止）
    for (const el of this._desc) if (el.id && registry.get(el.id) === el) registry.delete(el.id);
    this._html = String(v);
    this._desc = parseHtml(this._html, this);
    this.options = this._desc.filter((e) => e.tagName === 'OPTION').map((e) => ({ value: e.value }));
    if (this.tagName === 'SELECT' && this.options.length && !this.options.some((o) => o.value === this.value)) {
      const sel = this._desc.find((e) => e.tagName === 'OPTION' && 'selected' in e._attrs);
      this.value = sel ? sel.value : this.options[0].value;
    }
  }
  get innerHTML() { return this._html; }
  setAttribute(k, v) { this._attrs[k] = String(v); if (k === 'id') { this.id = String(v); registry.set(this.id, this); } }
  getAttribute(k) {
    if (k in this._attrs) return this._attrs[k];
    if (k.startsWith('data-')) { const v = this.dataset[camel(k.slice(5))]; return v === undefined ? null : v; }
    return null;
  }
  addEventListener(t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); }
  removeEventListener() {}
  dispatch(t) {
    const ev = { target: this, preventDefault() {}, stopPropagation() {} };
    if (t === 'click' && this.onclick) this.onclick(ev);
    if (t === 'change' && this.onchange) this.onchange(ev);
    (this._listeners[t] || []).forEach((fn) => fn(ev));
  }
  click() { if (!this.disabled) this.dispatch('click'); }
  appendChild(c) { this.children.push(c); c.parentElement = this; if (c.id) registry.set(c.id, c); return c; }
  remove() {
    if (this.id && registry.get(this.id) === this) registry.delete(this.id);
    for (const el of this._desc) if (el.id && registry.get(el.id) === el) registry.delete(el.id);
    if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
  }
  contains(el) { return el === this || this._desc.includes(el) || this.children.some((c) => c.contains(el)); }
  closest(sel) { let el = this; while (el) { if (queryAll([el], sel).length) return el; el = el.parentElement; } return null; }
  querySelectorAll(sel) {
    const pool = [...this._desc];
    for (const c of this.children) pool.push(c, ...c._desc);
    return queryAll([...new Set(pool)], sel);
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  getBoundingClientRect() { return { width: 800, height: 500, left: 0, top: 0, right: 800, bottom: 500 }; }
  getContext() { return ctxStub; }
  focus() {}
  scrollIntoView() {}
}

function parseHtml(html, parent) {
  const out = [];
  const re = /<(\w+)((?:[^>"']|"[^"]*")*)>/g;
  let m;
  while ((m = re.exec(html))) {
    const tag = m[1];
    if (tag === 'br') continue;
    const el = new El(tag);
    el.parentElement = parent;
    for (const am of m[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g)) {
      const k = am[1], v = am[2] ?? '';
      el._attrs[k] = v;
      if (k === 'id') { el.id = v; registry.set(v, el); }
      else if (k === 'class') el.className = v;
      else if (k === 'disabled') el.disabled = true;
      else if (k === 'checked') el.checked = true;
      else if (k === 'value') el.value = v;
      else if (k.startsWith('data-')) el.dataset[camel(k.slice(5))] = v;
    }
    out.push(el);
  }
  return out;
}

function queryAll(els, sel) {
  sel = String(sel).trim();
  const sp = sel.indexOf(' ');
  if (sel.startsWith('#') && sp > 0) {
    const host = registry.get(sel.slice(1, sp));
    return host ? host.querySelectorAll(sel.slice(sp + 1)) : [];
  }
  if (sel.startsWith('[')) {
    const attr = sel.slice(1, sel.indexOf(']'));
    return els.filter((e) => attr in e._attrs);
  }
  if (sel.startsWith('.')) {
    const parts = sel.slice(1).split('.');
    return els.filter((e) => parts.every((p) => e._cls.has(p)));
  }
  if (sel.startsWith('#')) return els.filter((e) => e.id === sel.slice(1));
  return els.filter((e) => e.tagName === sel.toUpperCase());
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

// 実HTMLの静的要素を種付けして画面を初期状態へ戻す（シナリオごとの再起動用）
function resetDom(root, htmlFile) {
  registry.clear();
  bodyEl = new El('body');
  const html = fs.readFileSync(path.join(root, htmlFile), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
  for (const el of parseHtml(html, bodyEl)) {
    if (el.id && registry.get(el.id) !== el && !el._fromHtml) { /* parseHtmlが登録済み */ }
  }
  for (const el of registry.values()) if (!el.parentElement) el.parentElement = bodyEl;
  global.document.body = bodyEl;
  return registry;
}

function installDomStub(root) {
  global.window = globalThis;
  global.localStorage = makeStore();
  global.sessionStorage = makeStore();
  global.location = { href: '', replace(u) { this.href = u; } };
  global.requestAnimationFrame = () => 0;
  global.cancelAnimationFrame = () => {};
  global.devicePixelRatio = 1;
  global.innerWidth = 800;
  global.innerHeight = 500;
  global.addEventListener = () => {};
  global.removeEventListener = () => {};
  bodyEl = new El('body');
  global.document = {
    getElementById: (id) => registry.get(id) || null,
    querySelector: (sel) => global.document.querySelectorAll(sel)[0] || null,
    querySelectorAll: (sel) => {
      const pool = [...registry.values()];
      for (const el of [...registry.values()]) pool.push(...el._desc);
      if (bodyEl) for (const c of bodyEl.children) pool.push(c, ...c._desc);
      return queryAll([...new Set(pool)], sel);
    },
    addEventListener: () => {},
    createElement: (tag) => new El(tag),
    body: bodyEl,
    documentElement: new El('html'),
    visibilityState: 'visible',
    fullscreenElement: null
  };
  return { resetDom: (htmlFile) => resetDom(root, htmlFile), registry, El };
}

module.exports = { installDomStub };
