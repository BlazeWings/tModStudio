// mod.js — 模组全局设置编辑器
(function () {
  const { el, field, textInput } = UI;

  function render(container) {
    const m = TW_STATE.project.mod;
    container.innerHTML = '';
    UI.AnimPlayer.stopAll();

    container.appendChild(el('div', { class: 'panel' },
      el('h2', {}, '🧱 基本信息'),
      el('div', { class: 'section-desc' }, '内部名即模组文件夹名与代码命名空间，导出后解压到 ModSources 时使用。'),
      el('div', { class: 'form-grid' },
        field('内部名（英文字母开头，无空格）',
          textInput(m, 'internalName', {
            placeholder: '如：MyFirstMod',
            onChange() { onModNameChange(); }
          }),
          (() => { const h = el('div', { class: 'hint', id: 'modname-hint' }); return h; })()),
        field('显示名（游戏内菜单展示）',
          textInput(m, 'displayName', { placeholder: '如：我的第一个模组' })),
        field('作者', textInput(m, 'author', { placeholder: '你的名字' })),
        field('版本号（2~4 段数字，如 0.1 或 1.2.0）',
          textInput(m, 'version', { placeholder: '0.1', onChange() { versionHint(); } },)),
        field('主页链接（可选）', textInput(m, 'homepage', { placeholder: 'https://…' }))
      ),
      field('简介（description.txt 内容，建议一句话说明模组内容）',
        UI.textareaInput(m, 'description', { rows: 2 })),

      el('hr', { class: 'divider' }),
      el('h2', {}, '🖼️ 模组图标'),
      el('div', { class: 'section-desc', html: '主图标固定为 <b>80×80</b>、小图标固定为 <b>30×30</b>（工具自动缩放生成）。图标显示在模组列表中。' }),
      (() => {
        const grid = el('div', { style: 'display:flex;gap:28px;flex-wrap:wrap' });
        const slot80 = el('div', {});
        const slot30 = el('div', {});
        function iconSlot(size) {
          return Assets.imageUpload(m, size === 80 ? 'icon80' : 'icon30', {
            fixedSize: [size, size],
            recommended: null,
            libCategory: 'modicon',
            hint: `将强制缩放为 ${size}×${size} PNG`,
            showInGame: false
          });
        }
        grid.appendChild(el('div', {}, el('div', { class: 'f-label', style: 'font-size:12.5px;color:#9a97b8;margin-bottom:6px' }, '主图标 (80×80)'), iconSlot(80)));
        grid.appendChild(el('div', {}, el('div', { class: 'f-label', style: 'font-size:12.5px;color:#9a97b8;margin-bottom:6px' }, '小图标 (30×30)'), iconSlot(30)));
        return grid;
      })()
    ));

    container.appendChild(el('div', { class: 'panel' },
      el('h2', {}, '📊 项目内容统计'),
      statsGrid()
    ));

    function validateName() {
      const h = container.querySelector('#modname-hint');
      if (!h) return;
      const v = m.internalName;
      if (!v) { h.className = 'hint'; h.textContent = '必填。示例：MyFirstMod'; }
      else if (!TW_STATE.validation.modName(v)) {
        h.className = 'hint err';
        h.textContent = '✘ 无效：需以字母开头，仅含字母数字，长度≤50';
      } else if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(v)) {
        h.className = 'hint err'; h.textContent = '✘ Windows 保留名，请更换';
      } else {
        h.className = 'hint warn';
        h.textContent = `✔ 可用 · 将创建文件夹 ModSources/${v}/`;
      }
    }

    function versionHint() {
      // 简单提示
      if (!TW_STATE.validation.version(m.version)) UI.toast('版本号格式应为 2~4 段数字，例如 0.1、1.0.0（仍可继续编辑）', 'warn');
    }

    function onModNameChange() { validateName(); TW_STATE.markDirty(); render(container); }

    validateName();
  }

  function statsGrid() {
    const p = TW_STATE.project;
    const cell = (num, label, kind) => el('div', { class: 'field' },
      el('div', { style: 'font-size:26px;font-weight:bold;color:var(--accent)' }, String(num)),
      el('div', { class: 'hint' }, label));
    const g = el('div', { class: 'form-grid' });
    g.appendChild(cell(p.weapons.length, '武器'));
    g.appendChild(cell(p.items.length, '物品'));
    g.appendChild(cell(p.accessories.length, '饰品'));
    g.appendChild(cell(p.armors.length, '护甲'));
    g.appendChild(cell(p.npcs.length, '敌怪'));
    g.appendChild(cell(p.bosses.length, 'Boss'));
    return g;
  }

  window.TW_EDIT_MOD = { render };
})();
