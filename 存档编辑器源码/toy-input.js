/* Loaded only in the Bilibili Toy bundle. Never pass a save, code or search
   term to the moderation service. Both public team fields share one check. */
const ToyInputSafety = (() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const unavailable = '暂时无法检测队名和简称，请稍后重试或选择预设队名。';
  const unsupported = '当前环境不支持名称检测，请在 B 站打开或选择预设队名。';

  async function check(text) {
    if (typeof window.toy?.checkInputSafety !== 'function') throw new Error(unsupported);
    if (typeof window.toy.isSupport === 'function' && !await window.toy.isSupport('checkInputSafety'))
      throw new Error(unsupported);
    return window.toy.checkInputSafety({text, scene: 'owem.team'});
  }

  async function checkTeam(name, short) {
    if (!name || !short) throw new Error('请填写战队名称和简称。');
    const panels = ['console','career-form','tab-basic','tab-advanced','tab-heroes','tab-mode','tab-market','panel'].map(byId);
    const locked = panels.map(node => node.inert);
    const status = byId('career-status');
    status.textContent = '正在通过 B 站检测队名和简称…';
    panels.forEach(node => { node.inert = true; });
    let timer, result;
    try {
      result = await Promise.race([
        check(name + '\n' + short),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(unavailable)), 25000); })
      ]);
    } catch (error) {
      if (Number(error?.code) === 307044) throw new Error('名称检测请求过于频繁，请稍后重试或选择预设队名。');
      if (error?.type === 'not_logged_in' || Number(error?.code) === -101)
        throw new Error('请先登录 B 站，或改用预设队名。用浏览器打开时，请在当前浏览器里登录 B 站。');
      if (error?.type === 'unsupported' || error?.message === unsupported) throw new Error(unsupported);
      throw new Error(unavailable);
    } finally {
      clearTimeout(timer);
      status.textContent='';
      panels.forEach((node, i) => { node.inert = locked[i]; });
    }
    if (result?.status === 'rejected') throw new Error('队名或简称未通过 B 站内容检测，请修改后再试。');
    if (result?.status !== 'ok' || result.passed !== true) throw new Error(unavailable);
  }
  return {checkTeam};
})();
