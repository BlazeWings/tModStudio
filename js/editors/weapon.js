// weapon.js — 武器编辑器（近战/远程/魔法/召唤 四系预设）
(function () {
  const { el, field, numberInput, textInput, selectInput } = UI;

  // 各类型默认参数（切换职业时可选择套用）
  const PRESETS = {
    melee: { useTime: 22, useAnimation: 22, mana: 0, knockBack: 6, shootMode: 'none', noMelee: false },
    ranged: { useTime: 12, useAnimation: 12, mana: 0, knockBack: 2.5, shootMode: 'vanilla', noMelee: true },
    magic: { useTime: 18, useAnimation: 18, mana: 9, knockBack: 5, shootMode: 'vanilla', noMelee: true },
    summon: { useTime: 36, useAnimation: 36, mana: 10, knockBack: 3, shootMode: 'vanilla', noMelee: true }
  };

  const DMG_LABELS = {
    melee: '⚔️ 近战 Melee', ranged: '🏹 远程 Ranged', magic: '✨ 魔法 Magic', summon: '👾 召唤 Summon'
  };

  function render(container, w) {
    container.innerHTML = '';
    UI.AnimPlayer.stopAll();

    container.appendChild(namePanel(w));
    container.appendChild(typePanel(w));
    container.appendChild(statsPanel(w));
    if (w.dmgType !== 'melee') container.appendChild(projectilePanel(w));
    if (w.dmgType === 'ranged') {
      // 弹药选择并入 statsPanel 已有；此处提示
    }
    container.appendChild(imagePanel(w));
    container.appendChild(soundPanel(w));
    container.appendChild(recipeSection(w));
  }

  // ---------- 命名 ----------
  function namePanel(w) {
    return el('div', { class: 'panel' },
      el('h2', {}, '🏷️ 名称与描述'),
      el('div', { class: 'form-grid' },
        field('显示名（中文）', textInput(w, 'nameZh', { placeholder: '如：星辰之刃', onChange() { refreshTitle(); } })),
        field('类名（C# 标识符）',
          textInput(w, 'className', {
            placeholder: '如：StarBlade',
            onChange() {
              this.value = this.value.replace(/[^A-Za-z0-9]/g, '');
              w.className = this.value;
              TW_STATE.markDirty();
            }
          }),
          { text: '仅字母数字；作文件名与代码类名' }),
        field('英文显示名（留空自动由类名分词）', textInput(w, 'nameEn'))
      ),
      field('工具提示（可多行）', UI.textareaInput(w, 'tooltipZh', { rows: 2 }))
    );
    function refreshTitle() {
      document.getElementById('editor-title').textContent = `武器 · ${w.nameZh || w.className || '未命名'}`;
    }
  }

  // ---------- 类型 ----------
  function typePanel(w) {
    const sel = el('select', {
      onchange() {
        const nv = this.value;
        if (nv === w.dmgType) return;
        UI.modal('切换武器类型', el('p', {}, `已选「${DMG_LABELS[nv]}」。是否同时应用该类型的推荐数值？`),
          [
            { label: '仅改类型，保留我的数值' },
            {
              label: '应用推荐数值 ✨', class: 'btn-primary', onClick() {
                Object.assign(w, PRESETS[nv]);
              }
            }
          ]);
        w.dmgType = nv;
        setTimeout(() => rerender(), 60); // 等弹窗选择后整体刷新
        TW_STATE.markDirty();
      }
    });
    for (const k of Object.keys(DMG_LABELS)) sel.appendChild(el('option', { value: k, selected: w.dmgType === k }, DMG_LABELS[k]));

    return el('div', { class: 'panel' },
      el('h2', {}, '🎯 武器类型'),
      el('div', { class: 'section-desc' }),
      (() => {
        const notes = {
          melee: '近战：挥砍判定，useStyle=Swing。',
          ranged: '远程：发射弹药，noMelee=true，消耗对应弹药（可选子弹/箭/火箭）。',
          magic: '魔法：消耗魔力值发射法术弹幕。',
          summon: '召唤：消耗魔力打出召唤标记（进阶：击中敌人召唤 minion，需要配套 buff 与弹幕 AI——本工具生成基础版）。'
        };
        return el('div', { id: 'dmg-note', class: 'inline-note', style: 'margin-top:8px' }, notes[w.dmgType] || '');
      })(),
      el('div', { class: 'form-grid' }, field('伤害类型', sel))
    );

    function rerender() {
      render(document.getElementById('editor-container'), w);
    }
  }

  // ---------- 数值 ----------
  function statsPanel(w) {
    const isRanged = w.dmgType === 'ranged';
    const showMana = w.dmgType === 'magic' || w.dmgType === 'summon';
    return el('div', { class: 'panel' },
      el('h2', {}, '🔢 战斗数值'),
      el('div', { class: 'form-grid' },
        field('伤害', numberInput(w, 'damage', { min: 0, max: 99999 })),
        field('额外暴击率 %（游戏底值4%）', numberInput(w, 'bonusCrit', { min: 0, max: 100 })),
        field('击退', numberInput(w, 'knockBack', { min: 0, max: 20, step: 0.1 }), { text: '0~3 轻 · 4~7 中 · 8+ 强' }),
        field('使用时间（tick，越小越快，60tick≈1秒）', numberInput(w, 'useTime', { min: 1, max: 120 })),
        field('使用动画（一般=使用时间）', numberInput(w, 'useAnimation', { min: 1, max: 200 })),
        showMana ? field('魔力消耗', numberInput(w, 'mana', { min: 0, max: 100 })) : null,
        field('', UI.checkboxInput(w, 'autoReuse', '按住连续使用（自动连挥）')),
        (() => {
          if (!isRanged) return null;
          const opts = [
            { v: 'none', label: '不消耗弹药（无限射击）' },
            { v: 'bullet', label: '子弹 MusketBall 类' },
            { v: 'arrow', label: '箭 WoodArrow 类' },
            { v: 'rocket', label: '火箭 RocketI 类' }
          ];
          return field('弹药类型', selectInput(w, 'ammo', opts));
        })()
      ),
      (() => {
        if (!showMana && !isRanged) return null;
        if (w.dmgType !== 'magic' || !w.mana) return null;
        return el('div', {});
      })(),
      el('hr', { class: 'divider' }),
      el('div', { class: 'form-grid' },
        field('稀有度', UI.raritySelect(w, 'rarity')),
        (() => {
          const f = field('卖出价值', UI.valueQuartet(w));
          return f;
        })()
      )
    );
  }

  // ---------- 弹幕 ----------
  function projectilePanel(w) {
    const holder = el('div', { class: 'panel' },
      el('h2', {}, '💫 发射弹幕'),
      (() => {
        const notes = {
          magic: '选择一个外观合适的原版弹幕（如火焰箭、魔法飞弹），伤害/暴击跟随武器面板。',
          summon: '召唤武器的基础版会打出所选弹幕并走召唤伤害；做正统随从 minion 需要额外 buff+AI，建议配合进阶教程使用。',
          ranged: '枪械类直接把子弹射出的弹幕换成本项即可保持弹药逻辑。'
        };
        return el('div', { class: 'section-desc' }, notes[w.dmgType] || '');
      })());
    const grid = el('div', { class: 'form-grid' });
    grid.appendChild(field('模式', selectInput(w, 'shootMode', [
      { v: 'none', label: '不发射（纯接触判定）' },
      { v: 'vanilla', label: '使用原版弹幕' }
    ], () => { renderBody(); TW_STATE.markDirty(); })));
    holder.appendChild(grid);
    const dynamic = el('div');
    holder.appendChild(dynamic);

    function renderBody() {
      dynamic.innerHTML = '';
      if (w.shootMode !== 'vanilla') return;
      const g = el('div', { class: 'form-grid' });
      g.appendChild((() => {
        const ss = UI.searchSelect(w.shootVanilla || '', () =>
          VANILLA.projs.map(p => ({ n: p.n, id: p.id, zh: p.zh })),
          name => { w.shootVanilla = name; TW_STATE.markDirty(); });
        if (!w.shootVanilla) ss.querySelector('input').placeholder = '搜索弹幕，如 FlameArrow / 火焰箭';
        return field('原版弹幕', ss);
      })());
      g.appendChild(field('射速 shootSpeed（像素/tick）', numberInput(w, 'shootSpeed', { min: 1, max: 40, step: 0.5 })));
      dynamic.appendChild(g);
    }
    renderBody();
    return holder;
  }

  // ---------- 图片 ----------
  function imagePanel(w) {
    return el('div', { class: 'panel' },
      el('h2', {}, '📦 武器图片'),
      el('div', { class: 'section-desc', html: '推荐 <b>≤50×50</b> 透明 PNG（泰拉瑞亚物品多为 16~40px）。剑类横长条（如 40×40，剑尖朝右上）。上传后用「🎯 位置调整」把握把（剑柄末端）对准左下角锚点——游戏围绕它挥舞，否则武器会飘在半空。' }),
      Assets.imageUpload(w, 'sprite', {
        recommended: [50, 50], libCategory: 'weapon', anchor: 'swing',
        offsetObj: w, offsetKey: 'spriteOffset', expandObj: w, expandKey: 'spriteExpand',
        posTitle: '🎯 武器持握位置',
        inGameNote: '左侧为玩家参考剪影，右侧为你的武器在游戏中的大致比例'
      }),
      el('div', { class: 'form-grid', style: 'margin-top:12px' },
        field('命中箱宽（挥舞范围核心）', numberInput(w, 'width', { min: 4, max: 128 })),
        field('命中箱高', numberInput(w, 'height', { min: 4, max: 128 }))
      )
    );
  }

  // ---------- 音效 ----------
  function soundPanel(w) {
    const p = el('div', { class: 'panel' }, el('h2', {}, '🔊 使用音效'));
    const body = el('div');
    function renderBody() {
      body.innerHTML = '';
      const grid = el('div', { class: 'form-grid' });
      grid.appendChild(field('来源', selectInput(w, 'soundMode', [
        { v: 'vanilla', label: '原版音效' },
        { v: 'custom', label: '自定义音频文件' },
        { v: 'none', label: '无音效' }
      ], () => { renderBody(); TW_STATE.markDirty(); })));
      if (w.soundMode === 'vanilla') {
        grid.appendChild((() => {
          const ss = UI.searchSelect(w.soundVanilla || 'Item1',
            () => VANILLA.sounds.filter(s => s.n.startsWith('Item')).map(s => ({ n: s.n, id: '', zh: s.zh })),
            name => { w.soundVanilla = name; TW_STATE.markDirty(); });
          return field('原版音效', ss);
        })());
      } else if (w.soundMode === 'custom') {
        const col = el('div', { style: 'grid-column:1/-1' });
        col.appendChild(Assets.audioUpload(w, 'soundCustom', '将打包为 Assets/Sounds/<类名> 并用 SoundStyle 引用（1.4.4 规范）'));
        grid.appendChild(col);
      }
      body.appendChild(grid);
    }
    renderBody();
    p.appendChild(body);
    return p;
  }

  // ---------- 配方 ----------
  function recipeSection(w) {
    const p = el('div', { class: 'panel' }, el('h2', {}, '⚗️ 合成办法'), el('div', { class: 'section-desc' }));
    const toggleWrap = el('div', {});
    const editorWrap = el('div', {});
    function refresh() {
      editorWrap.innerHTML = '';
      if (!w.recipe) {
        editorWrap.appendChild(el('button', { class: 'btn add-row-btn', onclick() { w.recipe = { resultCount: 1, ingredients: [], tiles: ['WorkBenches'], conditions: [] }; refresh(); TW_STATE.markDirty(); } },
          '+ 为这把武器添加合成配方'));
      } else {
        const pnl = TW_EDIT_RECIPE.recipePanel(w.recipe, { title: '⚗️ 合成配方（产出本武器 ×数量）', hideResult: false });
        pnl.appendChild(el('button', { class: 'btn btn-sm btn-danger', style: 'position:absolute;top:16px;right:16px', onclick() { w.recipe = null; refresh(); TW_STATE.markDirty(); } }, '删除配方'));
        editorWrap.appendChild(pnl);
      }
    }
    refresh();
    p.appendChild(editorWrap);
    return p;
  }

  window.TW_EDIT_WEAPON = { render };
})();
