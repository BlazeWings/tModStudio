// export.js — 组装完整模组工程并打包 ZIP
(function () {
  // 校验 + 代码生成 + 占位图补全，ZIP 导出与一键导入共用的前置流程
  async function buildProject() {
    const p = TW_STATE.project;
    const m = p.mod;
    if (!TW_STATE.validation.modName(m.internalName || '')) {
      UI.toast('请先在「模组设置」中填写合法的内部名（字母开头，仅字母数字）', 'err');
      TW_STATE.selection = { kind: null, id: null };
      App.openEditor('mod');
      return null;
    }

    const built = TW_MODGEN.buildAll();
    if (built.error) { UI.toast(built.error, 'err'); return null; }
    const { files, bins, warnings } = built;

    // 未上传图片的条目生成占位图
    const usedPlaceholders = [];
    for (const b of bins) {
      if (b.asset && b.asset.src) continue;
      if (b.ph) {
        try {
          b.asset = await Assets.makePlaceholder(b.ph[0], Math.max(8, b.ph[1]), Math.max(8, b.ph[2]));
          usedPlaceholders.push(b.path);
        } catch (e) { console.error('占位图生成失败', e); }
      }
      if (b.headFallback) {
        try {
          b.asset = await Assets.makeBossHead(b.headFallback.sprite, b.headFallback.frames, b.headFallback.className);
        } catch (e) { console.error('Boss头像生成失败', e); }
      }
    }

    // 贴图最终渲染：把编辑器里调好的位置偏移落到像素上，并生成合规的装备贴图。
    // （偏移一直以数值形式存在项目里，反复调整不会损失画质；只有这一步才改像素）
    for (const b of bins) {
      try {
        if (b.equip) {
          let art = b.equip.art;
          if (!art || !art.src) {
            art = await Assets.makePlaceholder(b.equip.className || 'Equip', 22, 20);
            usedPlaceholders.push(b.path);
          }
          b.asset = await Assets.makeEquipSheet(art, b.equip.slot, b.equip.offset);
        } else if (b.sheetOffset) {
          b.asset = await Assets.renderSheetOffset(b.asset, b.frames, b.sheetOffset);
        } else if (b.offset) {
          b.asset = await Assets.renderOffset(b.asset, b.offset, { expand: !!b.expand });
        }
      } catch (e) { console.error('贴图渲染失败：' + b.path, e); }
    }
    return { m, files, bins, usedPlaceholders, warnings };
  }

  function showWarnings(warnings) {
    if (!warnings.length) return;
    UI.modal('导出完成，但有提示', el('div', {},
      el('p', { style: 'margin-bottom:10px' }, '导出已完成。以下内容被跳过或自动处理：'),
      el('ul', { style: 'padding-left:20px;line-height:1.9;font-size:13px' },
        warnings.map(w => el('li', {}, w)))));
  }

  async function exportModZip() {
    const built = await buildProject();
    if (!built) return;
    const { m, files, bins, usedPlaceholders, warnings } = built;

    const btn = document.getElementById('btn-export');
    btn.disabled = true;
    btn.textContent = '⏳ 正在打包…';
    try {
      const zip = new JSZip();
      const root = zip.folder(m.internalName);
      for (const f of files) root.file(f.path, f.text);
      for (const b of bins) {
        if (!b.asset || !b.asset.src) continue;
        if (b.rawAudio) {
          // 音频 dataURL（data:audio/xxx;base64,）
          root.file(b.path, Assets.dataURLToU8(b.asset.src), { binary: true });
        } else {
          root.file(b.path, Assets.dataURLToU8(b.asset.src), { binary: true });
        }
      }
      if (usedPlaceholders.length) {
        root.file('【提示】占位图清单.txt',
          '以下图片你没有上传，导出时自动生成了占位图（游戏内为彩色方块）：\n'
          + usedPlaceholders.join('\n')
          + '\n\n替换方法：把同名 PNG 覆盖到对应路径即可。\n');
      }
      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      downloadBlob(blob, `${m.internalName}.zip`);
      UI.toast(`已导出 ${m.internalName}.zip（解压到 ModSources 后游戏内编译）`, 'ok');
      showWarnings(warnings);
    } catch (e) {
      console.error(e);
      UI.toast('打包失败：' + e.message, 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = '📦 导出模组 (ZIP)';
    }
  }

  // ---------- 项目 JSON 导入/导出 ----------
  function exportProjectJson() {
    const p = TW_STATE.project;
    const blob = new Blob([JSON.stringify(p, null, 1)], { type: 'application/json' });
    downloadBlob(blob, `${p.mod.internalName || 'taila-project'}.tlproj.json`);
    UI.toast('项目 JSON 已保存（含图片/音频，可直接再导入）', 'ok');
  }

  function importProjectJson(file) {
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const data = JSON.parse(fr.result);
        if (!data.mod || !('weapons' in data)) throw new Error('不是泰拉工坊项目文件');
        UI.confirmModal('导入将覆盖当前项目（自动保存的旧项目会被替换），确定？', () => {
          TW_STATE.project = data;
          TW_STATE.migrate(data);   // 修复旧数据的类名冲突等问题
          TW_STATE.selection = { kind: null, id: null };
          TW_STATE.saveNow();
          App.renderNav();
          App.openEditor('welcome');
          UI.toast('项目已导入 ✔', 'ok');
        });
      } catch (e) {
        UI.toast('导入失败：' + e.message, 'err');
      }
    };
    fr.readAsText(file);
  }

  function downloadBlob(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  window.TW_EXPORT = { buildProject, showWarnings, exportModZip, exportProjectJson, importProjectJson };
})();
