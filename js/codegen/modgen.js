// modgen.js — 代码生成引擎（tModLoader 1.4.4 规范）
// 关键规范（与旧版教程的差异）：
//   - 本地化：hjson 文件（代码内 DisplayName.SetDefault 已移除）
//   - 配方：CreateRecipe().AddIngredient(...).AddTile(...).Register()
//   - 音效：SoundStyle + SoundEngine.PlaySound（Main.PlaySound 已移除）
//   - Boss 掉落：ModifyNPCLoot + ItemDropRule.BossBag（ModNPC.BossBag 属性已移除）
//   - 伤害类型：Item.DamageType = DamageClass.X
(function () {
  const TOOL_VERSION = 'v2.2';
  const MOD_144_NOTE = `// 本文件由「泰拉工坊」${TOOL_VERSION} 生成于 ${new Date().toISOString().slice(0, 16).replace('T', ' ')} —— 目标 tModLoader 1.4.4 稳定版`;

  // ---------------- 小工具 ----------------
  function splitCamel(name) {
    return (name || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  }
  function escHjson(s) {
    return String(s || '').replace(/'''/g, "''");
  }
  // hjson 值：含结构性字符时加引号
  function hjsonVal(s) {
    s = String(s || '');
    return /^[\w\u4e00-\u9fa5 .,\-!?%()（）+*'"\u2014\u2026…\/]+$/.test(s) ? s : JSON.stringify(s);
  }
  function moneyExpr(pt, gp, sp, cp) {
    if (!pt && !gp && !sp && !cp) return '0';
    return `Item.buyPrice(platinum: ${pt | 0}, gold: ${gp | 0}, silver: ${sp | 0}, copper: ${cp | 0})`;
  }
  function rarityExpr(v) {
    const r = VANILLA.rarities.find(x => String(x.v) === String(v));
    return `ItemRarityID.${r ? r.n : 'White'}`;
  }
  function soundStyleExpr(mod, assetPath, withBlock) {
    // withBlock: 附加参数对象
    if (!withBlock) return `new SoundStyle("${mod}/${assetPath}")`;
    return `new SoundStyle("${mod}/${assetPath}") {\n\t\t\t\tVolume = 0.9f,\n\t\t\t\tMaxInstances = 3,\n\t\t\t}`;
  }
  function displayNameOf(e) {
    return e.nameZh || e.nameEn || splitCamel(e.className) || e.className;
  }
  function displayNameOfEn(e) {
    return e.nameEn || splitCamel(e.className) || e.className;
  }
  function resolveModElem(idStr) {
    if (!idStr) return null;
    const p = TW_STATE.project;
    if (idStr.endsWith(':summon')) { const b = p.bosses.find(b => b.id === idStr.slice(0, -7)); return b ? b.className + 'Summon' : null; }
    if (idStr.endsWith(':bag')) { const b = p.bosses.find(b => b.id === idStr.slice(0, -4)); return b && b.expertBag ? b.className + 'Bag' : null; }
    const el = [...p.weapons, ...p.items, ...p.accessories, ...p.armors].find(e => e.id === idStr);
    return el ? el.className : null;
  }
  function vanillaItemValid(name) { return VANILLA.items.some(i => i.n === name); }
  function chanceDenom(pct) {
    const d = Math.round(100 / Math.max(0.1, pct || 100));
    return Math.max(1, Math.min(1000, d));
  }

  const WARN = [];
  function warn(msg) { if (!WARN.includes(msg)) WARN.push(msg); }

  // ---------------- 配方代码 ----------------
  function recipeLines(rcp, indent) {
    // rcp: Recipe 对象；返回链式调用行数组。无任何有效配料时返回 []（整条跳过）。
    const L = [];
    const pad = '\t'.repeat(indent);
    let validIngs = 0;
    for (const ing of (rcp.ingredients || [])) {
      if (ing.source === 'mod') { if (resolveModElem(ing.elemId)) validIngs++; }
      else if (ing.itemId && vanillaItemValid(ing.itemId)) validIngs++;
    }
    if (!validIngs) { warn('有一条配方没有任何有效配料，已整条跳过（请在编辑器补全）'); return []; }
    let first = `${pad}CreateRecipe(${rcp.resultCount && rcp.resultCount > 1 ? rcp.resultCount : ''})`;
    first = first.replace('()', '()').replace(/\(\)/, rcp.resultCount > 1 ? `(${rcp.resultCount})` : '()');
    L.push(first.trimEnd());
    for (const ing of (rcp.ingredients || [])) {
      if (ing.source === 'mod') {
        const cls = resolveModElem(ing.elemId);
        if (!cls) { warn('配方中有未指定/已删除的本模组配料，已跳过'); continue; }
        L.push(`${pad}\t.AddIngredient<${cls}>(${Math.max(1, ing.count | 0)})`);
      } else {
        if (!ing.itemId || !vanillaItemValid(ing.itemId)) { warn(`配方配料「${ing.itemId || '(空)'}」不是有效的原版物品名，已跳过`); continue; }
        L.push(`${pad}\t.AddIngredient(ItemID.${ing.itemId}, ${Math.max(1, ing.count | 0)})`);
      }
    }
    for (const t of (rcp.tiles || [])) L.push(`${pad}\t.AddTile(TileID.${t})`);
    const condMap = { water: 'Condition.NearWater', lava: 'Condition.NearLava', honey: 'Condition.NearHoney', shimmer: 'Condition.NearShimmer' };
    for (const c of (rcp.conditions || [])) if (condMap[c]) L.push(`${pad}\t.AddCondition(${condMap[c]})`);
    L.push(`${pad}\t.Register();`);
    return L;
  }

  // ---------------- build.txt / description ----------------
  function genBuildTxt(m) {
    const L = [
      `displayName = ${m.displayName || m.internalName}`,
      `author = ${m.author || 'Unknown'}`,
      `version = ${/^[\d.]+$/.test(m.version) ? m.version : '0.1'}`
    ];
    if (m.homepage) L.push(`homepage = ${m.homepage}`);
    return L.join('\n') + '\n';
  }
  function genDescription(m) {
    return (m.description || (m.displayName || m.internalName) + ' —— 由泰拉工坊生成').replace(/\r?\n/g, ' ') + '\n';
  }

  // ---------------- Mod 主类 ----------------
  function genModClass(m) {
    return `${MOD_144_NOTE}
using Terraria.ModLoader;

namespace ${m.internalName}
{
	public class ${m.internalName} : Mod
	{
		// 所有 Content/ 下的 ModItem / ModNPC 等都会被自动加载（autoload）。
		// 显示名称等文本位于 Localization/ 下的 hjson 文件（1.4.4 不再支持代码内设置 DisplayName）。
	}
}
`;
  }

  // ---------------- DownedBossSystem ----------------
  function genDownedSystem(bosses) {
    if (!bosses.length) return null;
    const m = TW_STATE.project.mod;
    const props = bosses.map(b => `\t\tpublic static bool Downed${b.className} = false;`).join('\n');
    const save = bosses.map(b => {
      const key = `downed${b.className}`;
      return `\t\t\tif (Downed${b.className}) tag["${key}"] = true;`;
    }).join('\n');
    const load = bosses.map(b => {
      const key = `downed${b.className}`;
      return `\t\t\tDowned${b.className} = tag.ContainsKey("${key}");`;
    }).join('\n');
    return `// 记录 Boss 击败状态（存档持久化 + 灯笼夜等联动判定的基础）
using Terraria.ModLoader;
using Terraria.ModLoader.IO;

namespace ${m.internalName}.Systems
{
	public class DownedBossSystem : ModSystem
	{
${props}

		public override void SaveWorldData(TagCompound tag)
		{
${save}
		}

		public override void LoadWorldData(TagCompound tag)
		{
${load}
		}
	}
}
`;
  }

  // ---------------- 武器 ----------------
  function genWeapon(m, w) {
    const ns = `${m.internalName}.Content.Items`;
    const dmgClass = { melee: 'DamageClass.Melee', ranged: 'DamageClass.Ranged', magic: 'DamageClass.Magic', summon: 'DamageClass.Summon' }[w.dmgType] || 'DamageClass.Melee';
    const useStyle = { melee: 'ItemUseStyleID.Swing', ranged: 'ItemUseStyleID.Shoot', magic: 'ItemUseStyleID.Shoot', summon: 'ItemUseStyleID.Shoot' }[w.dmgType];

    const L = [];
    L.push(MOD_144_NOTE);
    L.push('using Terraria;');
    L.push('using Terraria.Audio;');
    L.push('using Terraria.ID;');
    L.push('using Terraria.ModLoader;');
    if (w.soundMode === 'custom') L.push(`using ${m.internalName};`);
    L.push('');
    L.push(`namespace ${ns}`);
    L.push('{');
    L.push(`\tpublic class ${w.className} : ModItem`);
    L.push('\t{');
    L.push('\t\tpublic override void SetDefaults()');
    L.push('\t\t{');
    L.push(`\t\t\tItem.width = ${w.width | 0};`);
    L.push(`\t\t\tItem.height = ${w.height | 0};`);
    L.push(`\t\t\tItem.damage = ${w.damage | 0};`);
    L.push(`\t\t\tItem.crit = ${w.bonusCrit | 0};\t\t// 额外暴击率（游戏底值 4%）`);
    L.push(`\t\t\tItem.DamageType = ${dmgClass};`);
    L.push(`\t\t\tItem.useTime = ${w.useTime | 0};`);
    L.push(`\t\t\tItem.useAnimation = ${w.useAnimation | 0};`);
    L.push(`\t\t\tItem.useStyle = ${useStyle};`);
    L.push(`\t\t\tItem.knockBack = ${(w.knockBack || 0)}f;`);
    L.push(`\t\t\tItem.autoReuse = ${w.autoReuse ? 'true' : 'false'};`);
    if (w.dmgType !== 'melee') L.push('\t\t\tItem.noMelee = true;\t// 判定交给弹幕，本体不造成接触伤害');
    if (w.dmgType === 'magic' || w.dmgType === 'summon') L.push(`\t\t\tItem.mana = ${w.mana | 0};`);
    L.push(`\t\t\tItem.rare = ${rarityExpr(w.rarity)};`);
    L.push(`\t\t\tItem.value = ${moneyExpr(w.valuePt, w.valueGp, w.valueSp, w.valueCp)};`);

    if (w.dmgType === 'ranged') {
      const ammoMap = { bullet: 'AmmoID.Bullet', arrow: 'AmmoID.Arrow', rocket: 'AmmoID.Rocket' };
      if (ammoMap[w.ammo]) L.push(`\t\t\tItem.useAmmo = ${ammoMap[w.ammo]};`);
    }
    if (w.shootMode === 'vanilla' && w.shootVanilla) {
      if (VANILLA.projs.some(p => p.n === w.shootVanilla)) {
        L.push(`\t\t\tItem.shoot = ProjectileID.${w.shootVanilla};`);
        L.push(`\t\t\tItem.shootSpeed = ${(w.shootSpeed || 10)}f;`);
      } else {
        warn(`弹幕「${w.shootVanilla}」不是有效原版弹幕名，已跳过发射设置`);
      }
    }

    // 音效
    if (w.soundMode === 'custom' && w.soundCustom) {
      L.push(`\t\t\tItem.UseSound = ${soundStyleExpr(m.internalName, `Assets/Sounds/${w.className}`, true)};`);
    } else if (w.soundMode === 'vanilla' && w.soundVanilla && VANILLA.sounds.some(s => s.n === w.soundVanilla)) {
      L.push(`\t\t\tItem.UseSound = SoundID.${w.soundVanilla};`);
    }
    L.push('\t\t}');

    if (w.recipe) {
      L.push('');
      L.push('\t\tpublic override void AddRecipes()');
      L.push('\t\t{');
      L.push(...recipeLines(w.recipe, 3));
      L.push('\t\t}');
    }
    L.push('\t}');
    L.push('}');
    return L.join('\n') + '\n';
  }

  // ---------------- 普通物品 ----------------
  function genItem(m, it) {
    const ns = `${m.internalName}.Content.Items`;
    const L = [];
    L.push(MOD_144_NOTE);
    L.push('using Terraria;');
    L.push('using Terraria.ID;');
    L.push('using Terraria.ModLoader;');
    L.push('');
    L.push(`namespace ${ns}`);
    L.push('{');
    L.push(`\tpublic class ${it.className} : ModItem`);
    L.push('\t{');
    L.push('\t\tpublic override void SetStaticDefaults()');
    L.push('\t\t{');
    L.push(`\t\t\tItem.ResearchUnlockCount = ${it.itemKind === 'consumable' ? 20 : 25};\t// 图鉴研究所需数量`);
    L.push('\t\t}');
    L.push('');
    L.push('\t\tpublic override void SetDefaults()');
    L.push('\t\t{');
    L.push(`\t\t\tItem.width = ${it.width | 0};`);
    L.push(`\t\t\tItem.height = ${it.height | 0};`);
    if (it.itemKind === 'consumable') {
      L.push('\t\t\tItem.consumable = true;');
      L.push('\t\t\tItem.useStyle = ItemUseStyleID.EatFood;');
      L.push('\t\t\tItem.useTime = 17;');
      L.push('\t\t\tItem.useAnimation = 17;');
      L.push(`\t\t\tItem.maxStack = ${Math.max(1, it.maxStack | 0)};`);
      if (it.healLife > 0) L.push(`\t\t\tItem.healLife = ${it.healLife | 0};\t// 使用回血`);
      if (it.healMana > 0) L.push(`\t\t\tItem.healMana = ${it.healMana | 0};`);
      if (it.healLife > 0 || it.healMana > 0) L.push('\t\t\tItem.UseSound = SoundID.Item3;\t// 喝药水声');
      else L.push('\t\t\tItem.UseSound = SoundID.Item2;\t// 吃东西声');
      if (it.buffId && VANILLA.buffs.some(b => b.n === it.buffId)) {
        L.push(`\t\t\tItem.buffType = BuffID.${it.buffId};`);
        L.push(`\t\t\tItem.buffTime = ${Math.round((it.buffMinutes || 5) * 60 * 60)};\t// ${(it.buffMinutes || 5)} 分钟`);
      }
    } else {
      L.push(`\t\t\tItem.maxStack = ${Math.max(1, it.maxStack | 0)};`);
      if (it.soundUse && VANILLA.sounds.some(s => s.n === it.soundUse)) L.push(`\t\t\tItem.UseSound = SoundID.${it.soundUse};`);
    }
    L.push(`\t\t\tItem.rare = ${rarityExpr(it.rarity)};`);
    L.push(`\t\t\tItem.value = ${moneyExpr(it.valuePt, it.valueGp, it.valueSp, it.valueCp)};`);
    L.push('\t\t}');

    if ((it.recipes || []).length) {
      L.push('');
      L.push('\t\tpublic override void AddRecipes()');
      L.push('\t\t{');
      for (const rcp of it.recipes) L.push(...recipeLines(rcp, 3), '');
      L.push('\t\t}');
    }
    L.push('\t}');
    L.push('}');
    return L.join('\n') + '\n';
  }

  // ---------------- 饰品 ----------------
  function bonusCodeLine(b) {
    const f1 = (x) => `${x}f`;
    const pct = (x) => `${(x / 100).toFixed(2).replace(/0$/, '')}f`;
    switch (b.kind) {
      case 'defense': return `player.statDefense += ${f1(b.value | 0)};`;
      case 'maxLife': return `player.statLifeMax2 += ${f1(b.value | 0)};`;
      case 'maxMana': return `player.statManaMax2 += ${f1(b.value | 0)};`;
      case 'moveSpeed': return `player.moveSpeed += ${pct(b.value || 0)};`;
      case 'jump': return `player.jumpSpeedBoost += ${f1(b.value || 0)};`;
      case 'lifeRegen': return `player.lifeRegen += ${f1(b.value | 0)};`;
      case 'manaRegen': return `player.manaRegenBonus += ${f1(b.value | 0)};`;
      case 'minions': return `player.maxMinions += ${b.value | 0};`;
      case 'miningSpeed': return `player.pickSpeed -= ${pct(b.value || 0)};` + '	// 挖矿速度数值越小越快';
      case 'breath': return `player.breathMax += ${b.value | 0};`;
      case 'noFallDmg': return 'player.noFallDmg = true;';
      case 'ammoSave': return 'player.ammoCost75 = true;';
      case 'dmgClass': return b.cls ? `player.GetDamage(DamageClass.${b.cls}) += ${pct(b.value || 0)};` : null;
      case 'critClass': return b.cls ? `player.GetCritChance(DamageClass.${b.cls}) += ${b.value | 0}f;` : null;
      case 'speedClass': return b.cls ? `player.GetAttackSpeed(DamageClass.${b.cls}) += ${pct(b.value || 0)};` : null;
      case 'immuneBuff':
        if (!b.buffId || !VANILLA.buffs.some(x => x.n === b.buffId)) { warn(`免疫异常「${b.buffId || '(空)'}」无效，已跳过`); return null; }
        return `player.buffImmune[BuffID.${b.buffId}] = true;`;
      default: return null;
    }
  }

  function genAccessory(m, acc) {
    const ns = `${m.internalName}.Content.Items`;
    const L = [];
    L.push(MOD_144_NOTE);
    L.push('using Terraria;');
    L.push('using Terraria.ID;');
    L.push('using Terraria.ModLoader;');
    L.push('');
    L.push(`namespace ${ns}`);
    L.push('{');
    L.push(`\tpublic class ${acc.className} : ModItem`);
    L.push('\t{');
    L.push('\t\tpublic override void SetStaticDefaults()');
    L.push('\t\t{');
    L.push('\t\t\tItem.ResearchUnlockCount = 1;');
    L.push('\t\t}');
    L.push('');
    L.push('\t\tpublic override void SetDefaults()');
    L.push('\t\t{');
    L.push(`\t\t\tItem.width = ${acc.width | 0};`);
    L.push(`\t\t\tItem.height = ${acc.height | 0};`);
    L.push('\t\t\tItem.accessory = true;\t// 可装备到饰品栏');
    L.push('\t\t\tItem.maxStack = 1;');
    L.push(`\t\t\tItem.rare = ${rarityExpr(acc.rarity)};`);
    L.push(`\t\t\tItem.value = ${moneyExpr(acc.valuePt, acc.valueGp, acc.valueSp, acc.valueCp)};`);
    L.push('\t\t}');
    L.push('');
    L.push('\t\tpublic override void UpdateAccessory(Player player, bool hideVisual)');
    L.push('\t\t{');
    if ((acc.bonuses || []).length) {
      for (const b of acc.bonuses) {
        const line = bonusCodeLine(b);
        if (line) L.push(`\t\t\t${line}`);
      }
    } else {
      L.push('\t\t\t// 未添加属性加成（纯装饰）');
    }
    L.push('\t\t}');
    if ((acc.recipes || []).length) {
      L.push('');
      L.push('\t\tpublic override void AddRecipes()');
      L.push('\t\t{');
      for (const rcp of acc.recipes) L.push(...recipeLines(rcp, 3), '');
      L.push('\t\t}');
    }
    L.push('\t}');
    L.push('}');
    return L.join('\n') + '\n';
  }
  function pathArrayExpr(points) {
    if (!points.length) return 'System.Array.Empty<Vector2>()';
    const lines = points.map(p => `\t\t\t\tnew Vector2(${p.x}f, ${p.y}f)`).join(',\n');
    return `new Vector2[]\n\t\t\t{\n${lines}\n\t\t\t}`;
  }

  // ---------------- 护甲 ----------------
  // [AutoloadEquip(EquipType.Head/Body/Legs)] + UpdateEquip + 可选套装（IsArmorSet/UpdateArmorSet）
  function genArmor(m, a, p) {
    const equipType = { head: 'Head', body: 'Body', legs: 'Legs' }[a.armorSlot] || 'Head';
    const L = [];
    L.push(MOD_144_NOTE);
    L.push('using Terraria;');
    L.push('using Terraria.ID;');
    L.push('using Terraria.ModLoader;');
    L.push('');
    L.push(`namespace ${m.internalName}.Content.Items`);
    L.push('{');
    L.push(`\t[AutoloadEquip(EquipType.${equipType})]`);
    L.push(`\tpublic class ${a.className} : ModItem`);
    L.push('\t{');
    L.push('\t\tpublic override void SetStaticDefaults()');
    L.push('\t\t{');
    L.push('\t\t\tItem.ResearchUnlockCount = 1;');
    L.push('\t\t}');
    L.push('');
    L.push('\t\tpublic override void SetDefaults()');
    L.push('\t\t{');
    L.push(`\t\t\tItem.width = ${a.width | 0};`);
    L.push(`\t\t\tItem.height = ${a.height | 0};`);
    L.push(`\t\t\tItem.defense = ${a.defense | 0};	// 该槽位的基础防御`);
    L.push('\t\t\tItem.maxStack = 1;');
    L.push(`\t\t\tItem.rare = ${rarityExpr(a.rarity)};`);
    L.push(`\t\t\tItem.value = ${moneyExpr(a.valuePt, a.valueGp, a.valueSp, a.valueCp)};`);
    L.push('\t\t}');
    if ((a.bonuses || []).length) {
      L.push('');
      L.push('\t\tpublic override void UpdateEquip(Player player)');
      L.push('\t\t{');
      for (const b of a.bonuses) {
        const line = bonusCodeLine(b);
        if (line) L.push(`\t\t\t${line}`);
      }
      L.push('\t\t}');
    }
    // 套装：收集同 setName 的部件（声明件生成 IsArmorSet/UpdateArmorSet）
    if (a.setBonusEnabled && (a.setName || '').trim()) {
      const pieces = p.armors.filter(x => (x.setName || '').trim() === a.setName.trim());
      const conds = [];
      for (const pc of pieces) {
        const t = `ModContent.ItemType<${pc.className}>()`;
        if (pc.armorSlot === 'head') conds.push(`head.type == ${t}`);
        else if (pc.armorSlot === 'body') conds.push(`body.type == ${t}`);
        else if (pc.armorSlot === 'legs') conds.push(`legs.type == ${t}`);
      }
      if (conds.length) {
        L.push('');
        L.push(`\t\t// 套装「${a.setName}」：${pieces.map(x => x.className).join(' + ')}`);
        L.push('\t\tpublic override bool IsArmorSet(Item head, Item body, Item legs)');
        L.push('\t\t{');
        L.push(`\t\t\treturn ${conds.join('\n\t\t\t\t&& ')};`);
        L.push('\t\t}');
        L.push('');
        L.push('\t\tpublic override void UpdateArmorSet(Player player)');
        L.push('\t\t{');
        L.push(`\t\t\tplayer.setBonus = "${(a.setBonusText || '').replace(/"/g, "'")}";`);
        for (const b of (a.setBonuses || [])) {
          const line = bonusCodeLine(b);
          if (line) L.push(`\t\t\t${line}`);
        }
        L.push('\t\t}');
      } else {
        warn(`套装「${a.setName}」没有可用的部件条件，已跳过套装生成`);
      }
    }
    if ((a.recipes || []).length) {
      L.push('');
      L.push('\t\tpublic override void AddRecipes()');
      L.push('\t\t{');
      for (const rcp of a.recipes) L.push(...recipeLines(rcp, 3), '');
      L.push('\t\t}');
    }
    L.push('\t}');
    L.push('}');
    return L.join('\n') + '\n';
  }

  function genBoss(m, b) {
    const ns = `${m.internalName}.Content.NPCs`;
    const musicLine = (b.musicMode === 'custom' && b.musicCustom)
      ? `\t\t\tMusic = MusicLoader.GetMusicSlot(Mod, "Assets/Music/${b.className}");\t// 自定义音乐`
      : `\t\t\tMusic = MusicID.${b.musicVanilla || 'Boss1'};`;

    const phaseTwoHp = Math.min(99, Math.max(1, b.phaseTwoHpPct || 50)) / 100;
    const speedBoost = 1 + (b.phaseTwoSpeedBoost || 0) / 100;

    const L = [];
    L.push(MOD_144_NOTE);
    L.push('using Microsoft.Xna.Framework;');
    L.push('using Terraria;');
    L.push('using Terraria.GameContent.Bestiary;');
    L.push('using Terraria.GameContent.ItemDropRules;');
    L.push('using Terraria.ID;');
    L.push('using Terraria.ModLoader;');
    if (b.musicMode === 'custom') L.push('using Terraria.ModLoader; // MusicLoader');
    L.push(`using ${m.internalName}.Systems;`);
    if (b.expertBag) L.push(`using ${m.internalName}.Content.Items;	// 宝藏袋类在 Items 命名空间`);
    L.push('');
    L.push(`namespace ${ns}`);
    L.push('{');
    L.push('\t[AutoloadBossHead]\t// 注册Boss头像槽位：底部血条与地图图标都依赖它');
    L.push(`\tpublic class ${b.className} : ModNPC`);
    L.push('\t{');
    L.push(`\t\tprivate const float BaseSpeed = ${(b.speed || 8)}f;`);
    L.push('\t\tprivate const float ReachDist = 40f;\t// 距路径点小于此距离即切下一个点');
    L.push('');
    L.push(`\t\t// 阶段 A 路径：相对玩家中心的偏移（像素，16px=1格）—— 泰拉工坊画布生成`);
    L.push(`\t\tprivate static readonly Vector2[] PathA = ${pathArrayExpr(b.pathA.points)};`);
    L.push(`\t\tprivate const bool PathAPingpong = ${b.pathA.mode === 'pingpong'};\t// false=环形循环 true=往返`);
    if (b.phaseTwoEnabled && b.pathB.points.length) {
      L.push(`\t\tprivate static readonly Vector2[] PathB = ${pathArrayExpr(b.pathB.points)};`);
      L.push(`\t\tprivate const bool PathBPingpong = ${b.pathB.mode === 'pingpong'};`);
    }
    L.push('');
    L.push('\t\tpublic override void SetStaticDefaults()');
    L.push('\t\t{');
    L.push(`\t\t\tMain.npcFrameCount[Type] = ${Math.max(1, b.frames | 0)};`);
    L.push('\t\t\tNPCID.Sets.MPAllowedEnemies[Type] = true;\t// 允许多多人召唤');
    L.push('\t\t\tNPCID.Sets.BossBestiaryPriority.Add(Type);');
    L.push('\t\t\tNPCID.Sets.SpecificDebuffImmunity[Type][BuffID.Confused] = true;');
    L.push('\t\t}');
    L.push('');
    L.push('\t\tpublic override void SetDefaults()');
    L.push('\t\t{');
    L.push(`\t\t\tNPC.width = ${b.width | 0};`);
    L.push(`\t\t\tNPC.height = ${b.height | 0};`);
    L.push(`\t\t\tNPC.damage = ${b.damage | 0};`);
    L.push(`\t\t\tNPC.defense = ${b.defense | 0};`);
    L.push(`\t\t\tNPC.lifeMax = ${b.lifeMax | 0};`);
    L.push(`\t\t\tNPC.HitSound = SoundID.${b.hitSound || 'NPCHit4'};`);
    L.push(`\t\t\tNPC.DeathSound = SoundID.${b.deathSound || 'NPCDeath14'};`);
    L.push('\t\t\tNPC.knockBackResist = 0f;');
    L.push('\t\t\tNPC.noGravity = true;');
    L.push('\t\t\tNPC.noTileCollide = true;');
    L.push(`\t\t\tNPC.value = ${moneyExpr(0, b.moneyGp, b.moneySp, b.moneyCp)};`);
    L.push(`\t\t\tNPC.npcSlots = ${b.npcSlots || 10}f;`);
    L.push('\t\t\tNPC.boss = true;');
    L.push('\t\t\tNPC.lavaImmune = true;');
    L.push('\t\t\tNPC.aiStyle = -1;\t// 完全自定义 AI');
    L.push(musicLine);
    L.push('\t\t}');
    L.push('');
    L.push('\t\tpublic override void SetBestiary(BestiaryDatabase database, BestiaryEntry bestiaryEntry)');
    L.push('\t\t{');
    L.push('\t\t\tbestiaryEntry.Info.AddRange(new IBestiaryInfoElement[] {');
    L.push(`\t\t\t\tnew FlavorTextBestiaryInfoElement("Mods.${m.internalName}.Bestiary.${b.className}")`);
    L.push('\t\t\t});');
    L.push('\t\t}');
    L.push('');
    L.push('\t\t// ai[0]=当前路径点下标；localAI[0]=是否已进入二阶段');
    L.push('\t\tpublic override void AI()');
    L.push('\t\t{');
    L.push('\t\t\tNPC.TargetClosest();\t// 锁定最近的玩家（自定义AI必须手动调用）');
    L.push('\t\t\tPlayer target = Main.player[NPC.target];');
    L.push('');
    L.push('\t\t\t// 玩家死亡时缓缓上飘并消失');
    L.push('\t\t\tif (target.dead || !target.active)');
    L.push('\t\t\t{');
    L.push('\t\t\t\tNPC.velocity.Y -= 0.15f;');
    L.push('\t\t\t\tNPC.EncourageDespawn(10);');
    L.push('\t\t\t\treturn;');
    L.push('\t\t\t}');
    L.push('');
    L.push('\t\t\t// 二阶段判定');
    L.push(`\t\t\tbool phaseTwo = NPC.life <= NPC.lifeMax * ${phaseTwoHp}f;`);
    L.push('\t\t\tif (phaseTwo && NPC.localAI[0] == 0f)');
    L.push('\t\t\t{');
    L.push('\t\t\t\tNPC.localAI[0] = 1f;');
    L.push(`\t\t\t\tNPC.netUpdate = true;`);
    L.push('\t\t\t}');
    L.push(`\t\t\tfloat speed = BaseSpeed * (phaseTwo ? ${speedBoost}f : 1f);`);
    const hasPathB = b.phaseTwoEnabled && b.pathB.points.length > 0;
    L.push(hasPathB
      ? '\t\t\tVector2[] path = (phaseTwo && PathB.Length > 0) ? PathB : PathA;'
      : '\t\t\tVector2[] path = PathA;');
    if (b.moveStyle === 'dash') {
      L.push('');
      L.push('\t\t\t// 冲刺风格：先在路径点附近短暂悬停蓄力，再高速冲向下一目标点');
      L.push('\t\t\tNPC.ai[1]++;');
      L.push('\t\t\tbool dashing = NPC.ai[1] % 180 > 90;');
      L.push('\t\t\tVector2 hover = target.Center + path[(int)NPC.ai[0] % path.Length];');
      L.push('\t\t\tif (!dashing)');
      L.push('\t\t\t{');
      L.push('\t\t\t\tNPC.velocity += (hover - NPC.Center) * 0.02f;');
      L.push('\t\t\t\tNPC.velocity *= 0.94f;');
      L.push('\t\t\t}');
      L.push('\t\t\telse');
      L.push('\t\t\t{');
      L.push('\t\t\t\tVector2 aim = target.Center + path[(int)NPC.ai[0] % path.Length];');
      L.push('\t\t\t\tVector2 dir = aim - NPC.Center;');
      L.push('\t\t\t\tif (dir.Length() > 1f)');
      L.push('\t\t\t\t{');
      L.push('\t\t\t\t\tdir.Normalize();');
      L.push('\t\t\t\t\tNPC.velocity = Vector2.Lerp(NPC.velocity, dir * speed * 2f, 0.08f);');
      L.push('\t\t\t\t}');
      L.push('\t\t\t}');
      L.push('\t\t\tif (Vector2.Distance(NPC.Center, hover) < ReachDist && !dashing)');
      L.push('\t\t\t{');
      L.push(hasPathB
        ? '\t\t\t\tAdvancePath(path, phaseTwo && PathB.Length > 0 ? PathBPingpong : PathAPingpong);'
        : '\t\t\t\tAdvancePath(path, PathAPingpong);');
      L.push('\t\t\t\tNPC.netUpdate = true;');
      L.push('\t\t\t}');
    } else {
      L.push('');
      L.push('\t\t\t// 平滑巡航：朝当前路径点柔和转向');
      L.push('\t\t\tVector2 aim = target.Center + path[(int)NPC.ai[0] % path.Length];');
      L.push('\t\t\tVector2 toAim = aim - NPC.Center;');
      L.push('\t\t\tfloat dist = toAim.Length();');
      L.push('\t\t\tif (dist < ReachDist)');
      L.push('\t\t\t{');
      L.push(hasPathB
        ? '\t\t\t\tAdvancePath(path, phaseTwo && PathB.Length > 0 ? PathBPingpong : PathAPingpong);'
        : '\t\t\t\tAdvancePath(path, PathAPingpong);');
      L.push('\t\t\t\tNPC.netUpdate = true;');
      L.push('\t\t\t}');
      L.push('\t\t\telse if (dist > 1f)');
      L.push('\t\t\t{');
      L.push('\t\t\t\tVector2 desired = toAim / dist * speed;');
      L.push('\t\t\t\tNPC.velocity += (desired - NPC.velocity) * 0.06f;');
      L.push('\t\t\t\tif (NPC.velocity.Length() > speed)');
      L.push('\t\t\t\t\tNPC.velocity = Vector2.Normalize(NPC.velocity) * speed;');
      L.push('\t\t\t}');
    }
    L.push('');
    L.push('\t\t\t// 朝向随移动翻转');
    L.push('\t\t\tif (NPC.velocity.X > 0.1f) NPC.spriteDirection = 1;');
    L.push('\t\t\telse if (NPC.velocity.X < -0.1f) NPC.spriteDirection = -1;');
    L.push('\t\t}');
    L.push('');
    // 推进路径点下标：loop=环形循环；pingpong=端点折返（localAI[1] 存方向）
    L.push('');
    L.push('		private void AdvancePath(Vector2[] path, bool pingpong)');
    L.push('		{');
    L.push('			if (path.Length < 2) { NPC.ai[0] = 0f; return; }');
    L.push('			if (!pingpong)');
    L.push('			{');
    L.push('				NPC.ai[0] = (NPC.ai[0] + 1) % path.Length;');
    L.push('				return;');
    L.push('			}');
    L.push('			int i = (int)NPC.ai[0] + (NPC.localAI[1] == 0f ? 1 : -1);');
    L.push('			if (i >= path.Length) { i = path.Length - 2; NPC.localAI[1] = 1f; }');
    L.push('			else if (i < 0) { i = 1; NPC.localAI[1] = 0f; }');
    L.push('			NPC.ai[0] = i;');
    L.push('		}');
    if (b.frames > 1) {
      L.push('\t\tpublic override void FindFrame(int frameHeight)');
      L.push('\t\t{');
      L.push('\t\t\tNPC.frameCounter++;');
      L.push('\t\t\tif (NPC.frameCounter >= 6)');
      L.push('\t\t\t{');
      L.push('\t\t\t\tNPC.frameCounter = 0;');
      L.push(`\t\t\t\tNPC.frame.Y += frameHeight;`);
      L.push(`\t\t\t\tif (NPC.frame.Y >= frameHeight * Main.npcFrameCount[Type])`);
      L.push('\t\t\t\t\tNPC.frame.Y = 0;');
      L.push('\t\t\t}');
      L.push('\t\t}');
      L.push('');
    }
    // 掉落
    L.push('\t\tpublic override void ModifyNPCLoot(NPCLoot npcLoot)');
    L.push('\t\t{');
    if (b.expertBag) {
      L.push(`\t\t\tnpcLoot.Add(ItemDropRule.BossBag(ModContent.ItemType<${b.className}Bag>()));`);
    } else {
      if (b.directDrops.length) {
        L.push('\t\t\t// 直接掉落（非宝藏袋模式）');
        for (const d of b.directDrops) {
          const rule = dropRuleLine(d, m);
          if (rule) L.push(`\t\t\t${rule}`);
        }
      }
      L.push('\t\t\tnpcLoot.Add(ItemDropRule.CoinsBasedOnNPCValue(Type));');
    }
    L.push('\t\t}');
    L.push('');
    // 击败记录
    L.push('\t\tpublic override void OnKill()');
    L.push('\t\t{');
    L.push(`\t\t\tDownedBossSystem.Downed${b.className} = true;`);
    L.push('\t\t}');
    L.push('\t}');
    L.push('}');
    return L.join('\n') + '\n';
  }

  function dropRuleLine(d, m) {
    if (d.source === 'mod') {
      const cls = resolveModElem(d.elemId);
      if (!cls) { warn('掉落表中有无效的本模组引用，已跳过'); return null; }
      return `npcLoot.Add(ItemDropRule.Common(ModContent.ItemType<${cls}>(), ${chanceDenom(d.chancePct)}, ${d.min | 0}, ${Math.max(d.min | 0, d.max | 0)}));`;
    }
    if (!d.itemId || !vanillaItemValid(d.itemId)) { warn(`掉落物「${d.itemId || '(空)'}」无效，已跳过`); return null; }
    return `npcLoot.Add(ItemDropRule.Common(ItemID.${d.itemId}, ${chanceDenom(d.chancePct)}, ${d.min | 0}, ${Math.max(d.min | 0, d.max | 0)}));`;
  }

  // ---------------- Boss 召唤物 ----------------
  function genBossSummon(m, b) {
    const si = b.spawnItem;
    const cls = b.className + 'Summon';
    const L = [];
    L.push(MOD_144_NOTE);
    L.push('using Terraria;');
    L.push('using Terraria.Audio;');
    L.push('using Terraria.ID;');
    L.push('using Terraria.ModLoader;');
    L.push(`using ${m.internalName}.Content.NPCs;`);
    L.push('');
    L.push(`namespace ${m.internalName}.Content.Items`);
    L.push('{');
    L.push(`\tpublic class ${cls} : ModItem`);
    L.push('\t{');
    L.push('\t\tpublic override void SetStaticDefaults()');
    L.push('\t\t{');
    L.push('\t\t\tItem.ResearchUnlockCount = 3;');
    L.push('\t\t}');
    L.push('');
    L.push('\t\tpublic override void SetDefaults()');
    L.push('\t\t{');
    L.push('\t\t\tItem.width = 20;');
    L.push('\t\t\tItem.height = 28;');
    L.push('\t\t\tItem.useStyle = ItemUseStyleID.HoldUp;');
    L.push('\t\t\tItem.useTime = 45;');
    L.push('\t\t\tItem.useAnimation = 45;');
    L.push('\t\t\tItem.maxStack = 20;');
    L.push('\t\t\tItem.consumable = true;');
    L.push('\t\t\tItem.UseSound = SoundID.Roar;');
    L.push(`\t\t\tItem.rare = ${rarityExpr(si.useRarity)};`);
    L.push(`\t\t\tItem.value = ${moneyExpr(si.valuePt, si.valueGp, si.valueSp, si.valueCp)};`);
    L.push('\t\t}');
    L.push('');
    L.push('\t\tpublic override bool CanUseItem(Player player)');
    L.push('\t\t{');
    L.push(`\t\t\treturn !NPC.AnyNPCs(ModContent.NPCType<${b.className}>());`);
    L.push('\t\t}');
    L.push('');
    L.push('\t\tpublic override bool? UseItem(Player player)');
    L.push('\t\t{');
    L.push('\t\t\tif (player.whoAmI == Main.myPlayer)');
    L.push('\t\t\t{');
    L.push('\t\t\t\tSoundEngine.PlaySound(SoundID.Roar, player.position);');
    L.push(`\t\t\t\tint type = ModContent.NPCType<${b.className}>();`);
    L.push('\t\t\t\tif (Main.netMode != NetmodeID.MultiplayerClient)');
    L.push('\t\t\t\t\tNPC.SpawnOnPlayer(player.whoAmI, type);');
    L.push('\t\t\t\telse');
    L.push('\t\t\t\t\tNetMessage.SendData(MessageID.SpawnBossUseLicenseStartEvent, number: player.whoAmI, number2: type);');
    L.push('\t\t\t}');
    L.push('\t\t\treturn true;');
    L.push('\t\t}');
    if (si.recipe) {
      L.push('');
      L.push('\t\tpublic override void AddRecipes()');
      L.push('\t\t{');
      L.push(...recipeLines(si.recipe, 3));
      L.push('\t\t}');
    }
    L.push('\t}');
    L.push('}');
    return L.join('\n') + '\n';
  }

  // ---------------- Boss 宝藏袋 ----------------
  function genBossBag(m, b) {
    const cls = b.className + 'Bag';
    const L = [];
    L.push(MOD_144_NOTE);
    L.push('using Terraria;');
    L.push('using Terraria.ID;');
    L.push('using Terraria.ModLoader;');
    L.push(`using ${m.internalName}.Content.NPCs;`);
    L.push('using Terraria.GameContent.ItemDropRules;');
    L.push('');
    L.push(`namespace ${m.internalName}.Content.Items`);
    L.push('{');
    L.push(`\tpublic class ${cls} : ModItem`);
    L.push('\t{');
    L.push('\t\tpublic override void SetStaticDefaults()');
    L.push('\t\t{');
    L.push('\t\t\tItemID.Sets.BossBag[Type] = true;');
    if (b.bagPreHardmode) L.push('\t\t\tItemID.Sets.PreHardmodeLikeBossBag[Type] = true;');
    L.push('\t\t\tItem.ResearchUnlockCount = 3;');
    L.push('\t\t}');
    L.push('');
    L.push('\t\tpublic override void SetDefaults()');
    L.push('\t\t{');
    L.push('\t\t\tItem.width = 24;');
    L.push('\t\t\tItem.height = 24;');
    L.push(`\t\t\tItem.rare = ${'ItemRarityID.Purple'};`);
    L.push('\t\t\tItem.maxStack = Item.CommonMaxStack;');
    L.push('\t\t\tItem.consumable = true;');
    L.push('\t\t\tItem.expert = true;');
    L.push('\t\t}');
    L.push('');
    L.push('\t\tpublic override bool CanRightClick() => true;');
    L.push('');
    L.push('\t\tpublic override void ModifyItemLoot(ItemLoot itemLoot)');
    L.push('\t\t{');
    L.push(`\t\t\titemLoot.Add(ItemDropRule.CoinsBasedOnNPCValue(ModContent.NPCType<${b.className}>()));`);
    for (const d of b.bagDrops) {
      const line = bagDropLine(d, m, b);
      if (line) L.push(`\t\t\t${line}`);
    }
    L.push('\t\t}');
    L.push('\t}');
    L.push('}');
    return L.join('\n') + '\n';
  }

  function bagDropLine(d, m, b) {
    if (d.source === 'mod') {
      const cls = resolveModElem(d.elemId);
      if (!cls) { warn('宝藏袋掉落中有无效的本模组引用，已跳过'); return null; }
      return `itemLoot.Add(ItemDropRule.Common(ModContent.ItemType<${cls}>(), ${chanceDenom(d.chancePct)}, ${d.min | 0}, ${Math.max(d.min | 0, d.max | 0)}));`;
    }
    if (!d.itemId || !vanillaItemValid(d.itemId)) { warn(`宝藏袋掉落物「${d.itemId || '(空)'}」无效，已跳过`); return null; }
    return `itemLoot.Add(ItemDropRule.Common(ItemID.${d.itemId}, ${chanceDenom(d.chancePct)}, ${d.min | 0}, ${Math.max(d.min | 0, d.max | 0)}));`;
  }

  // ---------------- 敌怪 ----------------
  function genEnemy(m, n) {
    const ns = `${m.internalName}.Content.NPCs`;
    const preset = VANILLA.aiPresets[n.aiPreset] || VANILLA.aiPresets.fighter;
    const L = [];
    L.push(MOD_144_NOTE);
    L.push('using Terraria;');
    L.push('using Terraria.GameContent.Bestiary;');
    L.push('using Terraria.GameContent.ItemDropRules;');
    L.push('using Terraria.ID;');
    L.push('using Terraria.ModLoader;');
    L.push('using Terraria.ModLoader.Utilities;');
    if (n.banner) L.push(`using ${m.internalName}.Content.Items;`);
    L.push('');
    L.push(`namespace ${ns}`);
    L.push('{');
    L.push(`\tpublic class ${n.className} : ModNPC`);
    L.push('\t{');
    L.push('\t\tpublic override void SetStaticDefaults()');
    L.push('\t\t{');
    L.push(`\t\t\tMain.npcFrameCount[Type] = ${Math.max(1, n.frames | 0)};`);
    if (n.banner) {
      L.push(`\t\t\tBanner = Type;\t// 注册专属击杀计数旗帜`);
      L.push(`\t\t\tBannerItem = ModContent.ItemType<${n.className}Banner>();`);
    }
    L.push('\t\t}');
    L.push('');
    L.push('\t\tpublic override void SetDefaults()');
    L.push('\t\t{');
    L.push(`\t\t\tNPC.width = ${n.width | 0};`);
    L.push(`\t\t\tNPC.height = ${n.height | 0};`);
    L.push(`\t\t\tNPC.damage = ${n.damage | 0};`);
    L.push(`\t\t\tNPC.defense = ${n.defense | 0};`);
    L.push(`\t\t\tNPC.lifeMax = ${n.lifeMax | 0};`);
    L.push(`\t\t\tNPC.HitSound = SoundID.${n.hitSound || 'NPCHit1'};`);
    L.push(`\t\t\tNPC.DeathSound = SoundID.${n.deathSound || 'NPCDeath1'};`);
    L.push(`\t\t\tNPC.value = ${moneyExpr(0, n.moneyGp, n.moneySp, n.moneyCp)};`);
    L.push(`\t\t\tNPC.knockBackResist = ${(Math.min(100, Math.max(0, n.knockBackResist || 0)) / 100).toFixed(2)}f;`);
    if (preset.friendly) L.push('\t\t\tNPC.friendly = true;');
    L.push(`\t\t\tNPC.aiStyle = ${preset.aiStyle};\t// ${preset.comment}`);
    if (preset.aiType) L.push(`\t\t\tAIType = ${preset.aiType};	// 克隆原版AI（ModNPC属性）`);
    if (preset.animType) L.push(`\t\t\tAnimationType = ${preset.animType};	// 克隆原版动画`);
    L.push('\t\t}');
    L.push('');
    L.push('\t\tpublic override void SetBestiary(BestiaryDatabase database, BestiaryEntry bestiaryEntry)');
    L.push('\t\t{');
    L.push('\t\t\tbestiaryEntry.Info.AddRange(new IBestiaryInfoElement[] {');
    L.push(`\t\t\t\tnew FlavorTextBestiaryInfoElement("Mods.${m.internalName}.Bestiary.${n.className}")`);
    L.push('\t\t\t});');
    L.push('\t\t}');

    // 掉落
    if ((n.drops || []).length) {
      L.push('');
      L.push('\t\tpublic override void ModifyNPCLoot(NPCLoot npcLoot)');
      L.push('\t\t{');
      for (const d of n.drops) {
        const line = dropRuleLine(d, m);
        if (line) L.push(`\t\t\t${line}`);
      }
      L.push('\t\t}');
    }
    // 生成条件
    L.push('');
    L.push('\t\tpublic override float SpawnChance(NPCSpawnInfo spawnInfo)');
    L.push('\t\t{');
    const condLines = spawnChanceLines(n);
    L.push(...condLines.map(l => '\t\t\t' + l));
    L.push('\t\t}');
    L.push('\t}');
    L.push('}');
    return L.join('\n') + '\n';
  }

  // 生成条件：环境/时段用 if-return（表达式已核实），权重基于 SpawnCondition.Overworld.Chance
  function spawnChanceLines(n) {
    const L = [];
    if (n.spawnTime === 'day') L.push('if (!Main.dayTime) return 0f;\t// 仅白天');
    else if (n.spawnTime === 'night') L.push('if (Main.dayTime) return 0f;\t// 仅夜晚');
    for (const b of n.spawnBiomes) {
      const expr = VANILLA.spawnConditions[b];
      if (expr) L.push(`if (!(${expr})) return 0f;`);
      else warn(`未知生成环境「${b}」已忽略`);
    }
    const weight = Math.max(0.01, (n.spawnWeight || 100) / 100);
    const hasLimits = n.spawnBiomes.length || n.spawnTime !== 'always';
    if (!hasLimits) L.push(`return SpawnCondition.Overworld.Chance * ${weight}f;`);
    else L.push(`return SpawnCondition.Overworld.Chance * ${weight}f;\t// 时段与环境已由上方 if 条件限制`);
    return L;
  }

  // 敌怪旗帜物品
  function genEnemyBanner(m, n) {
    const L = [];
    L.push(MOD_144_NOTE);
    L.push('using Terraria;');
    L.push('using Terraria.ID;');
    L.push('using Terraria.ModLoader;');
    L.push('');
    L.push(`namespace ${m.internalName}.Content.Items`);
    L.push('{');
    L.push(`\tpublic class ${n.className}Banner : ModItem`);
    L.push('\t{');
    L.push('\t\tpublic override void SetStaticDefaults()');
    L.push('\t\t{');
    L.push('\t\t\tItem.ResearchUnlockCount = 1;');
    L.push('\t\t}');
    L.push('');
    L.push('\t\tpublic override void SetDefaults()');
    L.push('\t\t{');
    L.push('\t\t\tItem.width = 16;');
    L.push('\t\t\tItem.height = 48;');
    L.push('\t\t\tItem.maxStack = 99;');
    L.push('\t\t\tItem.rare = ItemRarityID.Blue;');
    L.push('\t\t\tItem.value = Item.buyPrice(silver: 10);');
    L.push('\t\t}');
    L.push('\t}');
    L.push('}');
    return L.join('\n') + '\n';
  }

  // ---------------- 本地化 hjson ----------------
  // 1.4.4 规范：Localization/en-US_Mods.<Mod>.hjson（键根 Mods.<Mod>），代码中不再设置 DisplayName
  function localizationBlock(p, lang) {
    const items = [], npcs = [], bestiary = [];

    const itemEntry = (cls, name, tooltip) => {
      if (tooltip && tooltip.trim()) {
        const lines = escHjson(tooltip).split(/\r?\n/)
          .map(l => l.trim() ? '\t\t\t' + l : '').join('\n');
        return `\t${cls}: {\n\t\tDisplayName: ${hjsonVal(name)}\n\t\tTooltip:\n\t\t\t'''\n${lines}\n\t\t\t'''\n\t}`;
      }
      return `\t${cls}: {\n\t\tDisplayName: ${hjsonVal(name)}\n\t}`;
    };
    const npcEntry = (cls, name) => `\t${cls}: {\n\t\tDisplayName: ${hjsonVal(name)}\n\t}`;
    const bestiaryEntry = (cls, text) => `\t${cls}: ${hjsonVal(escHjson(text).replace(/\r?\n/g, ' '))}`;

    for (const w of p.weapons) {
      items.push(itemEntry(w.className,
        lang === 'zh' ? displayNameOf(w) : displayNameOfEn(w), w.tooltipZh));
    }
    for (const it of p.items) {
      items.push(itemEntry(it.className,
        lang === 'zh' ? displayNameOf(it) : displayNameOfEn(it), it.tooltipZh));
    }
    for (const acc of p.accessories) {
      items.push(itemEntry(acc.className,
        lang === 'zh' ? displayNameOf(acc) : displayNameOfEn(acc), acc.tooltipZh));
    }
    for (const b of p.bosses) {
      const zhName = b.nameZh || splitCamel(b.className);
      const enName = displayNameOfEn(b);
      items.push(itemEntry(b.className + 'Summon',
        b.spawnItem.nameZh || (lang === 'zh' ? zhName + '的召唤物' : enName + ' Summon'), ''));
      if (b.expertBag) {
        items.push(itemEntry(b.className + 'Bag',
          lang === 'zh' ? zhName + '的宝藏袋' : enName + ' Treasure Bag', ''));
      }
      npcs.push(npcEntry(b.className, lang === 'zh' ? zhName : enName));
      bestiary.push(bestiaryEntry(b.className,
        b.bestiaryZh || (lang === 'zh' ? '一头传说的巨兽，等待勇者挑战。' : 'A legendary beast awaiting challengers.')));
    }
    for (const ar of p.armors) {
      items.push(itemEntry(ar.className,
        lang === 'zh' ? displayNameOf(ar) : displayNameOfEn(ar), ar.tooltipZh));
    }
    for (const n of p.npcs) {
      const zhName = n.nameZh || splitCamel(n.className);
      const enName = displayNameOfEn(n);
      npcs.push(npcEntry(n.className, lang === 'zh' ? zhName : enName));
      bestiary.push(bestiaryEntry(n.className,
        n.bestiaryZh || (lang === 'zh' ? '一种神秘的生物。' : 'A mysterious creature.')));
      if (n.banner) {
        items.push(itemEntry(n.className + 'Banner',
          lang === 'zh' ? zhName + '旗帜' : enName + ' Banner', ''));
      }
    }

    const sec = (title, arr) => arr.length ? `${title}: {\n${arr.join(',\n')}\n}` : '';
    return [sec('Items', items), sec('NPCs', npcs), sec('Bestiary', bestiary)]
      .filter(Boolean).join('\n\n') + '\n';
  }

  // ---------------- 安装说明 ----------------
  function genInstallReadme(m, p) {
    const modDir = `%USERPROFILE%\\Documents\\My Games\\Terraria\\tModLoader\\ModSources\\${m.internalName}`;
    return `${(m.displayName || m.internalName)} —— 安装与编译说明
================================================

本模组工程由「泰拉工坊」生成，目标版本：tModLoader 1.4.4 稳定版（v2026.06+，对应泰拉瑞亚 1.4.4.9）。

【前置条件】
1. 已安装 Terraria + tModLoader（Steam 创意工坊或 GitHub 下载均可）。
2. 安装 .NET 8.0 SDK（编译模组必需）：https://dotnet.microsoft.com/download/dotnet/8.0

【安装步骤】
1. 把本压缩包内的 ${m.internalName} 文件夹整体解压到：
   ${modDir}
   （若 ModSources 文件夹不存在，先启动一次 tModLoader 即会自动创建）
2. 启动 tModLoader → 主菜单 → 创意工坊(Workshop) → 开发模组(Develop Mods)；
3. 在「模组源码(Mod Sources)」列表中找到 ${m.displayName || m.internalName}；
4. 点击「构建+重载(Build + Reload)」，等待编译完成；
5. 编译成功后模组自动启用，回主菜单开始游戏即可。

【常见问题】
· 编译报错缺少 .NET？→ 确认 .NET 8.0 SDK 已安装并重启游戏。
· 改了图片不生效？→ 图片文件名必须与类名一致（如 ${p.weapons[0]?.className || 'MySword'}.png 放在同名 .cs 旁）。
· 文本在哪里改？→ Localization/en-US_Mods.${m.internalName}.hjson 与 zh-Hans_Mods.${m.internalName}.hjson（hjson 支持游戏内热重载）。
· 想继续加内容？→ 回到「泰拉工坊」编辑后重新导出覆盖本文件夹即可。

【工程内容清单】
${[
      p.weapons.length && `· 武器 ×${p.weapons.length}`,
      p.items.length && `· 物品 ×${p.items.length}`,
      p.accessories.length && `· 饰品 ×${p.accessories.length}`,
      p.armors.length && `· 护甲 ×${p.armors.length}`,
      p.npcs.length && `· 敌怪 ×${p.npcs.length}`,
      p.bosses.length && `· Boss ×${p.bosses.length}（含召唤物${p.bosses.some(b => b.expertBag) ? '与宝藏袋' : ''}）`
    ].filter(Boolean).join('\n') || '· （空模组）'}
`;
  }

  // ---------------- 汇总 ----------------
  function buildAll() {
    WARN.length = 0;
    const p = TW_STATE.project;
    const m = p.mod;
    if (!m.internalName) return { error: '请先在「模组设置」填写内部名' };

    const files = [];   // {path, text}
    const bins = [];    // {path, dataURL}

    files.push({ path: 'build.txt', text: genBuildTxt(m) });
    files.push({ path: 'description.txt', text: genDescription(m) });
    files.push({ path: `${m.internalName}.cs`, text: genModClass(m) });

    const ds = genDownedSystem(p.bosses);
    if (ds) files.push({ path: 'Systems/DownedBossSystem.cs', text: ds });

    // 贴图位置偏移（spriteOffset）是非破坏的：这里只把它挂在 bins 上，
    // 由 export.js 在打包前统一渲染成最终 PNG（详见 Assets.renderOffset / renderSheetOffset）。
    const off = e => (e.spriteOffset && (e.spriteOffset.x || e.spriteOffset.y)) ? e.spriteOffset : null;

    for (const w of p.weapons) {
      files.push({ path: `Content/Items/${w.className}.cs`, text: genWeapon(m, w) });
      bins.push({ path: `Content/Items/${w.className}.png`, asset: w.sprite, offset: off(w), expand: !!w.spriteExpand, ph: [w.className, Math.max(16, w.width | 0), Math.max(16, w.height | 0)] });
    }
    for (const it of p.items) {
      files.push({ path: `Content/Items/${it.className}.cs`, text: genItem(m, it) });
      bins.push({ path: `Content/Items/${it.className}.png`, asset: it.sprite, offset: off(it), expand: !!it.spriteExpand, ph: [it.className, Math.max(16, it.width | 0), Math.max(16, it.height | 0)] });
    }
    for (const acc of p.accessories) {
      files.push({ path: `Content/Items/${acc.className}.cs`, text: genAccessory(m, acc) });
      bins.push({ path: `Content/Items/${acc.className}.png`, asset: acc.sprite, offset: off(acc), expand: !!acc.spriteExpand, ph: [acc.className, Math.max(16, acc.width | 0), Math.max(16, acc.height | 0)] });
    }
    for (const ar of p.armors) {
      files.push({ path: `Content/Items/${ar.className}.cs`, text: genArmor(m, ar, p) });
      bins.push({ path: `Content/Items/${ar.className}.png`, asset: ar.sprite, offset: off(ar), expand: !!ar.spriteExpand, ph: [ar.className, Math.max(16, ar.width | 0), Math.max(16, ar.height | 0)] });
      // 装备外观贴图必须是 tModLoader 规定的整表（头/腿 40×1120，身 360×224），
      // 直接丢一张任意尺寸的图进去游戏里会画成乱码，所以这里永远走 makeEquipSheet 生成。
      const slot = ar.armorSlot || 'head';
      const eqSuffix = { head: '_Head', body: '_Body', legs: '_Legs' }[slot] || '_Head';
      const equipArt = ar.equipArt || ar.equipTex || ar.sprite || null;
      if (!ar.equipArt && !ar.equipTex)
        warn(`护甲「${displayNameOf(ar)}」没有上传装备外观贴图，已用物品图标顶替（游戏里能穿，但样子就是那个小图标）`);
      bins.push({
        path: `Content/Items/${ar.className}${eqSuffix}.png`,
        asset: null,
        equip: { slot, art: equipArt, offset: ar.equipOffset || null, className: ar.className + eqSuffix }
      });
    }
    for (const n of p.npcs) {
      files.push({ path: `Content/NPCs/${n.className}.cs`, text: genEnemy(m, n) });
      bins.push({ path: `Content/NPCs/${n.className}.png`, asset: n.sprite, sheetOffset: off(n), frames: Math.max(1, n.frames | 0), ph: [n.className, Math.max(16, n.width | 0), Math.max(16, n.height | 0) * Math.max(1, n.frames | 0)] });
      if (n.banner) {
        files.push({ path: `Content/Items/${n.className}Banner.cs`, text: genEnemyBanner(m, n) });
        bins.push({ path: `Content/Items/${n.className}Banner.png`, asset: n.bannerSprite || n.sprite, ph: [n.className + 'Banner', 16, 48] });
      }
    }
    for (const b of p.bosses) {
      files.push({ path: `Content/NPCs/${b.className}.cs`, text: genBoss(m, b) });
      bins.push({ path: `Content/NPCs/${b.className}.png`, asset: b.sprite, sheetOffset: off(b), frames: Math.max(1, b.frames | 0), ph: [b.className, Math.max(16, b.width | 0), Math.max(16, b.height | 0) * Math.max(1, b.frames | 0)] });
      if (b.headIcon) bins.push({ path: `Content/NPCs/${b.className}_Head_Boss.png`, asset: b.headIcon });
      else bins.push({ path: `Content/NPCs/${b.className}_Head_Boss.png`, asset: null, headFallback: { className: b.className, frames: Math.max(1, b.frames | 0), sprite: b.sprite } });
      if (b.spawnItem.sprite) bins.push({ path: `Content/Items/${b.className}Summon.png`, asset: b.spawnItem.sprite });
      else bins.push({ path: `Content/Items/${b.className}Summon.png`, asset: null, ph: [b.className + 'Summon', 20, 28] });
      files.push({ path: `Content/Items/${b.className}Summon.cs`, text: genBossSummon(m, b) });
      if (b.expertBag) {
        files.push({ path: `Content/Items/${b.className}Bag.cs`, text: genBossBag(m, b) });
        bins.push({ path: `Content/Items/${b.className}Bag.png`, asset: null, ph: [b.className + 'Bag', 24, 24] });
      }
      if (b.musicMode === 'custom' && b.musicCustom)
        bins.push({ path: `Assets/Music/${b.className}.${b.musicCustom.ext}`, asset: { src: b.musicCustom.src }, rawAudio: true });
    }
    for (const w of p.weapons) if (w.soundMode === 'custom' && w.soundCustom)
      bins.push({ path: `Assets/Sounds/${w.className}.${w.soundCustom.ext}`, asset: { src: w.soundCustom.src }, rawAudio: true });

    files.push({ path: `Localization/en-US_Mods.${m.internalName}.hjson`, text: localizationBlock(p, 'en') });
    files.push({ path: `Localization/zh-Hans_Mods.${m.internalName}.hjson`, text: localizationBlock(p, 'zh') });
    files.push({ path: '安装说明.txt', text: genInstallReadme(m, p) });

    return { files, bins, warnings: WARN.slice() };
  }

  window.TW_MODGEN = { buildAll, bonusCodeLine };
})();
