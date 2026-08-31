// state.js — 项目数据模型 + 自动保存
// 项目结构（序列化为 JSON）：
//   mod     模组全局设置
//   weapons 武器列表        → Content/Items/*.cs (ModItem)
//   items   普通物品列表    → Content/Items/*.cs (ModItem)
//   npcs    敌怪列表        → Content/NPCs/*.cs (ModNPC)
//   bosses  Boss 列表       → Content/NPCs/*.cs + 召唤物/宝藏袋(ModItem)
(function () {
  const KINDS = ['weapons', 'items', 'accessories', 'armors', 'npcs', 'bosses'];

  function defaultMod() {
    return {
      internalName: '',      // 文件夹名/命名空间，^[A-Za-z][A-Za-z0-9]*$
      displayName: '',
      author: '',
      version: '0.1',
      description: '',
      homepage: '',
      icon80: null,          // {src,w,h} 80x80 dataURL
      icon30: null           // {src,w,h} 30x30 dataURL
    };
  }

  function newElement(kind) {
    const base = {
      id: 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      className: '',         // C# 类名（英文）
      nameZh: '',            // 显示名（写入 hjson zh-Hans，也作为 en-US 缺省）
      nameEn: ''             // 英文显示名（缺省用类名自动分词）
    };
    if (kind === 'weapons') return Object.assign(base, {
      dmgType: 'melee',      // melee|ranged|magic|summon
      damage: 20,
      bonusCrit: 0,          // Item.crit 是“额外”暴击率
      knockBack: 5,
      useTime: 20,
      useAnimation: 20,
      autoReuse: true,
      mana: 0,
      shootSpeed: 10,
      shootMode: 'none',     // none|vanilla
      shootVanilla: '',      // ProjectileID 常量名
      ammo: 'none',          // ranged 用: bullet|arrow|rocket|none
      rarity: '1',
      valueGp: 0, valueSp: 50, valueCp: 0, valuePt: 0,
      width: 40, height: 40,
      sprite: null,          // {src,w,h}
      spriteOffset: { x: 0, y: 0 },  // 贴图在画布内的位置（非破坏，导出时才渲染）
      spriteExpand: false,           // 移出画布时自动加大画布而不是裁掉
      soundMode: 'vanilla',  // vanilla|custom|none
      soundVanilla: 'Item1',
      soundCustom: null,     // {src(dataURL), name, ext}
      tooltipZh: '',
      recipe: null           // Recipe 对象或 null
    });
    if (kind === 'items') return Object.assign(base, {
      itemKind: 'material',  // material(材料)|consumable(消耗品)
      maxStack: 9999,
      consumable: false,
      buffId: '',            // 消耗品附带的 Buff 常量名（可空）
      buffMinutes: 5,
      buffIsDebuff: false,
      rarity: '0',
      valueGp: 0, valueSp: 10, valueCp: 0, valuePt: 0,
      width: 24, height: 24,
      sprite: null,
      spriteOffset: { x: 0, y: 0 },
      spriteExpand: false,
      soundUse: '',          // 使用音效（原版），空=无
      healLife: 0,           // >0 则使用回血
      healMana: 0,
      tooltipZh: '',
      recipes: []            // 数组：该物品可有多个合成配方
    });
    if (kind === 'accessories') return Object.assign(base, {
      rarity: '1',
      valueGp: 0, valueSp: 50, valueCp: 0, valuePt: 0,
      width: 24, height: 24,
      sprite: null,
      spriteOffset: { x: 0, y: 0 },
      spriteExpand: false,
      tooltipZh: '',
      bonuses: [],           // 属性加成列表 [{kind, cls?, buffId?, value?}]
      recipes: []
    });
    if (kind === 'armors') return Object.assign(base, {
      armorSlot: 'head',     // head|body|legs
      defense: 3,
      rarity: '1',
      valueGp: 0, valueSp: 75, valueCp: 0, valuePt: 0,
      width: 18, height: 18,
      sprite: null,
      spriteOffset: { x: 0, y: 0 },
      spriteExpand: false,
      // 装备外观：equipArt 是用户画的那一件（任意尺寸），导出时按 tModLoader 规格
      // 生成整表（头/腿 40×1120 竖排20帧，身 360×224 的 9×4 格）；equipOffset 是它在
      // 40×56 玩家帧里的落位。equipTex 为 v2.1 旧字段，迁移时并入 equipArt。
      equipArt: null,
      equipOffset: null,     // null = 尚未调整，导入时按部位自动对齐
      equipTex: null,        // [旧] v2.1 及以前直接当整表用的贴图
      tooltipZh: '',
      bonuses: [],           // 穿戴时加成（UpdateEquip）
      setName: '',           // 套装名（同名的部件组成套装）
      setBonusEnabled: false,
      setBonusText: '',
      setBonuses: [],        // 套装加成（UpdateArmorSet）
      recipes: []
    });
    if (kind === 'npcs') return Object.assign(base, {
      aiPreset: 'fighter',   // fighter|flier|slime|swimmer|passive
      aiStyleOverride: null, // 高级手动覆盖数字
      lifeMax: 100,
      damage: 15,
      defense: 8,
      knockBackResist: 40,   // 百分比 0~80（转 float /100）
      moneyGp: 0, moneySp: 5, moneyCp: 0,
      width: 24, height: 40,
      frames: 3,
      sprite: null,
      spriteOffset: { x: 0, y: 0 },   // 帧内偏移（对齐地面/命中箱用）
      banner: false,
      bannerSprite: null,
      hitSound: 'NPCHit1',
      deathSound: 'NPCDeath1',
      spawnTime: 'always',   // day|night|always
      spawnBiomes: [],       // Overworld/Underground/Snow/Jungle/Desert/Hallow/Crimson/GlowingMushroom/Dungeon/Underworld...
      spawnWeight: 100,      // 百分比权重倍率 → 实际 Chance * weight%
      bestiaryZh: '',
      drops: []              // [{source:'vanilla'|'mod', itemId:'', elemId:'', min,max, chancePct}]
    });
    if (kind === 'bosses') return Object.assign(base, {
      lifeMax: 5000,
      damage: 35,
      defense: 18,
      moneyGp: 8, moneySp: 0, moneyCp: 0,
      npcSlots: 10,
      width: 110, height: 90,
      moveStyle: 'smooth',   // smooth|dash
      speed: 8,              // px/tick 大致移速
      phaseTwoEnabled: false,
      phaseTwoHpPct: 50,     // 血量百分比触发
      phaseTwoSpeedBoost: 40,// 二阶段提速 %
      pathA: { points: defaultPath(), mode: 'loop' },
      pathB: { points: [], mode: 'loop' },
      frames: 4,
      sprite: null,
      spriteOffset: { x: 0, y: 0 },   // 帧内偏移（对齐地面/命中箱用）
      headIcon: null,        // {src,w,h} _Head_Boss.png（推荐 32x32 上限 64x64?）实际建议 ≤56px
      musicMode: 'vanilla',  // vanilla|custom
      musicVanilla: 'Boss1',
      musicCustom: null,     // {src, name, ext}
      hitSound: 'NPCHit4',
      deathSound: 'NPCDeath14',
      bestiaryZh: '',
      spawnItem: { sprite: null, valueGp: 1, valueSp: 0, valueCp: 0, useRarity: '4', craftFrom: [], nameZh: '' },
      expertBag: true,       // 自动生成专家宝藏袋
      bagPreHardmode: true,
      bagDrops: [],          // 额外掉落 [{source,itemId,elemId,min,max,chancePct}]
      directDrops: []        // 关闭宝藏袋时的直接掉落
    });
    return base;
  }

  // 默认 Boss 路径：绕玩家的一个菱形圈（单位=游戏像素，相对玩家中心）
  function defaultPath() {
    return [
      { x: -260, y: -180 }, { x: 260, y: -180 },
      { x: 320, y: -60 }, { x: 220, y: 140 },
      { x: -220, y: 140 }, { x: -320, y: -60 }
    ];
  }

  function createDefaultProject() {
    return {
      meta: { schema: 1, created: new Date().toISOString() },
      mod: defaultMod(),
      weapons: [],
      items: [],
      accessories: [],
      armors: [],
      npcs: [],
      bosses: []
    };
  }

  // ---------------- 全局状态 ----------------
  const S = window.TW_STATE = {
    project: null,
    selection: { kind: null, id: null },   // 当前编辑对象
    collapsedSections: {},
    dirtyTimer: null,

    async init() {
      let saved = null;
      try { saved = await IDB.get('current'); } catch (e) { console.warn('IDB 读档失败', e); }
      this.project = saved || createDefaultProject();
      migrate(this.project);
    },

    saveNow() {
      clearTimeout(this.dirtyTimer);
      IDB.set('current', JSON.parse(JSON.stringify(this.project))).catch(err => console.error('保存失败', err));
      setSaveStatus('');
    },

    markDirty() {
      setSaveStatus('dirty');
      clearTimeout(this.dirtyTimer);
      this.dirtyTimer = setTimeout(() => this.saveNow(), 700);
    },

    list(kind) { return this.project[kind]; },
    get(kind, id) { return this.list(kind).find(e => e.id === id); },
    current() {
      const s = this.selection;
      return (s.kind && s.id) ? this.get(s.kind, s.id) : null;
    },

    add(kind, preset) {
      const el = newElement(kind);
      if (preset) Object.assign(el, preset);
      ensureUniqueClassName(el);
      this.list(kind).push(el);
      this.selection = { kind, id: el.id };
      this.markDirty();
      return el;
    },

    remove(kind, id) {
      const arr = this.list(kind);
      const i = arr.findIndex(e => e.id === id);
      if (i >= 0) arr.splice(i, 1);
      if (this.selection.id === id) this.selection = { kind: kind === this.selection.kind ? null : this.selection.kind, id: null };
      this.markDirty();
    }
  };

  function setSaveStatus(state) {
    const n = document.getElementById('save-status');
    if (!n) return;
    n.classList.toggle('dirty', state === 'dirty');
    n.textContent = state === 'dirty' ? '修改中…（自动保存）' : '已自动保存 ✔';
  }

  // 类名唯一性：跨所有内容类型保证不重复（C# 类不能重名）
  // 与模组主类/根命名空间子级冲突的名字（如模组叫 ff、Boss 类也叫 ff，
  // 生成的 NPCType<ff> 会解析到主类 ff.ff 导致 CS0311），一律保留禁用
  const RESERVED_CLASS_NAMES = ['mod', 'content', 'systems', 'assets', 'localization'];
  function reservedClassNames(p) {
    const s = new Set(RESERVED_CLASS_NAMES);
    if (p.mod.internalName) s.add(p.mod.internalName.toLowerCase());
    return s;
  }

  function allClassNames(p) {
    const used = reservedClassNames(p);
    for (const k of KINDS) for (const e of p[k]) if (e.className) used.add(e.className.toLowerCase());
    for (const b of p.bosses) {
      if (b.className) { used.add((b.className + 'Summon').toLowerCase()); used.add((b.className + 'Bag').toLowerCase()); }
    }
    return used;
  }

  function ensureUniqueClassName(el) {
    const used = allClassNames(S.project);
    used.delete((el.className || '').toLowerCase()); // 编辑自身时允许保留原名
    let base = el.className || 'MyContent';
    let i = 2;
    while (used.has(base.toLowerCase())) base = base.replace(/\d+$/, '') + (i++);
    el.className = base;
  }

  // 用户手动指定类名后调用：与现有类名冲突时自动加后缀（排除自身）
  S.fixClassName = function (el) {
    const used = reservedClassNames(this.project);
    for (const k of KINDS) for (const o of this.project[k])
      if (o !== el && o.className) used.add(o.className.toLowerCase());
    for (const b of this.project.bosses) {
      if (b !== el && b.className) { used.add((b.className + 'Summon').toLowerCase()); used.add((b.className + 'Bag').toLowerCase()); }
    }
    let base = el.className || 'MyContent';
    let i = 2;
    while (used.has(base.toLowerCase())) base = base.replace(/\d+$/, '') + (i++);
    el.className = base;
    this.markDirty();
  };

  // 兼容旧版本数据
  function migrate(p) {
    const def = createDefaultProject();
    for (const k of ['meta', 'mod', ...KINDS]) if (!p[k]) p[k] = def[k];
    for (const b of p.bosses) {
      if (!b.spawnItem) b.spawnItem = newElement('bosses').spawnItem;
      if (!b.pathA) b.pathA = { points: defaultPath(), mode: 'loop' };
      if (!b.pathB) b.pathB = { points: [], mode: 'loop' };
    }
    // v2.2：贴图位置改为非破坏偏移；护甲装备贴图改为「单件美术 + 自动生成合规整表」
    for (const k of KINDS) for (const e of p[k]) {
      if (!e.spriteOffset || typeof e.spriteOffset.x !== 'number') e.spriteOffset = { x: 0, y: 0 };
      if (k !== 'npcs' && k !== 'bosses' && typeof e.spriteExpand !== 'boolean') e.spriteExpand = false;
    }
    for (const a of p.armors) {
      if (!a.equipArt && a.equipTex) { a.equipArt = a.equipTex; a.equipOffset = null; }
      if (a.equipOffset && typeof a.equipOffset.x !== 'number') a.equipOffset = null;
    }
    // 类名合法性/唯一性迁移（含与模组内部名冲突的旧项目）
    const used = reservedClassNames(p);
    for (const k of KINDS) for (const e of p[k]) {
      if (!S.validation.className(e.className || '') || used.has(e.className.toLowerCase())) {
        e.className = uniqSuffix(e.className || 'MyContent', used);
      }
      used.add(e.className.toLowerCase());
      if (k === 'bosses') {
        used.add((e.className + 'Summon').toLowerCase());
        used.add((e.className + 'Bag').toLowerCase());
      }
    }
  }

  function uniqSuffix(base, used) {
    base = (base || 'MyContent').replace(/[^A-Za-z0-9]/g, '') || 'MyContent';
    if (!/^[A-Za-z]/.test(base)) base = 'X' + base;
    base = base.replace(/\d+$/, '');
    let i = 2;
    let name = base;
    while (used.has(name.toLowerCase())) name = base + (i++);
    return name;
  }

  // ---------------- 校验助手（导出与侧栏提示共用）----------------
  S.validation = {
    modName(v) { return /^[A-Za-z][A-Za-z0-9]{0,49}$/.test(v); },
    className(v) { return /^[A-Za-z][A-Za-z0-9]{0,49}$/.test(v); },
    version(v) { return /^\d+(\.\d+){1,3}$/.test(v); },
    elementIssues(el, kind) {
      const iss = [];
      if (!el.nameZh && !el.nameEn) iss.push('未填显示名');
      if (!S.validation.className(el.className)) iss.push('类名非法');
      else {
        const lower = el.className.toLowerCase();
        if (RESERVED_CLASS_NAMES.includes(lower) || lower === (S.project.mod.internalName || '').toLowerCase())
          iss.push('类名与模组内部名/保留名冲突');
        for (const k of KINDS) for (const o of S.project[k])
          if (o !== el && o.className && o.className.toLowerCase() === lower) { iss.push('类名重复'); break; }
      }
      const needSprite = (kind !== 'items') || true;
      if (needSprite && !el.sprite) iss.push('未上传图片');
      if (kind === 'bosses' && !el.pathA.points.length) iss.push('路径为空');
      return iss;
    }
  };

  S.migrate = migrate;
  S.createDefaultProject = createDefaultProject;
  S.newElement = newElement;
})();
