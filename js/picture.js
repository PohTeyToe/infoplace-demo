/* The post's picture: one dot for every invitation, around the lowest score invited.
   The same function draws the small one in the phone and the 1080 x 1350 download. */
(function (root) {
  'use strict';
  var Feed = root.Feed, W = 1080, H = 1350, CX = 540, CY = 652, HOLE = 172, EDGE = 428, FULL = 8500;
  var GOLD = Math.PI * (3 - Math.sqrt(5)), LEMON = '#ffe14d';

  function fit(ctx, text, weight, size, family, max) {
    do { ctx.font = weight + ' ' + size + 'px ' + family; size -= 2; } while (ctx.measureText(text).width > max && size > 24);
  }

  // rows: the draw, then the ones of its kind before it.
  // v says what has landed so far: { size, crs, dots, spin }. Every number is this draw's or a blank, never one in between.
  function draw(ctx, scale, rows, v) {
    var d = rows[0], last = rows.slice(0, 5).reverse();
    ctx.save(); ctx.scale(scale, scale);
    ctx.fillStyle = d.color; ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#fff'; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    ctx.font = '800 66px Archivo, sans-serif';
    var lines = [d.name];
    if (ctx.measureText(d.name).width > W - 144) { // long names take two lines
      var words = d.name.split(' '), a = words.shift();
      while (words.length && ctx.measureText(a + ' ' + words[0]).width < W - 144) a += ' ' + words.shift();
      lines = [a, words.join(' ')];
    }
    lines.forEach(function (l, i) { fit(ctx, l, 800, 66, 'Archivo, sans-serif', W - 144); ctx.fillText(l, 72, 124 + i * 70); });
    ctx.font = '500 42px Archivo, sans-serif'; ctx.fillText(Feed.sayDate(d.date), 72, 182 + (lines.length - 1) * 70);

    // Sunflower spacing: every dot gets the same room, so the ring's area is the size of the draw.
    var n = v.dots === undefined ? (v.size ? d.size : 0) : Math.round(v.dots), top = Math.max(FULL, d.size), c2 = (EDGE * EDGE - HOLE * HOLE) / top, r = Math.sqrt(c2) * 0.78;
    if (n < 40) r = 11; else if (n < 400) r = 5;
    var step = n < 400 ? Math.max(c2, r * r * 4) : c2;
    ctx.fillStyle = LEMON; ctx.beginPath();
    for (var i = 0; i < n; i++) {
      var rad = Math.sqrt(HOLE * HOLE + step * (i + 0.5)), a = i * GOLD + (v.spin || 0);
      var x = CX + rad * Math.cos(a), y = CY + rad * Math.sin(a);
      ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 6.2832);
    }
    ctx.fill();

    ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
    ctx.font = '800 138px ArchivoWide, Archivo, sans-serif'; if (v.crs) ctx.fillText(String(d.crs), CX, CY + 36); else blank(ctx, CX - 130, CY - 62, 260, 98);
    ctx.font = '600 36px Archivo, sans-serif'; ctx.fillText('lowest score', CX, CY + 88);

    ctx.textAlign = 'left';
    ctx.font = '800 112px ArchivoWide, Archivo, sans-serif'; if (v.size) ctx.fillText(Feed.commas(d.size), 72, 1222); else blank(ctx, 72, 1142, 300, 80);
    ctx.font = '600 38px Archivo, sans-serif'; ctx.fillText(d.size === 1 ? 'invitation, one dot' : 'invitations, one dot each', 72, 1278);

    if (last.length > 1 && v.crs) trend(ctx, last);
    ctx.restore();
  }

  function blank(ctx, x, y, w, h) { ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(x, y, w, h); ctx.fillStyle = '#fff'; }

  function trend(ctx, last) {
    var x0 = 660, x1 = 990, y0 = 1150, y1 = 1212, lo = Infinity, hi = -Infinity;
    last.forEach(function (d) { lo = Math.min(lo, d.crs); hi = Math.max(hi, d.crs); });
    var pts = last.map(function (d, i) {
      return [last.length === 1 ? x1 : x0 + (x1 - x0) * i / (last.length - 1), hi === lo ? (y0 + y1) / 2 : y1 - (d.crs - lo) / (hi - lo) * (y1 - y0), d.crs];
    });
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 6; ctx.lineJoin = 'round'; ctx.beginPath();
    pts.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.stroke();
    ctx.textAlign = 'center';
    pts.forEach(function (p, i) {
      var end = i === pts.length - 1;
      ctx.fillStyle = end ? LEMON : '#fff'; ctx.beginPath(); ctx.arc(p[0], p[1], end ? 15 : 9, 0, 6.2832); ctx.fill();
      ctx.font = (end ? '800' : '600') + ' 36px Archivo, sans-serif'; ctx.fillText(String(p[2]), p[0], 1278);
    });
  }

  function describe(rows) {
    var d = rows[0], last = rows.slice(0, 5);
    return d.name + ', ' + Feed.sayDate(d.date) + '. ' + Feed.commas(d.size) + ' invitations drawn as dots around the lowest score, ' + d.crs + '.' +
      (last.length > 1 ? ' Last ' + last.length + ' lowest scores: ' + last.map(function (x) { return x.crs; }).reverse().join(', ') + '.' : '');
  }

  root.Picture = { draw: draw, describe: describe, W: W, H: H };
})(this);
