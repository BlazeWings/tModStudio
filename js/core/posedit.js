// posedit.js — 统一「贴图位置工作台」
//
// 三种模式，都是所见即所得（左侧是游戏内真实几何关系，右侧是 1:1 实际输出）：
//   item  ── 武器/物品/饰品：玩家参照 + 绘制锚点（武器=贴图左下角握把，其余=中心）
//   sheet ── 敌怪/Boss 竖条精灵表：地面 + 命中箱 + 贴图帧的真实对齐关系（帧底=命中箱底+4px、水平居中）
//   equip ── 头盔/胸甲/护腿：直接穿在玩家身上看效果，可播放走路动画
//
// 关键：偏移量是**非破坏性**的，只写回 obj[offsetKey] = {x,y}，导出时才渲染成像素。
(function () {
  const SP = () => window.SPRITE_SPEC;

  function fitScale(w, h, maxW, maxH) {
    return Math.max(1, Math.min(12, Math.floor(Math.min((maxW || 430) / w, (maxH || 360) / h)) || 1));
  }

  function checker(ctx, x, y, w, h, cell) {
    for (let yy = 0; yy < h; yy += cell) {
      for (let xx = 0; xx < w; xx += cell) {
        ctx.fillStyle = ((xx / cell + yy / cell) % 2 === 0) ? '#26263e' : '#1e1e32';
        ctx.fillRect(x + xx, y + yy, Math.min(cell, w - xx), Math.min(cell, h - yy));
      }
    }
  }

  function dashRect(ctx, x, y, w, h, color, dash) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    if (dash) ctx.setLineDash(dash);
    ctx.strokeRect(x + .5, y + .5, w - 1, h - 1);
    ctx.restore();
  }

  function label(ctx, text, x, y, color) {
    ctx.font = '10px sans-serif';
    ctx.fillStyle = color || 'rgba(255,255,255,.75)';
    ctx.fillText(text, x, y);
  }

  // ============================================================
  // 主入口
  // cfg: { title, asset, offset, mode, anchor, frames, hitW, hitH, slot, expand, hint, onApply }
  // ============================================================
  function open(cfg) {
    const asset = cfg.asset;
    if (!asset || !asset.src) { UI.toast('请先上传图片', 'err'); return; }
    const mode = cfg.mode || 'item';
    let off = { x: Math.round((cfg.offset && cfg.offset.x) || 0), y: Math.round((cfg.offset && cfg.offset.y) || 0) };
    let expand = !!cfg.expand;
    let img = null, raf = null, tick = 0, playing = true;

    const cv = el('canvas', { class: 'pos-canvas' });
    const ctx = cv.getContext('2d');
    const mini = el('canvas', { style: 'image-rendering:pixelated;border:1px solid var(--border);border-radius:4px;background:repeating-conic-gradient(#26263e 0% 25%, #1e1e32 0% 50%) 0 0/12px 12px' });
    const offLabel = el('span', { class: 'tag', style: 'color:var(--text);font-family:Consolas,monospace' }, '偏移 0, 0');
    const infoBox = el('div', { class: 'hint', style: 'margin-top:8px;line-height:1.8' });

    // ---------- 各模式的几何 ----------
    const S = SP();
    const frames = Math.max(1, cfg.frames | 0);
    const frameW = mode === 'sheet' ? asset.w : asset.w;
    const frameH = mode === 'sheet' ? Math.floor(asset.h / frames) : asset.h;

    let view = { w: 100, h: 100, ox: 0, oy: 0 };   // ox/oy = 世界原点在视野里的位置
    if (mode === 'item') {
      const ax = cfg.anchor === 'swing' ? 0 : asset.w / 2;
      const ay = cfg.anchor === 'swing' ? asset.h : asset.h / 2;
      // 世界原点=锚点；玩家帧左上角在 (-28,-34)（手部≈帧内 28,34）
      const minX = Math.min(-28, -ax), maxX = Math.max(-28 + S.FRAME_W, -ax + asset.w);
      const minY = Math.min(-34, -ay), maxY = Math.max(-34 + S.FRAME_H, -ay + asset.h);
      view = { w: (maxX - minX) + 12, h: (maxY - minY) + 12, ox: -minX + 6, oy: -minY + 6, ax, ay };
    } else if (mode === 'sheet') {
      const geo = S.npcGeometry(frameW, frameH, cfg.hitW || frameW, cfg.hitH || frameH);
      // 世界原点=命中箱左上角；玩家站在左边（脚在地面=命中箱底）
      const px = -S.FRAME_W - 14;
      const minX = Math.min(px, geo.dx, 0), maxX = Math.max(px + S.FRAME_W, geo.dx + frameW, cfg.hitW || frameW);
      const minY = Math.min(geo.dy, (cfg.hitH || frameH) - 54, 0);
      const maxY = Math.max((cfg.hitH || frameH) + S.NPC_FOOT_SINK + 2, geo.dy + frameH);
      view = { w: (maxX - minX) + 14, h: (maxY - minY) + 14, ox: -minX + 7, oy: -minY + 7, geo, px };
    } else {
      view = { w: S.FRAME_W + 16, h: S.FRAME_H + 16, ox: 8, oy: 8 };
    }
    let scale = fitScale(view.w, view.h, 440, 380);

    // ---------- 绘制 ----------
    function drawItem() {
      const ox = view.ox * scale, oy = view.oy * scale;
      // 玩家参照
      S.drawPlayerRef(ctx, ox - 28 * scale, oy - 34 * scale, scale, {});
      // 贴图画布
      const tx = ox - view.ax * scale, ty = oy - view.ay * scale;
      checker(ctx, tx, ty, asset.w * scale, asset.h * scale, 8 * scale);
      ctx.save();
      ctx.beginPath();
      if (!expand) { ctx.rect(tx, ty, asset.w * scale, asset.h * scale); ctx.clip(); }
      ctx.drawImage(img, tx + off.x * scale, ty + off.y * scale, asset.w * scale, asset.h * scale);
      ctx.restore();
      dashRect(ctx, tx, ty, asset.w * scale, asset.h * scale, '#56c8ff');
      // 锚点
      ctx.strokeStyle = 'rgba(255,215,94,.95)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ox - 8, oy); ctx.lineTo(ox + 8, oy);
      ctx.moveTo(ox, oy - 8); ctx.lineTo(ox, oy + 8);
      ctx.stroke();
      label(ctx, cfg.anchor === 'swing' ? '握把/旋转轴' : '绘制中心', ox + 9, oy - 3, 'rgba(255,215,94,.95)');
    }

    function drawSheet() {
      const ox = view.ox * scale, oy = view.oy * scale;
      const hitW = cfg.hitW || frameW, hitH = cfg.hitH || frameH;
      const geo = view.geo;
      const groundY = oy + hitH * scale;
      // 地面
      ctx.fillStyle = '#2c4a2a';
      ctx.fillRect(0, groundY, cv.width, cv.height - groundY);
      ctx.strokeStyle = '#4e7a49';
      ctx.beginPath(); ctx.moveTo(0, groundY + .5); ctx.lineTo(cv.width, groundY + .5); ctx.stroke();
      // 玩家参照（脚踩地面：帧内 y=54 对齐地面）
      S.drawPlayerRef(ctx, ox + view.px * scale, groundY - 54 * scale, scale, { dim: true });
      label(ctx, '玩家', ox + (view.px + 12) * scale, groundY + 12, 'rgba(255,255,255,.5)');
      // 贴图帧
      const fx = ox + geo.dx * scale, fy = oy + geo.dy * scale;
      checker(ctx, fx, fy, frameW * scale, frameH * scale, 8 * scale);
      const fi = playing ? (Math.floor(tick / 8) % frames) : 0;
      ctx.save();
      ctx.beginPath(); ctx.rect(fx, fy, frameW * scale, frameH * scale); ctx.clip();
      ctx.drawImage(img, 0, fi * frameH, frameW, frameH,
        fx + off.x * scale, fy + off.y * scale, frameW * scale, frameH * scale);
      ctx.restore();
      dashRect(ctx, fx, fy, frameW * scale, frameH * scale, 'rgba(86,200,255,.9)');
      label(ctx, `贴图帧 ${frameW}×${frameH}（第 ${fi + 1}/${frames} 帧）`, fx, fy - 4, 'rgba(86,200,255,.9)');
      // 命中箱
      dashRect(ctx, ox, oy, hitW * scale, hitH * scale, 'rgba(126,240,120,.95)', [5, 3]);
      label(ctx, `命中箱 ${hitW}×${hitH}`, ox, oy + hitH * scale + 12, 'rgba(126,240,120,.95)');
    }

    function drawEquip() {
      const ox = view.ox * scale, oy = view.oy * scale;
      const fi = playing ? (6 + Math.floor(tick / 7) % 14) : 0;   // 6~19 = 走路循环
      const bob = S.BOB[fi] || 0;
      checker(ctx, ox, oy, S.FRAME_W * scale, S.FRAME_H * scale, 8 * scale);
      ctx.save();
      ctx.translate(0, bob * scale);
      S.drawPlayerRef(ctx, ox, oy, scale, { highlight: cfg.slot });
      // 用户美术穿在身上
      ctx.save();
      ctx.beginPath(); ctx.rect(ox, oy - bob * scale, S.FRAME_W * scale, S.FRAME_H * scale); ctx.clip();
      ctx.drawImage(img, ox + off.x * scale, oy + off.y * scale, asset.w * scale, asset.h * scale);
      ctx.restore();
      ctx.restore();
      dashRect(ctx, ox, oy, S.FRAME_W * scale, S.FRAME_H * scale, '#56c8ff');
      label(ctx, `玩家帧 40×56（第 ${fi} 帧${playing ? '·走路中' : '·站立'}）`, ox, oy - 4, 'rgba(86,200,255,.9)');
    }

    function render() {
      if (!img) return;
      cv.width = Math.round(view.w * scale);
      cv.height = Math.round(view.h * scale);
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#14141f';
      ctx.fillRect(0, 0, cv.width, cv.height);
      if (mode === 'item') drawItem();
      else if (mode === 'sheet') drawSheet();
      else drawEquip();
      offLabel.textContent = `偏移 ${off.x}, ${off.y}`;
      renderMini();
    }

    // 1:1 实际输出预览
    function renderMini() {
      const mctx = mini.getContext('2d');
      if (mode === 'equip') {
        const spec = S.sheetSpec(cfg.slot);
        const show = [0, 7, 12];                    // 站立 / 走路抬起 / 走路
        const mscale = 2;
        mini.width = S.FRAME_W * show.length * mscale;
        mini.height = S.FRAME_H * mscale;
        mctx.imageSmoothingEnabled = false;
        mctx.clearRect(0, 0, mini.width, mini.height);
        show.forEach((fi, k) => {
          mctx.save();
          mctx.beginPath();
          mctx.rect(k * S.FRAME_W * mscale, 0, S.FRAME_W * mscale, S.FRAME_H * mscale);
          mctx.clip();
          mctx.drawImage(img,
            (k * S.FRAME_W + off.x) * mscale, (off.y + (S.BOB[fi] || 0)) * mscale,
            asset.w * mscale, asset.h * mscale);
          mctx.restore();
        });
        infoBox.innerHTML = `将生成 <b>${spec.w}×${spec.h}</b> 的合规装备贴图（${spec.label}）。<br>预览是第 0/7/12 帧的实际输出。`;
        return;
      }
      if (mode === 'sheet') {
        const mscale = Math.max(1, Math.min(3, Math.floor(160 / Math.max(frameW, frameH))));
        mini.width = frameW * mscale; mini.height = frameH * mscale;
        mctx.imageSmoothingEnabled = false;
        mctx.clearRect(0, 0, mini.width, mini.height);
        mctx.drawImage(img, 0, 0, frameW, frameH,
          off.x * mscale, off.y * mscale, frameW * mscale, frameH * mscale);
        return;
      }
      const out = expand
        ? { w: asset.w + Math.abs(off.x), h: asset.h + Math.abs(off.y), ax: Math.max(0, off.x), ay: Math.max(0, off.y) }
        : { w: asset.w, h: asset.h, ax: off.x, ay: off.y };
      mini.width = out.w; mini.height = out.h;
      mctx.imageSmoothingEnabled = false;
      mctx.clearRect(0, 0, out.w, out.h);
      mctx.drawImage(img, out.ax, out.ay);
      infoBox.innerHTML = `输出贴图 <b>${out.w}×${out.h}</b>${expand && (off.x || off.y) ? '（已自动加大画布，未裁切）' : ''}`;
    }

    // ---------- 交互 ----------
    function clamp(v, lim) { return Math.max(-lim, Math.min(lim, v)); }
    function setOff(x, y) {
      const limX = mode === 'equip' ? S.FRAME_W : asset.w;
      const limY = mode === 'equip' ? S.FRAME_H : (mode === 'sheet' ? frameH : asset.h);
      off = { x: clamp(Math.round(x), limX), y: clamp(Math.round(y), limY) };
      render();
    }
    let grab = null;
    cv.addEventListener('pointerdown', e => {
      const r = cv.getBoundingClientRect();
      grab = { px: (e.clientX - r.left) / scale, py: (e.clientY - r.top) / scale, ox: off.x, oy: off.y };
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', e => {
      if (!grab) return;
      const r = cv.getBoundingClientRect();
      setOff(grab.ox + (e.clientX - r.left) / scale - grab.px, grab.oy + (e.clientY - r.top) / scale - grab.py);
    });
    const drop = () => { grab = null; };
    cv.addEventListener('pointerup', drop);
    cv.addEventListener('pointercancel', drop);

    const keyHandler = e => {
      const step = e.shiftKey ? 4 : 1;
      if (e.key === 'ArrowLeft') { setOff(off.x - step, off.y); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { setOff(off.x + step, off.y); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { setOff(off.x, off.y - step); e.preventDefault(); }
      else if (e.key === 'ArrowDown') { setOff(off.x, off.y + step); e.preventDefault(); }
    };
    document.addEventListener('keydown', keyHandler);

    // ---------- 面板 ----------
    const pad = el('div', { class: 'pos-pad' },
      el('span', {}),
      el('button', { class: 'btn btn-sm', onclick() { setOff(off.x, off.y - 1); } }, '↑'),
      el('span', {}),
      el('button', { class: 'btn btn-sm', onclick() { setOff(off.x - 1, off.y); } }, '←'),
      el('button', { class: 'btn btn-sm', onclick() { setOff(off.x, off.y + 1); } }, '↓'),
      el('button', { class: 'btn btn-sm', onclick() { setOff(off.x + 1, off.y); } }, '→'),
      el('span', {}));

    const tools = el('div', { style: 'margin-top:8px;display:flex;gap:10px;align-items:center;flex-wrap:wrap' },
      offLabel, pad,
      el('button', { class: 'btn btn-sm', onclick() { setOff(0, 0); } }, '↺ 归零'));

    if (mode === 'equip') {
      tools.appendChild(el('button', {
        class: 'btn btn-sm', onclick() {
          const d = S.defaultOffset(cfg.slot, asset.w, asset.h);
          setOff(d.x, d.y);
        }
      }, '🎯 自动对齐部位'));
    }
    if (mode !== 'item') {
      tools.appendChild(el('button', {
        class: 'btn btn-sm', onclick() { playing = !playing; this.textContent = playing ? '⏸ 暂停动画' : '▶ 播放动画'; }
      }, '⏸ 暂停动画'));
    } else {
      tools.appendChild(UI.checkboxInput({ get expand() { return expand; }, set expand(v) { expand = v; render(); } }, 'expand', '超出画布不裁切（自动加大画布）'));
    }

    const modeHint = {
      item: cfg.anchor === 'swing'
        ? '游戏里挥舞类武器围绕贴图<b>左下角</b>旋转，所以要把「剑柄末端」拖到黄色十字上。左边半透明的是玩家，手就在十字位置。'
        : '物品/饰品以贴图中心为绘制点，把内容拖到黄色十字附近即可。',
      sheet: '绿色虚线=命中箱（游戏里真正判定碰撞的方框），蓝框=你的贴图帧。游戏规则：<b>帧底对齐命中箱底再往下 4px、水平居中</b>，帧比命中箱高的部分全部露在上方。看着怪物浮空或陷进地里，就把贴图往上/下拖。',
      equip: '这是把你的美术直接穿在玩家身上的效果（40×56 的玩家帧）。拖到合适位置后应用，工具会自动生成 tModLoader 要求的整张装备贴图。'
    }[mode];

    const body = el('div', {},
      el('div', { class: 'section-desc', html: modeHint + (cfg.hint ? '<br>' + cfg.hint : '') }),
      el('div', { style: 'display:flex;gap:18px;align-items:flex-start;flex-wrap:wrap' },
        el('div', {},
          el('div', { style: 'display:inline-block;border:1px solid var(--border);border-radius:6px;padding:6px;background:#10101a' }, cv),
          tools),
        el('div', {},
          el('label', { class: 'f-label' }, '实际输出（1:1）'),
          mini, infoBox)));

    const dlg = UI.modal(cfg.title || '🎯 位置调整', body, [
      { label: '取消' },
      {
        label: '✔ 应用', class: 'btn-primary', onClick() {
          cfg.onApply({ x: off.x, y: off.y }, { expand });
        }
      }
    ]);

    // 清理：弹窗关闭即停动画与键盘监听
    const stop = () => {
      document.removeEventListener('keydown', keyHandler);
      if (raf) cancelAnimationFrame(raf);
      raf = null;
    };
    const mo = new MutationObserver(() => {
      if (!document.getElementById('modal-root').contains(dlg.box)) { stop(); mo.disconnect(); }
    });
    mo.observe(document.getElementById('modal-root'), { childList: true, subtree: false });

    Assets.loadImage(asset.src).then(i => {
      img = i;
      if (!cfg.offset && mode === 'equip') {
        const d = S.defaultOffset(cfg.slot, asset.w, asset.h);
        off = d;
      }
      render();
      if (mode !== 'item') {
        const loop = () => { tick++; render(); raf = requestAnimationFrame(loop); };
        raf = requestAnimationFrame(loop);
      }
    }).catch(() => UI.toast('图片加载失败', 'err'));
  }

  window.PosEdit = { open };
})();
