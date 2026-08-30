// imgproc.js — 纯前端图片处理算法：像素化 / 去背景 / 裁剪缩放（零依赖，离线可用）
(function () {
  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function toCanvas(img) {
    const c = makeCanvas(img.naturalWidth || img.width, img.naturalHeight || img.height);
    c.getContext('2d').drawImage(img, 0, 0);
    return c;
  }

  // ---------- 像素化 ----------
  // blockSize: 像素块边长(1=原样)；quantColors: 0=不量化，>0 = 用 median-cut 压到该色数
  // mode: 'avg'(块平均色，抗锯齿友好) | 'center'(块中心取色，硬像素风)
  function pixelate(img, blockSize, quantColors, mode = 'avg') {
    const src = img.naturalWidth ? img : toCanvas(img);
    const w = src.width || src.naturalWidth, h = src.height || src.naturalHeight;
    const b = Math.max(1, blockSize | 0);
    const gw = Math.max(1, Math.round(w / b)), gh = Math.max(1, Math.round(h / b));

    // 1) 缩到网格尺寸（取每块平均色/中心色）
    const small = makeCanvas(gw, gh);
    const sctx = small.getContext('2d');
    if (mode === 'center') {
      sctx.imageSmoothingEnabled = false;
      sctx.drawImage(src, 0, 0, w, h, 0, 0, gw, gh);
    } else {
      // 借助缩小插值近似块平均
      sctx.imageSmoothingEnabled = true;
      sctx.drawImage(src, 0, 0, w, h, 0, 0, gw, gh);
    }
    let imgData = sctx.getImageData(0, 0, gw, gh);

    // 2) 可选：调色板量化
    if (quantColors && quantColors > 0) imgData = quantize(imgData, quantColors);

    // 3) 最近邻放大回原尺寸
    const out = makeCanvas(w, h);
    const octx = out.getContext('2d');
    octx.imageSmoothingEnabled = false;
    octx.putImageData(imgData, 0, 0);
    octx.drawImage(small, 0, 0, gw, gh, 0, 0, w, h);
    return out;
  }

  // median-cut 简化实现：迭代拆色箱
  function quantize(imgData, nColors) {
    const d = imgData.data;
    const px = [];
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 16) continue; // 忽略全透明
      px.push([d[i], d[i + 1], d[i + 2]]);
    }
    if (!px.length) return imgData;
    let boxes = [px];
    while (boxes.length < nColors) {
      // 找最大的箱（按通道极差）
      let bi = -1, brange = -1;
      boxes.forEach((bx, i) => {
        if (bx.length < 2) return;
        const r = channelRange(bx);
        if (r.total > brange) { brange = r.total; bi = i; }
      });
      if (bi < 0) break;
      const bx = boxes[bi];
      const r = channelRange(bx);
      bx.sort((a, b) => a[r.ch] - b[r.ch]);
      const mid = bx.length >> 1;
      boxes.splice(bi, 1, bx.slice(0, mid), bx.slice(mid));
    }
    const palette = boxes.filter(bx => bx.length).map(bx => {
      let r = 0, g = 0, bl = 0;
      for (const p of bx) { r += p[0]; g += p[1]; bl += p[2]; }
      const n = bx.length;
      return [Math.round(r / n), Math.round(g / n), Math.round(bl / n)];
    });
    // 就近映射
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 16) continue;
      let best = 0, bd = Infinity;
      for (let p = 0; p < palette.length; p++) {
        const c = palette[p];
        const dr = d[i] - c[0], dg = d[i + 1] - c[1], db = d[i + 2] - c[2];
        const dist = dr * dr + dg * dg + db * db;
        if (dist < bd) { bd = dist; best = p; }
      }
      const c = palette[best];
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
    }
    return imgData;
  }

  function channelRange(box) {
    let mn = [255, 255, 255], mx = [0, 0, 0];
    for (const p of box) {
      for (let ch = 0; ch < 3; ch++) {
        if (p[ch] < mn[ch]) mn[ch] = p[ch];
        if (p[ch] > mx[ch]) mx[ch] = p[ch];
      }
    }
    const dr = mx[0] - mn[0], dg = mx[1] - mn[1], db = mx[2] - mn[2];
    const ch = dr >= dg && dr >= db ? 0 : (dg >= db ? 1 : 2);
    return { ch, total: dr + dg + db };
  }

  // ---------- 去背景 ----------
  // 采样边界背景色（四角优先，然后四边中点，取第一个 alpha>0 的颜色众数）
  function sampleBg(imgData) {
    const { width: w, height: h, data: d } = imgData;
    const pts = [
      [0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1],
      [w >> 1, 0], [w >> 1, h - 1], [0, h >> 1], [w - 1, h >> 1]
    ];
    const counts = new Map();
    for (const [x, y] of pts) {
      const i = (y * w + x) * 4;
      if (d[i + 3] < 16) continue;
      // 量化到 16 级抗噪
      const key = `${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    if (!counts.size) return null;
    let bk = null, bn = 0;
    for (const [k, n] of counts) if (n > bn) { bn = n; bk = k; }
    const [r, g, b] = bk.split(',').map(v => (v << 4) + 8);
    return { r, g, b, a: 255 };
  }

  // 洪水填充去背：从四边开始，容差内连通像素置透明（只清背景连通区，保住主体内部同色）
  function removeBgFlood(imgData, bg, tolerance) {
    if (!bg) return imgData;
    const { width: w, height: h, data: d } = imgData;
    const tol = Math.max(0, tolerance | 0);
    const tol2 = tol * tol * 3;
    const visited = new Uint8Array(w * h);
    const stack = [];
    const push = (x, y) => {
      const idx = y * w + x;
      if (!visited[idx]) { visited[idx] = 1; stack.push(idx); }
    };
    for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
    for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }

    const isBg = (idx) => {
      const i = idx * 4;
      if (d[i + 3] < 16) return true; // 已透明也视为背景传播
      const dr = d[i] - bg.r, dg = d[i + 1] - bg.g, db = d[i + 2] - bg.b;
      return dr * dr + dg * dg + db * db <= tol2;
    };

    while (stack.length) {
      const idx = stack.pop();
      if (!isBg(idx)) continue;
      d[idx * 4 + 3] = 0;
      const x = idx % w, y = (idx / w) | 0;
      if (x > 0) push(x - 1, y);
      if (x < w - 1) push(x + 1, y);
      if (y > 0) push(x, y - 1);
      if (y < h - 1) push(x, y + 1);
    }
    return imgData;
  }

  // 全图颜色键（不连通也清，用于纯色背景但主体有镂空需求）——微调模式用笔刷即可，此函数备用
  function removeBgColorKey(imgData, bg, tolerance) {
    if (!bg) return imgData;
    const d = imgData.data;
    const tol2 = Math.max(0, tolerance | 0) ** 2 * 3;
    for (let i = 0; i < d.length; i += 4) {
      const dr = d[i] - bg.r, dg = d[i + 1] - bg.g, db = d[i + 2] - bg.b;
      if (dr * dr + dg * dg + db * db <= tol2) d[i + 3] = 0;
    }
    return imgData;
  }

  // 笔刷涂抹：在 mask 上标记；mode 'erase'=置透明 'restore'=恢复原 alpha
  function brush(imgData, original, x, y, radius, mode) {
    const { width: w, height: h, data: d } = imgData;
    const od = original ? original.data : null;
    const r2 = radius * radius;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy > r2) continue;
        const px = x + dx, py = y + dy;
        if (px < 0 || py < 0 || px >= w || py >= h) continue;
        const i = (py * w + px) * 4;
        if (mode === 'erase') d[i + 3] = 0;
        else if (od) { d[i + 3] = od[i + 3]; }
      }
    }
    return imgData;
  }

  // ---------- 裁剪 + 缩放 ----------
  // rect: {x,y,w,h}（源图坐标）；targetW/H 为 0 时保持裁剪区原尺寸
  function cropTo(img, rect, targetW, targetH) {
    const src = img.naturalWidth ? img : toCanvas(img);
    const tw = (targetW | 0) || Math.max(1, rect.w | 0);
    const th = (targetH | 0) || Math.max(1, rect.h | 0);
    const out = makeCanvas(tw, th);
    const ctx = out.getContext('2d');
    ctx.imageSmoothingEnabled = false; // 最近邻，保持像素风
    ctx.drawImage(src, rect.x | 0, rect.y | 0, Math.max(1, rect.w | 0), Math.max(1, rect.h | 0), 0, 0, tw, th);
    return out;
  }

  // 画布 → {src,w,h}
  function canvasAsset(c) {
    return { src: c.toDataURL('image/png'), w: c.width, h: c.height };
  }

  window.IMGPROC = {
    toCanvas, pixelate, quantize, sampleBg, removeBgFlood, removeBgColorKey,
    brush, cropTo, canvasAsset, makeCanvas
  };
})();
