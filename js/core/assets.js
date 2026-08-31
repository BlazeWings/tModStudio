// assets.js — 图片/音频导入、合规检查与预览组件
(function () {
  const R = () => TW_STATE.markDirty();

  // ---------- 文件读取 ----------
  function readAsDataURL(file) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = rej;
      fr.readAsDataURL(file);
    });
  }

  function loadImage(src) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = rej;
      img.src = src;
    });
  }

  // 读取图片文件 → {src,w,h}
  async function readImage(file) {
    if (!file.type.startsWith('image/')) throw new Error('不是图片文件');
    const src = await readAsDataURL(file);
    const img = await loadImage(src);
    return { src, w: img.naturalWidth, h: img.naturalHeight };
  }

  // 缩放画布到目标尺寸，返回 {src,w,h}
  async function resizeImage(src, tw, th) {
    const img = await loadImage(src);
    const c = document.createElement('canvas');
    c.width = tw; c.height = th;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, tw, th);
    return { src: c.toDataURL('image/png'), w: tw, h: th };
  }

  // 精灵表整除校验：height % frames == 0
  function sheetCheck(w, h, frames) {
    frames = Math.max(1, frames | 0);
    const frameH = Math.floor(h / frames);
    return {
      ok: h % frames === 0,
      frameH, frameW: w,
      msg: h % frames === 0 ? null : `高度 ${h} 不能被帧数 ${frames} 整除`
    };
  }

  // 一键自动修正：裁切到能被帧数整除的最大高度
  async function autoTrimSheet(asset, frames) {
    frames = Math.max(1, frames | 0);
    const keep = asset.h - (asset.h % frames);
    if (keep <= 0) throw new Error('图片太小');
    const img = await loadImage(asset.src);
    const c = document.createElement('canvas');
    c.width = asset.w; c.height = keep;
    c.getContext('2d').drawImage(img, 0, 0);
    return { src: c.toDataURL('image/png'), w: asset.w, h: keep };
  }

  // 生成占位图（粉色块+首字母），导出兜底用
  async function makePlaceholder(className, w = 24, h = 24) {
    let hash = 0;
    for (const ch of className) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    const hues = [340, 280, 200, 150, 40];
    const hue = hues[hash % hues.length] + (hash % 20) - 10;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, `hsl(${hue},65%,58%)`);
    g.addColorStop(1, `hsl(${hue + 30},70%,45%)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(0,0,0,.35)';
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
    if (w >= 16 && h >= 12) {
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      const fs = Math.min(Math.floor(h * 0.55), 18);
      ctx.font = `bold ${fs}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(className[0].toUpperCase(), w / 2, h / 2 + 1);
    }
    return { src: c.toDataURL('image/png'), w, h };
  }

  // 生成 Boss 头像（血条/地图图标用，96×96 画布）：
  // 有精灵 → 取第一帧等比缩放居中；无精灵 → 彩色块+首字母占位
  async function makeBossHead(asset, frames, className) {
    const SIZE = 96;
    const c = document.createElement('canvas');
    c.width = SIZE; c.height = SIZE;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    if (asset && asset.src) {
      try {
        const img = await loadImage(asset.src);
        const fh = Math.max(1, Math.floor(asset.h / Math.max(1, frames || 1)));
        const fw = asset.w;
        // 第一帧等比缩放到画布内（留 4px 边距，放大不超过 3 倍以保持像素观感）
        const scale = Math.min((SIZE - 8) / fw, (SIZE - 8) / fh, 3);
        const dw = Math.max(1, Math.round(fw * scale));
        const dh = Math.max(1, Math.round(fh * scale));
        ctx.drawImage(img, 0, 0, fw, fh, Math.round((SIZE - dw) / 2), Math.round((SIZE - dh) / 2), dw, dh);
        return { src: c.toDataURL('image/png'), w: SIZE, h: SIZE };
      } catch (e) { /* fall through to placeholder */ }
    }
    return makePlaceholder((className || 'Boss') + 'Head', SIZE, SIZE);
  }

  // ---------- 偏移渲染：把"位置调整"的偏移量应用成最终贴图 ----------
  // 偏移是非破坏性的：原图始终保留在项目里，只有导出/预览时才落到像素上，
  // 所以可以反复调整而不损失画质（v2.1 及以前是直接把像素烤进原图，调一次少一块）。
  //   expand=false（默认）：输出尺寸不变，移出画布的部分被裁掉（锚点位置不变，所见即所得）
  //   expand=true：画布自动加大到能装下整幅美术，绝不裁切（锚点随画布左上角一起移动）
  async function renderOffset(asset, off, opts = {}) {
    const dx = Math.round((off && off.x) || 0), dy = Math.round((off && off.y) || 0);
    if (!asset || !asset.src) return asset;
    if (!dx && !dy) return asset;
    const img = await loadImage(asset.src);
    let outW = asset.w, outH = asset.h, ax = dx, ay = dy;
    if (opts.expand) {
      const padL = Math.max(0, -dx), padT = Math.max(0, -dy);
      outW = asset.w + padL + Math.max(0, dx);
      outH = asset.h + padT + Math.max(0, dy);
      ax = dx + padL; ay = dy + padT;
    }
    const c = document.createElement('canvas');
    c.width = Math.max(1, outW); c.height = Math.max(1, outH);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, ax, ay);
    return { src: c.toDataURL('image/png'), w: c.width, h: c.height };
  }

  // 竖条精灵表：对每一帧施加同样的帧内偏移（帧数与单帧尺寸保持不变）
  async function renderSheetOffset(asset, frames, off) {
    const dx = Math.round((off && off.x) || 0), dy = Math.round((off && off.y) || 0);
    if (!asset || !asset.src || (!dx && !dy)) return asset;
    frames = Math.max(1, frames | 0);
    const fh = Math.floor(asset.h / frames);
    if (fh < 1) return asset;
    const img = await loadImage(asset.src);
    const c = document.createElement('canvas');
    c.width = asset.w; c.height = asset.h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    for (let i = 0; i < frames; i++) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, i * fh, asset.w, fh);      // 裁到本帧格内，避免串帧
      ctx.clip();
      ctx.drawImage(img, 0, i * fh, asset.w, fh, dx, i * fh + dy, asset.w, fh);
      ctx.restore();
    }
    return { src: c.toDataURL('image/png'), w: asset.w, h: asset.h };
  }

  // ---------- 装备外观贴图：生成 tModLoader 规定格式的整表 ----------
  // head/legs → 40×1120（竖排 20 帧）；body → 360×224（9×4 格）
  // 单件美术会按帧盖进前 20 个标准帧，并复刻官方走路时 2px 的身体起伏。
  async function makeEquipSheet(art, slot, off) {
    const S = window.SPRITE_SPEC;
    const spec = S.sheetSpec(slot);
    const c = document.createElement('canvas');
    c.width = spec.w; c.height = spec.h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    if (!art || !art.src) return { src: c.toDataURL('image/png'), w: spec.w, h: spec.h };

    const img = await loadImage(art.src);
    // 已经是合规整表 → 原样输出（只按需整体平移）
    if (S.isSheet(art, slot)) {
      const dx = Math.round((off && off.x) || 0), dy = Math.round((off && off.y) || 0);
      ctx.drawImage(img, dx, dy);
      return { src: c.toDataURL('image/png'), w: spec.w, h: spec.h };
    }
    const o = off && (off.x !== undefined) ? off : S.defaultOffset(slot, art.w, art.h);
    for (let i = 0; i < spec.stdFrames; i++) {
      const fo = S.frameOrigin(slot, i);
      ctx.save();
      ctx.beginPath();
      ctx.rect(fo.x, fo.y, S.FRAME_W, S.FRAME_H);
      ctx.clip();
      ctx.drawImage(img, fo.x + Math.round(o.x), fo.y + Math.round(o.y) + S.BOB[i]);
      ctx.restore();
    }
    return { src: c.toDataURL('image/png'), w: spec.w, h: spec.h };
  }

  // dataURL → Uint8Array（导出 ZIP 用）
  function dataURLToU8(url) {
    const b64 = url.split(',')[1];
    const bin = atob(b64);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }

  function extOf(name) { const m = /\.([a-z0-9]+)$/i.exec(name); return m ? m[1].toLowerCase() : 'png'; }

  // ---------- 预览组件 ----------
  // 静态像素预览：checker 背景 + 2~4x 放大
  function staticPreview(asset, opts = {}) {
    const boxW = opts.boxW || 120, boxH = opts.boxH || 120;
    const box = el('div', { class: 'asset-preview', style: `width:${boxW}px;height:${boxH}px` });
    if (!asset) { box.appendChild(el('span', { style: 'color:#55537a;font-size:11px' }, '无图片')); return box; }
    const scale = Math.max(1, Math.floor(Math.min(boxW / asset.w, boxH / asset.h)));
    const img = el('img', { src: asset.src });
    img.style.width = (asset.w * scale) + 'px';
    box.appendChild(img);
    box.title = `${asset.w}×${asset.h} 原始尺寸`;
    return box;
  }

  // 游戏内比例预览：按游戏像素相对玩家大小绘制
  function scaleContextPreview(asset, refText, anchor) {
    const box = el('div', { class: 'asset-preview', style: 'width:170px;height:110px' });
    if (!asset) return box;
    const scale = asset.h > 90 ? 1 : (asset.h > 45 ? 2 : 3);
    const wrapC = document.createElement('canvas');
    const cw = 168, ch = 106;
    wrapC.width = cw; wrapC.height = ch;
    const ctx = wrapC.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    // 地面参考线 + 小人剪影（玩家约 42px 高）
    ctx.fillStyle = '#3a5a38';
    ctx.fillRect(0, ch - 10, cw, 10);
    ctx.fillStyle = '#7ecce8';
    const ph = Math.round(42 * scale * 0.6); // 示意玩家
    const pxw = Math.round(20 * scale * 0.6);
    const px = 22;
    ctx.fillRect(px, ch - 10 - ph, pxw, ph);
    const handX = px + pxw + 3, handY = ch - 10 - Math.round(ph * 0.55); // 手部高度
    loadImage(asset.src).then(img => {
      const dw = asset.w * scale * 0.75, dh = asset.h * scale * 0.75;
      if (anchor === 'swing') {
        // 武器：贴图左下角=握把，对齐手部并向右上延伸（符合游戏内持握）
        ctx.drawImage(img, handX, handY - dh, dw, dh);
      } else {
        ctx.drawImage(img, handX, Math.max(4, handY - dh / 2), dw, dh);
      }
    }).catch(() => {});
    box.appendChild(wrapC);
    box.appendChild(el('div', {
      class: 'hint', style: 'position:absolute', title: ''
    }));
    const meta = el('span', { class: 'asset-meta', style: 'padding-left:6px' }, refText || '');
    const outer = el('div', { style: 'display:flex;align-items:flex-end;gap:4px;flex-wrap:wrap' }, box, meta);
    return outer;
  }

  // ---------- 游戏内对齐预览：地面 + 命中箱 + 贴图帧（敌怪/Boss）----------
  // 规则来自 Terraria Main.DrawNPCDirect：帧水平居中于命中箱，帧底 = 命中箱底 + 4px
  function alignPreview(asset, frames, hit, off) {
    const S = window.SPRITE_SPEC;
    const c = document.createElement('canvas');
    c.className = 'anim-frame-preview';
    if (!asset || !asset.src || !S) { c.width = 60; c.height = 60; return c; }
    frames = Math.max(1, frames | 0);
    const fw = asset.w, fh = Math.max(1, Math.floor(asset.h / frames));
    const hw = Math.max(1, hit.width | 0), hh = Math.max(1, hit.height | 0);
    const geo = S.npcGeometry(fw, fh, hw, hh);
    const minX = Math.min(0, geo.dx), maxX = Math.max(hw, geo.dx + fw);
    const minY = Math.min(0, geo.dy), maxY = Math.max(hh + S.NPC_FOOT_SINK, geo.dy + fh);
    const vw = maxX - minX + 8, vh = maxY - minY + 8;
    const sc = Math.max(1, Math.min(4, Math.floor(Math.min(190 / vw, 150 / vh)) || 1));
    c.width = vw * sc; c.height = vh * sc;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const ox = (-minX + 4) * sc, oy = (-minY + 4) * sc;
    const dx = (off && off.x) || 0, dy = (off && off.y) || 0;
    let raf = null, stopped = false, idx = 0, lastT = 0;
    loadImage(asset.src).then(img => {
      function draw() {
        ctx.fillStyle = '#14141f';
        ctx.fillRect(0, 0, c.width, c.height);
        const groundY = oy + hh * sc;
        ctx.fillStyle = '#2c4a2a';
        ctx.fillRect(0, groundY, c.width, c.height - groundY);
        // 贴图帧
        ctx.save();
        ctx.beginPath();
        ctx.rect(ox + geo.dx * sc, oy + geo.dy * sc, fw * sc, fh * sc);
        ctx.clip();
        ctx.drawImage(img, 0, idx * fh, fw, fh,
          ox + (geo.dx + dx) * sc, oy + (geo.dy + dy) * sc, fw * sc, fh * sc);
        ctx.restore();
        // 命中箱
        ctx.strokeStyle = 'rgba(126,240,120,.9)';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1;
        ctx.strokeRect(ox + .5, oy + .5, hw * sc - 1, hh * sc - 1);
        ctx.setLineDash([]);
      }
      function loop(t) {
        if (stopped) return;
        if (!lastT || t - lastT > 160) { lastT = t; idx = (idx + 1) % frames; draw(); }
        raf = requestAnimationFrame(loop);
      }
      draw();
      raf = requestAnimationFrame(loop);
    }).catch(() => {});
    AnimPlayer.add(() => { stopped = true; if (raf) cancelAnimationFrame(raf); });
    c.title = geo.overTop > 0
      ? `贴图比命中箱高 ${geo.overTop}px，这部分露在命中箱上方`
      : (geo.tooShort ? '贴图比命中箱矮，脚下会悬空' : '贴图与命中箱高度贴合');
    return c;
  }

  // ---------- 装备外观预览：直接穿在玩家身上（含走路起伏）----------
  function equipPreview(art, slot, off) {
    const S = window.SPRITE_SPEC;
    const c = document.createElement('canvas');
    c.className = 'anim-frame-preview';
    if (!art || !art.src || !S) { c.width = 60; c.height = 60; return c; }
    const sc = 3;
    c.width = S.FRAME_W * sc; c.height = S.FRAME_H * sc;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const dx = (off && off.x) || 0, dy = (off && off.y) || 0;
    const isSheet = S.isSheet(art, slot);
    let raf = null, stopped = false, fi = 0, lastT = 0;
    loadImage(art.src).then(img => {
      function draw() {
        const bob = S.BOB[fi] || 0;
        ctx.fillStyle = '#14141f';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.save();
        ctx.translate(0, bob * sc);
        S.drawPlayerRef(ctx, 0, 0, sc, {});
        ctx.restore();
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, c.width, c.height);
        ctx.clip();
        if (isSheet) {
          const fo = S.frameOrigin(slot, fi);
          ctx.drawImage(img, fo.x, fo.y, S.FRAME_W, S.FRAME_H, 0, 0, c.width, c.height);
        } else {
          ctx.drawImage(img, dx * sc, (dy + bob) * sc, art.w * sc, art.h * sc);
        }
        ctx.restore();
      }
      function loop(t) {
        if (stopped) return;
        if (!lastT || t - lastT > 150) { lastT = t; fi = 6 + ((fi - 5) % 14); if (fi < 6 || fi > 19) fi = 6; draw(); }
        raf = requestAnimationFrame(loop);
      }
      draw();
      raf = requestAnimationFrame(loop);
    }).catch(() => {});
    AnimPlayer.add(() => { stopped = true; if (raf) cancelAnimationFrame(raf); });
    c.title = '走路动画预览（含官方 2px 身体起伏）';
    return c;
  }

  // 精灵表逐帧动画播放器；返回节点并自动注册停止
  function animPreview(asset, frames, fps = 6, scale = 2, off = null) {
    const c = document.createElement('canvas');
    if (!asset || !frames || frames < 1) {
      c.width = 48; c.height = 48;
      return c;
    }
    const chk = sheetCheck(asset.w, asset.h, frames);
    const fh = chk.frameH;
    c.width = asset.w * scale; c.height = fh * scale;
    c.className = 'anim-frame-preview';
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    let raf = null, stopped = false, idx = 0, lastT = 0;
    loadImage(asset.src).then(img => {
      function loop(t) {
        if (stopped) return;
        if (!lastT || t - lastT > 1000 / fps) {
          lastT = t;
          idx = (idx + 1) % frames;
          ctx.clearRect(0, 0, c.width, c.height);
          const dx = ((off && off.x) || 0) * scale, dy = ((off && off.y) || 0) * scale;
          ctx.drawImage(img, 0, idx * fh, asset.w, fh, dx, dy, c.width, c.height);
        }
        raf = requestAnimationFrame(loop);
      }
      raf = requestAnimationFrame(loop);
    }).catch(() => {});
    AnimPlayer.add(() => { stopped = true; if (raf) cancelAnimationFrame(raf); });
    return c;
  }

  // ---------- 图片上传组件 ----------
  // obj[key] 存 {src,w,h}。opts: {framesObj?, framesKey?, recommended, fixedSize:[w,h]|null,
  //   onImage(), hint, autoResizeTo? }
  function imageUpload(obj, key, opts = {}) {
    const container = el('div');
    let fileInput;

    function renderArea() {
      container.innerHTML = '';
      const cur = obj[key];
      const dz = el('div', { class: 'dropzone', onclick: () => fileInput.click() },
        '🖱️ 点击或拖入图片（PNG 推荐，透明背景）');
      ['dragover', 'dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => {
        e.preventDefault();
        if (ev === 'dragover') { dz.classList.add('dragover'); return; }
        dz.classList.remove('dragover');
        if (ev === 'drop' && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
      }));
      fileInput = el('input', { type: 'file', accept: 'image/png,image/*', hidden: true, onchange() { if (this.files[0]) handleFile(this.files[0]); this.value = ''; } });

      const metaBox = el('div', { class: 'asset-meta' });
      const libBtn = el('button', {
        class: 'btn btn-sm', style: 'margin-top:6px',
        onclick() {
          TW_LIB_PICKER.openPicker({
            defaultCategory: opts.libCategory || 'all',
            onPick(a) {
              obj[key] = { src: a.src, w: a.w, h: a.h };
              afterChange();
              UI.toast(`已从素材库选用「${a.name}」`, 'ok');
            }
          });
        }
      }, '📦 从素材库选择');
      const area = el('div', { class: 'asset-box' },
        el('div', {}, dz, el('div', {}, fileInput, libBtn)),
        metaBox);

      if (cur) {
        const previewCol = el('div', {});
        // 尺寸提示
        let dimsMsg = `<b>${cur.w}×${cur.h}</b> 像素`;
        if (opts.recommended) {
          const okW = cur.w <= opts.recommended[0], okH = cur.h <= opts.recommended[1];
          dimsMsg += okH
            ? ` <span class="badge-ok">✔ 合规</span>`
            : ` <span class="badge-warn">⚠ 超过推荐 ${opts.recommended[0]}×${opts.recommended[1]}</span>`;
        }
        if (opts.framesObj && opts.framesKey) {
          const chk = sheetCheck(cur.w, cur.h, opts.framesObj[opts.framesKey]);
          dimsMsg += chk.ok
            ? ' <span class="badge-ok">✔ 可整除帧数（单帧 ' + chk.frameW + '×' + chk.frameH + '）</span>'
            : ` <span class="badge-err">✘ ${chk.msg}</span> `;
          if (!chk.ok) {
            dimsMsg += `<button class="btn btn-sm" id="singleframe-btn">🖼️ 按单帧使用（帧数=1）</button>`
              + ` <button class="btn btn-sm" id="trim-btn">✂️ 裁成竖条精灵表</button>`;
          }
        }
        metaBox.innerHTML = dimsMsg + '<br>' + (opts.hint || '');
        metaBox.querySelectorAll('.btn').forEach(btn => btn.addEventListener('click', async () => {
          if (btn.id === 'singleframe-btn') {
            opts.framesObj[opts.framesKey] = 1;
            afterChange();
            UI.toast('已按单帧贴图使用（帧数=1）✔', 'ok');
            return;
          }
          try {
            obj[key] = await autoTrimSheet(obj[key], opts.framesObj[opts.framesKey]);
            afterChange(); UI.toast('已自动裁切 ✔', 'ok');
          } catch (err) { UI.toast(err.message || String(err), 'err'); }
        }));

        // 预览区：原图 / 逐帧动画 / 游戏内对齐（全部按当前偏移量渲染）
        const off = opts.offsetObj ? (opts.offsetObj[opts.offsetKey] || { x: 0, y: 0 }) : { x: 0, y: 0 };
        const hasOff = !!(off.x || off.y);
        const prevs = el('div', { style: 'display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap;margin-top:10px' });
        prevs.appendChild(el('div', {},
          el('div', { class: 'hint' }, hasOff ? '原图：' : '预览：'),
          staticPreview(obj[key])));
        if (opts.framesObj && opts.framesKey) {
          const stripWrap = el('div', {});
          stripWrap.appendChild(el('div', { class: 'hint' }, '逐帧动画（已含位置偏移）：'));
          stripWrap.appendChild(animPreview(obj[key], opts.framesObj[opts.framesKey], 6, 2, off));
          prevs.appendChild(stripWrap);
          if (opts.hitObj) {
            prevs.appendChild(el('div', {},
              el('div', { class: 'hint' }, '游戏内对齐（地面/命中箱）：'),
              alignPreview(obj[key], opts.framesObj[opts.framesKey], opts.hitObj, off)));
          }
        } else if (opts.posMode === 'equip') {
          prevs.appendChild(el('div', {},
            el('div', { class: 'hint' }, '穿在玩家身上：'),
            equipPreview(obj[key], opts.slot, off)));
        } else if (opts.showInGame !== false) {
          prevs.appendChild(scaleContextPreview(obj[key], opts.inGameNote || '', opts.anchor));
        }
        metaBox.parentElement.style.flex = '1';
        previewCol.appendChild(prevs);
        area.appendChild(previewCol);

        const btnRow = el('div', { style: 'margin-top:8px;display:flex;gap:6px;flex-wrap:wrap' });
        if (opts.offsetObj) {
          btnRow.appendChild(el('button', {
            class: 'btn btn-sm btn-primary', onclick() { openPos(); }
          }, hasOff ? `🎯 位置调整（当前 ${off.x},${off.y}）` : '🎯 位置调整 / 对齐预览'));
          if (hasOff) btnRow.appendChild(el('button', {
            class: 'btn btn-sm', onclick() {
              opts.offsetObj[opts.offsetKey] = { x: 0, y: 0 };
              afterChange();
              UI.toast('位置偏移已归零', 'ok');
            }
          }, '↺ 归零'));
        }
        btnRow.appendChild(el('button', {
          class: 'btn btn-sm btn-danger', onclick() { obj[key] = null; afterChange(); }
        }, '移除图片'));
        metaBox.appendChild(btnRow);
      } else {
        metaBox.innerHTML = (opts.hint || '') + `<br><b>未设置：</b>导出时会自动生成占位图`;
      }
      container.appendChild(area);
    }

    // 打开位置工作台（三种模式共用；偏移非破坏地写回 offsetObj[offsetKey]）
    function openPos() {
      const mode = opts.posMode || (opts.framesObj ? 'sheet' : 'item');
      const cur = opts.offsetObj[opts.offsetKey] || { x: 0, y: 0 };
      PosEdit.open({
        title: opts.posTitle || '🎯 位置调整',
        asset: obj[key],
        offset: cur,
        mode,
        anchor: opts.anchor,
        slot: opts.slot,
        expand: !!(opts.expandObj && opts.expandObj[opts.expandKey]),
        frames: opts.framesObj ? Math.max(1, opts.framesObj[opts.framesKey] | 0) : 1,
        hitW: opts.hitObj ? (opts.hitObj.width | 0) : 0,
        hitH: opts.hitObj ? (opts.hitObj.height | 0) : 0,
        hint: opts.posHint,
        onApply(newOff, extra) {
          opts.offsetObj[opts.offsetKey] = newOff;
          if (opts.expandObj && extra) opts.expandObj[opts.expandKey] = !!extra.expand;
          afterChange();
          UI.toast(`位置已应用（偏移 ${newOff.x}, ${newOff.y}）✔`, 'ok');
        }
      });
    }

    async function handleFile(f) {
      try {
        let asset = await readImage(f);
        if (opts.fixedSize) asset = await resizeImage(asset.src, opts.fixedSize[0], opts.fixedSize[1]);
        obj[key] = asset;
        // 装备贴图：首次导入自动落到对应部位，省得用户手动对齐
        if (opts.posMode === 'equip' && opts.offsetObj && window.SPRITE_SPEC) {
          const S = window.SPRITE_SPEC;
          opts.offsetObj[opts.offsetKey] = S.isSheet(asset, opts.slot)
            ? { x: 0, y: 0 }
            : S.defaultOffset(opts.slot, asset.w, asset.h);
        }
        afterChange();
        UI.toast('图片已导入 ✔', 'ok');
      } catch (err) {
        UI.toast('图片导入失败：' + err.message, 'err');
      }
    }

    function afterChange() { renderArea(); (opts.onImage || R)(); }
    renderArea();
    return container;
  }

  // 旧的「位置编辑器」（把偏移直接烤进原图）已由 js/core/posedit.js 的
  // 非破坏式贴图工作台取代：偏移只记在项目里，导出时才渲染，可反复调整不掉画质。


  // ---------- 音频 ----------
  async function readAudio(file) {
    const okExt = ['wav', 'ogg', 'mp3'];
    const ext = extOf(file.name);
    if (!okExt.includes(ext)) throw new Error(`格式 .${ext} 不支持，仅支持 wav/ogg/mp3`);
    const src = await readAsDataURL(file);
    return { src, name: file.name.replace(/\.[^.]+$/, ''), ext, size: file.size };
  }

  function audioUpload(obj, key, hintTxt) {
    const container = el('div');
    let fileInput;
    function render() {
      container.innerHTML = '';
      const cur = obj[key];
      const dz = el('div', { class: 'dropzone', onclick: () => fileInput.click() },
        '🔊 点击选择音频文件（wav / ogg / mp3）');
      fileInput = el('input', { type: 'file', accept: '.wav,.ogg,.mp3,audio/*', hidden: true, onchange() { if (this.files[0]) handle(this.files[0]); this.value = ''; } });
      const colL = el('div', {}, dz, fileInput);
      container.appendChild(el('div', { class: 'asset-box' }, colL, (() => {
        const meta = el('div', { class: 'asset-meta' });
        if (cur) {
          const au = el('audio', { controls: true, src: cur.src, style: 'max-width:240px;display:block;margin-bottom:6px' });
          meta.appendChild(au);
          meta.appendChild(el('div', {}, `format: .${cur.ext} · ${(cur.size / 1024).toFixed(1)} KB · ${decodeURIComponent((cur.name))}`));
          meta.appendChild(el('button', { class: 'btn btn-sm btn-danger', onclick() { obj[key] = null; render(); R(); } }, '移除音频'));
        } else meta.append(hintTxt || '', el('br'), '游戏支持 wav(PCM)/ogg/mp3，音乐建议 ogg。', el('br'), el('i', {}, '未设置时使用下方原版音效。'));
        return meta;
      })()));
    }
    async function handle(f) {
      try { obj[key] = await readAudio(f); render(); R(); UI.toast('音频已导入 ✔', 'ok'); }
      catch (e) { UI.toast(e.message, 'err'); }
    }
    render();
    return container;
  }

  window.Assets = {
    readImage, resizeImage, sheetCheck, autoTrimSheet, makePlaceholder,
    dataURLToU8, extOf, staticPreview, animPreview, imageUpload, audioUpload, makeBossHead,
    readAudio, loadImage, renderOffset, renderSheetOffset, makeEquipSheet,
    alignPreview, equipPreview
  };
})();
