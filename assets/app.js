// 参加者の画面。進み具合と写真は、このスマホのブラウザの中だけに保存する
(() => {
  const G = window.GAME;
  const $ = (id) => document.getElementById(id);
  const app = $('app');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const text = (s) => esc(s).replace(/\n/g, '<br>');
  // 1行ずつ左端をそろえて並べる。どの行も右端まで書いてから折り返す
  // 「一枚」「2人」や写真家の名前は切らない。最後の行が1文字だけになるときは、最後の2文字をまとめて次の行へ送る
  const lines = (s) => String(s ?? '').split('\n').map((l) => {
    const t = l.replace(/([一0-9])(?=[0-9通枚人回年月])/g, '$1\u2060').replace(/遠藤一会|遠藤/g, (n) => [...n].join('\u2060'));
    const m = t.match(/^(.*?)((?:[^、。！？」\u2060](?:\u2060[^、。！？」\u2060])*){2}[、。！？」]*)$/);
    return `<span class="ln">${!t ? '<br>' : m ? `${esc(m[1])}<span class="end">${esc(m[2]).replace(/」$/, '<span class="close">」</span>')}</span>` : esc(t)}</span>`;
  }).join('');
  const params = new URLSearchParams(location.search);
  const PREVIEW = params.has('preview'); // 制作用。何も保存しない

  const STEPS = G.steps;
  const person = (id) => G.people.find((p) => p.id === id);

  // ---------- 保存 ----------
  const notice = (m) => { $('notice').textContent = m || ''; $('notice').hidden = !m; };
  // 番号でなく画面の名前で覚える（画面を足したり減らしたりしても、同じ画面から続けられる）
  const stepId = (s) => [s.type, s.no || s.key || s.person || s.name].join(':');
  const saveStep = () => { if (!PREVIEW) try { localStorage.setItem('finder5w_step', stepId(STEPS[step])); } catch (e) { /* 保存できなくても続ける */ } };
  let step = 0;
  const photos = {}; // 'team'・'walk'・'city'・容疑者の id → 画像のURL
  const openDb = () => new Promise((ok, ng) => {
    const q = indexedDB.open('finder5w', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('photos');
    q.onsuccess = () => ok(q.result); q.onerror = () => ng(q.error);
  });
  const savePhoto = async (key, blob) => {
    const db = await openDb();
    await new Promise((ok, ng) => { const t = db.transaction('photos', 'readwrite'); t.objectStore('photos').put(blob, key); t.oncomplete = ok; t.onerror = t.onabort = () => ng(t.error); });
    db.close();
  };
  const loadPhotos = async () => {
    const db = await openDb();
    await new Promise((ok, ng) => {
      const q = db.transaction('photos').objectStore('photos').openCursor();
      q.onsuccess = () => { const c = q.result; if (c) { photos[c.key] = URL.createObjectURL(c.value); c.continue(); } else ok(); };
      q.onerror = () => ng(q.error);
    });
    db.close();
  };

  // 長い辺を1600pxに縮める
  const shrink = (file) => new Promise((ok, ng) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const r = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * r); c.height = Math.round(img.naturalHeight * r);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? ok(b) : ng(new Error('image'))), 'image/jpeg', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); ng(new Error('image')); };
    img.src = url;
  });

  // ---------- 部品 ----------
  // はじめるを押した時刻と、写真展に着いた時刻。クリア時間に使う
  const memo = {};
  const keep = (k, v) => { memo[k] = v; if (!PREVIEW) try { if (v === null) localStorage.removeItem(`finder5w_${k}`); else localStorage.setItem(`finder5w_${k}`, v); } catch (e) { /* 保存できなくても続ける */ } };
  const recall = (k) => { if (memo[k] === undefined && !PREVIEW) try { memo[k] = localStorage.getItem(`finder5w_${k}`); } catch (e) { /* 記録なし */ } return memo[k] ?? null; };
  // 間違えた回数（謎の答えと、人を選ぶ画面）
  const missed = () => keep('miss', (+recall('miss') || 0) + 1);
  // 今の画面の写しを上に重ねて、動かしながら次の画面を出す
  const cross = (name, back, front, time) => {
    const old = document.createElement('div'), top = ($('bar').hidden ? 0 : $('bar').offsetHeight) - scrollY;
    app.querySelectorAll('input').forEach((x) => x.toggleAttribute('checked', x.checked));
    old.className = name; old.inert = true;
    old.innerHTML = `${back}<main style="top:${top}px;transform-origin:50% ${innerHeight * .45 - top}px">${app.innerHTML.replace(/ (id|name|for)="[^"]*"/g, '')}</main>${front}`;
    document.body.append(old);
    // 次の画面の並べ方に引っぱられて写しがずれないよう、今の並べ方のまま固める
    const copy = old.querySelector('main'), css = getComputedStyle(app);
    ['minHeight', 'paddingBottom', 'alignContent'].forEach((k) => { copy.style[k] = css[k]; });
    document.body.classList.add(`${name}ing`);
    setTimeout(() => { old.remove(); document.body.classList.remove(`${name}ing`); }, time);
  };
  // その人の影がグワッと迫ってきて切り替わる
  const burst = (id) => cross('burst', '', `<div class="glow"></div><img src="images/${id}-shadow.svg" alt="">`, 3300);
  const go = (n) => {
    const leaving = step === 0 && n > 0;
    // 途中で表紙まで戻っても、写真を撮り始めていれば時刻は測り直さない
    if (leaving && !(photos.team && recall('start'))) { keep('start', Date.now()); keep('end', null); keep('miss', 0); }
    if (leaving) cross('melt', '<div class="melt-bg"></div>', '', 2700); // 表紙からは、ゆっくり溶ける
    else if (n > step && STEPS[n].enter === 'burst') burst('deshi');
    else if (n > step && STEPS[n].enter === 'warm') cross('warm', '<div class="warm-bg"></div>', '<div class="light"></div>', 3900);
    step = n;
    if (STEPS[step].type === 'show' && !recall('end')) keep('end', Date.now());
    saveStep(); render();
  };
  const next = () => go(Math.min(step + 1, STEPS.length - 1));
  // 表記のゆれをそろえる
  const norm = (s) => String(s).normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[\s、。,.・!?「」]/g, '');
  // 5人のシルエット（images/容疑者の id.svg）
  const face = (id) => `<img class="face" src="images/${id}.svg" width="200" height="220" alt="">`;
  const say = (name, body) => {
    const p = G.people.find((x) => x.name === name);
    return `<blockquote>${p ? face(p.id) : ''}<b>${lines(name)}</b><p><i>「</i>${lines(`${body}」`)}</p></blockquote>`;
  };
  const part = (p) => {
    if (p.hand) return `<article class="letter"><img class="hand" src="${p.hand}" width="889" height="3241" alt="${esc(`${p.letter}\n${p.from}`)}"></article>`;
    if (p.letter) return `<article class="letter"><p>${lines(p.letter)}</p>${p.from ? `<p class="from">${esc(p.from)}</p>` : ''}</article>`;
    if (p.say) return say(p.name, p.say);
    if (p.big) return `<p class="big">${lines(p.big)}</p>`;
    if (p.image) return `<div class="frame"><img src="${esc(p.image)}" alt="${esc(p.alt)}"></div>`;
    if (p.envelope) return `<div class="envelope" aria-hidden="true"><svg viewBox="0 0 180 120"><rect x="1" y="1" width="178" height="118" rx="3" fill="#e6d2a6" stroke="#a98a58"/><path d="M2 118 68 58M178 118 112 58" fill="none" stroke="#b99a66"/><path d="M2 2 90 74 178 2Z" fill="#f0dfb9" stroke="#a98a58" stroke-linejoin="round"/><circle cx="90" cy="70" r="13" fill="#8f2f22"/><circle cx="90" cy="70" r="8.5" fill="none" stroke="#c4614f" stroke-width="1.5"/><path d="M112 100c5-9 8-9 7-2s5 3 8-3 6-2 5 3 6 2 9-3 6 0 6 3 6 1 10-3" fill="none" stroke="#3a2614" stroke-width="1.8" stroke-linecap="round"/></svg></div>`;
    if (p.suspects) return `<section class="card suspects"><h2>${esc(p.suspects)}</h2><ul>${G.listOrder.map((id) => [...G.people, ...G.others].find((x) => x.id === id)).map((x) => `<li>${face(x.id)}<span>${lines(x.name)}</span></li>`).join('')}</ul></section>`;
    return `<p class="tell">${lines(p.text)}</p>`;
  };
  const parts = (list) => list.map(part).join('');
  const heading = (t) => (t ? `<h1 class="title">${lines(t)}</h1>` : '');
  // 話を聞く相手と、向かう場所
  const meet = (p) => `<section class="meet">${face(p.id)}<dl><dt>話を聞く相手</dt><dd>${lines(p.name)}</dd><dt>向かう場所</dt><dd>${lines(p.place)}</dd></dl>
    <a class="sub" target="_blank" rel="noopener" href="${esc(p.map.startsWith('https:') ? p.map : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.map)}`)}">地図で開く</a></section>`;
  const uploader = (button) => `<section class="card">
      <label class="file"><span id="pre"></span><span class="sub" id="pick"></span><input id="file" type="file" accept="image/*"></label>
      <p id="result" class="result" role="status"></p></section>
    <button class="main" id="go" data-label="${esc(button)}"></button>`;
  // 写真を載せるまで次へ進めない
  const bindUpload = (key) => {
    const show = () => {
      const has = !!photos[key];
      $('pre').innerHTML = has ? `<img class="figure" src="${esc(photos[key])}" alt="載せた写真">` : '<span class="blank">ここに写真が入ります</span>';
      $('pick').textContent = has ? '別の写真に変える' : '写真を載せる';
      $('go').disabled = !has;
      $('go').textContent = has ? $('go').dataset.label : '写真を載せると進めます';
    };
    const at = step;
    $('file').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      const result = $('result');
      result.textContent = '写真を読み込んでいます…';
      let blob;
      try { blob = await shrink(f); } catch (err) { result.textContent = 'この写真は読み込めませんでした\n別の写真を選んでください'; return; }
      photos[key] = URL.createObjectURL(blob);
      if (!PREVIEW) try { await savePhoto(key, blob); } catch (err) { notice('写真を保存できませんでした\nこの画面を閉じると写真が消えるので、開いたままにしてください'); }
      windows();
      if (step === at) { $('result').textContent = ''; show(); }
    };
    show();
  };
  const shot = (key, alt) => (photos[key] ? `<button type="button" class="shot"><img src="${esc(photos[key])}" alt="${esc(alt)}"></button>` : '');
  // ヒントは全部で1回だけ。使った case の番号を覚えておく
  let hintUsed = 0;
  if (!PREVIEW) try { hintUsed = +localStorage.getItem('finder5w_hint') || 0; } catch (e) { /* 使っていない扱い */ }
  const useHint = (no) => { hintUsed = no; if (!PREVIEW) try { localStorage.setItem('finder5w_hint', no); } catch (e) { /* 保存できなくても続ける */ } };

  const views = {
    cover() {
      app.innerHTML = `<section class="cover"><h1><img src="images/title-cover.png" alt="${esc(G.title)}"></h1><button class="main" id="go">はじめる</button>
        <p class="note">答えと写真は、このスマホの中にだけ残ります<br>最後まで同じブラウザで開いてください</p></section>`;
    },
    story(s) { app.innerHTML = `${heading(s.title)}${parts(s.parts)}<button class="main" id="go">${esc(s.button)}</button>`; },
    puzzle(s) {
      const nos = [].concat(s.no), solved = new Set();
      app.innerHTML = `<h1 class="why">${esc(s.why || G.why)}</h1>${parts(s.parts || [])}${nos.map((no) => `<section class="case" data-no="${no}">
        <img class="nazo" src="images/case${no}.jpg?v=5" width="1080" height="1080" alt="case ${no}　${esc(G.puzzles[no].alt)}">
        <div class="card"><form><label for="answer${no}">case ${no} の答え</label><div class="row"><input id="answer${no}" autocomplete="off" autocapitalize="off" enterkeyhint="done"><button class="main">判定</button></div></form>
          <p class="result" role="status"></p></div>
        <div class="hint"></div></section>`).join('')}`;
      const boxes = [...app.querySelectorAll('.case')];
      const showHint = (box, asking) => {
        const no = +box.dataset.no, h = box.querySelector('.hint');
        if (hintUsed === no) h.innerHTML = `<img class="nazo" src="images/case${no}-hint.jpg?v=5" width="1080" height="1080" alt="ヒント">`;
        else if (solved.has(no)) h.innerHTML = '';
        else if (hintUsed) h.innerHTML = `<p class="used">ヒントは case ${hintUsed} で使いました</p>`;
        else if (asking) {
          h.innerHTML = '<section class="card"><p>' + lines('ヒントを見られるのは、最後の問いまでを通して1回だけです\nここで使いますか？') + '</p><div class="two"><button type="button" class="sub">やめておく</button><button type="button" class="main">ここで使う</button></div></section>';
          h.querySelector('.main').onclick = () => { useHint(no); boxes.forEach((b) => showHint(b)); };
          h.querySelector('.sub').onclick = () => showHint(box);
        } else {
          h.innerHTML = '<button type="button" class="sub">ヒントを見る（1回だけ）</button>';
          h.querySelector('.sub').onclick = () => showHint(box, true);
        }
      };
      boxes.forEach((box) => {
        const no = +box.dataset.no, input = box.querySelector('input'), result = box.querySelector('.result');
        showHint(box);
        box.querySelector('form').onsubmit = (e) => {
          e.preventDefault();
          const v = norm(input.value);
          if (!v || !G.puzzles[no].answers.some((a) => norm(a) === v)) { if (v) missed(); result.textContent = v ? '違うようだ\nもう一度、考えてみよう' : '答えを入力してください'; return; }
          solved.add(no);
          if (solved.size === nos.length) { next(); return; }
          input.disabled = true; box.querySelector('form .main').hidden = true;
          result.textContent = '正解！　もうひとつの謎も解こう';
          showHint(box);
        };
      });
    },
    photo(s) {
      app.innerHTML = `${s.meet ? meet(person(s.person)) : ''}${parts(s.parts)}${uploader(s.button)}`;
      bindUpload(s.key);
    },
    visit(s) {
      const p = person(s.person);
      app.innerHTML = `${s.noMeet ? '' : meet(p)}${say(p.name, p.talk)}<p class="tell">${lines('この場所に立ち、同じ景色を写真に撮ってきてほしい')}</p>${uploader('次へ')}`;
      bindUpload(p.id);
    },
    after(s) {
      const p = person(s.person);
      app.innerHTML = `${p.before ? `<p class="tell">${lines(p.before)}</p>` : ''}${say(p.name, p.after + (p.next ? `\n${p.next}` : ''))}<button class="main" id="go">${esc(s.button || '次へ')}</button>`;
    },
    pick(s) {
      const many = s.count > 1, who = s.who ? s.who.map(person) : G.people;
      // parts があるときは、その言葉の下で選ぶ。ないときは、5人の写真と証言を見返して選ぶ
      app.innerHTML = `${heading(s.title)}${s.parts ? parts(s.parts) : ''}<p class="tell">${lines(s.text)}</p>
        ${s.parts ? '' : G.people.map((p) => `<section class="compare">${shot(p.id, `${p.place}で撮った写真`)}${say(p.name, p.talk)}</section>`).join('')}
        <section class="card"><form id="form"><fieldset class="choices"><legend${s.ask ? '' : ' class="sr"'}>${esc(s.ask || s.text)}</legend>${who.map((p) => `<label><input type="${many ? 'checkbox' : 'radio'}" name="who" value="${esc(p.id)}">${face(p.id)}<span>${lines(p.name)}</span></label>`).join('')}</fieldset>
          <p id="result" class="result" role="status"></p><button class="main">${esc(s.button)}</button></form></section>`;
      $('form').onsubmit = (e) => {
        e.preventDefault();
        const v = new FormData(e.target).getAll('who');
        if (v.length !== s.count) $('result').textContent = `${s.count}人選んでください`;
        else if (v.every((id) => s.answers.includes(id))) next();
        else {
          missed();
          if (!s.wrongSay) { $('result').textContent = s.wrong; return; }
          // 選ばれた人が怒る。「戻る」で選ぶ画面へ
          const w = s.wrongSay;
          burst(w.person);
          document.body.dataset.bg = 'night'; document.body.dataset.type = 'story'; $('bar').hidden = true;
          app.innerHTML = `${say(person(w.person).name, w.say)}<button class="main" id="go">${esc(w.button)}</button>`;
          $('go').onclick = render;
          scrollTo(0, 0);
        }
      };
    },
    show(s) {
      const hang = (img, caption) => (img ? `<figure>${img}<figcaption>${text(caption)}</figcaption></figure>` : '');
      const work = (w) => hang(`<button type="button" class="shot"><img src="${esc(w.src)}" alt="${esc(w.caption)}"></button>`, w.caption);
      app.innerHTML = `<section class="show"><h1 class="sr">写真展　${esc(s.title)}</h1>
        <div class="pairs works">${s.works.map(work).join('')}</div>
        <div class="mine">${G.people.map((p) => hang(shot(p.id, `${p.place}で撮った写真`), p.place)).join('')}
        ${hang(shot('walk', s.walk), s.walk)}${hang(shot('city', s.city), s.city)}${hang(shot('team', s.team), s.team)}</div>
        <div class="last">${work(s.last)}</div>
        <p class="plate">${lines(s.text)}</p></section><button class="main" id="go">${esc(s.button)}</button>`;
    },
    // ストーリーに載せられる記念の1枚
    card(s) {
      const start = +recall('start'), end = +recall('end') || Date.now(), day = new Date(end), min = Math.max(1, Math.round((end - start) / 60000));
      const facts = [['日付', `${day.getFullYear()}.${day.getMonth() + 1}.${day.getDate()}`]];
      if (PREVIEW) facts.push(['クリア時間', '2時間40分']);
      else if (start) facts.push(['クリア時間', `${min >= 60 ? `${Math.floor(min / 60)}時間` : ''}${min % 60 || min < 60 ? `${min % 60}分` : ''}`]);
      facts.push(['ヒント使用', hintUsed ? 'あり' : 'なし']);
      facts.push(['間違えた回数', `${+recall('miss') || 0}回`]);
      const withTeam = recall('team') !== 'off', own = !!photos.card && recall('pick') === 'own';
      const radio = (name, value, on, label) => `<label><input type="radio" name="${name}" value="${value}"${on ? ' checked' : ''}>${label}</label>`;
      app.innerHTML = `<img class="keepsake" id="card" width="1080" height="1920" alt="記念の一枚">
        <section class="card made"><label for="comment">感想</label><textarea id="comment" rows="3" maxlength="100" placeholder="100文字まで">${esc(recall('comment') || '')}</textarea>
          <fieldset class="choices two"><legend>集合写真</legend>${radio('team', 'on', withTeam, '入れる')}${radio('team', 'off', !withTeam, '入れない')}</fieldset>
          <fieldset class="choices two" id="which"><legend>入れる写真</legend>${radio('pick', 'default', !own, 'このまま')}${radio('pick', 'own', own, '自分で選ぶ')}</fieldset>
          <label class="file" id="own"><span class="sub" id="pick"></span><input id="file" type="file" accept="image/*"></label>
          <button type="button" class="main" id="save" disabled>画像を保存・シェアする</button><p class="result" id="result" role="status"></p></section>`;
      const img = $('card'), save = $('save');
      let turn = 0, timer, file, url;
      const chosen = (name) => app.querySelector(`[name=${name}]:checked`).value;
      // 「入れる」のときだけ写真を選べる。「自分で選ぶ」のときは、写真を選ぶボタンも出す
      const options = () => {
        $('which').hidden = chosen('team') === 'off';
        $('own').hidden = chosen('team') === 'off' || chosen('pick') !== 'own';
        $('pick').textContent = photos.card ? '別の写真に変える' : '写真を選ぶ';
      };
      const draw = async () => {
        const mine = ++turn;
        try {
          const blob = await makeCard({ background: photos.city || 'images/bg-cover.jpg', team: chosen('team') === 'off' ? null : (chosen('pick') === 'own' && photos.card) || s.team, comment: $('comment').value, facts });
          if (mine !== turn || !img.isConnected) return;
          file = new File([blob], 'nazotoki-meet.jpg', { type: 'image/jpeg' });
          const old = url; url = URL.createObjectURL(blob); img.src = url; save.disabled = false;
          if (old) setTimeout(() => URL.revokeObjectURL(old), 1000);
        } catch (e) { if (mine === turn && img.isConnected) $('result').textContent = '画像を作れませんでした\nページを読み込み直してください'; }
      };
      $('comment').oninput = () => { keep('comment', $('comment').value); save.disabled = true; clearTimeout(timer); timer = setTimeout(draw, 300); };
      app.querySelectorAll('[name=team], [name=pick]').forEach((x) => {
        x.onchange = () => {
          keep(x.name, x.value); options(); save.disabled = true; draw();
          if (x.name === 'pick' && x.value === 'own' && !photos.card) $('file').click();
        };
      });
      $('file').onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        const result = $('result');
        result.textContent = '写真を読み込んでいます…'; save.disabled = true;
        let blob;
        try { blob = await shrink(f); } catch (err) { result.textContent = 'この写真は読み込めませんでした\n別の写真を選んでください'; draw(); return; }
        photos.card = URL.createObjectURL(blob);
        if (!PREVIEW) try { await savePhoto('card', blob); } catch (err) { /* 保存できなくても、この画面では使える */ }
        if (!img.isConnected) return;
        result.textContent = ''; options(); draw();
      };
      save.onclick = async () => {
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
        }
        const a = document.createElement('a'); a.href = url; a.download = file.name; a.click();
      };
      options();
      draw();
    },
  };

  // 駅舎の窓。5つの場所の写真を載せると明かりがつく
  const windows = () => {
    // 「捜査を始める」を押すまでは出さない
    $('windows').hidden = step <= STEPS.findIndex((s) => s.key === 'team');
    // 色が変わるのは、今の容疑者の数字だけ（途中の休憩では、直前の容疑者のまま）
    const now = STEPS[step].person || (STEPS.slice(step).some((s) => s.person) && (STEPS.slice(0, step).reverse().find((s) => s.person) || {}).person);
    $('windows').innerHTML = G.people.map((p, i) => `<i${now === p.id ? ' class="lit"' : ''}>${i + 1}</i>`).join('');
  };
  const render = () => {
    const cur = STEPS[step];
    document.body.dataset.bg = cur.bg;
    document.body.dataset.type = cur.type;
    $('bar').hidden = cur.type === 'cover';
    $('back').hidden = step < 1;
    windows();
    views[cur.type](cur);
    // 次の画面の画像を先に読んでおく
    if ((STEPS[step + 1] || {}).type === 'show') new Image().src = 'images/bg-gallery.jpg';
    if ((STEPS[step + 1] || {}).enter === 'burst') new Image().src = 'images/deshi-shadow.svg';
    // 手書きの手紙の画像は、前の画面で読み込んでおく
    const hand = ((STEPS[step + 1] || {}).parts || []).find((p) => p.hand);
    if (hand) new Image().src = hand.hand;
    if (cur.wrongSay) new Image().src = `images/${cur.wrongSay.person}-shadow.svg`;
    if (cur.type === 'cover') new Image().src = 'images/bg-building.jpg';
    ((STEPS[step + 1] || {}).parts || []).forEach((p) => { if (p.image) new Image().src = p.image; });
    if ($('go')) $('go').onclick = next;
    scrollTo(0, 0);
  };
  $('back').onclick = () => go(step - 1);

  document.addEventListener('click', (e) => {
    const b = e.target.closest('.shot');
    if (b) { $('zoom').className = b.closest('.show') ? 'framed' : ''; $('zoom').querySelector('img').src = b.querySelector('img').src; $('zoom').showModal(); }
    else if (e.target.closest('#zoom')) $('zoom').close();
  });

  (async () => {
    if (PREVIEW) {
      step = Math.min(+params.get('preview') || 0, STEPS.length - 1);
      const sample = ['station', 'street', 'building'];
      STEPS.slice(0, step).forEach((x, i) => { const key = x.type === 'photo' ? x.key : x.type === 'visit' && x.person; if (key) photos[key] = `images/bg-${sample[i % 3]}.jpg`; });
    } else {
      try { step = Math.max(STEPS.findIndex((s) => stepId(s) === localStorage.getItem('finder5w_step')), 0); } catch (e) { /* 最初から */ }
      try { await loadPhotos(); } catch (e) { notice('このブラウザでは写真を残せません\nプライベートモードを切って、開き直してください'); }
    }
    render();
  })();
})();
