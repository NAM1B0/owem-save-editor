// Read a player-provided share code through the game's public cloud import service.
const GameCloud = (() => {
  'use strict';
  const endpoint = 'https://owem.xiaoyouwanshiwu.com/api/cloud/get';
  const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

  function normalize(input) {
    const code = input.toUpperCase().replace(/[\s._·-]+/g, '');
    if (code.length === 10 && [...code].every(ch => alphabet.includes(ch))) {
      let sum = 0;
      for (let i = 0; i < 9; i++) sum += (alphabet.indexOf(code[i]) + 1) * (i + 3);
      if (alphabet[sum % alphabet.length] === code[9]) return code;
    }
    throw Error('云存档码校验未通过。请从原游戏重新复制完整的 10 位云码，或粘贴 OWEM1. 长码。');
  }

  async function download(input) {
    const code = normalize(input);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90000);
    try {
      let response, result;
      try {
        response = await fetch(endpoint, {
          method: 'POST', body: code, headers: {'Content-Type': 'text/plain;charset=UTF-8'},
          credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
          redirect: 'error', signal: controller.signal
        });
        result = await response.json();
      } catch (error) {
        if (controller.signal.aborted) throw Error('读取云存档超时，请稍后重试。');
        if (error instanceof SyntaxError) throw Error('原游戏云服务返回了无法识别的数据，请稍后重试。');
        throw Error('无法连接原游戏云服务，请检查网络后重试。');
      }
      if (result?.ok === false && typeof result.error === 'string' && result.error.length > 0 && result.error.length <= 60) {
        throw Error('原游戏云服务提示：' + result.error);
      }
      if (!response.ok || result?.ok !== true || typeof result.save !== 'string' || !result.save.startsWith('OWEM1.')) {
        throw Error('原游戏云服务未返回完整存档，请在游戏的「设置 → 存档」中核对云码后重试。');
      }
      return result.save;
    } finally {
      clearTimeout(timer);
    }
  }
  return { download };
})();
