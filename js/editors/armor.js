// armor.js — 护甲编辑器（头盔/胸甲/护腿 + 套装系统）
(function () {
  const { el, field, numberInput, textInput, selectInput } = UI;

  const SLOT_LABELS = { head: '头盔', body: '胸甲', legs: '护腿' };

  function render(container, a) {
    container.innerHTML = '';
    UI.AnimPlayer.stopAll();

    container.appendChild(namePanel(a));
    container.appendChild(statsPanel(a));
    container.appendChild(bonusSection(a));
    container.appendChild(setPanel(a));
    container.appendChild(imagePanel(a));
    container.appendChild(TW_EDIT_RECIPE.recipesArrayEditor
      ? recipeSection(a) : el('div'));
  }

  function namePanel(a) {
    return el('div', { class: 'panel' },
      el('h2', {}, '🏷️ 名称'),
      el('div', { class: 'form-grid' },
        field('显示名（中文）', textInput(a, 'nameZh', { placeholder: '如：星辉头盔', onChange() { refreshTitle(); } })),
        field('类名（C# 标识符）',
          textInput(a, 'className', {
            placeholder: '如：StarlightHelmet',
            onChange() { this.value = this.value.replace(/[^A-Za-z0-9]/g, ''); a.className = this.value; TW_STATE.markDirty(); }
          }),
          { text: '同套装的部件用同一前缀命名更清晰' }),
        field('英文显示名（可空）', textInput(a, 'nameEn'))
      ),
      field('工具提示（建议写明护甲效果）', UI.textareaInput(a, 'tooltipZh', { rows: 2 }))
    );
    function refreshTitle() { document.getElementById('editor-title').textContent = `护甲 · ${a.nameZh || a.className || '未命名'}`; }
  }

  function statsPanel(a) {
    return el('div', { class: 'panel' },
      el('h2', {}, '🛡️ 装备属性'),
      el('div', { class: 'form-grid' },
        field('装备槽位', selectInput(a, 'armorSlot', [
          { v: 'head', label: '头盔（Head）' },
          { v: 'body', label: '胸甲（Body）' },
          { v: 'legs', label: '护腿（Legs）' }
        ], () => { TW_STATE.markDirty(); render(container, a); })),
        field('防御力', numberInput(a, 'defense', { min: 0, max: 100 })),
        field('稀有度', UI.raritySelect(a, 'rarity')),
        (() => { const f = field('卖出价值', UI.valueQuartet(a)); return f; })()
      )
    );
  }

  // 穿戴加成（复用饰品面板）
  function bonusSection(a) {
    return TW_BONUS.panel(a, '穿戴该护甲部位时持续生效（生成 UpdateEquip 方法）。加成建议同步写进工具提示。');
  }

  // ---------- 套装 ----------
  function setPanel(a) {
    const p = el('div', { class: 'panel' },
      el('h2', {}, '👑 套装'),
      el('div', { class: 'section-desc' }, '给同套装的部件填相同的「套装名」（如在头盔和胸甲里都填「星辉」）。任意一个部件可开启套装加成：集齐该套装后生效（生成 IsArmorSet + UpdateArmorSet）。'));

    const setNameInput = el('input', {
      type: 'text', value: a.setName || '', placeholder: '如：星辉',
      oninput() { a.setName = this.value; renderPieces(); TW_STATE.markDirty(); }
    });
    p.appendChild(el('div', { class: 'form-grid' },
      field('套装名（同套装部件填一致）', setNameInput)));

    const piecesBox = el('div', { class: 'hint', style: 'margin:4px 0 10px' });
    function renderPieces() {
      const name = (a.setName || '').trim();
      const pieces = name ? TW_STATE.project.armors.filter(x => (x.setName || '').trim() === name) : [a];
      piecesBox.innerHTML = '';
      piecesBox.append('当前套装部件：' + (pieces.length
        ? pieces.map(x => `${SLOT_LABELS[x.armorSlot] || '?'}·${x.nameZh || x.className}`).join(' + ')
        : '（无）'));
    }
    p.appendChild(piecesBox);

    const enableChk = el('input', {
      type: 'checkbox', checked: a.setBonusEnabled,
      onchange() { a.setBonusEnabled = this.checked; renderExtra(); TW_STATE.markDirty(); }
    });
    p.appendChild(el('label', { class: 'chk-inline', style: 'font-weight:bold' }, enableChk, '启用套装加成（由这一件声明）'));

    const extra = el('div');
    p.appendChild(extra);
    function renderExtra() {
      extra.innerHTML = '';
      if (!a.setBonusEnabled) return;
      extra.appendChild(field('套装加成说明（游戏内显示在套装信息里）',
        UI.textareaInput(a, 'setBonusText', { rows: 2, placeholder: '如：套装加成：星辉之力笼罩全身' })));
      extra.appendChild(el('div', { class: 'hint', style: 'margin:6px 0' }, '集齐后获得的属性加成：'));
      extra.appendChild(TW_BONUS.panel({ bonuses: a.setBonuses }, '集齐套装后生效（生成 UpdateArmorSet 方法中的套装加成）。'));
      renderPieces();
    }
    renderExtra();
    renderPieces();
    return p;
  }

  function imagePanel(a) {
    const suffix = { head: '_Head', body: '_Body', legs: '_Legs' }[a.armorSlot];
    return el('div', { class: 'panel' },
      el('h2', {}, '📦 图片'),
      el('div', { class: 'section-desc' },
        '物品图标（背包里显示）与装备外观贴图（穿在玩家身上的样子）。装备贴图不上传时自动用物品图标代替。身体外观建议画上手臂，腿部画到脚。'),
      Assets.imageUpload(a, 'sprite', { recommended: [32, 32], libCategory: 'item', movable: true }),
      el('div', { style: 'margin-top:10px' },
        field(`装备外观贴图（${suffix}.png，穿在身上的样子）`,
          Assets.imageUpload(a, 'equipTex', { recommended: [40, 60], libCategory: 'item', showInGame: false }))),
      el('hr', { class: 'divider' }),
      el('div', { class: 'form-grid' },
        field('命中箱宽', numberInput(a, 'width', { min: 4, max: 128 })),
        field('命中箱高', numberInput(a, 'height', { min: 4, max: 128 }))
      )
    );
  }

  function recipeSection(a) {
    return el('div', { class: 'panel' },
      el('h2', {}, '⚗️ 合成办法'),
      TW_EDIT_RECIPE.recipesArrayEditor(a, 'recipes'));
  }

  window.TW_EDIT_ARMOR = { render };
})();
