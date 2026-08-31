// boss.js — Boss 编辑器（含路径画布）
(function () {
  const { el, field, numberInput, textInput, selectInput } = UI;

  const MUSIC_OPTS = [
    ['Boss1', '克苏鲁之眼风格'], ['Boss2', '世吞/克脑风格'], ['Boss3', '骷髅王风格'],
    ['Boss4', '蜂王风格'], ['Boss5', '血肉墙风格'], ['Boss6', '双子魔眼（硬mode）'],
    ['Plantera', '世纪之花'], ['Golem', '石巨人'], ['DukeFishron', '猪龙鱼公爵'],
    ['QueenSlime', '史莱姆女王'], ['EmpressOfLight', '光之女皇'], ['LunarBoss', '月球领主'],
    ['KingSlime', '史莱姆王'], ['Deerclops', '独眼巨鹿'], ['QueenBee', '蜂王']
  ];

  function render(container, b) {
    container.innerHTML = '';
    UI.AnimPlayer.stopAll();

    container.appendChild(namePanel(b));
    container.appendChild(statsPanel(b));
    container.appendChild(pathPanel(b));
    container.appendChild(imagePanel(b));
    container.appendChild(musicPanel(b));
    container.appendChild(summonPanel(b));
    container.appendChild(bagPanel(b));
    container.appendChild(bestiaryPanel(b));
  }

  function namePanel(b) {
    return el('div', { class: 'panel' },
      el('h2', {}, '🏷️ 名称'),
      el('div', { class: 'form-grid' },
        field('显示名（中文）', textInput(b, 'nameZh', { placeholder: '如：风暴之王', onChange() { refreshTitle(); } })),
        field('类名（C# 标识符）',
          textInput(b, 'className', {
            placeholder: '如：StormKing',
            onChange() { this.value = this.value.replace(/[^A-Za-z0-9]/g, ''); b.className = this.value; TW_STATE.markDirty(); }
          }),
          { text: '将自动派生 召唤物（类名Summon）与宝藏袋（类名Bag）' }),
        field('英文显示名（可空）', textInput(b, 'nameEn'))
      )
    );
    function refreshTitle() { document.getElementById('editor-title').textContent = `Boss · ${b.nameZh || b.className || '未命名'}`; }
  }

  function statsPanel(b) {
    return el('div', { class: 'panel' },
      el('h2', {}, '🔢 Boss 数值'),
      el('div', { class: 'form-grid' },
        field('最大生命', numberInput(b, 'lifeMax', { min: 1, max: 10000000 }), { text: '专家模式×2，大师×3（游戏自动）' }),
        field('接触伤害', numberInput(b, 'damage', { min: 0, max: 1000 }), { text: '专家×2' }),
        field('防御', numberInput(b, 'defense', { min: 0, max: 999 })),
        field('击退抗性 %', numberInput(b, 'knockBackResist', { min: 0, max: 100 }), { text: 'Boss 建议 100' }),
        field('体型占用（npcSlots）', numberInput(b, 'npcSlots', { min: 1, max: 200 }), { text: '越大越「占位」，建议 10' }),
        field('💰 掉落金钱-金币', numberInput(b, 'moneyGp', { min: 0, max: 999 })),
        field('💰 银币', numberInput(b, 'moneySp', { min: 0, max: 99 })),
        field('💰 铜币', numberInput(b, 'moneyCp', { min: 0, max: 99 }))
      ),
      el('hr', { class: 'divider' }),
      el('div', { class: 'form-grid' },
        field('移动风格', selectInput(b, 'moveStyle', [
          { v: 'smooth', label: '平滑巡航（匀速沿路径飞）' },
          { v: 'dash', label: '冲刺突进（在路径点间瞬冲）' }
        ])),
        field('移动速度', numberInput(b, 'speed', { min: 1, max: 40, step: 0.5 }), { text: '像素/tick；8≈悠闲，14≈迅捷' })
      ),
      el('hr', { class: 'divider' }),
      (() => {
        const box = el('div', {});
        box.appendChild(UI.checkboxInput(b, 'phaseTwoEnabled', '启用二阶段（血量降到阈值后换路径并提速）', () => {
          renderP2(); TW_STATE.markDirty();
        }));
        const p2 = el('div', { id: 'p2-extra' });
        box.appendChild(p2);
        renderP2();
        function renderP2() {
          p2.innerHTML = '';
          if (!b.phaseTwoEnabled) return;
          p2.appendChild(el('div', { class: 'form-grid', style: 'margin-top:8px' },
            field('触发血量 %（≤）', numberInput(b, 'phaseTwoHpPct', { min: 1, max: 99 })),
            field('二阶段提速 %', numberInput(b, 'phaseTwoSpeedBoost', { min: 0, max: 300 }))
          ));
          p2.appendChild(el('div', { class: 'inline-note' }, '在下方「移动路径」页签中切换到 阶段B 绘制二阶段路径。'));
        }
        return box;
      })()
    );
  }

  // ---------- 路径（Tab：阶段A / 阶段B）----------
  function pathPanel(b) {
    const p = el('div', { class: 'panel' },
      el('h2', {}, '🗺️ 移动路径（画图规划）'),
      el('div', { class: 'section-desc', html:
        '路径点是 <b>相对玩家位置的偏移</b>（Boss 带着偏移追踪玩家）。画布中 16px = 1 格；绿线为轨迹，黄点为实时模拟。' }));
    p.appendChild(UI.tabs([
      {
        id: 'a', label: `阶段 A（${b.pathA.points.length} 点）`, render(c) {
          const wrap = el('div', { class: 'path-layout' });
          const left = el('div', { class: 'path-canvas-wrap' });
          new PathCanvas(left, b.pathA);
          const right = el('div', { class: 'path-side' });
          right.appendChild(field('路径模式', selectInput(b.pathA, 'mode', [
            { v: 'loop', label: '环形循环（首尾相连）' },
            { v: 'pingpong', label: '往返（A→B→A）' }
          ])));
          right.appendChild(el('div', { class: 'inline-note', style: 'line-height:2.1' },
            el('b', {}, '操作'), el('br'),
            el('span', { class: 'kbd' }, '左键'), ' 点空白 = 加点', el('br'),
            el('span', { class: 'kbd' }, '左键'), ' 拖住点 = 移动', el('br'),
            el('span', { class: 'kbd' }, '右键'), ' 点点 = 删除', el('br'),
            el('span', { class: 'kbd' }, '手绘'), ' 按住画线，松开自动简化'));
          wrap.appendChild(left); wrap.appendChild(right);
          c.appendChild(wrap);
        }
      },
      {
        id: 'b', label: `阶段 B（${b.pathB.points.length} 点）`, render(c) {
          if (!b.phaseTwoEnabled) {
            c.appendChild(el('div', { class: 'empty-tip' }, '未启用二阶段 —— 在「Boss 数值」底部勾选后可绘制阶段 B 路径。'));
            return;
          }
          const wrap = el('div', { class: 'path-layout' });
          const left = el('div', { class: 'path-canvas-wrap' });
          new PathCanvas(left, b.pathB);
          wrap.appendChild(left);
          wrap.appendChild(el('div', { class: 'path-side' },
            field('路径模式', selectInput(b.pathB, 'mode', [
              { v: 'loop', label: '环形循环' },
              { v: 'pingpong', label: '往返' }
            ])),
            el('div', { class: 'inline-note' }, '阶段 B 若不画点，则沿用阶段 A 路径（仅提速）。')));
          c.appendChild(wrap);
        }
      }
    ]));
    return p;
  }

  function imagePanel(b) {
    return el('div', { class: 'panel' },
      el('h2', {}, '📦 Boss 外观'),
      el('div', { class: 'section-desc', html:
        '多帧动画：帧自上而下排成竖条（如单帧 120×90 ×4帧 → 总高 360）。单帧图片也可以：帧数填 1 或上传后点「🖼️ 按单帧使用」。另可传一张 Boss 头像小图（不传自动生成）。<br>'
        + '绘制规则与敌怪相同：<b>贴图帧水平居中于命中箱、帧底对齐命中箱底再下沉 4px</b>，用「🎯 位置调整」可实时看到 Boss 站在地面上的样子。' }),
      el('div', { class: 'form-grid', style: 'margin-bottom:12px' },
        field('动画帧数', numberInput(b, 'frames', { min: 1, max: 60 })),
        field('命中箱宽（px）', numberInput(b, 'width', { min: 8, max: 512 })),
        field('命中箱高（px）', numberInput(b, 'height', { min: 8, max: 512 }))
      ),
      Assets.imageUpload(b, 'sprite', {
        framesObj: b, framesKey: 'frames', libCategory: 'boss',
        offsetObj: b, offsetKey: 'spriteOffset', hitObj: b,
        posTitle: '🎯 Boss 贴图对齐（地面 / 命中箱）'
      }),
      el('hr', { class: 'divider' }),
      el('label', { class: 'f-label', html: 'Boss 头像（<b>底部血条和地图图标必需</b>，推荐 32×32~96×96；不上传会自动用 Boss 外观第一帧生成）' }),
      Assets.imageUpload(b, 'headIcon', { recommended: [64, 64], libCategory: 'bosshead', showInGame: false })
    );
  }

  function musicPanel(b) {
    const p = el('div', { class: 'panel' }, el('h2', {}, '🎵 Boss 音乐'));
    const body = el('div', { class: 'form-grid' });
    body.appendChild(field('来源', selectInput(b, 'musicMode', [
      { v: 'vanilla', label: '原版音乐' },
      { v: 'custom', label: '自定义音乐文件（ogg 建议循环）' }
    ], () => { renderMusic(); TW_STATE.markDirty(); })));
    const dyn = el('div', { style: 'grid-column:1/-1' });
    function renderMusic() {
      dyn.innerHTML = '';
      if (b.musicMode === 'vanilla') {
        const sel = el('select', { onchange() { b.musicVanilla = this.value; TW_STATE.markDirty(); } });
        MUSIC_OPTS.forEach(([v, label]) => sel.appendChild(el('option', { value: v, selected: b.musicVanilla === v }, `${v} — ${label}`)));
        if (!MUSIC_OPTS.some(([v]) => v === b.musicVanilla)) { b.musicVanilla = MUSIC_OPTS[0][0]; sel.value = b.musicVanilla; }
        dyn.appendChild(UI.field('原版 Boss 曲目', sel));
      } else {
        dyn.appendChild(Assets.audioUpload(b, 'musicCustom', '文件放入 Assets/Music/ 自动注册；建议 ogg、可无缝循环。'));
      }
    }
    renderMusic();
    p.appendChild(body); p.appendChild(dyn);
    return p;
  }

  // ---------- 召唤物 ----------
  function summonPanel(b) {
    const si = b.spawnItem;
    const p = el('div', { class: 'panel' },
      el('h2', {}, '📢 召唤物（自动生成 ' + (b.className || 'Boss') + 'Summon）'),
      el('div', { class: 'section-desc' }, '手持举起使用后召唤 Boss。已自动处理单人/多人联机两种召唤代码。'));
    p.appendChild(el('div', { class: 'form-grid' },
      field('召唤物显示名（中文，可空=同Boss名）', textInput(si, 'nameZh', { placeholder: b.nameZh || '如：风暴之王的号角' })),
      field('稀有度', UI.raritySelect(si, 'useRarity')),
      (() => {
        const f = field('卖出价值', UI.valueQuartet(si));
        return f;
      })()
    ));
    p.appendChild(Assets.imageUpload(si, 'sprite', { recommended: [32, 32], libCategory: 'item', showInGame: false }));
    p.appendChild(el('div', { style: 'margin-top:10px' },
      el('label', { class: 'f-label' }, '召唤物合成配方（可空=仅掉落获得）'),
      (() => {
        if (!si.recipe) si.recipe = null;
        const holder = el('div');
        function refresh() {
          holder.innerHTML = '';
          if (!si.recipe) {
            holder.appendChild(el('button', { class: 'btn btn-sm add-row-btn', onclick() { si.recipe = { resultCount: 1, ingredients: [], tiles: ['DemonAltar'], conditions: [] }; refresh(); TW_STATE.markDirty(); } },
              '+ 添加召唤物配方'));
          } else {
            const pnl = TW_EDIT_RECIPE.recipePanel(si.recipe, { title: '⚗️ 召唤物配方', hideResult: true });
            pnl.appendChild(el('button', { class: 'btn btn-sm btn-danger', style: 'position:absolute;top:16px;right:16px', onclick() { si.recipe = null; refresh(); TW_STATE.markDirty(); } }, '删除配方'));
            holder.appendChild(pnl);
          }
        }
        refresh();
        return holder;
      })()
    ));
    return p;
  }

  // ---------- 宝藏袋 / 掉落 ----------
  function bagPanel(b) {
    const p = el('div', { class: 'panel' },
      el('h2', {}, '💰 掉落与宝藏袋'));

    const box = el('div', {});
    box.appendChild(UI.checkboxInput(b, 'expertBag', '生成专家模式宝藏袋（' + (b.className || 'Boss') + 'Bag，右键开启）', () => { renderDrops(); TW_STATE.markDirty(); }));
    const bagExtra = el('div', { style: 'margin-top:6px' });
    box.appendChild(el('label', { class: 'chk-inline', style: 'margin-top:6px' },
      el('input', {
        type: 'checkbox', checked: b.bagPreHardmode,
        onchange() { b.bagPreHardmode = this.checked; TW_STATE.markDirty(); }
      }), '标记为 PreHardmode 类宝藏袋（影响开发套装掉落规则）'));
    box.appendChild(bagExtra);

    const direct = el('div', { style: 'margin-top:8px' });
    function renderDrops() {
      bagExtra.innerHTML = '';
      direct.innerHTML = '';
      if (b.expertBag) {
        bagExtra.appendChild(el('div', { class: 'section-desc' }, '宝藏袋掉落（开启袋子时获得；金钱按 Boss 掉落价值自动折算）：'));
        bagExtra.appendChild(buildDropList(b.bagDrops, true));
      } else {
        direct.appendChild(el('div', { class: 'section-desc' }, '直接掉落（击杀 Boss 直接掉在地上）：'));
        direct.appendChild(buildDropList(b.directDrops, false));
      }
    }

    function buildDropList(arr, isBag) {
      const list = el('div', { class: 'rowlist' });
      function renderList() {
        list.innerHTML = '';
        arr.forEach((d, i) => list.appendChild(dropRow(d, i)));
        if (!arr.length) list.appendChild(el('span', { class: 'hint' }, isBag ? '（只有金钱）' : '（无直接掉落）'));
      }
      function dropRow(d, i) {
        const row = el('div', { class: 'rowlist-row' });
        const srcSel = selectInput(d, 'source', [
          { v: 'vanilla', label: '原版物品' }, { v: 'mod', label: '本模组内容' }
        ], () => { d.itemId = ''; d.elemId = ''; renderList(); });

        const pickerCol = el('div', { class: 'grow' });
        if (d.source === 'vanilla') {
          pickerCol.appendChild(UI.searchSelect(d.itemId || '', () => VANILLA.items.map(x => ({ n: x.n, id: x.id, zh: x.zh })),
            name => { d.itemId = name; TW_STATE.markDirty(); }));
        } else {
          const sel = el('select', { onchange() { d.elemId = this.value; TW_STATE.markDirty(); } });
          sel.appendChild(el('option', { value: '' }, '— 选择 —'));
          TW_EDIT_RECIPE.modContentOptions().filter(o => !o.v.endsWith(':bag')).forEach(o =>
            sel.appendChild(el('option', { value: o.v, selected: o.v === d.elemId }, o.label)));
          pickerCol.appendChild(sel);
        }

        row.appendChild(el('span', {}, '#' + (i + 1)));
        row.appendChild(el('div', { style: 'width:110px' }, srcSel));
        row.appendChild(pickerCol);
        const cnts = el('div', { style: 'display:flex;gap:6px;align-items:center' });
        cnts.appendChild(el('span', { class: 'hint' }, '数量'));
        cnts.appendChild(el('div', { class: 'num-in' }, numberInput(d, 'min', { min: 1, max: 9999 })));
        cnts.appendChild(el('span', {}, '~'));
        cnts.appendChild(el('div', { class: 'num-in' }, numberInput(d, 'max', { min: 1, max: 9999 })));
        row.appendChild(cnts);
        const chanceWrap = el('div', { style: 'width:150px;display:flex;gap:6px;align-items:center' });
        chanceWrap.appendChild(el('span', { class: 'hint' }, '概率%'));
        chanceWrap.appendChild(numberInput(d, 'chancePct', { min: 0.5, max: 100, step: 0.5 }));
        row.appendChild(chanceWrap);
        row.appendChild(el('button', { class: 'icon-btn', onclick() { arr.splice(i, 1); renderList(); TW_STATE.markDirty(); } }, '🗑️'));
        return row;
      }
      renderList();
      const wrap = el('div');
      wrap.appendChild(list);
      wrap.appendChild(el('button', {
        class: 'btn btn-sm add-row-btn',
        onclick() {
          arr.push({ source: 'vanilla', itemId: '', elemId: '', min: 1, max: 1, chancePct: 100 });
          renderList(); TW_STATE.markDirty();
        }
      }, '+ 添加掉落'));
      return wrap;
    }

    renderDrops();
    p.appendChild(box); p.appendChild(direct);
    return p;
  }

  function bestiaryPanel(b) {
    return el('div', { class: 'panel' },
      el('h2', {}, '📖 图鉴风味文字'),
      el('div', { class: 'section-desc' }, '显示在游戏怪物图鉴中的介绍文本。'),
      UI.textareaInput(b, 'bestiaryZh', { rows: 3, placeholder: '"风暴在天空中盘旋，它的怒吼预示着灾难……"' }));
  }

  window.TW_EDIT_BOSS = { render };
})();
