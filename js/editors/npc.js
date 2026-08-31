// npc.js — 敌怪编辑器（AI 预设 / 掉落表 / 生成条件 / 图鉴）
(function () {
  const { el, field, numberInput, textInput, selectInput } = UI;

  const AI_PRESETS = [
    { v: 'fighter', label: '战士类（走路追击、会跳，如僵尸/骷髅）', zh: '地面走地怪' },
    { v: 'flier', label: '飞行类（空中飘浮冲撞，如恶魔之眼）', zh: '飞眼类' },
    { v: 'bat', label: '飞行类（快速乱窜扑咬，如洞穴蝙蝠）', zh: '蝙蝠类' },
    { v: 'slime', label: '史莱姆（蹦跳靠近）', zh: '史莱姆' },
    { v: 'swimmer', label: '游动类（水中巡游，如金鱼）', zh: '水中生物' },
    { v: 'passive', label: '被动无害（逃跑或闲逛，如兔子）', zh: '被动生物' }
  ];

  const BIOMES = [
    ['Overworld', '地表'], ['Underground', '地下层'], ['Caverns', '洞穴层'],
    ['Snow', '雪原'], ['Desert', '沙漠'], ['Jungle', '丛林'],
    ['Hallow', '神圣之地'], ['Crimson', '猩红之地'], ['Corrupt', '腐化之地'],
    ['GlowingMushroom', '发光蘑菇地'], ['Dungeon', '地牢'], ['Underworld', '地狱'],
    ['Ocean', '海洋'], ['Granite', '花岗岩洞'], ['Marble', '大理石洞']
  ];

  function render(container, n) {
    container.innerHTML = '';
    UI.AnimPlayer.stopAll();

    container.appendChild(namePanel(n));
    container.appendChild(aiPanel(n));
    container.appendChild(statsPanel(n));
    container.appendChild(dropsPanel(n));
    container.appendChild(spawnPanel(n));
    container.appendChild(imagePanel(n));
  }

  function namePanel(n) {
    return el('div', { class: 'panel' },
      el('h2', {}, '🏷️ 名称与图鉴'),
      el('div', { class: 'form-grid' },
        field('显示名（中文）', textInput(n, 'nameZh', { placeholder: '如：冰晶魔像', onChange() { refreshTitle(); } })),
        field('类名（C# 标识符）',
          textInput(n, 'className', {
            placeholder: '如：IceGolem',
            onChange() { this.value = this.value.replace(/[^A-Za-z0-9]/g, ''); n.className = this.value; TW_STATE.markDirty(); }
          })),
        field('英文显示名（可空）', textInput(n, 'nameEn'))
      ),
      field('图鉴风味描述（游戏内 Bestiary 展示）', UI.textareaInput(n, 'bestiaryZh', { rows: 2, placeholder: '"它在暴风雪中游荡，寻找着温暖的猎物……"' }))
    );
    function refreshTitle() { document.getElementById('editor-title').textContent = `敌怪 · ${n.nameZh || n.className || '未命名'}`; }
  }

  // ---------- AI 预设 ----------
  function aiPanel(n) {
    const p = el('div', { class: 'panel' }, el('h2', {}, '🧠 行为 AI'),
      el('div', { class: 'section-desc' }, '通过克隆原版 NPC 的成熟 AI 保证手感稳定。对应关系：'));
    const table = el('table', { style: 'font-size:12px;color:var(--text-dim);border-spacing:14px 3px;margin-bottom:10px' });
    const rows = [
      ['战士类', 'NPCID.Zombie', 'aiStyle=3 + FighterAI'],
      ['飞行(眼)', 'NPCID.DemonEye', 'aiStyle=2（撞墙反弹）'],
      ['蝙蝠', 'NPCID.CaveBat', 'aiStyle=14（正弦乱飞）'],
      ['史莱姆', 'NPCID.BlueSlime', 'aiStyle=1'],
      ['游动', 'NPCID.Goldfish', 'aiStyle=16（限水内）'],
      ['被动', 'NPCID.Bunny', 'aiStyle=7']
    ];
    rows.forEach(r => table.appendChild(el('tr', {},
      el('td', {}, r[0]), el('td', { style: 'font-family:Consolas,monospace' }, r[1]),
      el('td', {}, r[2]))));
    p.appendChild(table);
    p.appendChild(el('div', { class: 'form-grid' },
      field('预设', selectInput(n, 'aiPreset', AI_PRESETS.map(a => ({ v: a.v, label: a.label }))))
    ));
    return p;
  }

  // ---------- 数值 ----------
  function statsPanel(n) {
    return el('div', { class: 'panel' },
      el('h2', {}, '🔢 战斗数值'),
      el('div', { class: 'form-grid' },
        field('最大生命', numberInput(n, 'lifeMax', { min: 1, max: 1000000 })),
        field('接触伤害', numberInput(n, 'damage', { min: 0, max: 500 })),
        field('防御', numberInput(n, 'defense', { min: 0, max: 999 })),
        field('击退抗性 %', numberInput(n, 'knockBackResist', { min: 0, max: 100 }), { text: '100=完全免疫击退' })
      ),
      el('hr', { class: 'divider' }),
      el('label', { class: 'f-label' }, '掉落金钱（死亡时按金币价值掉落）'),
      el('div', { style: 'display:flex;gap:12px;max-width:480px' },
        field('🟡 金币', numberInput(n, 'moneyGp', { min: 0, max: 999 })),
        field('⚪ 银币', numberInput(n, 'moneySp', { min: 0, max: 99 })),
        field('🟤 铜币', numberInput(n, 'moneyCp', { min: 0, max: 99 }))
      )
    );
  }

  // ---------- 掉落 ----------
  function dropsPanel(n) {
    const p = el('div', { class: 'panel' }, el('h2', {}, '🎁 掉落表'));
    const list = el('div', { class: 'rowlist' });

    function renderList() {
      list.innerHTML = '';
      n.drops.forEach((d, i) => list.appendChild(dropRow(d, i)));
      if (!n.drops.length) list.appendChild(el('span', { class: 'hint' }, '暂无掉落物'));
    }

    function dropRow(d, i) {
      const row = el('div', { class: 'rowlist-row' });
      const srcSel = selectInput(d, 'source', [
        { v: 'vanilla', label: '原版物品' }, { v: 'mod', label: '本模组内容' }
      ], () => { d.itemId = ''; d.elemId = ''; renderList(); });

      const pickerCol = el('div', { class: 'grow' });
      if (d.source === 'vanilla') {
        const ss = UI.searchSelect(d.itemId || '', () => VANILLA.items.map(x => ({ n: x.n, id: x.id, zh: x.zh })),
          name => { d.itemId = name; TW_STATE.markDirty(); });
        pickerCol.appendChild(ss);
      } else {
        const opts = TW_EDIT_RECIPE.modContentOptions().filter(o => !o.v.endsWith(':bag'));
        const sel = el('select', { onchange() { d.elemId = this.value; TW_STATE.markDirty(); } });
        sel.appendChild(el('option', { value: '' }, '— 选择 —'));
        opts.forEach(o => sel.appendChild(el('option', { value: o.v, selected: o.v === d.elemId }, o.label)));
        pickerCol.appendChild(sel);
      }

      row.appendChild(el('span', {}, '#' + (i + 1)));
      row.appendChild(el('div', { style: 'width:110px' }, srcSel));
      row.appendChild(pickerCol);
      const cnts = el('div', { style: 'display:flex;gap:6px;align-items:center' });
      cnts.appendChild(el('span', { class: 'hint' }, '数量'));
      cnts.appendChild(el('div', { class: 'num-in' }, numberInput(d, 'min', { min: 1, max: 999 })));
      cnts.appendChild(el('span', {}, '~'));
      cnts.appendChild(el('div', { class: 'num-in' }, numberInput(d, 'max', { min: 1, max: 999 })));
      row.appendChild(cnts);

      const chanceWrap = el('div', { style: 'width:150px;display:flex;align-items:center;gap:6px' });
      chanceWrap.appendChild(el('span', { class: 'hint' }, '概率%'));
      chanceWrap.appendChild(numberInput(d, 'chancePct', { min: 0.01, max: 100, step: 0.5 }));
      row.appendChild(chanceWrap);

      row.appendChild(el('button', { class: 'icon-btn', onclick() { n.drops.splice(i, 1); renderList(); TW_STATE.markDirty(); } }, '🗑️'));
      return row;
    }

    renderList();
    p.appendChild(list);
    p.appendChild(el('button', {
      class: 'btn btn-sm add-row-btn',
      onclick() { n.drops.push({ source: 'vanilla', itemId: '', elemId: '', min: 1, max: 1, chancePct: 50 }); renderList(); TW_STATE.markDirty(); }
    }, '+ 添加掉落'));
    return p;
  }

  // ---------- 生成条件 ----------
  function spawnPanel(n) {
    const p = el('div', { class: 'panel' }, el('h2', {}, '🌙 自然生成条件'),
      el('div', { class: 'section-desc' }, '不满足条件时不会自然刷出；召唤类/事件类的 Boss 不受此项影响。'));

    const timeSel = selectInput(n, 'spawnTime', [
      { v: 'always', label: '白天+夜晚均可' },
      { v: 'day', label: '仅白天' },
      { v: 'night', label: '仅夜晚' }
    ]);

    const biomeWrap = el('div', {});
    BIOMES.forEach(([v, label]) => {
      biomeWrap.appendChild(el('label', { class: 'chk-inline' },
        el('input', {
          type: 'checkbox', checked: n.spawnBiomes.includes(v),
          onchange() {
            const i = n.spawnBiomes.indexOf(v);
            if (this.checked && i < 0) n.spawnBiomes.push(v);
            else if (!this.checked && i >= 0) n.spawnBiomes.splice(i, 1);
            TW_STATE.markDirty();
          }
        }), label));
    });

    p.appendChild(el('div', { class: 'form-grid' },
      field('时段', timeSel),
      field('生成权重倍率 %（相对同类基础权重）', numberInput(n, 'spawnWeight', { min: 1, max: 2000 }))
    ));
    p.appendChild(field('环境（可多选，多选时需同时满足）', biomeWrap));
    return p;
  }

  // ---------- 图片 ----------
  function imagePanel(n) {
    const p = el('div', { class: 'panel' },
      el('h2', {}, '📦 外观图片（竖条精灵表）'),
      el('div', { class: 'section-desc' },
        '多帧动画：帧自上而下排成一列（如 24×40 ×3帧 → 图片 24×120），单帧高度必须能被帧数整除。', el('br'), '单帧图片也可以：直接把帧数填 1，或上传后点「🖼️ 按单帧使用」。',
        el('br'), '命中箱应只覆盖单帧大小（不是整张图）。',
        el('br'), '游戏绘制规则：贴图帧', el('b', {}, '水平居中于命中箱、帧底对齐命中箱底再下沉 4px'),
        '——帧比命中箱高的部分全部露在上方。觉得怪物浮空或陷进地面，用下面的「🎯 位置调整」把贴图在帧内挪一下即可。'),
      el('div', { class: 'form-grid', style: 'margin-bottom:12px' },
        field('动画帧数（修改后重进此页刷新预览）', numberInput(n, 'frames', { min: 1, max: 60, step: 1 }))
      ),
      Assets.imageUpload(n, 'sprite', {
        framesObj: n, framesKey: 'frames', libCategory: 'npc',
        offsetObj: n, offsetKey: 'spriteOffset', hitObj: n,
        posTitle: '🎯 敌怪贴图对齐（地面 / 命中箱）'
      }),
      el('div', { class: 'form-grid', style: 'margin-top:12px' },
        field('命中箱宽（=单帧宽）', numberInput(n, 'width', { min: 4, max: 256 })),
        field('命中箱高（=单帧高）', numberInput(n, 'height', { min: 4, max: 256 }))
      ),
      el('hr', { class: 'divider' })
    );

    p.appendChild(UI.checkboxInput(n, 'banner', '生成专属旗帜（击杀计数旗）', () => {
      renderBanner(); TW_STATE.markDirty();
    }));
    const bannerWrap = el('div');
    p.appendChild(bannerWrap);
    renderBanner();

    function renderBanner() {
      bannerWrap.innerHTML = '';
      if (!n.banner) return;
      bannerWrap.appendChild(field('旗帜图片（16×48 或其倍数的竖图，可选；未传则复用主精灵首帧）',
        Assets.imageUpload(n, 'bannerSprite', { recommended: [32, 96], libCategory: 'banner', showInGame: false })));
    }
    return p;
  }

  window.TW_EDIT_NPC = { render };
})();
