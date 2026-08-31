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

  // 精灵表逐帧动画播放器；返回节点并自动注册停止
  function animPreview(asset, frames, fps = 6, scale = 2) {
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
          ctx.drawImage(img, 0, idx * fh, asset.w, fh, 0, 0, c.width, c.height);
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

        // 静态预览 + 动画预览
        const prevs = el('div', { style: 'display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap;margin-top:10px' });
        prevs.appendChild(staticPreview(obj[key]));
        if (opts.framesObj && opts.framesKey) {
          const stripWrap = el('div', {});
          stripWrap.appendChild(el('div', { class: 'hint', style: '' }, '逐帧动画预览：'));
          stripWrap.appendChild(animPreview(obj[key], opts.framesObj[opts.framesKey], 6, 2));
          prevs.appendChild(stripWrap);
        } else if (opts.showInGame !== false) {
          prevs.appendChild(scaleContextPreview(obj[key], opts.inGameNote || '', opts.anchor));
        }
        metaBox.parentElement.style.flex = '1';
        previewCol.appendChild(prevs);
        area.appendChild(previewCol);

        const clearBtn = el('button', { class: 'btn btn-sm btn-danger', style: 'margin:8px 4px 0 0', onclick() {
          obj[key] = null; afterChange();
        } }, '移除图片');
        metaBox.appendChild(clearBtn);
        if (opts.movable && !opts.framesObj) {
          metaBox.appendChild(el('button', { class: 'btn btn-sm', style: 'margin-top:8px', onclick() { openPositionEditor(obj, key, afterChange, opts); } }, '🎯 位置调整'));
        }
        metaBox.appendChild(clearBtn);
      } else {
        metaBox.innerHTML = (opts.hint || '') + `<br><b>未设置：</b>导出时会自动生成占位图`;
      }
      container.appendChild(area);
    }

    async function handleFile(f) {
      try {
        let asset = await readImage(f);
        if (opts.fixedSize) asset = await resizeImage(asset.src, opts.fixedSize[0], opts.fixedSize[1]);
        obj[key] = asset;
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

  // ---------- 位置编辑器：在贴图画布内拖拽移动精灵 ----------
  // 锚点语义（来自泰拉瑞亚原版绘制逻辑 PlayerDrawLayers.DrawPlayer_27_HeldItem）：
  //   swing 类武器：贴图「左下角(0, height)」= 握把/旋转轴，对齐玩家手部（itemLocation ≈ 玩家中心）
  //   物品/饰品：贴图「中心」对齐绘制点
  // opts.anchor: 'swing'(武器) | 'center'(默认)
  function openPositionEditor(obj, key, afterChange, opts = {}) {
    const cur = obj[key];
    if (!cur) return;
    const anchorMode = opts.anchor === 'swing' ? 'swing' : 'center';
    let dx = 0, dy = 0; // 相对原始位置的偏移（像素）
    let img = null;

    // 视野：swing 锚点在贴图左下角 → 给玩家剪影留出左侧/下方空间
    const PAD = 14;
    const EXTRA = 34;
    let viewW, viewH, texOx, texOy;
    if (anchorMode === 'swing') {
      viewW = cur.w + PAD * 2 + EXTRA;
      viewH = cur.h + PAD * 2 + EXTRA;
      texOx = PAD + EXTRA;
      texOy = PAD;
    } else {
      viewW = Math.max(cur.w, 56) + PAD * 2;
      viewH = Math.max(cur.h, 56) + PAD * 2;
      texOx = Math.floor((viewW - cur.w) / 2);
      texOy = Math.floor((viewH - cur.h) / 2);
    }
    // 锚点（视野坐标）：swing=贴图左下角；center=贴图中心
    const anchorX = anchorMode === 'swing' ? texOx : texOx + cur.w / 2;
    const anchorY = anchorMode === 'swing' ? texOy + cur.h : texOy + cur.h / 2;

    const cv = el('canvas', { class: 'pos-canvas' });
    const ctx = cv.getContext('2d');
    const offLabel = el('span', { class: 'tag', style: 'color:var(--text);font-family:Consolas,monospace' }, '偏移 0, 0');
    let scale = 4;

    function loadImageSrc() {
      return loadImage(cur.src).then(i => {
        img = i;
        scale = Math.max(2, Math.min(10, Math.floor(340 / Math.max(viewW, viewH)) || 2));
        render();
      });
    }

    // 玩家剪影（泰拉瑞亚玩家约 20×42 像素；玩家中心≈持握点）
    function drawPlayer(cx, cy) {
      const P = (x, y, w, h) => ctx.fillRect(cx + x * scale, cy + y * scale, w * scale, h * scale);
      ctx.fillStyle = 'rgba(86,200,255,.34)';
      ctx.strokeStyle = 'rgba(86,200,255,.85)';
      ctx.lineWidth = 1;
      P(-4, -21, 8, 8);   // 头
      P(-5, -13, 10, 14); // 躯干
      P(-5, 1, 4, 8);     // 左腿
      P(1, 1, 4, 8);      // 右腿
      P(2, -11, 3, 8);    // 手臂（持械侧）
      ctx.strokeRect(cx - 5 * scale + 0.5, cy - 21 * scale + 0.5, 10 * scale, 30 * scale);
    }

    function render() {
      if (!img) return;
      const W = viewW * scale, H = viewH * scale;
      cv.width = W; cv.height = H;
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#14141f';
      ctx.fillRect(0, 0, W, H);
      const tx = texOx * scale, ty = texOy * scale, tw = cur.w * scale, th = cur.h * scale;

      // 玩家剪影：中心站在锚点上（手≈锚点）
      drawPlayer(anchorX * scale, anchorY * scale);

      // 贴图画布区域：棋盘格 + 贴图（裁剪到区域内=游戏内行为）
      ctx.save();
      ctx.beginPath();
      ctx.rect(tx, ty, tw, th);
      ctx.clip();
      const cell = 8 * scale;
      for (let yy = 0; yy < th; yy += cell) {
        for (let xx = 0; xx < tw; xx += cell) {
          ctx.fillStyle = ((xx / cell + yy / cell) % 2 === 0) ? '#26263e' : '#1e1e32';
          ctx.fillRect(tx + xx, ty + yy, cell, cell);
        }
      }
      ctx.drawImage(img, tx + dx * scale, ty + dy * scale, tw, th);
      ctx.strokeStyle = 'rgba(108,108,160,.30)';
      ctx.lineWidth = 1;
      for (let gx = 8; gx < cur.w; gx += 8) { ctx.beginPath(); ctx.moveTo(tx + gx * scale, ty); ctx.lineTo(tx + gx * scale, ty + th); ctx.stroke(); }
      for (let gy = 8; gy < cur.h; gy += 8) { ctx.beginPath(); ctx.moveTo(tx, ty + gy * scale); ctx.lineTo(tx + tw, ty + gy * scale); ctx.stroke(); }
      ctx.restore();

      // 贴图画布边框（蓝框=贴图边界，出框部分会被裁）
      ctx.strokeStyle = '#56c8ff';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(tx + 0.5, ty + 0.5, tw - 1, th - 1);

      // 锚点标记（黄十字）：swing=贴图左下角握把；center=中心
      const ax = anchorX * scale, ay = anchorY * scale;
      ctx.strokeStyle = 'rgba(255,215,94,.95)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ax - 7, ay); ctx.lineTo(ax + 7, ay);
      ctx.moveTo(ax, ay - 7); ctx.lineTo(ax, ay + 7);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,215,94,.95)';
      ctx.font = '10px sans-serif';
      ctx.fillText(anchorMode === 'swing' ? '握把(左下角)' : '绘制锚点', ax + 8, ay + (anchorMode === 'swing' ? -4 : 12));

      offLabel.textContent = `偏移 ${dx}, ${dy}`;
      // 迷你实时预览（1x，实际输出）
      const mini = document.getElementById('pos-mini');
      if (mini) {
        const mctx = mini.getContext('2d');
        mini.width = cur.w; mini.height = cur.h;
        mctx.imageSmoothingEnabled = false;
        mctx.clearRect(0, 0, cur.w, cur.h);
        mctx.drawImage(img, dx, dy);
      }
    }

    function clampDx(v) { return Math.max(-cur.w, Math.min(cur.w, v)); }
    function clampDy(v) { return Math.max(-cur.h, Math.min(cur.h, v)); }

    // 拖拽（坐标含贴图区域在视野中的偏移）
    let grab = null;
    cv.addEventListener('pointerdown', e => {
      const r = cv.getBoundingClientRect();
      grab = { px: (e.clientX - r.left) / scale - texOx, py: (e.clientY - r.top) / scale - texOy, dx, dy };
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', e => {
      if (!grab) return;
      const r = cv.getBoundingClientRect();
      const nx = (e.clientX - r.left) / scale - texOx, ny = (e.clientY - r.top) / scale - texOy;
      dx = clampDx(Math.round(grab.dx + nx - grab.px));
      dy = clampDy(Math.round(grab.dy + ny - grab.py));
      render();
    });
    const drop = () => { grab = null; };
    cv.addEventListener('pointerup', drop);
    cv.addEventListener('pointercancel', drop);

    // 方向键微调（编辑器打开期间）
    function nudge(kx, ky) { dx = clampDx(dx + kx); dy = clampDy(dy + ky); render(); }
    const keyHandler = e => {
      if (e.key === 'ArrowLeft') { nudge(-1, 0); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { nudge(1, 0); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { nudge(0, -1); e.preventDefault(); }
      else if (e.key === 'ArrowDown') { nudge(0, 1); e.preventDefault(); }
    };
    document.addEventListener('keydown', keyHandler);

    const arrowPad = el('div', { class: 'pos-pad' },
      el('span', {}),
      el('button', { class: 'btn btn-sm', onclick() { nudge(0, -1); } }, '↑'),
      el('span', {}),
      el('button', { class: 'btn btn-sm', onclick() { nudge(-1, 0); } }, '←'),
      el('button', { class: 'btn btn-sm', onclick() { nudge(0, 1); } }, '↓'),
      el('button', { class: 'btn btn-sm', onclick() { nudge(1, 0); } }, '→'),
      el('span', {}));

    const mini = el('canvas', { id: 'pos-mini', style: 'image-rendering:pixelated;background:repeating-conic-gradient(#26263e 0% 25%, #1e1e32 0% 50%) 0 0/12px 12px;border:1px solid var(--border);border-radius:4px' });

    const anchorDesc = anchorMode === 'swing'
      ? '武器挥舞围绕贴图的「左下角（握把）」旋转——把黄色十字锚点对准你贴图上的握把位置（剑柄末端）。玩家剪影的手部就在锚点处。'
      : '物品/饰品以贴图中心对齐绘制——把黄色十字锚点对准贴图内容的中心。';
    const body = el('div', {},
      el('div', { class: 'section-desc' },
        '拖动贴图到合适位置（或方向键微调）。', el('b', {}, '蓝色半透明剪影 = 玩家'), '；',
        el('b', {}, '黄色十字 = 绘制锚点'), '。', anchorDesc,
        ' 蓝框棋盘区 = 贴图画布边界，移出边界的部分会被裁掉。'),
      el('div', { style: 'display:flex;gap:18px;align-items:flex-start;flex-wrap:wrap' },
        el('div', {},
          el('div', { style: 'display:inline-block;border:1px solid var(--border);border-radius:6px;padding:6px;background:#10101a' }, cv),
          el('div', { style: 'margin-top:8px;display:flex;gap:10px;align-items:center' }, offLabel, arrowPad,
            el('button', { class: 'btn btn-sm', onclick() { dx = 0; dy = 0; render(); } }, '↺ 居中'))),
        el('div', {},
          el('label', { class: 'f-label' }, '实际输出（1:1）'),
          mini,
          el('div', { class: 'hint', style: 'margin-top:6px' }, `${cur.w}×${cur.h} px`))));

    const dlg = UI.modal('🎯 位置调整', body, [
      { label: '取消' },
      {
        label: '✔ 应用', class: 'btn-primary', onClick() {
          if (dx === 0 && dy === 0) { UI.toast('没有移动，无需应用'); return; }
          const c = document.createElement('canvas');
          c.width = cur.w; c.height = cur.h;
          const cctx = c.getContext('2d');
          cctx.imageSmoothingEnabled = false;
          cctx.drawImage(img, dx, dy);
          obj[key] = { src: c.toDataURL('image/png'), w: cur.w, h: cur.h };
          afterChange();
          UI.toast(`位置已应用（偏移 ${dx},${dy}）✔`, 'ok');
        }
      }
    ]);
    // 弹窗以任意方式关闭（✕/遮罩/按钮）后移除全局键盘监听
    const mo = new MutationObserver(() => {
      if (!document.getElementById('modal-root').contains(dlg.box)) {
        document.removeEventListener('keydown', keyHandler);
        mo.disconnect();
      }
    });
    mo.observe(document.getElementById('modal-root'), { childList: true, subtree: false });
    loadImageSrc();
  }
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
    readAudio, loadImage
  };
})();
