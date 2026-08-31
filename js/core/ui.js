// ui.js — 通用 UI 组件：DOM 构建 / 表单绑定 / 搜索选择器 / 弹窗 / Toast / Tabs
(function () {
  // ---------- DOM 构建 ----------
  window.el = function (tag, attrs, ...children) {
    const n = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null) continue;
      if (k === 'class') n.className = v;
      else if (k === 'style') n.style.cssText = v;
      else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') n.innerHTML = v;
      else if (k in n && k !== 'type' && k !== 'value' || k === 'value' || k === 'placeholder' || k === 'title') try { n[k] = v; } catch { n.setAttribute(k, v); }
      else n.setAttribute(k, v);
    }
    for (const c of children.flat(Infinity)) {
      if (c == null || c === false) continue;
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return n;
  };

  const R = () => TW_STATE.markDirty();

  // ---------- 表单字段 ----------
  // 每个字段返回 {node}，修改对象属性并触发 markDirty；可传 onChange 做联动刷新
  function field(labelText, control, hint) {
    let hintNode = null;
    if (hint instanceof HTMLElement) hintNode = hint;
    else if (hint) hintNode = el('div', { class: 'hint ' + (hint.cls || '') }, hint.text != null ? hint.text : String(hint));
    return el('div', { class: 'field' },
      el('label', { class: 'f-label' }, labelText),
      control,
      hintNode);
  }

  function textInput(obj, key, opts = {}) {
    const i = el('input', {
      type: opts.type || 'text',
      value: obj[key] != null ? obj[key] : '',
      placeholder: opts.placeholder || '',
      oninput() {
        let v = this.value;
        if (opts.num) { v = parseFloat(v); if (isNaN(v)) v = 0; }
        obj[key] = v;
        (opts.onChange || R)();
      }
    });
    if (opts.min != null) i.min = opts.min;
    if (opts.max != null) i.max = opts.max;
    if (opts.step != null) i.step = opts.step;
    return i;
  }

  const numberInput = (obj, key, opts = {}) => textInput(obj, key, Object.assign({ type: 'number', num: true }, opts));

  function selectInput(obj, key, options, onChange2) {
    const sel = el('select', { onchange() { obj[key] = this.value; (onChange2 || R)(); } });
    for (const o of options) sel.appendChild(el('option', { value: String(o.v), selected: String(o.v) === String(obj[key]) }, o.label));
    if (!options.some(o => String(o.v) === String(obj[key])) && options.length) { // 兜底选第一项
      obj[key] = options[0].v; sel.value = String(options[0].v);
    }
    return sel;
  }

  function checkboxInput(obj, key, label, onChange2) {
    return el('label', { class: 'chk-line' },
      el('input', { type: 'checkbox', checked: !!obj[key], onchange() { obj[key] = this.checked; (onChange2 || R)(); } }),
      el('span', {}, label)
    );
  }

  function textareaInput(obj, key, opts = {}) {
    return el('textarea', {
      rows: opts.rows || 3,
      placeholder: opts.placeholder || '',
      oninput() { obj[key] = this.value; (opts.onChange || R)(); }
    }, obj[key] || '');
  }

  // 四格价值输入（铂金/金币/银币/铜币）
  function valueQuartet(obj, prefix = 'value') {
    const mk = (suffix, sym, tip) => field(sym + ' ' + tip,
      numberInput(obj, prefix + suffix, { min: 0, max: 999999, step: suffix === 'Cp' ? null : 1 }));
    const wrap = el('div', { class: 'form-grid', style: 'grid-template-columns:repeat(4,1fr);gap:10px' },
      mk('Pt', '🟣', '铂金币'), mk('Gp', '🟡', '金币'), mk('Sp', '⚪', '银币'), mk('Cp', '🟤', '铜币'));
    return wrap;
  }

  // 稀有度选择（带颜色预览）
  function raritySelect(obj, key) {
    const opts = VANILLA.rarities.map(r => ({ v: r.v, label: `${r.zh} (${r.n})` }));
    const holder = el('div');
    const sel = selectInput(obj, key, opts, () => { refreshSwatch(); R(); });
    const swatch = el('span', { class: 'tag tag-rarity' });
    function refreshSwatch() {
      const r = VANILLA.rarities.find(x => String(x.v) === String(obj[key]));
      swatch.textContent = r ? r.zh : '';
      swatch.style.background = r ? r.color : '';
      swatch.style.color = '#111';
    }
    refreshSwatch();
    holder.appendChild(el('div', { style: 'display:flex;gap:8px;align-items:center' }, sel, swatch));
    return holder;
  }

  // ---------- Tabs ----------
  function tabs(defs) {
    // defs: [{id,label,render(container)}]
    const head = el('div', { class: 'tabs' });
    const body = el('div');
    const stateV = { active: defs[0] && defs[0].id };
    defs.forEach(d => {
      const t = el('div', { class: 'tab' + (d.id === stateV.active ? ' active' : ''), onclick() {
        stateV.active = d.id;
        head.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
        t.classList.add('active');
        renderBody();
      } }, d.label);
      head.appendChild(t);
    });
    function renderBody() {
      body.innerHTML = '';
      AnimPlayer.stopAll();
      const d = defs.find(x => x.id === stateV.active);
      if (d) d.render(body);
    }
    renderBody();
    return el('div', {}, head, body);
  }

  // ---------- 搜索选择器 ----------
  // itemsProvider(): [{n,id,zh}] | 字符串数组自动包装
  // onSelect(name)回调写入状态。inputText 展示当前值。
  // 搜索规则：中文名 / 英文内部名（忽略空格与下划线）/ ID 数字，按相关度排序（完全匹配→前缀→包含）
  const ssNorm = s => String(s || '').toLowerCase().replace(/[\s_\-]/g, '');
  function ssScore(it, q, qNorm, qNum) {
    const zh = it.zh || '';
    const en = ssNorm(it.n);
    if (qNum !== null && it.id === qNum) return 0;              // ID 精确命中排最前
    if (zh === q || en === qNorm) return 1;                     // 名称完全相同
    if (zh.startsWith(q)) return 2;                             // 中文前缀
    if (en.startsWith(qNorm)) return 3;                         // 英文前缀
    if (zh.includes(q)) return 4;                               // 中文包含
    if (en.includes(qNorm)) return 5;                           // 英文包含
    if (qNum !== null && String(it.id).includes(String(qNum))) return 6;
    return -1;                                                  // 不匹配
  }
  function searchSelect(currentName, itemsProvider, onPick, placeholder = '输入以搜索…（中文名 / 英文名 / ID）') {
    const input = el('input', { type: 'text', autocomplete: 'off', placeholder });
    const dd = el('div', { class: 'searchsel-dropdown' });
    const wrap = el('div', { class: 'searchsel' }, el('div', { class: 'searchsel-input-wrap' }, input), dd);

    let list = [];
    function allItems() {
      const raw = itemsProvider();
      return raw.map(x => typeof x === 'string' ? { n: x, id: '', zh: '' } : x);
    }

    input.value = currentLabel(currentName);

    function currentLabel(name) {
      if (!name) return '';
      const found = allItems().find(i => i.n === name);
      if (!found) return name;
      return found.zh ? `${found.zh} (${found.n})` : found.n;
    }

    const MAX_SHOW = 150;
    function openDropdown(q) {
      list = allItems();
      const query = q.trim().toLowerCase();
      const qNorm = ssNorm(query);
      const qNum = /^#?\d+$/.test(query) ? parseInt(query.replace('#', ''), 10) : null;
      let results, total;
      if (!query) { results = list.slice(0, MAX_SHOW); total = list.length; }
      else {
        const scored = [];
        for (const it of list) {
          const s = ssScore(it, query, qNorm, qNum);
          if (s >= 0) scored.push([s, it]);
        }
        scored.sort((a, b) => a[0] - b[0] || (a[1].zh || a[1].n).length - (b[1].zh || b[1].n).length);
        total = scored.length;
        results = scored.slice(0, MAX_SHOW).map(x => x[1]);
      }
      dd.innerHTML = '';
      if (!results.length) {
        dd.appendChild(el('div', { class: 'ss-empty' }, query ? `没有匹配「${q}」的项目` : '数据为空'));
      } else {
        results.forEach(it => {
          dd.appendChild(el('div', {
            class: 'ss-option',
            onmousedown(e) { e.preventDefault(); pick(it); }
          },
            el('span', {},
              it.zh ? el('span', { class: 'ss-zh' }, it.zh + ' ') : null,
              el('span', { class: 'ss-en' }, it.n)
            ),
            it.id !== '' ? el('span', { class: 'ss-id' }, '#' + it.id) : null
          ));
        });
        if (total > results.length)
          dd.appendChild(el('div', { class: 'ss-empty' }, `共 ${total} 条匹配，仅显示前 ${results.length} 条——再多打几个字缩小范围`));
      }
      dd.classList.add('open');
    }

    function pick(it) {
      input.value = it.zh ? `${it.zh} (${it.n})` : it.n;
      dd.classList.remove('open');
      input.dataset.name = it.n;
      onPick(it.n);
    }

    input.addEventListener('focus', () => { openDropdown(''); input.select(); });
    input.addEventListener('input', () => openDropdown(input.value));
    input.addEventListener('blur', () => setTimeout(() => dd.classList.remove('open'), 140));
    return wrap;
  }
  // 读取搜索选择器当前选中名
  function readSearchSelect(node) { return node.querySelector('input').dataset.name || ''; }

  // ---------- 弹窗 ----------
  function modal(title, bodyNode, buttons) {
    const mask = el('div', { class: 'modal-mask', onclick(e) { if (e.target === mask) close(); } });
    const closeBtn = el('button', { class: 'modal-close', onclick: close }, '✕');
    const body = el('div', { class: 'modal-body' }, bodyNode);
    const box = el('div', { class: 'modal' },
      el('div', { class: 'modal-head' }, title, closeBtn), body,
      el('div', { class: 'modal-foot' }, (buttons || [{ label: '关闭', class: '' }]).map(b =>
        el('button', { class: 'btn ' + (b.class || ''), onclick() { if (b.onClick && b.onClick(box) === false) return; close(); } }, b.label)))
    );
    mask.appendChild(box);
    document.getElementById('modal-root').appendChild(mask);
    function close() { mask.remove(); }
    return { close, box };
  }

  function confirmModal(text, onOk) {
    modal('确认操作', el('p', {}, text), [
      { label: '取消' },
      { label: '确定', class: 'btn-danger', onClick() { onOk(); } }
    ]);
  }

  // ---------- Toast ----------
  function toast(msg, type = '') {
    const root = document.getElementById('toast-root');
    const t = el('div', { class: 'toast ' + type }, msg);
    root.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .4s'; setTimeout(() => t.remove(), 420); }, type === 'err' ? 5000 : 2600);
  }

  // ---------- 动画播放注册器 ----------
  const AnimPlayer = {
    _all: [],
    add(fn) { this._all.push(fn); return fn; },
    stopAll() { this._all.forEach(f => { try { f(); } catch {} }); this._all = []; }
  };

  window.AnimPlayer = AnimPlayer;
  window.UI = {
    el, field, textInput, numberInput, selectInput, checkboxInput, textareaInput,
    valueQuartet, raritySelect, tabs, searchSelect, readSearchSelect,
    modal, confirmModal, toast, AnimPlayer
  };
})();
