// importer.js — 素材导入工作台：像素化 / 一键去背+手动微调 / 裁剪缩放，实时预览
(function () {
  const CATS = () => window.LIB_CATEGORIES || [];

  function open(opts = {}) {
    // ---------- 状态 ----------
    const st = {
      srcImg: null,
      tool: 'crop',
      pixOn: false, blockSize: 4, quantOn: false, quantColors: 32, pixMode: 'avg',
      bgOn: false, tolerance: 40,
      cropOn: false, cropRect: null, constrain: false,
      targetW: 0, targetH: 0,
      strokes: [],           // 工作画布坐标
      workCanvas: null, workData: null, origData: null, bg: null,
      result: null
    };
    let dispScale = 1;
    let painting = false, cropStart = null;

    // ---------- 骨架 ----------
    const mask = el('div', { class: 'modal-mask', style: 'z-index:150' });
    const box = el('div', { class: 'modal', style: 'width:min(1060px,96vw);max-height:92vh' },
      el('div', { class: 'modal-head' }, '🎨 导入素材工作台',
        el('button', { class: 'modal-close', onclick() { mask.remove(); } }, '✕')));
    const body = el('div', { class: 'modal-body', style: 'padding:14px' });
    box.appendChild(body);
    mask.appendChild(box);
    document.getElementById('modal-root').appendChild(mask);

    // 左：画布区
    const canvasWrap = el('div', { class: 'imp-canvas-wrap' });
    const disp = el('canvas', { class: 'imp-canvas' });
    canvasWrap.appendChild(disp);
    const dispCtx = disp.getContext('2d');
    const canvasHint = el('div', { class: 'hint', style: 'margin-top:6px' });

    // 右：控制面板
    const panel = el('div', { class: 'imp-panel' });

    // 底部：预览 + 保存
    const previewBox = el('div', { class: 'imp-preview' });
    const previewCanvas = el('canvas');
    const previewMeta = el('div', { class: 'hint' });
    previewBox.appendChild(el('div', { class: 'asset-preview', style: 'width:150px;height:150px' }, previewCanvas));
    previewBox.appendChild(previewMeta);

    const nameInput = el('input', { type: 'text', placeholder: '素材名，如：星辰之刃' });
    const catSel = el('select', {},
      CATS().map(c => el('option', { value: c.k, selected: opts.defaultCategory === c.k }, `${c.label}（${c.size}）`)));
    catSel.addEventListener('change', () => suggestName());
    const saveBtn = el('button', { class: 'btn btn-primary', disabled: true, onclick: save }, '💾 保存到素材库');
    const foot = el('div', { style: 'display:flex;gap:16px;align-items:center;margin-top:14px;flex-wrap:wrap' },
      el('div', {}, el('label', { class: 'f-label' }, '素材名'), nameInput),
      el('div', {}, el('label', { class: 'f-label' }, '分类'), catSel),
      saveBtn);

    body.appendChild(el('div', { class: 'importer-layout' },
      el('div', {}, canvasWrap, canvasHint),
      panel));
    body.appendChild(el('hr', { class: 'divider' }));
    body.appendChild(el('div', { style: 'display:flex;gap:20px;align-items:flex-start;flex-wrap:wrap' },
      el('div', {}, el('label', { class: 'f-label' }, '最终效果预览'), previewBox),
      foot));

    // ---------- 导入入口 ----------
    function importArea() {
      const dz = el('div', { class: 'dropzone', onclick() { fi.click(); } }, '🖼️ 点击或拖入图片开始（PNG/JPG）');
      const fi = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange() { if (this.files[0]) loadFile(this.files[0]); this.value = ''; } });
      dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('dragover'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
      dz.addEventListener('drop', e => {
        e.preventDefault(); dz.classList.remove('dragover');
        if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]);
      });
      return el('div', {}, dz, fi);
    }

    async function loadFile(f) {
      const src = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(f); });
      const img = await Assets.loadImage(src);
      st.srcImg = img;
      st.strokes = []; st.cropRect = null; st.bg = null;
      buildPanel();
      applyPipeline();
      suggestName();
    }

    function suggestName() {
      if (nameInput.value.trim()) return;
      const c = CATS().find(x => x.k === catSel.value);
      nameInput.value = (c ? c.label : '新素材') + '_' + String(Date.now()).slice(-4);
    }

    // ---------- 控制面板 ----------
    function buildPanel() {
      panel.innerHTML = '';
      if (!st.srcImg) { panel.appendChild(importArea()); return; }

      const srcNote = el('div', { class: 'hint', style: 'margin-bottom:10px' },
        `原图 ${st.srcImg.naturalWidth}×${st.srcImg.naturalHeight} · `,
        el('button', { class: 'btn btn-sm', onclick() { buildPanel(); panel.querySelector('.dropzone') && 0; rebuildAll(); } }, '换一张'));
      panel.appendChild(srcNote);

      // —— 像素化 ——
      const pixChk = el('input', { type: 'checkbox', checked: st.pixOn, onchange() { st.pixOn = this.checked; st.strokes = []; rebuildAll(); } });
      const blockRange = el('input', { type: 'range', min: 2, max: 16, step: 1, value: st.blockSize, style: 'width:100%' });
      blockRange.addEventListener('input', () => { st.blockSize = +blockRange.value; blockVal.textContent = st.blockSize + 'px'; });
      blockRange.addEventListener('change', () => { st.strokes = []; rebuildAll(); });
      const blockVal = el('span', { class: 'hint' }, st.blockSize + 'px');
      const quantChk = el('input', { type: 'checkbox', checked: st.quantOn, onchange() { st.quantOn = this.checked; st.strokes = []; rebuildAll(); } });
      const quantSel = el('select', { onchange() { st.quantColors = +this.value; st.strokes = []; rebuildAll(); } },
        [16, 32, 64, 128].map(n => el('option', { value: n, selected: st.quantColors === n }, n + ' 色')));
      const modeSel = el('select', { onchange() { st.pixMode = this.value; st.strokes = []; rebuildAll(); } },
        el('option', { value: 'avg', selected: st.pixMode === 'avg' }, '柔和(块平均)'),
        el('option', { value: 'center', selected: st.pixMode === 'center' }, '硬核(中心取样)'));
      panel.appendChild(sec('🟦 一键像素化（泰拉瑞亚风格）', pixChk, st.pixOn ? el('div', {},
        row('像素块大小', el('span', {}, blockRange, blockVal)),
        row('取色方式', modeSel),
        row('色彩量化', el('span', {}, quantChk, el('span', { class: 'hint' }, '压到'), quantSel))) : null));

      // —— 去背景 ——
      const bgChk = el('input', { type: 'checkbox', checked: st.bgOn, onchange() { st.bgOn = this.checked; st.strokes = []; rebuildAll(); } });
      const tolRange = el('input', { type: 'range', min: 0, max: 120, step: 2, value: st.tolerance, style: 'width:100%' });
      tolRange.addEventListener('input', () => { st.tolerance = +tolRange.value; tolVal.textContent = st.tolerance; });
      tolRange.addEventListener('change', () => { st.strokes = []; rebuildAll(); });
      const tolVal = el('span', { class: 'hint' }, String(st.tolerance));
      const bgSwatch = el('span', { class: 'tag', title: '自动采样的背景色' }, '—');
      st._bgSwatch = bgSwatch;
      panel.appendChild(sec('🩹 一键透明底', bgChk, st.bgOn ? el('div', {},
        row('容差', el('span', {}, tolRange, tolVal)),
        el('div', { class: 'hint', style: 'margin:4px 0' }, '识别的背景色：', bgSwatch, ' （从四角/边缘采样）'),
        toolBar(),
        el('div', { class: 'hint' }, '去不干净？选橡皮擦/恢复笔刷直接在左侧图上涂抹微调')) : null));

      // —— 裁剪缩放 ——
      const cropChk = el('input', { type: 'checkbox', checked: st.cropOn, onchange() { st.cropOn = this.checked; st.cropRect = null; rebuildAll(); } });
      const tmplSel = el('select', { onchange() { applyTemplate(this.value); } },
        el('option', { value: '' }, '目标尺寸模板…'),
        ...CATS().filter(c => /\d+×\d+/.test(c.size)).map(c => {
          const m = c.size.match(/(\d+)×(\d+)/);
          return el('option', { value: m[1] + 'x' + m[2] }, `${c.label} ${m[1]}×${m[2]}`);
        }),
        ...[16, 24, 32, 48, 64, 80, 96].map(n => el('option', { value: n + 'x' + n }, `方形 ${n}×${n}`)));
      const wIn = el('input', { type: 'number', value: st.targetW || '', min: 1, max: 1000, style: 'width:70px', onchange() { st.targetW = +this.value || 0; computeResult(); } });
      const hIn = el('input', { type: 'number', value: st.targetH || '', min: 1, max: 1000, style: 'width:70px', onchange() { st.targetH = +this.value || 0; computeResult(); } });
      const consChk = el('input', { type: 'checkbox', checked: st.constrain, onchange() { st.constrain = this.checked; } });
      panel.appendChild(sec('✂️ 裁剪 / 缩放', cropChk, st.cropOn ? el('div', {},
        row('尺寸模板', tmplSel),
        row('目标宽高', el('span', {}, wIn, ' × ', hIn, ' px')),
        el('label', { class: 'chk-inline' }, consChk, '画选区时锁定目标比例'),
        el('div', { class: 'hint' }, '在左侧图上拖拽画选区；留空选区=整图。缩放用最近邻（像素风不糊）。')) : null));

      refreshToolUI();
    }

    function sec(title, chk, content) {
      const box = el('div', { class: 'panel', style: 'padding:12px;margin-bottom:10px' },
        el('label', { class: 'chk-inline', style: 'font-weight:bold;margin:0' }, chk, title),
        content ? el('div', { style: 'margin-top:8px' }, content) : null);
      return box;
    }
    function row(label, ctrl) {
      return el('div', { style: 'display:flex;gap:8px;align-items:center;margin-bottom:6px' },
        el('span', { class: 'f-label', style: 'margin:0;min-width:70px' }, label), ctrl);
    }

    // 工具切换（笔刷/裁剪）
    function toolBar() {
      const mk = (id, label) => el('button', {
        class: 'btn btn-sm' + (st.tool === id ? ' btn-primary' : ''),
        onclick() { st.tool = id; refreshToolUI(); }
      }, label);
      const bar = el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' },
        mk('crop', '✂️ 裁剪选区'),
        mk('erase', '🧽 橡皮擦'),
        mk('restore', '🩹 恢复笔刷'));
      const sizeR = el('input', { type: 'range', min: 2, max: 40, step: 1, value: st._brushR || 10, style: 'width:90px', title: '笔刷大小' });
      sizeR.addEventListener('input', () => { st._brushR = +sizeR.value; });
      bar.appendChild(el('span', { class: 'hint' }, '笔刷'));
      bar.appendChild(sizeR);
      return bar;
    }
    function refreshToolUI() {
      panel.querySelectorAll('.imp-toolbtn').forEach(b => b.remove());
    }

    function applyTemplate(v) {
      if (!v) return;
      const [w, h] = v.split('x').map(Number);
      st.targetW = w; st.targetH = h;
      panel.querySelectorAll('input[type=number]')[0].value = w;
      panel.querySelectorAll('input[type=number]')[1].value = h;
      computeResult();
    }

    // ---------- 管线 ----------
    function rebuildAll() {
      buildPanel();
      applyPipeline();
    }

    function applyPipeline() {
      const img = st.srcImg;
      if (!img) return;
      // 1) 像素化
      st.workCanvas = st.pixOn
        ? IMGPROC.pixelate(img, st.blockSize, st.quantOn ? st.quantColors : 0, st.pixMode)
        : IMGPROC.toCanvas(img);
      const ctx = st.workCanvas.getContext('2d');
      st.origData = ctx.getImageData(0, 0, st.workCanvas.width, st.workCanvas.height);
      st.workData = ctx.getImageData(0, 0, st.workCanvas.width, st.workCanvas.height);
      // 2) 去背
      if (st.bgOn) {
        st.bg = IMGPROC.sampleBg(st.origData);
        if (st.bg && st._bgSwatch) {
          st._bgSwatch.textContent = `rgb(${st.bg.r},${st.bg.g},${st.bg.b})`;
          st._bgSwatch.style.background = `rgb(${st.bg.r},${st.bg.g},${st.bg.b})`;
          st._bgSwatch.style.color = '#111';
        }
        IMGPROC.removeBgFlood(st.workData, st.bg, st.tolerance);
      }
      // 3) 重放笔刷
      for (const s of st.strokes) IMGPROC.brush(st.workData, st.origData, s.x, s.y, s.r, s.mode);
      ctx.putImageData(st.workData, 0, 0);
      refreshDisplay();
      computeResult();
    }

    function fitScale() {
      const w = st.workCanvas.width, h = st.workCanvas.height;
      const maxW = 470, maxH = 400;
      return Math.min(maxW / w, maxH / h, 8);
    }

    function refreshDisplay() {
      if (!st.workCanvas) { disp.width = 470; disp.height = 300; dispCtx.clearRect(0, 0, disp.width, disp.height); return; }
      dispScale = fitScale();
      const w = st.workCanvas.width, h = st.workCanvas.height;
      disp.width = Math.round(w * dispScale);
      disp.height = Math.round(h * dispScale);
      dispCtx.imageSmoothingEnabled = false;
      dispCtx.clearRect(0, 0, disp.width, disp.height);
      dispCtx.drawImage(st.workCanvas, 0, 0, disp.width, disp.height);
      // 裁剪选区叠加
      if (st.cropOn && st.cropRect) {
        const r = st.cropRect;
        dispCtx.strokeStyle = '#ffd75e';
        dispCtx.lineWidth = 2;
        dispCtx.setLineDash([5, 3]);
        dispCtx.strokeRect(r.x * dispScale, r.y * dispScale, r.w * dispScale, r.h * dispScale);
        dispCtx.fillStyle = 'rgba(0,0,0,.45)';
        dispCtx.fillRect(0, 0, disp.width, r.y * dispScale);
        dispCtx.fillRect(0, (r.y + r.h) * dispScale, disp.width, disp.height - (r.y + r.h) * dispScale);
        dispCtx.fillRect(0, r.y * dispScale, r.x * dispScale, r.h * dispScale);
        dispCtx.fillRect((r.x + r.w) * dispScale, r.y * dispScale, disp.width - (r.x + r.w) * dispScale, r.h * dispScale);
      }
      canvasHint.textContent = `工作图 ${w}×${h}px（显示 ${Math.round(dispScale * 100)}%）` +
        (st.cropOn ? ' · 拖拽画选区' : '') + (st.tool !== 'crop' && st.bgOn !== null ? ' · 笔刷模式：按住涂抹' : '');
    }

    // ---------- 结果与预览 ----------
    function computeResult() {
      if (!st.workCanvas) return;
      let outC;
      const useRect = st.cropOn && st.cropRect && st.cropRect.w >= 2 && st.cropRect.h >= 2;
      if (useRect) {
        outC = IMGPROC.cropTo(st.workCanvas, st.cropRect, st.targetW, st.targetH);
      } else {
        outC = IMGPROC.cropTo(st.workCanvas, { x: 0, y: 0, w: st.workCanvas.width, h: st.workCanvas.height }, st.targetW, st.targetH);
      }
      st.result = IMGPROC.canvasAsset(outC);
      drawPreview();
      saveBtn.disabled = false;
    }

    function drawPreview() {
      const max = 140;
      const s = Math.min(max / st.result.w, max / st.result.h, 4);
      previewCanvas.width = Math.max(1, Math.round(st.result.w * s));
      previewCanvas.height = Math.max(1, Math.round(st.result.h * s));
      const ctx = previewCanvas.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, previewCanvas.width, previewCanvas.height);
      img.src = st.result.src;
      previewMeta.textContent = `输出 ${st.result.w}×${st.result.h}px`;
    }

    // ---------- 画布交互 ----------
    function workPos(e) {
      const r = disp.getBoundingClientRect();
      return {
        x: Math.round((e.clientX - r.left) / dispScale),
        y: Math.round((e.clientY - r.top) / dispScale)
      };
    }

    disp.addEventListener('pointerdown', e => {
      if (!st.srcImg) return;
      const p = workPos(e);
      if (st.tool === 'crop' && st.cropOn) {
        cropStart = p;
        st.cropRect = { x: p.x, y: p.y, w: 0, h: 0 };
        disp.setPointerCapture(e.pointerId);
      } else if (st.tool === 'erase' || st.tool === 'restore') {
        painting = true;
        disp.setPointerCapture(e.pointerId);
        paintAt(p);
      }
    });
    disp.addEventListener('pointermove', e => {
      if (!st.srcImg) return;
      const p = workPos(e);
      if (cropStart) {
        let w = p.x - cropStart.x, h = p.y - cropStart.y;
        if (st.constrain && st.targetW && st.targetH) h = Math.round(w * (st.targetH / st.targetW)) * Math.sign(h || 1);
        st.cropRect = normRect(cropStart.x, cropStart.y, w, h);
        refreshDisplay();
      } else if (painting) {
        paintAt(p);
      }
    });
    const finish = () => {
      if (cropStart) { cropStart = null; computeResult(); }
      painting = false;
    };
    disp.addEventListener('pointerup', finish);
    disp.addEventListener('pointercancel', finish);

    function normRect(x1, y1, w, h) {
      const W = st.workCanvas.width, H = st.workCanvas.height;
      let x = w < 0 ? x1 + w : x1, y = h < 0 ? y1 + h : y1;
      w = Math.abs(w); h = Math.abs(h);
      x = Math.max(0, Math.min(x, W)); y = Math.max(0, Math.min(y, H));
      w = Math.min(w, W - x); h = Math.min(h, H - y);
      return { x, y, w, h };
    }

    function paintAt(p) {
      const r = Math.max(1, Math.round((st._brushR || 10) / Math.max(1, dispScale)));
      st.strokes.push({ x: p.x, y: p.y, r, mode: st.tool === 'erase' ? 'erase' : 'restore' });
      IMGPROC.brush(st.workData, st.origData, p.x, p.y, r, st.tool === 'erase' ? 'erase' : 'restore');
      st.workCanvas.getContext('2d').putImageData(st.workData, 0, 0);
      refreshDisplay();
      computeResult();
    }

    // ---------- 保存 ----------
    async function save() {
      if (!st.result) return;
      const asset = {
        id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        name: nameInput.value.trim() || '未命名素材',
        category: catSel.value,
        src: st.result.src, w: st.result.w, h: st.result.h,
        createdAt: Date.now()
      };
      await IDB.assets.put(asset);
      UI.toast(`素材「${asset.name}」已入库 ✔`, 'ok');
      mask.remove();
      if (opts.onSaved) opts.onSaved(asset);
    }

    buildPanel();
    refreshDisplay();
  }

  window.TW_IMPORTER = { open };
})();
