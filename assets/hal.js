// HAL COFFEE LAB 感想の画面（紹介 → ①第一印象 → ②焙煎の記録 → 送信 → お礼）を動かす
// 回答は Google フォームの受け口（formResponse）へそのまま送る。届く先は今までと同じスプレッドシート
// ⚠️ Google は受け取ったかどうかを返さない（no-cors）。分かるのは「通信が切れた」ことだけなので、必須の確認はここでやる
(() => {
  const cfgEl = document.getElementById('hal-cfg');
  if (!cfgEl) return;
  const CFG = JSON.parse(cfgEl.textContent);
  const $ = id => document.getElementById(id);
  const VIEWS = ['v-lot', 'v-first', 'v-reveal', 'v-thanks'];
  const fFirst = $('f-first'), fSecond = $('f-second');
  const words = $('q-words');
  const DRAFT = 'hal-lab-draft-' + CFG.no;   // 書きかけを番号ごとに残す（LINE の中のブラウザは、アプリを切り替えると読み直すことがある）
  let sent = false;

  // 画面の切り替え：1枚だけ見せる。スマホの「戻る」で1つ前の画面にもどれるよう、履歴に積む
  function show(id, push = true) {
    if (sent) id = 'v-thanks';
    else if (id === 'v-reveal' && !words.value.trim()) id = 'v-first';   // 第一印象より先に記録は見せない
    VIEWS.forEach(v => { $(v).hidden = v !== id; });
    if (push) history.pushState({ v: id }, '');
    window.scrollTo(0, 0);
    const h = document.querySelector('#' + id + ' h1, #' + id + ' h2');
    if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  }
  history.replaceState({ v: 'v-lot' }, '');
  addEventListener('popstate', e => show((e.state && e.state.v) || 'v-lot', false));

  // 書きかけを残す・もどす
  const fields = () => [...fFirst.elements, ...fSecond.elements].filter(el => el.name);
  function save() {
    const d = {};
    fields().forEach(el => {
      if (el.type === 'radio') { if (el.checked) d[el.name] = el.value; }
      else if (el.type === 'checkbox') { d[el.name] = d[el.name] || []; if (el.checked) d[el.name].push(el.value); }
      else d[el.name] = el.value;
    });
    try { localStorage.setItem(DRAFT, JSON.stringify(d)); } catch (e) { /* 保存できない設定のブラウザでは残さない */ }
  }
  function restore() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(DRAFT) || 'null'); } catch (e) { /* 壊れていたら使わない */ }
    if (!d) return;
    fields().forEach(el => {
      const v = d[el.name];
      if (v == null) return;
      if (el.type === 'radio') el.checked = el.value === v;
      else if (el.type === 'checkbox') el.checked = v.includes(el.value);
      else el.value = v;
    });
  }

  // 飲んだ日の初期値は今日（書きかけがあればそちらを使う）
  const pad = n => String(n).padStart(2, '0');
  const today = new Date();
  $('q-date').value = today.getFullYear() + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate());
  restore();

  // 淹れ方の「その他」：選んだときだけ、何で淹れたかの欄を出す
  const otherText = $('q-brew-other-text');
  const syncOther = () => { otherText.hidden = !$('q-brew-other').checked; };
  fFirst.querySelectorAll('input[name="brew"]').forEach(r => r.addEventListener('change', syncOther));
  syncOther();

  // 欠点：「感じなかった」「わからない」を選んだら4つの欠点の印を外す。欠点を選んだらこの2つを外す
  const defectBoxes = [...fFirst.querySelectorAll('input[name="defect"]')];
  defectBoxes.forEach(box => box.addEventListener('change', () => {
    if (!box.checked) return;
    const isNone = box.hasAttribute('data-none');
    defectBoxes.forEach(other => {
      if (other !== box && (isNone || other.hasAttribute('data-none'))) other.checked = false;
    });
  }));   // 書きかけの保存は、このあと form の change で走る

  words.addEventListener('input', () => { if (words.value.trim()) $('e-words').hidden = true; });   // 書きはじめたら注意を消す
  fFirst.addEventListener('input', save);
  fFirst.addEventListener('change', save);
  fSecond.addEventListener('input', save);

  $('go-form').addEventListener('click', () => show('v-first'));
  $('back-first').addEventListener('click', () => show('v-first'));

  // ① → ②：「どんな味」だけは必須（いちばん欲しい情報）
  fFirst.addEventListener('submit', e => {
    e.preventDefault();
    const err = $('e-words');
    if (!words.value.trim()) { err.hidden = false; words.focus(); return; }
    err.hidden = true;
    show('v-reveal');
  });

  // 送信：Google フォームの問いの entry 番号に合わせて詰める（番号は build のたびにフォームから読み直している）
  fSecond.addEventListener('submit', async e => {
    e.preventDefault();
    if (!words.value.trim()) { show('v-first'); return; }
    const btn = $('send'), err = $('e-send');
    btn.disabled = true; btn.textContent = '送っています…'; err.hidden = true;

    const a = new FormData(fFirst), b = new FormData(fSecond), E = CFG.entries, p = new URLSearchParams();
    const put = (k, v) => { if (v != null && String(v).trim() !== '') p.append(E[k], String(v).trim()); };
    put('number', CFG.number);
    put('words', a.get('words'));
    ['like', 'acid', 'sweet', 'bitter'].forEach(k => put(k, a.get(k)));
    a.getAll('defect').forEach(v => p.append(E.defect, v));
    put('defectNote', a.get('defectNote'));
    const date = a.get('date');
    if (date) {
      const [y, m, d] = date.split('-');
      p.append(E.date + '_year', y); p.append(E.date + '_month', String(+m)); p.append(E.date + '_day', String(+d));
    }
    const brew = a.get('brew');
    if (brew === '__other__') {
      p.append(E.brew, '__other_option__');
      p.append(E.brew + '.other_option_response', (a.get('brewOther') || '').trim() || 'その他');
    } else put('brew', brew);
    put('name', a.get('name'));
    put('after', b.get('after'));
    p.append('pageHistory', CFG.pageHistory.join(','));   // 通った章の順（これが無いと、最後の章の答えが落ちる）

    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 20000);
    try {
      await fetch(CFG.action, { method: 'POST', mode: 'no-cors', body: p, signal: ctl.signal });
      sent = true;
      try { localStorage.removeItem(DRAFT); } catch (e2) { /* 消せなくても困らない */ }
      show('v-thanks');
    } catch (e2) {
      err.hidden = false;
      btn.disabled = false; btn.textContent = '送る';
    } finally {
      clearTimeout(timer);
    }
  });
})();
