// pathcanvas.js — Boss 移动路径画布
// 世界坐标：相对「玩家中心」的偏移，单位=游戏像素（16px=1格），y 向下为正（同游戏坐标系）
// 交互：左键点空白=在末尾加点；左键按住点=拖动；右键点=删除；「手绘」工具下按住拖动连续加点（松开时 RDP 简化）
(function () {
  const WORLD_HALF_X = 500;   // x ∈ [-500, 500]
  const WORLD_TOP = -360;     // y 上界
  const WORLD_BOTTOM = 320;   // y 下界

  class PathCanvas {
    constructor(mount, pathObj, opts = {}) {
      this.path = pathObj;
      this.opts = opts || {};
      this.tool = 'add';
      this.dragIdx = -1;
      this.drawRaw = null;
      this._animT = Math.random();
      this._dead = false;

      // 内部分辨率
      this.W = 700;
      this.H = Math.round(this.W * ((WORLD_BOTTOM - WORLD_TOP) / (WORLD_HALF_X * 2)));
      this.canvas = el('canvas', { id: 'pathCanvas', width: this.W, height: this.H });
      this.ctx = this.canvas.getContext('2d');

      mount.appendChild(this.buildToolbar());
      mount.appendChild(this.canvas);
      mount.appendChild(this.statsBox = el('div', { class: 'path-stats' }));

      this.bindEvents();

      let raf;
      const loop = () => {
        if (this._dead) return;
        this._animT += 0.0035;
        if (this._animT > 1) this._animT -= 1;
        this.draw();
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      UI.AnimPlayer.add(() => { this._dead = true; cancelAnimationFrame(raf); });

      this.draw();
      this.refreshStats();
    }

    // ---------- 坐标换算 ----------
    sx(wx) { return (wx + WORLD_HALF_X) / (WORLD_HALF_X * 2) * this.W; }
    sy(wy) { return (wy - WORLD_TOP) / (WORLD_BOTTOM - WORLD_TOP) * this.H; }
    ux(cx) { return Math.round((cx / this.W * WORLD_HALF_X * 2) - WORLD_HALF_X); }
    uy(cy) { return Math.round(cy / this.H * (WORLD_BOTTOM - WORLD_TOP) + WORLD_TOP); }

    buildToolbar() {
      const bar = el('div', { class: 'path-toolbar path-tools' });
      const mkTool = (id, label, title) => {
        const b = el('button', {
          class: 'btn btn-sm tool' + (this.tool === id ? ' active' : ''),
          title,
          onclick() {
            this.parentElement.querySelectorAll('.tool').forEach(x => x.classList.remove('active'));
            this.classList.add('active');
            self.tool = id;
            self.canvas.style.cursor = id === 'draw' ? 'crosshair' : 'default';
          }
        }, label);
        return b;
      };
      const self = this;
      bar.appendChild(mkTool('add', '✚ 加点', '点击空白处添加路径点；左键按住可拖动点位；右键删除'));
      bar.appendChild(mkTool('draw', '✍️ 手绘', '按住鼠标画出轨迹，松开后自动简化为路径点'));

      bar.appendChild(el('span', { style: 'flex:1' }));
      bar.appendChild(el('button', {
        class: 'btn btn-sm', title: '清空所有路径点',
        onclick() {
          UI.confirmModal('确定清空全部路径点？', () => { self.path.points.length = 0; self.onChange(); });
        }
      }, '🗑 清空'));
      return bar;
    }

    bindEvents() {
      const c = this.canvas;
      c.addEventListener('contextmenu', e => e.preventDefault());

      c.addEventListener('pointerdown', e => {
        const rect = c.getBoundingClientRect();
        const cx = (e.clientX - rect.left) / rect.width * this.W;
        const cy = (e.clientY - rect.top) / rect.height * this.H;
        const idx = this.hitPoint(cx, cy);

        if (e.button === 2) { // 右键删点
          if (idx >= 0) { this.path.points.splice(idx, 1); this.onChange(); }
          return;
        }
        if (this.tool === 'draw') {
          this.drawRaw = [[cx, cy]];
          c.setPointerCapture(e.pointerId);
          return;
        }
        if (idx >= 0) {
          this.dragIdx = idx;
          c.setPointerCapture(e.pointerId);
        } else {
          this.path.points.push({ x: this.ux(cx), y: this.uy(cy) });
          this.onChange();
        }
      });

      c.addEventListener('pointermove', e => {
        const rect = c.getBoundingClientRect();
        const cx = (e.clientX - rect.left) / rect.width * this.W;
        const cy = (e.clientY - rect.top) / rect.height * this.H;

        if (this.dragIdx >= 0) {
          this.path.points[this.dragIdx] = { x: this.ux(Math.max(0, Math.min(this.W, cx))), y: this.uy(Math.max(0, Math.min(this.H, cy))) };
          this.draw(); this.refreshStats(false);
          return;
        }
        if (this.drawRaw && (this.tool === 'draw')) {
          const last = this.drawRaw[this.drawRaw.length - 1];
          if (Math.hypot(cx - last[0], cy - last[1]) > 8) { this.drawRaw.push([cx, cy]); this.draw(); }
        }
      });

      const finishDrag = () => {
        if (this.dragIdx >= 0) { this.dragIdx = -1; this.onChange(); }
        if (this.drawRaw) {
          this.commitDrawRaw();
        }
      };
      c.addEventListener('pointerup', finishDrag);
      c.addEventListener('pointercancel', finishDrag);
    }

    commitDrawRaw() {
      if (!this.drawRaw) return;
      const simplified = rdpSimplify(this.drawRaw, 14);
      // 若靠近现有点起点则替换整条路径，否则追加
      const append = simplified.map(([cx, cy]) => ({ x: this.ux(cx), y: this.uy(cy) }));
      if (append.length) {
        if (!this.path.points.length) this.path.points.push(...append);
        else {
          const first = this.path.points[0];
          const nearStart = Math.hypot(this.sx(first.x) - append[0].x, 0) < 1 &&
            Math.abs(this.sy(first.y) - append[0].y) < 1;
          if (nearStart) this.path.points.length = 0;
          this.path.points.push(...append);
        }
      }
      this.drawRaw = null;
      this.onChange();
    }

    onChange(skipSave) {
      this.draw();
      this.refreshStats();
      if (!skipSave) TW_STATE.markDirty();
      if (this.opts.onChange) this.opts.onChange();
    }

    hitPoint(cx, cy) {
      let best = -1, bestD = 16;
      this.path.points.forEach((p, i) => {
        const d = Math.hypot(this.sx(p.x) - cx, this.sy(p.y) - cy);
        if (d < bestD) { bestD = d; best = i; }
      });
      return best;
    }

    // ---------- 绘制 ----------
    draw() {
      const { ctx, W, H } = this;
      ctx.clearRect(0, 0, W, H);

      // 背景网格（每 4 大格=64px 标注，16px 小格淡线）
      ctx.strokeStyle = 'rgba(108,108,160,.14)';
      ctx.lineWidth = 1;
      for (let gx = -WORLD_HALF_X; gx <= WORLD_HALF_X; gx += 32) {
        ctx.beginPath(); ctx.moveTo(this.sx(gx), 0); ctx.lineTo(this.sx(gx), H); ctx.stroke();
      }
      for (let gy = WORLD_TOP; gy <= WORLD_BOTTOM; gy += 32) {
        ctx.beginPath(); ctx.moveTo(0, this.sy(gy)); ctx.lineTo(W, this.sy(gy)); ctx.stroke();
      }
      // 主刻度线（0点）
      ctx.strokeStyle = 'rgba(108,108,160,.45)';
      ctx.beginPath(); ctx.moveTo(this.sx(0), 0); ctx.lineTo(this.sx(0), H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, this.sy(0)); ctx.lineTo(W, this.sy(0)); ctx.stroke();
      // 刻度标注
      ctx.fillStyle = 'rgba(154,151,184,.55)';
      ctx.font = '10px sans-serif';
      for (let gx = -WORLD_HALF_X + 96; gx <= WORLD_HALF_X; gx += 96)
        ctx.fillText(gx / 16 + '格', this.sx(gx) + 2, this.sy(0) - 3);
      for (let gy = WORLD_TOP + 64; gy <= WORLD_BOTTOM; gy += 64)
        ctx.fillText(gy / 16 + '格', this.sx(0) + 3, this.sy(gy) - 3);

      // 玩家
      const pcx = this.sx(0), pcy = this.sy(40);
      ctx.fillStyle = '#56c8ff';
      ctx.fillRect(pcx - 7 * (this.W / 700) * 1.4, pcy - 21, 20, 42 * 0.85);
      ctx.fillStyle = '#bfeaff';
      ctx.fillRect(pcx - 7 + 3, pcy - 18, 6, 6);
      ctx.fillStyle = '#9a97b8';
      ctx.fillText('👥 玩家（路径点的原点）', pcx + 16, pcy + 24);

      // 手绘中
      if (this.drawRaw) {
        ctx.strokeStyle = '#ffd75e';
        ctx.lineWidth = 2;
        ctx.beginPath();
        this.drawRaw.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.stroke();
      }

      // 路径折线
      const pts = this.path.points;
      if (pts.length > 1) {
        ctx.strokeStyle = '#7ee787';
        ctx.lineWidth = 2;
        ctx.setLineDash([]);
        ctx.beginPath();
        pts.forEach((p, i) => {
          const x = this.sx(p.x), y = this.sy(p.y);
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        });
        if (this.path.mode === 'loop' && pts.length > 2) ctx.closePath();
        ctx.stroke();

        // 方向箭头
        ctx.fillStyle = '#7ee787';
        for (let i = 0; i < pts.length - (this.path.mode === 'loop' ? 0 : 1); i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          const ax = this.sx(a.x), ay = this.sy(a.y), bx = this.sx(b.x), by = this.sy(b.y);
          const ang = Math.atan2(by - ay, bx - ax);
          const mx = (ax + bx) / 2, my = (ay + by) / 2;
          drawArrow(ctx, mx, my, ang);
        }
      }

      // 模拟点：按循环/往返沿路径运动
      if (pts.length > 1) {
        const t = easeInOutQuad(this.pingpongT(this._animT));
        const pos = samplePolyline(pts, t, this.path.mode);
        const px = this.sx(pos.x), py = this.sy(pos.y);
        ctx.beginPath();
        ctx.arc(px, py, 7, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,215,94,.25)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ffd75e';
        ctx.fill();
      }

      // 路径点方块
      pts.forEach((p, i) => {
        const x = this.sx(p.x), y = this.sy(p.y);
        ctx.fillStyle = i === this.dragIdx ? '#ffd75e' : '#ff9d5c';
        ctx.fillRect(x - 5, y - 5, 10, 10);
        ctx.strokeStyle = '#12121d';
        ctx.strokeRect(x - 5, y - 5, 10, 10);
        ctx.fillStyle = 'rgba(232,230,240,.85)';
        ctx.font = '10px sans-serif';
        ctx.fillText(`#${i} (${Math.round(p.x / 16)},${Math.round(p.y / 16)})`, x + 8, y - 6);
      });

      if (!pts.length) {
        ctx.fillStyle = 'rgba(154,151,184,.8)';
        ctx.font = '15px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('点击画布放置路径点（坐标为相对玩家的偏移 · 16px = 1 格）', W / 2, H / 2 - 40);
        ctx.textAlign = 'left';
      }
    }

    pingpongT(t) {
      return this.path.mode === 'pingpong'
        ? (t < 0.5 ? t * 2 : (1 - t) * 2)
        : t;
    }

    refreshStats(mark = true) {
      const pts = this.path.points;
      let len = 0;
      for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      if (this.path.mode === 'loop' && pts.length > 2)
        len += Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y);
      this.statsBox.innerHTML =
        `路径点：<b>${pts.length}</b> 个　|　路径周长：约 <b>${Math.round(len)}</b>px（${(len / 16).toFixed(1)} 格）` +
        `　|　模式：<b>${this.path.mode === 'loop' ? '环形循环' : '往返运动'}</b>`;
    }
  }

  function drawArrow(ctx, x, y, ang) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(5, 0); ctx.lineTo(-3, -4); ctx.lineTo(-3, 4);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function easeInOutQuad(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  // 折线参数化取样：t∈[0,1] 处的世界坐标
  function samplePolyline(pts, t, mode) {
    const list = pts.slice();
    if (mode === 'loop' && pts.length > 2) list.push({ ...pts[0] });
    let total = 0;
    const segs = [];
    for (let i = 1; i < list.length; i++) {
      const d = Math.hypot(list[i].x - list[i - 1].x, list[i].y - list[i - 1].y);
      segs.push(d); total += d;
    }
    if (total <= 0) return list[0];
    let want = t * total;
    for (let i = 0; i < segs.length; i++) {
      if (want <= segs[i]) {
        const k = segs[i] === 0 ? 0 : want / segs[i];
        return {
          x: list[i].x + (list[i + 1].x - list[i].x) * k,
          y: list[i].y + (list[i + 1].y - list[i].y) * k
        };
      }
      want -= segs[i];
    }
    return list[list.length - 1];
  }

  // Ramer-Douglas-Peucker 简化
  function rdpSimplify(points, eps) {
    if (points.length < 3) return points;
    const keep = new Array(points.length).fill(false);
    keep[0] = keep[points.length - 1] = true;
    const stack = [[0, points.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      let maxD = 0, maxI = -1;
      for (let i = a + 1; i < b; i++) {
        const d = ptSegDist(points[i], points[a], points[b]);
        if (d > maxD) { maxD = d; maxI = i; }
      }
      if (maxD > eps) { keep[maxI] = true; stack.push([a, maxI], [maxI, b]); }
    }
    return points.filter((_, i) => keep[i]);
  }
  function ptSegDist(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L2 = dx * dx + dy * dy;
    if (L2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
    let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
  }

  window.PathCanvas = PathCanvas;
})();
