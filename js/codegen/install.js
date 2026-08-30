// install.js — 「一键导入 tModLoader」：把生成的模组源码直接写入 ModSources 文件夹
// 依赖 Chrome/Edge 的 File System Access API；不支持的浏览器自动回退为 ZIP 下载。
// 首次使用需选择一次 ModSources 文件夹（记住句柄），之后每次导出零对话框直接写入。
(function () {
  const HANDLE_KEY = 'modsources_dir';
  const DEFAULT_HINT = '文档\\My Games\\Terraria\\tModLoader\\ModSources';

  const supported = () => typeof window.showDirectoryPicker === 'function';

  function renderStatus(name) {
    const n = document.getElementById('modsources-status');
    if (!n) return;
    if (!supported()) { n.textContent = '📁 一键导入需 Chrome / Edge'; return; }
    n.textContent = name ? `📁 目标：${name}（点击更改）` : '📁 目标：未设置（点击选择）';
  }

  async function refreshStatus() {
    if (!supported()) { renderStatus(null); return; }
    try { renderStatus((await IDB.get(HANDLE_KEY))?.name || null); }
    catch { renderStatus(null); }
  }

  function confirmAsync(text, okLabel) {
    return new Promise(resolve => {
      UI.modal('确认操作', el('p', { style: 'white-space:pre-line;line-height:1.9' }, text), [
        { label: '取消', onClick() { resolve(false); } },
        { label: okLabel, class: 'btn-primary', onClick() { resolve(true); } }
      ]);
    });
  }

  async function saveTarget(handle) {
    await IDB.set(HANDLE_KEY, handle);
    renderStatus(handle.name);
  }

  // 状态栏点击：手动设置 / 更换目标文件夹
  async function chooseTarget() {
    if (!supported()) { UI.toast('当前浏览器不支持，请使用 Chrome 或 Edge 打开本页', 'err'); return; }
    try {
      const handle = await window.showDirectoryPicker({ id: 'tw-modsources', mode: 'readwrite', startIn: 'documents' });
      if (handle.name !== 'ModSources') {
        const ok = await confirmAsync(
          `你选择的文件夹是「${handle.name}」，不是标准的 ModSources。\n`
          + `标准位置：${DEFAULT_HINT}\n\n仍要把它设为一键导入的目标文件夹吗？`, '仍要设置');
        if (!ok) return;
      }
      await saveTarget(handle);
      UI.toast(`目标文件夹已设置：${handle.name}`, 'ok');
    } catch (e) {
      if (!e || e.name !== 'AbortError') console.error(e); // AbortError = 用户取消选择
    }
  }

  // ---------- 写入 ----------
  async function splitPath(baseDir, path) {
    const parts = String(path).split('/');
    const name = parts.pop();
    let dir = baseDir;
    for (const p of parts) dir = await dir.getDirectoryHandle(p, { create: true });
    return { dir, name };
  }

  async function writeText(baseDir, path, text) {
    const { dir, name } = await splitPath(baseDir, path);
    const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await w.write(text);
    await w.close();
  }

  async function writeBinary(baseDir, path, u8) {
    const { dir, name } = await splitPath(baseDir, path);
    const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await w.write(u8);
    await w.close();
  }

  async function writeModInto(root, m, files, bins, usedPlaceholders) {
    // 清空重建同名模组文件夹，保证内容与当前项目完全一致
    try { await root.removeEntry(m.internalName, { recursive: true }); }
    catch (e) { if (e.name !== 'NotFoundError') console.warn('清理旧文件夹失败', e); }
    const modDir = await root.getDirectoryHandle(m.internalName, { create: true });

    for (const f of files) await writeText(modDir, f.path, f.text);
    for (const b of bins) {
      if (!b.asset || !b.asset.src) continue;
      await writeBinary(modDir, b.path, Assets.dataURLToU8(b.asset.src));
    }
    if (usedPlaceholders.length) {
      await writeText(modDir, '【提示】占位图清单.txt',
        '以下图片你没有上传，导出时自动生成了占位图（游戏内为彩色方块）：\n'
        + usedPlaceholders.join('\n')
        + '\n\n替换方法：把同名 PNG 覆盖到对应路径即可。\n');
    }
  }

  async function exportToTmod() {
    if (!supported()) {
      UI.toast('当前浏览器不支持一键写入，请改用 Chrome / Edge；已改为下载 ZIP', 'err');
      TW_EXPORT.exportModZip();
      return;
    }

    const built = await TW_EXPORT.buildProject();
    if (!built) return;
    const { m, files, bins, usedPlaceholders, warnings } = built;

    const btn = document.getElementById('btn-export-tmod');
    btn.disabled = true;
    btn.textContent = '⏳ 正在写入…';
    try {
      // 1) 取回记住的目标文件夹并确认读写权限（授权过则全程无对话框）
      let root = null, fresh = false;
      try { root = await IDB.get(HANDLE_KEY) || null; } catch { root = null; }
      if (root) {
        let perm = null;
        try { perm = await root.queryPermission({ mode: 'readwrite' }); } catch { perm = null; }
        if (perm === 'prompt') {
          try { perm = await root.requestPermission({ mode: 'readwrite' }); } catch { perm = 'denied'; }
        }
        if (perm !== 'granted') {
          if (perm === 'denied') UI.toast('文件夹写入权限被拒绝，请重新选择目标文件夹', 'err');
          root = null;
          await IDB.del(HANDLE_KEY).catch(() => {});
          renderStatus(null);
        }
      }

      // 2) 没有可用句柄 → 让用户选一次 ModSources（浏览器会请求读写权限）
      if (!root) {
        try { root = await window.showDirectoryPicker({ id: 'tw-modsources', mode: 'readwrite', startIn: 'documents' }); fresh = true; }
        catch (e) {
          if (e && e.name === 'AbortError') return; // 用户取消了选择
          throw e;
        }
      }

      // 3) 首次选择时确认目标与覆盖行为，确认通过后才记住该文件夹
      if (fresh) {
        let ok = true;
        if (root.name !== 'ModSources') {
          ok = await confirmAsync(
            `你选择的文件夹是「${root.name}」，不是标准的 ModSources。\n`
            + `标准位置：${DEFAULT_HINT}\n\n仍要把模组写入这个文件夹吗？`, '仍要写入');
        }
        if (ok) {
          ok = await confirmAsync(
            `即将把模组「${m.internalName}」写入：\n${root.name}\\${m.internalName}\n\n`
            + '若同名文件夹已存在会被清空重建（该文件夹只应包含本工具生成的内容）。', '开始写入');
        }
        if (!ok) return;
        // 记住目标文件夹（失败不影响本次写入，只是下次要重选）
        try { await saveTarget(root); }
        catch (e) { console.warn('记住目标文件夹失败', e); }
      }

      // 4) 写入
      await writeModInto(root, m, files, bins, usedPlaceholders);
      UI.toast(`✔ 已写入 ${root.name}\\${m.internalName}，打开 tModLoader → 创意工坊 → 开发模组 → 构建+重载 即可`, 'ok');
      TW_EXPORT.showWarnings(warnings);
    } catch (e) {
      console.error(e);
      if (e && (e.name === 'NotFoundError' || e.name === 'InvalidStateError')) {
        // 目标文件夹本身失效（被移动/删除/重命名）
        await IDB.del(HANDLE_KEY).catch(() => {});
        renderStatus(null);
        UI.toast('目标文件夹不可用（可能已被移动或删除），请重新选择', 'err');
        return;
      }
      UI.toast('写入失败：' + (e.message || e), 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = '🚀 一键导入 tModLoader';
    }
  }

  window.TW_INSTALL = { exportToTmod, chooseTarget, refreshStatus };
})();
