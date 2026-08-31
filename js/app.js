// app.js — 应用入口：导航、编辑器路由、项目菜单
(function () {
  const KIND_META = {
    weapons: { label: '⚔️ 武器', editor: 'TW_EDIT_WEAPON', single: '新武器' },
    items: { label: '⚗️ 物品', editor: 'TW_EDIT_ITEM', single: '新物品' },
    accessories: { label: '💍 饰品', editor: 'TW_EDIT_ACCESSORY', single: '新饰品' },
    armors: { label: '🛡️ 护甲', editor: 'TW_EDIT_ARMOR', single: '新护甲' },
    npcs: { label: '👹 敌怪', editor: 'TW_EDIT_NPC', single: '新敌怪' },
    bosses: { label: '👑 Boss', editor: 'TW_EDIT_BOSS', single: '新 Boss' }
  };

  const App = window.App = {
    init() {
      this.wireMenus();
      this.renderNav();
      this.openEditor('welcome');
    },

    wireMenus() {
      document.getElementById('btn-export').addEventListener('click', () => TW_EXPORT.exportModZip());
      document.getElementById('btn-export-tmod').addEventListener('click', () => TW_INSTALL.exportToTmod());
      document.getElementById('modsources-status').addEventListener('click', () => TW_INSTALL.chooseTarget());
      TW_INSTALL.refreshStatus();
      document.getElementById('btn-save-json').addEventListener('click', () => TW_EXPORT.exportProjectJson());
      document.getElementById('btn-new').addEventListener('click', () => {
        UI.confirmModal('新建项目将清空当前全部内容（建议先「保存 JSON」备份），确定？', () => {
          TW_STATE.project = TW_STATE.createDefaultProject();
          TW_STATE.selection = { kind: null, id: null };
          TW_STATE.saveNow();
          this.renderNav();
          this.openEditor('welcome');
        });
      });
      const helper = document.getElementById('file-open-json');
      document.getElementById('btn-open-json').addEventListener('click', () => helper.click());
      helper.addEventListener('change', () => {
        if (helper.files[0]) TW_EXPORT.importProjectJson(helper.files[0]);
        helper.value = '';
      });
    },

    nameOf(e) {
      return e.nameZh || e.nameEn || (e.className || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2') || '未命名';
    },

    renderNav() {
      const p = TW_STATE.project;
      const nav = document.getElementById('nav');
      nav.innerHTML = '';
      const sel = TW_STATE.selection;

      // —— 模组设置 / 素材库（单页）——
      nav.appendChild(el('div', {
        class: 'nav-section',
        onclick: () => this.openEditor('mod')
      }, el('div', { class: 'nav-item' + (sel.kind === 'mod' ? ' active' : '') }, '🧱 模组设置')));
      nav.appendChild(el('div', {
        class: 'nav-section',
        onclick: () => this.openEditor('library')
      }, el('div', { class: 'nav-item' + (sel.kind === 'library' ? ' active' : '') }, '🖼️ 素材库')));

      for (const [kind, meta] of Object.entries(KIND_META)) {
        const list = p[kind];
        const sec = el('div', { class: 'nav-section' });
        sec.appendChild(el('div', { class: 'nav-head', onclick() { sec.classList.toggle('collapsed'); } },
          el('span', { class: 'chev' }, '▼'), meta.label,
          el('span', { style: 'color:#55537a' }, `（${list.length}）`)));
        const items = el('div', { class: 'nav-items' });
        for (const e of list) {
          items.appendChild(el('div', {
            class: 'nav-item' + (sel.kind === kind && sel.id === e.id ? ' active' : ''),
            onclick: () => this.openEditor(kind, e.id)
          },
            el('span', { class: 'ni-name' }, this.nameOf(e)),
            el('button', {
              class: 'ni-del', title: '删除', onclick(ev) {
                ev.stopPropagation();
                UI.confirmModal(`删除「${App.nameOf(e)}」？`, () => {
                  TW_STATE.remove(kind, e.id);
                  App.renderNav();
                  App.openEditor('welcome');
                });
              }
            }, '🗑')));
        }
        items.appendChild(el('button', {
          class: 'nav-add', onclick: () => this.createElement(kind)
        }, `＋ ${meta.single}`));
        sec.appendChild(items);
        sec.dataset.kind = kind;
        nav.appendChild(sec);
      }
      // 内容多时侧栏会滚动：把当前编辑的区滚入视野，避免「＋ 新增」按钮被推出屏幕外
      if (sel.kind) {
        const active = nav.querySelector(`.nav-section[data-kind="${sel.kind}"]`);
        if (active) active.scrollIntoView({ block: 'nearest' });
      }
    },

    createElement(kind) {
      const meta = KIND_META[kind];
      const dlg = UI.modal(`创建${meta.single}`, el('div', {},
        UI.field('先给它起个名字（中文显示名，之后可改）', el('input', {
          type: 'text', id: 'new-elem-name', placeholder: { weapons: '星辰之刃', items: '星辉碎片', npcs: '冰晶魔像', bosses: '风暴之王' }[kind]
        })),
        UI.field('C# 类名（英文，字母开头，留空自动生成）', el('input', {
          type: 'text', id: 'new-elem-cls', placeholder: { weapons: 'StarBlade', items: 'StarShard', npcs: 'IceGolem', bosses: 'StormKing' }[kind]
        }))
      ), [
        { label: '取消' },
        {
          label: '创建', class: 'btn-primary', onClick(box) {
            const name = box.querySelector('#new-elem-name').value.trim();
            let cls = box.querySelector('#new-elem-cls').value.trim().replace(/[^A-Za-z0-9]/g, '');
            if (cls && !/^[A-Za-z]/.test(cls)) cls = 'X' + cls;
            const e = TW_STATE.add(kind, { nameZh: name });
            if (cls) {
              e.className = cls;
              TW_STATE.fixClassName(e);
            }
            App.renderNav();
            App.openEditor(kind, e.id);
          }
        }
      ]);
      setTimeout(() => dlg.box?.querySelector('#new-elem-name')?.focus(), 50);
    },

    openEditor(kind, id) {
      TW_STATE.selection = { kind: kind === 'welcome' ? null : kind, id: id || null };
      const container = document.getElementById('editor-container');
      const welcome = document.getElementById('welcome-screen');
      const title = document.getElementById('editor-title');
      UI.AnimPlayer.stopAll();

      if (kind === 'welcome' || (!id && kind !== 'mod' && kind !== 'library')) {
        if (kind === 'welcome' || !id) {
          welcome.hidden = false;
          container.hidden = true;
          title.textContent = '欢迎使用泰拉工坊';
          this.renderWelcome();
          return;
        }
      }

      welcome.hidden = true;
      container.hidden = false;
      container.innerHTML = '';
      this.renderNav();

      if (kind === 'mod') {
        title.textContent = '模组设置';
        TW_EDIT_MOD.render(container);
        return;
      }
      if (kind === 'library') {
        title.textContent = '素材库';
        TW_EDIT_LIBRARY.render(container);
        return;
      }

      const e = TW_STATE.get(kind, id);
      if (!e) { this.openEditor('welcome'); return; }
      const meta = KIND_META[kind];
      title.textContent = `${meta.label.replace(/^\S+\s/, '')} · ${this.nameOf(e)}`;
      window[meta.editor].render(container, e);
    },

    renderWelcome() {
      const p = TW_STATE.project;
      const welcome = document.getElementById('welcome-screen');
      welcome.innerHTML = '';
      const card = (icon, t, d, onclick) => el('div', { class: 'welcome-card', onclick }, el('div', { class: 'wc-icon' }, icon), el('h3', {}, t), el('p', {}, d));
      const create = (kind) => () => this.createElement(kind);

      welcome.appendChild(el('div', { class: 'welcome-hero' },
        el('div', { class: 'big' }, '⛏️🌍'),
        el('h2', {}, '泰拉工坊'),
        el('p', {}, '像 MCreator 一样可视化制作 tModLoader 模组：填数值、画 Boss 路径、传图片音频、配合成表，一键导出可在游戏内直接编译的完整模组源码工程。全程无需写代码。'),
        el('div', { class: 'welcome-grid' },
          card('⚔️', '制作武器', '近战 / 远程 / 魔法 / 召唤四系预设，伤害、音效、弹幕、合成一应俱全。', create('weapons')),
          card('👑', '添加 Boss', '画图规划移动路径、二阶段、专属音乐、召唤物与宝藏袋。', create('bosses')),
          card('👹', '添加敌怪', '成熟 AI 预设、掉落表、生成条件、图鉴条目、击杀旗帜。', create('npcs')),
          card('⚗️', '添加物品', '材料与消耗品，支持 Buff 附着与多条合成配方。', create('items')),
          card('💍', '制作饰品', '装备到饰品栏的属性加成：防御/生命/职业伤害/移速/异常免疫等 16 类。', create('accessories')),
          card('🛡️', '制作护甲', '头盔/胸甲/护腿 + 套装系统：穿戴加成、集齐套装触发专属加成。', create('armors'))
        ),
        el('div', { class: 'flow-note' },
          el('b', {}, '四步上手：'), '① 左侧「模组设置」起名 → ② 添加内容（武器/Boss/敌怪/物品）→ ③ 点左下角',
          el('b', { style: 'color:var(--green)' }, '「🚀 一键导入 tModLoader」'),
          '（首次选择一次 ModSources 文件夹，之后直接写入；旧版浏览器用「导出 ZIP」）→ ④ 游戏内 ',
          el('code', { class: 'kbd' }, '创意工坊 → 开发模组 → 构建+重载'), '。', el('br'),
          el('b', {}, '生成的模组基于：'), 'tModLoader 1.4.4 稳定版（v2026.06+，对应泰拉瑞亚 1.4.4.9）。', el('br'),
          el('b', {}, '当前项目：'),
          ` ${p.weapons.length} 武器 · ${p.items.length} 物品 · ${p.accessories.length} 饰品 · ${p.armors.length} 护甲 · ${p.npcs.length} 敌怪 · ${p.bosses.length} Boss`))
      );
    }
  };

  // 启动
  (async function boot() {
    await TW_STATE.init();
    App.init();
  })();
})();
