// 最後の記念の1枚。ストーリーと同じ縦長（1080×1920）の画像を作る
window.makeCard = (() => {
  const W = 1080, H = 1920, X = 70, Y = 310, CW = W - X * 2, CH = 1340; // まわりの余白と、写真が入る部分
  const cache = {};
  const load = (src) => (cache[src] ||= new Promise((ok) => {
    const i = new Image(); i.onload = () => ok(i); i.onerror = () => { delete cache[src]; ok(null); }; i.src = src;
  }));
  const chars = (s) => (window.Intl && Intl.Segmenter ? [...new Intl.Segmenter('ja').segment(s)].map((x) => x.segment) : Array.from(s));
  // 右端まで書いてから折り返す。「、」などは行の頭に置かない
  const wrap = (c, s, max) => s.split('\n').flatMap((l) => {
    const out = [''];
    for (const ch of chars(l)) {
      const now = out[out.length - 1];
      if (now && c.measureText(now + ch).width > max && !'、。！？!?」』）)ー〜っゃゅょッャュョ'.includes(ch)) out.push(ch); else out[out.length - 1] += ch;
    }
    return out;
  });
  const cover = (c, img, x, y, w, h) => {
    const r = Math.max(w / img.naturalWidth, h / img.naturalHeight), sw = w / r, sh = h / r;
    c.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
  };
  return async ({ background, team, comment, facts }) => {
    const mincho = "'Shippori Mincho', 'Hiragino Mincho ProN', serif";
    const rows = comment.trim().split(/\s*\n\s*/), words = [...rows.slice(0, 5), rows.slice(5).join('　')].join('\n').trim(); // 6行まで。続きは最後の行につなげる
    const all = words + facts.flat().join('');
    const [bg, station, title, group] = await Promise.all([load(background), load('images/bg-cover.jpg'), load('images/title-cover.png'), team ? load(team) : null,
      document.fonts ? Promise.all([500, 700].map((n) => document.fonts.load(`${n} 40px 'Shippori Mincho'`, all))).catch(() => {}) : null]);
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
    const c = canvas.getContext('2d');
    c.fillStyle = '#fff9ef'; c.fillRect(0, 0, W, H);
    // まわりの余白は、表紙と同じ東京駅の写真。上の余白に丸屋根が見える位置で切り取る
    if (station) c.drawImage(station, 706, 484, 482, 857, 0, 0, W, H);
    c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 50; c.fillStyle = '#fff9ef'; c.fillRect(X - 8, Y - 8, CW + 16, CH + 16); c.shadowBlur = 0;
    c.save(); c.beginPath(); c.rect(X, Y, CW, CH); c.clip();
    c.fillStyle = '#0d2329'; c.fillRect(X, Y, CW, CH);
    if (bg) cover(c, bg, X, Y, CW, CH);
    const shade = c.createLinearGradient(0, Y, 0, Y + CH);
    (group ? [[0, .72], [.3, .42], [.52, .42], [.78, .8], [1, .88]] : [[0, .4], [.25, .5], [.6, .55], [.8, .72], [1, .86]]).forEach(([at, a]) => shade.addColorStop(at, `rgba(8,20,24,${a})`));
    c.fillStyle = shade; c.fillRect(X, Y, CW, CH);

    // タイトル
    const tw = 800, th = title ? tw * title.naturalHeight / title.naturalWidth : 0;
    c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 20;
    const heading = (y) => title && c.drawImage(title, (W - tw) / 2, y, tw, th);
    if (group) heading(Y + 50);
    const top = Y + 50 + th + 40;

    // 日付・クリア時間・ヒント（下から積む）
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    let bottom = Y + CH - 60;
    const col = (CW - 80) / facts.length;
    let size = 42; do { c.font = `700 ${size}px ${mincho}`; size -= 1; } while (facts.some(([, v]) => c.measureText(v).width > col - 22) && size > 24);
    const big = c.font;
    facts.forEach(([name, value], i) => {
      const x = X + 40 + col * (i + .5);
      c.font = `500 27px ${mincho}`; c.fillStyle = '#ffd89a'; c.fillText(name, x, bottom - 62);
      c.font = big;
      c.fillStyle = '#fff'; c.fillText(value, x, bottom);
    });
    c.shadowBlur = 0; c.fillStyle = 'rgba(255,216,154,.7)'; c.fillRect(X + 60, bottom - 122, CW - 120, 2);
    bottom -= 122 + 40;

    // 感想。集合写真がないときは真ん中に置き、タイトルをそのすぐ上に下げる
    let above = Y + (CH - 182) / 2 + th / 2; // 感想もないときは、タイトルが真ん中
    if (words) {
      let size = 40, l; const max = group ? 300 : 460;
      do { c.font = `500 ${size}px ${mincho}`; l = wrap(c, words, CW - 140); size -= 2; } while (l.length * (size + 2) * 1.65 > max && size > 18);
      const line = (size + 2) * 1.65, w = Math.max(...l.map((t) => c.measureText(t).width)), x = (W - Math.min(w, CW - 140)) / 2;
      if (!group) { bottom = Y + CH / 2 + l.length * line / 2; above = bottom - l.length * line - 70; }
      c.textAlign = 'left'; c.fillStyle = '#fff'; c.shadowBlur = 14;
      l.forEach((t, i) => c.fillText(t, x, bottom - (l.length - 1 - i) * line - 12));
      bottom -= l.length * line + 34;
    }

    if (!group) { c.shadowBlur = 20; heading(above - th); }

    // 集合写真。形はそのまま、空いているところに入る大きさで
    if (group) {
      const edge = 16, r = Math.min((CW - 120 - edge * 2) / group.naturalWidth, (bottom - top - edge * 2) / group.naturalHeight);
      const w = group.naturalWidth * r, h = group.naturalHeight * r, x = (W - w) / 2, y = top + (bottom - top - h) / 2;
      c.shadowBlur = 30; c.fillStyle = '#fdfbf6'; c.fillRect(x - edge, y - edge, w + edge * 2, h + edge * 2);
      c.shadowBlur = 0; c.drawImage(group, x, y, w, h);
    }
    c.restore();
    return new Promise((ok, ng) => canvas.toBlob((b) => (b ? ok(b) : ng(new Error('image'))), 'image/jpeg', 0.92));
  };
})();
