// item.js — 普通物品编辑器（材料 / 消耗品）
(function () {
  const { el, field, numberInput, textInput, selectInput } = UI;

  function render(container, item) {
    container.innerHTML = '';
    UI.AnimPlayer.stopAll();

    // 顶部：命名
    container.appendChild(el('div', { class: 'panel' },
      el('h2', {}, '🏷️ 名称与描述'),
      el('div', { class: 'form-grid' },
        field('显示名（中文）', textInput(item, 'nameZh', { placeholder: '如：星辉碎片', onChange() { app_refreshTitle(); } })),
        field('英文名/类名（C# 标识符）',
          textInput(item, 'className', {
            placeholder: '如：StarlightShard',
            onChange() {
              const v = this.value.replace(/[^A-Za-z0-9]/g, '');
              if (v !== this.value) this.value = v;
              item.className = v;
              TW_STATE.markDirty();
            }
          }),
          { text: '只能字母数字、字母开头；将作为文件与类名' }),
        field('英文显示名（留空则用类名分词）', textInput(item, 'nameEn', { placeholder: 'Starlight Shard' }))
      ),
      field('工具提示（可多行，游戏内灰色小字）',
        UI.textareaInput(item, 'tooltipZh', { rows: 2, placeholder: '' }))
    ));

    // 属性
    container.appendChild(el('div', { class: 'panel' },
      el('h2', {}, '⚙️ 基础属性'),
      el('div', { class: 'form-grid' },
        field('物品类型', selectInput(item, 'itemKind', [
          { v: 'material', label: '材料 / 杂物（不消耗，无使用效果）' },
          { v: 'consumable', label: '消耗品（使用后消失，可附加效果）' }
        ], () => { refreshKind(); TW_STATE.markDirty(); })),
        field('最大堆叠', numberInput(item, 'maxStack', { min: 1, max: 9999 })),
        field('稀有度', UI.raritySelect(item, 'rarity'), { text: '决定名字颜色' }),
        (() => {
          const f = field('卖出价值', UI.valueQuartet(item));
          return f;
        })()
      ),
      (() => { const d = el('div', { id: 'consumable-extra' }); return d; })(),
      el('hr', { class: 'divider' }),
      el('h2', {}, '📦 图片'),
      el('div', { class: 'section-desc', html: '推荐 <b>16×16 ~ 32×32</b> 像素透明 PNG（泰拉瑞亚为像素风，尺寸不限但过大显得突兀）。命中箱宽高建议与图片接近。' }),
      Assets.imageUpload(item, 'sprite', {
        recommended: [64, 64], libCategory: 'item',
        offsetObj: item, offsetKey: 'spriteOffset', expandObj: item, expandKey: 'spriteExpand',
        posTitle: '🎯 物品贴图位置'
      }),
      el('div', { class: 'form-grid', style: 'margin-top:12px' },
        field('命中箱宽度（px）', numberInput(item, 'width', { min: 4, max: 256 })),
        field('命中箱高度（px）', numberInput(item, 'height', { min: 4, max: 256 }))
      )
    ));

    // 使用效果区（消耗品专用）
    function refreshKind() {
      const box = container.querySelector('#consumable-extra');
      if (!box) return;
      box.innerHTML = '';
      if (item.itemKind !== 'consumable') return;
      box.appendChild(el('hr', { class: 'divider' }));
      box.appendChild(el('div', { style: 'display:flex;gap:18px;flex-wrap:wrap;align-items:flex-start' },
        el('div', { style: 'flex:1;min-width:220px' },
          field('使用后回血量（0=不回血）', numberInput(item, 'healLife', { min: 0, max: 500 })),
          field('使用后回魔量（0=不回魔）', numberInput(item, 'healMana', { min: 0, max: 500 })),
          field('使用音效（原版，可空）',
            UI.searchSelect(item.soundUse || '', () => VANILLA.sounds.filter(s => s.n.startsWith('Item')).map(s => ({ n: s.n, id: '', zh: s.zh })),
              name => { item.soundUse = name; TW_STATE.markDirty(); }))),
        el('div', { style: 'flex:1;min-width:220px' },
          (() => {
            const ss = UI.searchSelect(item.buffId || '', () => [{ n: '', zh: '（无 Buff）' }, ...VANILLA.buffs.map(b => ({ n: b.n, id: b.id, zh: b.zh }))],
              name => { item.buffId = name; TW_STATE.markDirty(); });
            return field('附加 Buff（可空）', ss);
          })(),
          field('Buff 时长（分钟）', numberInput(item, 'buffMinutes', { min: 0.1, max: 60, step: 0.5 })),
          field('', UI.checkboxInput(item, 'buffIsDebuff', '是负面 Buff（诅咒类，图标旁会显示减益边框）')))
      ));
    }
    refreshKind();

    // 合成配方
    container.appendChild(el('div', { class: 'panel' },
      el('h2', {}, '⚗️ 合成办法'),
      el('div', { class: 'section-desc' }, '可以为同一物品添加多条配方。配料可选原版任意物品或本模组已有内容。'),
      TW_EDIT_RECIPE.recipesArrayEditor(item, 'recipes')
    ));

    function app_refreshTitle() {
      document.getElementById('editor-title').textContent =
        `物品 · ${item.nameZh || item.className || '未命名'}`;
    }
  }

  window.TW_EDIT_ITEM = { render };
})();
