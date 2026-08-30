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
  function scaleContextPreview(asset, refText) {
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
    loadImage(asset.src).then(img => {
      const dw = asset.w * scale * 0.75, dh = asset.h * scale * 0.75;
      ctx.clearRect(px + pxw + 26, 8, cw, ch);
      ctx.drawImage(img, px + pxw + 26, ch - 10 - dh, dw, dh);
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
            dimsMsg += `<button class="btn btn-sm" id="trim-btn">一键裁切修复</button>`;
          }
        }
        metaBox.innerHTML = dimsMsg + '<br>' + (opts.hint || '');
        metaBox.querySelectorAll('.btn').forEach(btn => btn.addEventListener('click', async () => {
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
          prevs.appendChild(scaleContextPreview(obj[key], opts.inGameNote || ''));
        }
        metaBox.parentElement.style.flex = '1';
        previewCol.appendChild(prevs);
        area.appendChild(previewCol);

        const clearBtn = el('button', { class: 'btn btn-sm btn-danger', style: 'margin:8px 4px 0 0', onclick() {
          obj[key] = null; afterChange();
        } }, '移除图片');
        metaBox.appendChild(clearBtn);
        if (opts.movable && !opts.framesObj) {
          metaBox.appendChild(el('button', { class: 'btn btn-sm', style: 'margin-top:8px', onclick() { openPositionEditor(obj, key, afterChange); } }, '🎯 位置调整'));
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
