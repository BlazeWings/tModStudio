// library.js — 素材库主界面（按泰拉瑞亚素材类型分类，IndexedDB 持久化）
(function () {
  // 泰拉瑞亚素材分类（推荐尺寸供导入工作台/素材选择器共用）
  const CATEGORIES = [
    { k: 'item', label: '物品图标', size: '16×16 ~ 32×32' },
    { k: 'weapon', label: '武器', size: '≤ 50×50' },
    { k: 'accessory', label: '饰品', size: '24×24 ~ 32×32' },
    { k: 'npc', label: '敌怪贴图', size: '单帧或竖条精灵表 ~24×40/帧' },
    { k: 'boss', label: 'Boss贴图', size: '单帧或竖条精灵表 ~120×90/帧' },
    { k: 'bosshead', label: 'Boss头像', size: '32×32 ~ 96×96' },
    { k: 'banner', label: '旗帜', size: '16×48' },
    { k: 'modicon', label: '模组图标', size: '80×80' },
    { k: 'misc', label: '其他', size: '—' }
  ];
  window.LIB_CATEGORIES = CATEGORIES;
  const catOf = k => CATEGORIES.find(c => c.k === k) || CATEGORIES[CATEGORIES.length - 1];

  const S = { filter: 'all', q: '' };

  async function render(container) {
    container.innerHTML = '';
    UI.AnimPlayer.stopAll();
    const list = await IDB.assets.all();

    const toolbar = el('div', { class: 'panel', style: 'display:flex;gap:12px;align-items:center;flex-wrap:wrap' },
      el('button', { class: 'btn btn-primary', onclick() { TW_IMPORTER.open({ onSaved: () => App.openEditor('library') }); } }, '＋ 导入素材'),
      el('span', { class: 'hint' }, `共 ${list.length} 个素材 · 存储在浏览器本地（IndexedDB），刷新/重启不丢失`),
      el('span', { style: 'flex:1' }),
      (() => {
        const i = el('input', { type: 'text', placeholder: '搜索素材名…', value: S.q, style: 'max-width:200px' });
        i.addEventListener('input', () => { S.q = i.value; renderGrid(); });
        return i;
      })()
    );
    container.appendChild(toolbar);

    // 分类筛选 chips
    const chips = el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px' });
    const mkChip = (k, label, count) => el('button', {
      class: 'btn btn-sm' + (S.filter === k ? ' btn-primary' : ''),
      onclick() { S.filter = k; render(container); }
    }, `${label}（${count}）`);
    chips.appendChild(mkChip('all', '全部', list.length));
    for (const c of CATEGORIES) {
      const n = list.filter(a => a.category === c.k).length;
      if (n) chips.appendChild(mkChip(c.k, c.label, n));
    }
    container.appendChild(chips);

    const gridWrap = el('div');
    container.appendChild(gridWrap);

    function renderGrid() {
      gridWrap.innerHTML = '';
      let rows = list;
      if (S.filter !== 'all') rows = rows.filter(a => a.category === S.filter);
      if (S.q.trim()) rows = rows.filter(a => (a.name || '').toLowerCase().includes(S.q.trim().toLowerCase()));
      if (!rows.length) {
        gridWrap.appendChild(el('div', { class: 'empty-tip' },
          S.q || S.filter !== 'all' ? '没有匹配的素材' : '素材库还是空的 —— 点上方「＋ 导入素材」试试像素化、一键去背和裁剪'));
        return;
      }
      const grid = el('div', { class: 'lib-grid' });
      for (const a of rows) grid.appendChild(card(a));
      gridWrap.appendChild(grid);
    }

    function card(a) {
      const c = catOf(a.category);
      return el('div', { class: 'lib-card' },
        el('div', { class: 'lib-thumb' },
          el('img', { src: a.src, title: `${a.name}（${a.w}×${a.h}）` })),
        el('div', { class: 'lib-meta' },
          el('div', { class: 'lib-name', title: a.name }, a.name || '未命名'),
          el('div', { class: 'hint' }, `${a.w}×${a.h} · ${c.label}`)),
        el('div', { class: 'lib-actions' },
          el('button', { class: 'icon-btn', title: '放大预览', onclick() { preview(a); } }, '🔍'),
          el('button', { class: 'icon-btn', title: '重命名', onclick() { rename(a); } }, '✏️'),
          el('button', { class: 'icon-btn', title: '删除', onclick() {
            UI.confirmModal(`删除素材「${a.name}」？（不会影响已使用它的内容）`, async () => {
              await IDB.assets.remove(a.id);
              App.openEditor('library');
            });
          } }, '🗑')));
    }

    function preview(a) {
      UI.modal(`预览 · ${a.name}`,
        el('div', {},
          el('div', { class: 'asset-preview', style: 'width:320px;height:320px;margin:0 auto' },
            el('img', { src: a.src, style: 'transform:scale(2)' })),
          el('div', { class: 'hint', style: 'text-align:center;margin-top:10px' },
            `${a.w}×${a.h} · ${catOf(a.category).label}（推荐 ${catOf(a.category).size}）`)));
    }

    function rename(a) {
      const dlg = UI.modal('重命名素材', el('div', {},
        UI.field('素材名', el('input', { type: 'text', value: a.name, id: 'rn-input' }))), [
        { label: '取消' },
        {
          label: '保存', class: 'btn-primary', onClick(box) {
            a.name = box.querySelector('#rn-input').value.trim() || a.name;
            IDB.assets.put(a).then(() => App.openEditor('library'));
          }
        }
      ]);
      setTimeout(() => dlg.box?.querySelector('#rn-input')?.select(), 60);
    }

    renderGrid();
  }

  // ---------- 素材选择器（供各上传处调用） ----------
  // opts: {defaultCategory, onPick(asset)}
  async function openPicker(opts = {}) {
    const list = (await IDB.assets.all());
    let filter = opts.defaultCategory || 'all';
    const body = el('div', {});
    const gridWrap = el('div');

    async function renderList() {
      gridWrap.innerHTML = '';
      const all = await IDB.assets.all();
      let rows = all;
      if (filter !== 'all') rows = rows.filter(a => a.category === filter);
      if (!rows.length) {
        gridWrap.appendChild(el('div', { class: 'empty-tip' }, '该分类暂无素材，可切换分类或先去导入'));
        return;
      }
      const grid = el('div', { class: 'lib-grid', style: 'grid-template-columns:repeat(auto-fill,minmax(110px,1fr))' });
      for (const a of rows) {
        grid.appendChild(el('div', { class: 'lib-card', style: 'cursor:pointer', onclick() { dlg.close(); opts.onPick(a); } },
          el('div', { class: 'lib-thumb' }, el('img', { src: a.src })),
          el('div', { class: 'lib-meta' },
            el('div', { class: 'lib-name' }, a.name),
            el('div', { class: 'hint' }, `${a.w}×${a.h}`))));
      }
      gridWrap.appendChild(grid);
    }

    const chips = el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px' },
      el('button', { class: 'btn btn-sm' + (filter === 'all' ? ' btn-primary' : ''), onclick(e) { filter = 'all'; setActive(e); renderList(); } }, '全部'));
    function setActive(e) {
      chips.querySelectorAll('.btn').forEach(b => b.classList.remove('btn-primary'));
      e.target.classList.add('btn-primary');
    }
    for (const c of CATEGORIES) {
      chips.appendChild(el('button', {
        class: 'btn btn-sm' + (filter === c.k ? ' btn-primary' : ''),
        onclick(e) { filter = c.k; setActive(e); renderList(); }
      }, c.label));
    }
    body.appendChild(chips);
    body.appendChild(gridWrap);
    body.appendChild(el('div', { class: 'inline-note', style: 'margin-top:10px' }, '素材库里没有想要的？先到「🖼️ 素材库」导入，或直接本地上传。'));

    const dlg = UI.modal('📦 从素材库选择', body, [{ label: '关闭' }]);
    dlg.box.style.width = 'min(760px, 94vw)';
    await renderList();
  }

  window.TW_EDIT_LIBRARY = { render };
  window.TW_LIB_PICKER = { openPicker, catOf };
})();
