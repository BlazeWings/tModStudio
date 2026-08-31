// accessory.js — 饰品编辑器（可装备 + 属性加成 UpdateAccessory）
(function () {
  const { el, field, numberInput, textInput } = UI;

  // 加成类型定义（生成的 C# 均为 1.4.4 已核实的 Player 字段/方法）
  const BONUS_DEFS = [
    { k: 'defense', label: '防御力', unit: '点', def: 4 },
    { k: 'maxLife', label: '最大生命', unit: '点', def: 20 },
    { k: 'maxMana', label: '最大魔力', unit: '点', def: 20 },
    { k: 'moveSpeed', label: '移动速度', unit: '%', def: 10 },
    { k: 'jump', label: '跳跃高度', unit: '点', def: 2 },
    { k: 'lifeRegen', label: '生命再生', unit: '点', def: 2 },
    { k: 'manaRegen', label: '魔力再生', unit: '点', def: 10 },
    { k: 'minions', label: '随从栏位上限', unit: '个', def: 1 },
    { k: 'miningSpeed', label: '挖矿速度', unit: '%', def: 15 },
    { k: 'breath', label: '水下呼吸时长', unit: '点', def: 100 },
    { k: 'noFallDmg', label: '免疫摔落伤害', flag: true },
    { k: 'ammoSave', label: '节省 25% 弹药消耗', flag: true },
    { k: 'dmgClass', label: '职业伤害', unit: '%', clsSel: true, def: 10 },
    { k: 'critClass', label: '职业暴击率', unit: '%', clsSel: true, def: 5 },
    { k: 'speedClass', label: '职业攻速', unit: '%', clsSel: true, def: 10 },
    { k: 'immuneBuff', label: '免疫异常状态', buffSel: true }
  ];
  const CLS_OPTS = [['Melee', '近战'], ['Ranged', '远程'], ['Magic', '魔法'], ['Summon', '召唤']];

  function defOf(kind) { return BONUS_DEFS.find(d => d.k === kind); }

  function bonusText(b) {
    const d = defOf(b.kind);
    if (!d) return '?';
    if (d.clsSel) {
      const cls = (CLS_OPTS.find(c => c[0] === b.cls) || ['', '?'])[1];
      return `${cls}${d.label} +${b.value}%`;
    }
    if (d.buffSel) return `免疫 ${(VANILLA.buffs.find(x => x.n === b.buffId) || {}).zh || b.buffId || '?'}`;
    if (d.flag) return d.label;
    return `${d.label} +${b.value}${d.unit}`;
  }

  function render(container, acc) {
    container.innerHTML = '';
    UI.AnimPlayer.stopAll();

    container.appendChild(namePanel(acc));
    container.appendChild(bonusesPanel(acc));
    container.appendChild(imagePanel(acc));
    container.appendChild(recipeSection(acc));
  }

  function namePanel(acc) {
    return el('div', { class: 'panel' },
      el('h2', {}, '🏷️ 名称与描述'),
      el('div', { class: 'form-grid' },
        field('显示名（中文）', textInput(acc, 'nameZh', { placeholder: '如：风之护符', onChange() { refreshTitle(); } })),
        field('类名（C# 标识符）',
          textInput(acc, 'className', {
            placeholder: '如：WindCharm',
            onChange() { this.value = this.value.replace(/[^A-Za-z0-9]/g, ''); acc.className = this.value; TW_STATE.markDirty(); }
          })),
        field('英文显示名（可空）', textInput(acc, 'nameEn'))
      ),
      field('工具提示（建议列出加成，如“+4 防御\\n+10% 移动速度”）',
        UI.textareaInput(acc, 'tooltipZh', { rows: 2 }))
    );
    function refreshTitle() { document.getElementById('editor-title').textContent = `饰品 · ${acc.nameZh || acc.className || '未命名'}`; }
  }

  // ---------- 属性加成 ----------
  function bonusesPanel(obj, descText) {
    const p = el('div', { class: 'panel' },
      el('h2', {}, '💪 属性加成'),
      el('div', { class: 'section-desc' }, descText || '饰品在饰品栏/背包中时持续生效（生成 UpdateAccessory 方法）。加成同时会提示你写进工具提示里。'));

    const list = el('div', { class: 'rowlist' });

    function renderList() {
      list.innerHTML = '';
      if (!obj.bonuses.length) list.appendChild(el('span', { class: 'hint' }, '暂无加成（纯装饰也可以）'));
      obj.bonuses.forEach((b, i) => {
        const d = defOf(b.kind);
        const row = el('div', { class: 'rowlist-row' });
        row.appendChild(el('span', { class: 'tag', style: 'color:var(--text)' }, bonusText(b)));

        if (d && d.clsSel) {
          const sel = el('select', { onchange() { b.cls = this.value; TW_STATE.markDirty(); renderList(); } });
          CLS_OPTS.forEach(([v, label]) => sel.appendChild(el('option', { value: v, selected: b.cls === v }, label)));
          row.appendChild(el('div', { style: 'width:100px' }, sel));
        }
        if (d && d.buffSel) {
          const ss = UI.searchSelect(b.buffId || '', () => VANILLA.buffs.map(x => ({ n: x.n, id: x.id, zh: x.zh })),
            name => { b.buffId = name; TW_STATE.markDirty(); renderList(); });
          ss.style.flex = '1';
          row.appendChild(ss);
        }
        if (d && !d.flag && !d.buffSel) {
          const num = el('div', { class: 'num-in' });
          num.appendChild(numberInput(b, 'value', { min: 0, max: 100000, step: 1, onChange: () => renderList() }));
          row.appendChild(num);
          row.appendChild(el('span', { class: 'hint' }, d.unit));
        }
        row.appendChild(el('button', { class: 'icon-btn', onclick() { obj.bonuses.splice(i, 1); renderList(); TW_STATE.markDirty(); } }, '🗑️'));
        list.appendChild(row);
      });
    }

    // 添加行
    const addRow = el('div', { style: 'display:flex;gap:10px;margin-top:10px;align-items:center;flex-wrap:wrap' });
    const sel = el('select', { class: 'bonus-add-select', style: 'max-width:280px' });
    BONUS_DEFS.forEach(d => sel.appendChild(el('option', { value: d.k }, d.label + (d.unit ? `（${d.unit}）` : ''))));
    addRow.appendChild(sel);
    addRow.appendChild(el('button', {
      class: 'btn btn-sm btn-primary',
      onclick() {
        const d = defOf(sel.value);
        if (!d) return;
        const b = { kind: d.k };
        if (d.clsSel) b.cls = 'Melee';
        if (d.buffSel) b.buffId = '';
        if (!d.flag && !d.buffSel) b.value = d.def;
        obj.bonuses.push(b);
        renderList();
        TW_STATE.markDirty();
      }
    }, '＋ 添加加成'));
    addRow.appendChild(el('span', { class: 'hint' }, '同一加成可添加多条（如同时加近战与远程伤害）'));

    renderList();
    p.appendChild(list);
    p.appendChild(addRow);
    return p;
  }

  function imagePanel(acc) {
    return el('div', { class: 'panel' },
      el('h2', {}, '📦 饰品图片'),
      el('div', { class: 'section-desc', html: '推荐 <b>24×24 ~ 32×32</b> 透明 PNG（参考：盾牌/护符/戒指类小物件）。' }),
      Assets.imageUpload(acc, 'sprite', {
        recommended: [40, 40], libCategory: 'accessory',
        offsetObj: acc, offsetKey: 'spriteOffset', expandObj: acc, expandKey: 'spriteExpand',
        posTitle: '🎯 饰品贴图位置'
      }),
      el('div', { class: 'form-grid', style: 'margin-top:12px' },
        field('命中箱宽', numberInput(acc, 'width', { min: 4, max: 128 })),
        field('命中箱高', numberInput(acc, 'height', { min: 4, max: 128 }))
      ),
      el('hr', { class: 'divider' }),
      el('div', { class: 'form-grid' },
        field('稀有度', UI.raritySelect(acc, 'rarity')),
        (() => { const f = field('卖出价值', UI.valueQuartet(acc)); return f; })()
      )
    );
  }

  function recipeSection(acc) {
    return el('div', { class: 'panel' },
      el('h2', {}, '⚗️ 合成办法'),
      el('div', { class: 'section-desc' }, '配方也可用于 Boss 宝藏袋掉落之外的制作途径。'),
      TW_EDIT_RECIPE.recipesArrayEditor(acc, 'recipes'));
  }

  window.TW_EDIT_ACCESSORY = { render };
  window.TW_BONUS = { defs: BONUS_DEFS, panel: bonusesPanel };
})();
