// spritespec.js — 泰拉瑞亚贴图规格与绘制几何（所有"美术怎么摆"的规则集中在这里）
//
// 全部数值来自官方资源实测，不是估算：
//   · 玩家动画帧 = 40×56，共 20 帧（0=站立，1~4=使用物品，5=跳跃，6~19=走路循环）
//   · 头部装备 _Head.png  = 40×1120（竖排 20 帧）      —— 量自 ExampleMod/ExampleHelmet_Head.png
//   · 腿部装备 _Legs.png  = 40×1120（竖排 20 帧）      —— 量自 ExampleMod/ExampleLeggings_Legs.png
//   · 身体装备 _Body.png  = 360×224（9列×4行=36格）    —— 量自 ExampleMod/ExampleBreastplate_Body.png
//     1.4 起 Body/Arms/FemaleBody 已合并为这一张（官方 Armor Texture Migration Guide），
//     前 20 格是标准身体帧，20~35 格是吃东西/打高尔夫/弹吉他等"延伸手臂"帧。
//   · 站立帧里各部位在 40×56 帧内的位置（官方贴图的不透明包围盒）：
//        头盔 x10 y10 22×20 ／ 胸甲 x12 y26 18×16 ／ 护腿 x12 y42 18×12
//   · 走路时头/身/腿整体上抬 2px 的帧：7,8,9,14,15,16（官方头盔贴图逐帧包围盒实测）
//
// NPC 绘制几何（Terraria Main.DrawNPCDirect）：
//   贴图帧「水平居中于命中箱」，且「帧底 = 命中箱底 + 4px」。
//   帧比命中箱高的部分全部露在命中箱**上方**——这就是"怪物浮空/陷进地里"的根因。
(function () {
  const FRAME_W = 40, FRAME_H = 56, PLAYER_FRAMES = 20;
  const BODY_COLS = 9, BODY_ROWS = 4, BODY_STD_FRAMES = 20;
  const NPC_FOOT_SINK = 4;   // 帧底比命中箱底低 4px

  // 走路循环中身体整体上抬的帧（官方实测）
  const BOB = [0, 0, 0, 0, 0, 0, 0, -2, -2, -2, 0, 0, 0, 0, -2, -2, -2, 0, 0, 0];

  // 站立帧(0)中各装备部位的官方落位
  const ZONE = {
    head: { x: 10, y: 10, w: 22, h: 20 },
    body: { x: 12, y: 26, w: 18, h: 16 },
    legs: { x: 12, y: 42, w: 18, h: 12 }
  };
  // 玩家身体各部件（用于画参照剪影，取自上面三个部位的内缩）
  const PLAYER_PARTS = {
    head: { x: 12, y: 9, w: 16, h: 18 },
    torso: { x: 14, y: 27, w: 12, h: 15 },
    armBack: { x: 10, y: 28, w: 4, h: 12 },
    armFront: { x: 26, y: 28, w: 4, h: 12 },
    legs: { x: 14, y: 42, w: 12, h: 12 },
    full: { x: 10, y: 9, w: 20, h: 45 }
  };

  const SLOT_LABEL = { head: '头盔', body: '胸甲', legs: '护腿' };

  // ---------- 规格 ----------
  function sheetSpec(slot) {
    if (slot === 'body') {
      return {
        slot, w: FRAME_W * BODY_COLS, h: FRAME_H * BODY_ROWS,
        cols: BODY_COLS, rows: BODY_ROWS, stdFrames: BODY_STD_FRAMES,
        label: '360×224（9列×4行，每格 40×56；前 20 格为身体帧，其余为吃东西/高尔夫等延伸手臂帧）'
      };
    }
    return {
      slot, w: FRAME_W, h: FRAME_H * PLAYER_FRAMES,
      cols: 1, rows: PLAYER_FRAMES, stdFrames: PLAYER_FRAMES,
      label: '40×1120（竖排 20 帧，每帧 40×56）'
    };
  }

  // 第 i 帧在整表里的左上角
  function frameOrigin(slot, i) {
    if (slot === 'body') return { x: (i % BODY_COLS) * FRAME_W, y: Math.floor(i / BODY_COLS) * FRAME_H };
    return { x: 0, y: i * FRAME_H };
  }

  // 用户上传的是不是「已经合规的整表」
  function isSheet(asset, slot) {
    if (!asset) return false;
    const s = sheetSpec(slot);
    if (asset.w === s.w && Math.abs(asset.h - s.h) <= 4) return true;      // 官方样例本身就有 ±2px 的
    return false;
  }

  // 单件美术在帧内的默认落位：贴合官方部位
  function defaultOffset(slot, artW, artH) {
    const z = ZONE[slot] || ZONE.head;
    const cx = z.x + z.w / 2;
    let x = Math.round(cx - artW / 2);
    let y;
    if (slot === 'head') y = Math.round(z.y + z.h - artH);        // 头盔底边贴脖子
    else if (slot === 'legs') y = Math.round(z.y + z.h - artH);   // 护腿底边贴脚
    else y = Math.round(z.y + (z.h - artH) / 2);                  // 胸甲居中于躯干
    return { x, y };
  }

  // ---------- NPC / Boss 绘制几何 ----------
  // 返回贴图帧相对命中箱的位置（游戏内真实规则）
  function npcGeometry(frameW, frameH, hitW, hitH) {
    const dx = (hitW - frameW) / 2;                 // 帧左边相对命中箱左边
    const dy = hitH + NPC_FOOT_SINK - frameH;       // 帧顶相对命中箱顶（负=露在上方）
    return {
      dx, dy,
      overTop: Math.max(0, -dy),                    // 露在命中箱上方的像素
      overSide: Math.max(0, (frameW - hitW) / 2),   // 每侧超出命中箱的像素
      sink: NPC_FOOT_SINK,                          // 帧底沉到地面以下的像素
      tooShort: frameH < hitH + NPC_FOOT_SINK       // 贴图比命中箱矮：脚下会悬空
    };
  }

  // ---------- 画玩家参照（帧坐标系，scale 倍放大）----------
  function drawPlayerRef(ctx, ox, oy, scale, opts) {
    opts = opts || {};
    const box = (r, fill, stroke) => {
      ctx.fillStyle = fill;
      ctx.fillRect(ox + r.x * scale, oy + r.y * scale, r.w * scale, r.h * scale);
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1;
        ctx.strokeRect(ox + r.x * scale + .5, oy + r.y * scale + .5, r.w * scale - 1, r.h * scale - 1);
      }
    };
    const dim = opts.dim ? .45 : 1;
    const skin = `rgba(226,183,141,${.72 * dim})`;
    const cloth = `rgba(96,140,206,${.68 * dim})`;
    const pants = `rgba(74,86,140,${.7 * dim})`;
    box(PLAYER_PARTS.armBack, skin);
    box(PLAYER_PARTS.legs, pants);
    box(PLAYER_PARTS.torso, cloth);
    box(PLAYER_PARTS.head, skin, `rgba(255,255,255,${.35 * dim})`);
    box(PLAYER_PARTS.armFront, skin);
    // 高亮当前部位
    if (opts.highlight && ZONE[opts.highlight]) {
      const z = ZONE[opts.highlight];
      ctx.strokeStyle = 'rgba(255,215,94,.9)';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1;
      ctx.strokeRect(ox + z.x * scale + .5, oy + z.y * scale + .5, z.w * scale - 1, z.h * scale - 1);
      ctx.setLineDash([]);
    }
  }

  window.SPRITE_SPEC = {
    FRAME_W, FRAME_H, PLAYER_FRAMES, BODY_COLS, BODY_ROWS, BODY_STD_FRAMES,
    NPC_FOOT_SINK, BOB, ZONE, PLAYER_PARTS, SLOT_LABEL,
    sheetSpec, frameOrigin, isSheet, defaultOffset, npcGeometry, drawPlayerRef
  };
})();
