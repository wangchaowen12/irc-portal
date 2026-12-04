'use strict';
(function () {
  const KEY = 'irc-two-boxes-v1';
  const NAME = { black: '黑球', white: '白球' };
  const COPY = {
    black: { title: '投入一顆黑球', prompt: '最近發生了什麼事，讓你感到不滿、失望或受傷？', ex: '例如：我跟他說今天工作很累，他卻一直看手機，沒有回應我。', save: '把這顆黑球放進箱子' },
    white: { title: '投入一顆白球', prompt: '最近有沒有什麼事情，讓你感到溫暖、感動，或感受到他的愛？', ex: '例如：他知道我最近睡不好，晚上特別幫我準備了喜歡的茶。', save: '把這顆白球放進箱子' }
  };
  const $ = id => document.getElementById(id);
  const all = s => document.querySelectorAll(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T00:00:00')) && ymd(new Date(s + 'T00:00:00')) === s;
  const showDate = s => { const d = new Date(s + 'T00:00:00'); return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日（' + '日一二三四五六'[d.getDay()] + '）'; };
  const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);

  let records = [], broken = false, view = 'home', filter = 'all', days = 30;
  let editing = null, color = 'black', openId = null, pendingDrop = null;
  const drafts = {};

  /* ---------- 儲存 ---------- */
  function clean(r) {
    if (!r || (r.color !== 'black' && r.color !== 'white') || typeof r.id !== 'string' || !r.id || !validDate(r.date)) return null;
    const str = v => typeof v === 'string' ? v : '';
    return { id: r.id, color: r.color, date: r.date, text: str(r.text), feeling: str(r.feeling),
      createdAt: Number(r.createdAt) || 0, updatedAt: Number(r.updatedAt) || 0 };
  }
  function warn(msg) { $('warn').textContent = msg; $('warn').hidden = !msg; }
  function load() {
    let raw;
    try { raw = localStorage.getItem(KEY); }
    catch (e) { broken = true; warn('這個瀏覽器目前不允許保存資料，紀錄無法儲存。請確認沒有封鎖網站資料。'); return; }
    if (raw == null) { records = []; broken = false; warn(''); return; }
    try {
      const list = JSON.parse(raw).records;
      records = list.map(clean).filter(Boolean);
      if (records.length !== list.length) throw new Error('bad record');
      broken = false; warn('');
    } catch (e) {
      /* 讀不懂的資料不覆蓋，先保留原樣 */
      broken = true;
      warn('先前的紀錄讀取失敗，為避免覆蓋，目前暫停儲存。可到「備份」下載原始資料。');
    }
  }
  /* 每次寫入前重新讀取，避免另一個分頁的新紀錄被蓋掉 */
  function commit(change) {
    load();
    if (broken) return false;
    const next = change(records.slice());
    try { localStorage.setItem(KEY, JSON.stringify({ app: 'two-boxes', version: 1, records: next })); }
    catch (e) { warn('儲存失敗：瀏覽器空間不足或不允許寫入。請先備份，這次的變更沒有存下來。'); return false; }
    records = next;
    return true;
  }
  const sorted = list => list.slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const of = c => records.filter(r => r.color === c).sort((a, b) => a.createdAt - b.createdAt);

  /* ---------- 箱子與球 ---------- */
  const LOOK = {
    black: { face: '#2E2E31', top: '#46464A', side: '#38383B', back: '#5B5B5F', wall: '#4A4A4E', floor: '#68686C', ceil: '#333336', ball: ['#6E6E74', '#222225', '#09090B'] },
    white: { face: '#F7F5F0', top: '#FFFFFF', side: '#DAD5CC', back: '#CFC9BE', wall: '#DDD8CF', floor: '#E9E5DD', ceil: '#BFB9AE', ball: ['#FFFFFF', '#F4F1EA', '#B3ADA1'] }
  };
  const SKY = 0.2; /* 箱子上方留給落球的高度 */

  function seeded(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  /* 每顆球試幾個水平位置，停在較低處，形成自然的堆疊 */
  function pile(n, left, right, floor, r) {
    const out = [];
    for (let i = 0; i < n; i++) {
      let best = null;
      for (let k = 0; k < 18; k++) {
        const x = left + r + seeded(i * 17 + k) * (right - left - 2 * r);
        let y = floor - r - seeded(i + 5000) * r * 0.12;
        for (const b of out) {
          const dx = Math.abs(b.x - x);
          if (dx < 1.96 * r) y = Math.min(y, b.y - Math.sqrt(3.8416 * r * r - dx * dx));
        }
        if (!best || y > best.y) best = { x, y };
      }
      out.push(best);
    }
    return out;
  }
  function poly(g, pts, fill) {
    g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); g.closePath();
    g.fillStyle = fill; g.fill();
  }
  function sphere(g, x, y, r, c) {
    const gr = g.createRadialGradient(x - r * .35, y - r * .4, r * .08, x, y, r * 1.05);
    gr.addColorStop(0, c[0]); gr.addColorStop(.55, c[1]); gr.addColorStop(1, c[2]);
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  function draw(c, falling) {
    const cv = $('box-' + c).firstElementChild, w = cv.clientWidth, h = cv.clientHeight;
    if (!w) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const g = cv.getContext('2d'), L = LOOK[c];
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);

    const d = w * .07, x0 = 2, x1 = w - d - 2, y0 = h * SKY + d, y1 = h - 14;
    const sh = g.createRadialGradient(w / 2, 0, 2, w / 2, 0, w * .55);
    sh.addColorStop(0, 'rgba(40,35,28,.28)'); sh.addColorStop(1, 'rgba(40,35,28,0)');
    g.save(); g.translate(0, y1 + 2); g.scale(1, .14); g.fillStyle = sh; g.fillRect(0, -w * .55, w, w * 1.1); g.restore();

    poly(g, [[x0, y0], [x0 + d, y0 - d], [x1 + d, y0 - d], [x1, y0]], L.top);
    poly(g, [[x1, y0], [x1 + d, y0 - d], [x1 + d, y1 - d], [x1, y1]], L.side);
    poly(g, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], L.face);

    const t = w * .055, a = x0 + t, b = x1 - t, e = y0 + t, f = y1 - t, k = w * .085;
    poly(g, [[a, e], [b, e], [b - k, e + k], [a + k, e + k]], L.ceil);
    poly(g, [[a, e], [a + k, e + k], [a + k, f - k], [a, f]], L.wall);
    poly(g, [[b, e], [b, f], [b - k, f - k], [b - k, e + k]], L.wall);
    poly(g, [[a, f], [a + k, f - k], [b - k, f - k], [b, f]], L.floor);
    poly(g, [[a + k, e + k], [b - k, e + k], [b - k, f - k], [a + k, f - k]], L.back);

    const n = of(c).length;
    if (!n) return;
    const left = a + k * .45, right = b - k * .45, floor = f - k * .3;
    const base = (right - left) / 11;
    /* 球很多時逐級縮小，讓每一顆仍在箱子裡 */
    let r = base, balls = pile(n, left, right, floor, r);
    while (r > 1.5 && balls.some(p => p.y - r < e + k * .5)) { r *= .9; balls = pile(n, left, right, floor, r); }

    balls.forEach((p, i) => {
      let y = p.y;
      const isNew = falling != null && i === n - 1;
      if (isNew) y = r + 2 + (p.y - r - 2) * falling;
      else {
        g.fillStyle = 'rgba(0,0,0,.14)'; g.beginPath(); g.ellipse(p.x + r * .2, p.y + r * .3, r, r * .82, 0, 0, 7); g.fill();
      }
      sphere(g, p.x, y, r, L.ball);
    });
  }
  function drop(c) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { draw(c); return; }
    let start = null;
    draw(c, 0);
    requestAnimationFrame(function step(now) {
      if (start == null) start = now;
      const t = Math.min((now - start) / 1100, 1);
      /* 落下後輕輕彈一次 */
      const p = t < .75 ? Math.pow(t / .75, 2) : 1 - Math.sin((t - .75) / .25 * Math.PI) * .035;
      draw(c, t < 1 ? p : undefined);
      if (t < 1) requestAnimationFrame(step);
    });
  }

  /* ---------- 畫面 ---------- */
  function entry(r) {
    const b = el('button', 'entry'); b.type = 'button'; b.dataset.id = r.id;
    b.append(el('span', 'meta', showDate(r.date) + '　' + NAME[r.color]));
    b.append(el('span', 'clamp', r.text || '（沒有寫描述）'));
    if (r.feeling) b.append(el('span', 'feel clamp', '當時的感受：' + r.feeling));
    return b;
  }
  function timeline(host, list, emptyText) {
    host.textContent = '';
    if (!list.length) { host.append(el('p', 'empty', emptyText)); return; }
    let month = '', ol;
    for (const r of list) {
      const m = r.date.slice(0, 7);
      if (m !== month) {
        month = m;
        host.append(el('p', 'month', m.slice(0, 4) + ' 年 ' + Number(m.slice(5)) + ' 月'));
        ol = el('ol', 'line'); host.append(ol);
      }
      const li = el('li'), dot = el('i', 'ball ' + r.color); dot.setAttribute('aria-hidden', 'true');
      li.append(dot, entry(r)); ol.append(li);
    }
  }
  function render() {
    for (const c of ['black', 'white']) {
      const n = of(c).length;
      $('n-' + c).textContent = n + ' 顆';
      $('t-' + c).textContent = n + ' 顆';
      $('box-' + c).setAttribute('aria-label', '打開' + (c === 'black' ? '黑箱' : '白箱') + '，目前 ' + n + ' 顆球');
    }
    if (view === 'home') { for (const c of ['black', 'white']) if (pendingDrop !== c) draw(c); }
    if (view === 'records') {
      $('records-title').textContent = filter === 'black' ? '黑箱裡的紀錄' : filter === 'white' ? '白箱裡的紀錄' : '我的紀錄';
      all('[data-filter]').forEach(a => a.dataset.filter === filter ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
      timeline($('timeline'), sorted(records.filter(r => filter === 'all' || r.color === filter)), '這裡還沒有紀錄。想放的時候，再放就好。');
    }
    if (view === 'review') {
      timeline($('recent'), sorted(records).slice(0, 3), '還沒有紀錄。');
      const from = new Date(); from.setDate(from.getDate() - days + 1);
      const list = sorted(records.filter(r => r.date >= ymd(from) && r.date <= ymd(new Date())));
      timeline($('period'), list, '這段時間沒有紀錄。');
      if (list.length) $('period').prepend(el('p', 'small', '黑球 ' + list.filter(r => r.color === 'black').length + ' 顆，白球 ' + list.filter(r => r.color === 'white').length + ' 顆'));
      all('[data-days]').forEach(b => b.setAttribute('aria-pressed', Number(b.dataset.days) === days));
    }
  }
  function route() {
    const [v, f] = location.hash.slice(1).split('/');
    view = ['records', 'review', 'data'].includes(v) ? v : 'home';
    filter = f === 'black' || f === 'white' ? f : 'all';
    all('dialog[open]').forEach(d => d.close());
    all('[data-view]').forEach(s => s.hidden = s.dataset.view !== view);
    all('[data-nav]').forEach(a => a.dataset.nav === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    render(); window.scrollTo(0, 0);
  }

  let toastTimer;
  function toast(msg) {
    $('toast').textContent = msg; $('toast').classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').classList.remove('show'); $('toast').textContent = ''; }, 2600);
  }
  let onYes = null;
  function ask(msg, yes, fn) { $('a-msg').textContent = msg; $('a-yes').textContent = yes; onYes = fn; $('ask').showModal(); $('a-no').focus(); }
  $('a-no').onclick = () => $('ask').close();
  $('a-yes').onclick = () => { const f = onYes; $('ask').close(); if (f) f(); };

  /* ---------- 新增與修改 ---------- */
  function openEditor(c, rec) {
    color = c; editing = rec ? rec.id : null;
    const copy = COPY[c], src = rec || drafts[c] || { date: ymd(new Date()), text: '', feeling: '' };
    $('e-title').textContent = rec ? '修改這顆' + NAME[c] : copy.title;
    $('e-prompt').textContent = copy.prompt;
    $('f-text').placeholder = copy.ex;
    $('e-save').textContent = rec ? '儲存修改' : copy.save;
    $('f-date').value = src.date; $('f-text').value = src.text; $('f-feeling').value = src.feeling;
    $('e-error').textContent = '';
    $('editor').showModal();
  }
  const fields = () => ({ date: $('f-date').value, text: $('f-text').value.trim(), feeling: $('f-feeling').value.trim() });
  /* 沒放進箱子就關掉時，這次打開網頁期間先幫忙留著 */
  $('form').addEventListener('input', () => { if (!editing) drafts[color] = fields(); });
  $('form').addEventListener('submit', ev => {
    ev.preventDefault();
    const v = fields();
    if (!v.text && !v.feeling) { $('e-error').textContent = '寫下一點描述或感受，幾個字就可以。'; $('f-text').focus(); return; }
    if (!v.date) v.date = ymd(new Date());
    const now = Date.now(), id = editing;
    const ok = commit(list => {
      if (!id) return list.concat({ id: newId(), color, ...v, createdAt: now, updatedAt: now });
      return list.map(r => r.id === id ? { ...r, ...v, updatedAt: now } : r);
    });
    if (!ok) { $('e-error').textContent = '沒有存成功。請先把文字複製起來。'; return; }
    $('editor').close();
    if (id) { render(); toast('已儲存修改'); return; }
    delete drafts[color];
    const c = color;
    if (view !== 'home') { pendingDrop = c; history.pushState(null, '', '#home'); route(); pendingDrop = null; }
    else { pendingDrop = c; render(); pendingDrop = null; }
    $('box-' + c).scrollIntoView({ block: 'center' });
    drop(c);
    offerShare();
    toast(NAME[c] + '放進箱子了');
  });

  /* ---------- 單筆內容 ---------- */
  function openDetail(id) {
    const r = records.find(x => x.id === id);
    if (!r) return;
    openId = id;
    $('d-title').textContent = '一顆' + NAME[r.color];
    $('d-date').textContent = showDate(r.date);
    $('d-text').textContent = r.text || '（沒有寫描述）';
    $('d-feel-wrap').hidden = !r.feeling;
    $('d-feeling').textContent = r.feeling;
    $('detail').showModal();
  }
  $('d-edit').onclick = () => { const r = records.find(x => x.id === openId); $('detail').close(); if (r) openEditor(r.color, r); };
  $('d-delete').onclick = () => ask('刪除這筆紀錄？刪除後無法復原。', '刪除', () => {
    if (commit(list => list.filter(r => r.id !== openId))) { $('detail').close(); render(); toast('已刪除'); }
  });

  document.addEventListener('click', ev => {
    const t = ev.target.closest('[data-add],[data-close],[data-id],[data-days],[data-share]');
    if (!t) return;
    if (t.dataset.add) openEditor(t.dataset.add);
    else if (t.hasAttribute('data-close')) t.closest('dialog').close();
    else if (t.hasAttribute('data-share')) openShare();
    else if (t.dataset.id) openDetail(t.dataset.id);
    else { days = Number(t.dataset.days); render(); }
  });

  /* ---------- 分享：只傳工具連結與訊息，不讀取任何紀錄 ---------- */
  const SHARE_URL = 'https://wangchaowen12.github.io/irc-portal/two-boxes/';
  const SHARE_LINK = SHARE_URL + '?ref=friend';
  const SHARE_MSG = '我最近知道一個小工具「黑白雙箱」：不滿的時候放一顆黑球，感受到愛的時候放一顆白球，兩邊不需要一樣多。不用註冊，紀錄只留在自己的裝置上，覺得你可能也用得上。';
  const SEEN = 'irc-two-boxes-share-seen';
  const isFriend = /[?&]ref=friend(&|$)/.test(location.search);
  function seen() { try { return !!localStorage.getItem(SEEN); } catch (e) { return false; } }
  function setSeen() { try { localStorage.setItem(SEEN, '1'); } catch (e) { /* 記不住也沒關係 */ } }
  /* 投球之後才出現；朋友看到來源卡，自己使用的人看到分享卡 */
  function offerShare() {
    if (isFriend) $('bridge-card').hidden = false;
    else if (!seen()) $('share-card').hidden = false;
  }
  function openShare() {
    if (!$('share-msg').value) $('share-msg').value = SHARE_MSG;
    $('share-done').textContent = '';
    $('share').showModal();
    $('share-line').focus();
  }
  function sent() {
    setSeen(); $('share').close();
    $('share-main').hidden = true; $('share-thanks').hidden = false;
  }
  const fullText = () => $('share-msg').value.trimEnd() + '\n' + SHARE_LINK;
  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t);
    return new Promise((res, rej) => {
      const ta = el('textarea'); ta.value = t; $('share').append(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove();
      ok ? res() : rej();
    });
  }
  $('share-link').textContent = SHARE_URL.replace('https://', '');
  $('share-skip').onclick = () => { setSeen(); $('share-card').hidden = true; };
  $('share-line').onclick = () => { window.open('https://line.me/R/msg/text/?' + encodeURIComponent(fullText()), '_blank', 'noopener'); sent(); };
  $('share-copy').onclick = () => copyText(fullText()).then(
    () => { setSeen(); $('share-done').textContent = '已複製，可以貼給朋友。'; },
    () => { $('share-done').textContent = '沒有複製成功，請直接選取上面的訊息和連結來複製。'; });
  if (navigator.share) {
    $('share-native').hidden = false;
    $('share-native').onclick = () => navigator.share({ title: '黑白雙箱｜IRC', text: $('share-msg').value, url: SHARE_LINK }).then(sent, () => {});
  }

  /* ---------- 備份 ---------- */
  $('export').onclick = () => {
    load();
    let body;
    if (broken) { try { body = localStorage.getItem(KEY); } catch (e) { /* 無法讀取 */ } }
    else body = JSON.stringify({ app: 'two-boxes', version: 1, exportedAt: new Date().toISOString(), records }, null, 2);
    if (body == null) { toast('目前無法讀取資料'); return; }
    const a = el('a'); a.href = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
    a.download = 'two-boxes-backup-' + ymd(new Date()) + '.json';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  $('import').onchange = async ev => {
    const file = ev.target.files[0]; ev.target.value = '';
    if (!file) return;
    let incoming, total;
    try {
      const data = JSON.parse(await file.text());
      if (data.app !== 'two-boxes' || !Array.isArray(data.records)) throw new Error('not a backup');
      total = data.records.length;
      incoming = data.records.map(clean).filter(Boolean);
    } catch (e) { toast('讀不懂這個檔案，請選擇黑白雙箱的備份檔'); return; }
    let changed = 0;
    const ok = commit(list => {
      const map = new Map(list.map(r => [r.id, r]));
      for (const r of incoming) {
        const old = map.get(r.id);
        if (!old || r.updatedAt > old.updatedAt) { map.set(r.id, r); changed++; }
      }
      return [...map.values()];
    });
    if (!ok) return;
    render();
    toast('匯入了 ' + changed + ' 筆紀錄' + (total > incoming.length ? '，' + (total - incoming.length) + ' 筆格式不符' : ''));
  };
  $('wipe').onclick = () => {
    ask('要清除全部紀錄嗎？建議先下載備份。', '繼續', () => {
      ask('再確認一次：全部紀錄會永久刪除，無法復原。', '永久刪除', () => {
        try { localStorage.removeItem(KEY); } catch (e) { toast('清除失敗'); return; }
        delete drafts.black; delete drafts.white;
        load(); render(); toast('全部紀錄已清除');
      });
    });
  };

  window.addEventListener('hashchange', route);
  window.addEventListener('storage', () => { load(); render(); });
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (view === 'home') { draw('black'); draw('white'); } }, 120); });
  load(); route();
})();
