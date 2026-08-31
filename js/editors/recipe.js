// recipe.js — 合成配方编辑组件（物品 / 武器 / Boss 召唤物共用）
// Recipe 结构：
//   { resultCount, ingredients:[{source:'vanilla'|'mod', itemId:'', elemId:'', count}],
//     tiles:['WorkBenches', ...], conditions:['water','lava','honey','shimmer'] }
(function () {
  const R = () => TW_STATE.markDirty();

  // 站台清单来自 VANILLA.tiles（常量名已对 tModLoader 1.4.4 TileID 逐个核实）

  function modContentOptions() {
    const p = TW_STATE.project;
    const out = [];
    for (const w of p.weapons) out.push({ v: w.id, label: `[武器] ${w.nameZh || w.className} (${w.className})` });
    for (const i of p.items) out.push({ v: i.id, label: `[物品] ${i.nameZh || i.className} (${i.className})` });
    for (const i of p.accessories) out.push({ v: i.id, label: `[饰品] ${i.nameZh || i.className} (${i.className})` });
    for (const i of (p.armors || [])) out.push({ v: i.id, label: `[护甲] ${i.nameZh || i.className} (${i.className})` });
    for (const b of p.bosses) {
      if (b.className && b.spawnItem) out.push({ v: b.id + ':summon', label: `[Boss召唤物] ${b.spawnItem.nameZh || b.className + 'Summon'} (${b.className}Summon)` });
      if (b.expertBag) out.push({ v: b.id + ':bag', label: `[Boss宝藏袋] ${b.className}Bag` });
    }
    return out;
  }

  function findModElem(idStr) {
    if (!idStr) return null;
    const p = TW_STATE.project;
    if (idStr.endsWith(':summon')) return p.bosses.find(b => b.id === idStr.slice(0, -7));
    if (idStr.endsWith(':bag')) return p.bosses.find(b => b.id === idStr.slice(0, -4));
    return [...p.weapons, ...p.items].find(e => e.id === idStr);
  }

  // ---------- 单个配料行 ----------
  function ingredientRow(recipe, ing, index, refresh) {
    const row = el('div', { class: 'rowlist-row' });
    const srcSel = UI.selectInput(ing, 'source', [
      { v: 'vanilla', label: '原版物品' },
      { v: 'mod', label: '本模组内容' }
    ], () => { ing.itemId = ''; ing.elemId = ''; refresh(); });

    let pickerCol;
    function buildPicker() {
      pickerCol.innerHTML = '';
      if (ing.source === 'vanilla') {
        const curName = ing.itemId || '';
        const ss = UI.searchSelect(curName, () => VANILLA.items.map(i => ({ n: i.n, id: i.id, zh: i.zh })),
          name => { ing.itemId = name; refresh(); });
        if (!curName) ss.querySelector('input').placeholder = '搜索原版材料，如：IronBar / 铁锭';
        pickerCol.appendChild(ss);
      } else {
        const selWrap = el('select', { onchange() { ing.elemId = this.value; refresh(); } });
        selWrap.appendChild(el('option', { value: '' }, '— 选择本模组内容 —'));
        for (const o of modContentOptions())
          selWrap.appendChild(el('option', { value: o.v, selected: o.v === ing.elemId }, o.label));
        pickerCol.appendChild(selWrap);
      }
    }
    pickerCol = el('div', { class: 'grow' });
    buildPicker();

    const cnt = el('div', { class: 'num-in' });
    cnt.appendChild(UI.numberInput(ing, 'count', { min: 1, max: 999, step: 1, onChange: () => refresh() }));

    row.appendChild(el('span', {}, '#' + (index + 1)));
    row.appendChild(el('div', { style: 'width:120px' }, srcSel));
    row.appendChild(pickerCol);
    row.appendChild(cnt);
    row.appendChild(el('button', { class: 'icon-btn', title: '删除此配料', onclick() { recipe.ingredients.splice(index, 1); refresh(); } }, '🗑️'));
    return row;
  }

  // ---------- 站台 / 条件 ----------
  function tilesEditor(recipe, refresh) {
    const holder = el('div');
    const chips = el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin-top:6px' });
    function renderChips() {
      chips.innerHTML = '';
      recipe.tiles.forEach((t, idx) => {
        const info = VANILLA.tiles.find(x => x.n === t);
        chips.appendChild(el('span', { class: 'tag', style: 'font-size:12px;color:var(--text);display:inline-flex;gap:6px;align-items:center' },
          info ? `${info.zh} (${t})` : t,
          el('button', { class: 'icon-btn', style: 'font-size:11px;padding:0 2px', onclick() { recipe.tiles.splice(idx, 1); renderChips(); refresh(); } }, '✕')
        ));
      });
      if (!recipe.tiles.length) chips.appendChild(el('span', { class: 'hint' }, '未选站台（可不选=徒手合成）'));
    }
    const adder = UI.searchSelect('', () => VANILLA.tiles.filter(t => !recipe.tiles.includes(t.n)).map(t => ({ n: t.n, zh: t.zh, id: '' })),
      name => { recipe.tiles.push(name); adder.querySelector('input').value = ''; renderChips(); refresh(); });
    holder.appendChild(adder);
    holder.appendChild(chips);
    renderChips();
    return holder;
  }

  function conditionsEditor(recipe, refresh) {
    const defs = [['water', '水边'], ['lava', '岩浆边'], ['honey', '蜂蜜边'], ['shimmer', '微光旁']];
    const wrap = el('div', { class: 'field', style: 'padding-top:0' });
    defs.forEach(([k, label]) => {
      const has = recipe.conditions.includes(k);
      wrap.appendChild(el('label', { class: 'chk-inline' },
        el('input', {
          type: 'checkbox', checked: has,
          onchange() {
            const i = recipe.conditions.indexOf(k);
            if (this.checked && i < 0) recipe.conditions.push(k);
            if (!this.checked && i >= 0) recipe.conditions.splice(i, 1);
            refresh();
          }
        }), label));
    });
    return wrap;
  }

  // ---------- 配方面板 ----------
  // 可传 hideResult：隐藏“产出数量”（Boss 召唤物配方场景固定为召唤物本身）
  function recipePanel(recipe, opts = {}) {
    let rerenderAll = () => {};
    const body = el('div');

    function render() {
      body.innerHTML = '';
      const grid = el('div', {});
      const left = el('div', {});

      if (!opts.hideResult) {
        left.appendChild(UI.field('产出数量', UI.numberInput(recipe, 'resultCount', { min: 1, max: 999, step: 1 })));
      }

      // 配料
      const ingList = el('div', { class: 'rowlist' });
      recipe.ingredients.forEach((ing, i) => ingList.appendChild(ingredientRow(recipe, ing, i, render)));
      left.appendChild(UI.field(`配料（${recipe.ingredients.length}）`, ingList));
      left.appendChild(el('button', { class: 'btn btn-sm add-row-btn', onclick() { recipe.ingredients.push({ source: 'vanilla', itemId: '', elemId: '', count: 1 }); render(); } }, '+ 添加配料'));

      // 站台
      left.appendChild(el('div', { style: 'margin-top:14px' },
        el('label', { class: 'f-label' }, '合成站台'),
        tilesEditor(recipe, render)));

      grid.appendChild(left);

      const right = el('div', {});
      right.appendChild(el('label', { class: 'f-label' }, '特殊条件'));
      right.appendChild(conditionsEditor(recipe, render));
      right.appendChild(el('div', { class: 'inline-note', style: 'margin-top:10px' },
        '生成代码采用 1.4.4 规范：', el('br'),
        el('code', {}, 'CreateRecipe().AddIngredient(...).AddTile(...).Register()'), el('br'),
        '无需 ModRecipe（已在 1.4 移除）。'));

      body.appendChild(grid);
    }
    render();
    rerenderAll = render;
    const panel = el('div', { class: 'panel', style: 'background:var(--bg-3)' },
      el('h2', { style: 'border:none;margin-bottom:8px;font-size:14px;' }, opts.title || '⚗️ 合成配方'), body);
    panel._refresh = () => render();
    return panel;
  }

  // ---------- 数组型编辑（items.recipes）----------
  function recipesArrayEditor(obj, key) {
    const wrap = el('div');
    function renderArr() {
      wrap.innerHTML = '';
      obj[key].forEach((rcp, idx) => {
        const pnl = recipePanel(rcp, { title: `⚗️ 配方 #${idx + 1}` });
        pnl.appendChild(el('button', {
          class: 'btn btn-sm btn-danger', style: 'position:absolute;top:16px;right:16px',
          onclick() { obj[key].splice(idx, 1); renderArr(); }
        }, '删除配方'));
        wrap.appendChild(pnl);
      });
      wrap.appendChild(el('button', { class: 'btn add-row-btn', onclick() { obj[key].push({ resultCount: 1, ingredients: [], tiles: [], conditions: [] }); renderArr(); } }, '+ 添加一条合成配方'));
    }
    renderArr();
    return wrap;
  }

  window.TW_EDIT_RECIPE = { recipePanel, recipesArrayEditor, modContentOptions, findModElem };
})();
