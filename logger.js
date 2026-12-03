// Poker Journal phone logger (3.20.3: thumb layout, bb or money amounts, any size by hand, rake): log a live hand by taps only.
// Cards: tap a rank, then a suit. Seats: the table's positions. Action: one tap per player, in order; the logger moves to the
// next player and the next street by itself. Board: two taps a card, or texture tags if you only remember its shape.
// Saved hands become a PokerStars-style hand history (_raw) in the bundle, so the journal can replay and grade them.
(function () {
  'use strict';
  var R = '23456789TJQKA'.split('').reverse(), S = [['s', '♠'], ['h', '♥'], ['d', '♦'], ['c', '♣']];
  var P6 = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'], P9 = ['UTG', 'UTG+1', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
  var LOGO = '<svg class="oum-logo" viewBox="0 0 32 32" aria-label="Oddly Useful Media"><rect width="32" height="32" rx="8" fill="#5b4cf0"/><circle cx="14" cy="18" r="7" fill="none" stroke="#fff" stroke-width="3"/><circle cx="24.5" cy="7.5" r="3.6" fill="#ffc94d"/></svg>';
  var TEX = ['Dry', 'Wet', 'Paired', 'Monotone', 'Two-tone', 'Rainbow', 'Connected', 'High', 'Low'];
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function r2(x) { return Math.round(x * 100) / 100; }
  function r4(x) { return Math.round(x * 1e4) / 1e4; }
  function card(c, big) { var b = big ? ' big' : ''; if (!c) return '<span class="cd blank' + b + '">?</span>'; var s = c[1], red = s === 'h' || s === 'd', su = (S.find(function (x) { return x[0] === s; }) || ['', ''])[1]; return big ? '<span class="cd big' + (red ? ' red' : '') + '"><b>' + c[0] + '</b><i>' + su + '</i></span>' : '<span class="cd' + (red ? ' red' : '') + '">' + c[0] + su + '</span>'; }

  // ---------- the betting engine (amounts in big blinds)
  function seatsFor(n) { return n === 9 ? P9.slice() : P6.slice(); }
  function newHand(o) {
    var seats = seatsFor(o.max || 6), st = o.stack || 100;
    var h = { v: 2, at: Date.now(), max: o.max || 6, pos: o.pos || 'BTN', cards: [], seats: seats, stack: st, board: [], tex: [], acts: [], street: 'P', done: false, flag: false, note: '', result: null, shown: {} };
    h.live = {}; seats.forEach(function (p) { h.live[p] = { in: true, put: 0, tot: 0, allin: false }; });
    h.live.SB.put = 0.5; h.live.SB.tot = 0.5; h.live.BB.put = 1; h.live.BB.tot = 1; h.bet = 1; h.lastRaise = 1; h.toAct = order(h, 'P'); h.acted = {};
    return h;
  }
  function order(h, street) { var s = h.seats; var base = street === 'P' ? s : s.slice(s.indexOf('SB')).concat(s.slice(0, s.indexOf('SB'))); return base.filter(function (p) { return h.live[p].in && !h.live[p].allin; }); }
  function actor(h) { return h.toAct[0]; }
  function inHand(h) { return h.seats.filter(function (p) { return h.live[p].in; }); }
  function pot(h) { return r2(h.seats.reduce(function (a, p) { return a + h.live[p].tot; }, 0)); }
  function act(h, a, to) {
    var p = actor(h); if (!p || h.done) return; var L = h.live[p], left = h.stack - L.tot;
    if (a === 'fold') { L.in = false; }
    else if (a === 'check') { if (L.put < h.bet) return; }
    else if (a === 'call') { var add = Math.min(h.bet - L.put, left); L.put = r2(L.put + add); L.tot = r2(L.tot + add); if (L.tot >= h.stack) L.allin = true; }
    else { // bet or raise to "to" (all-in when to >= stack)
      to = Math.min(r2(to), r2(L.put + left)); if (to <= h.bet) return act(h, 'call');
      var add2 = r2(to - L.put); h.lastRaise = Math.max(h.lastRaise, r2(to - h.bet)); h.bet = to; L.put = to; L.tot = r2(L.tot + add2); if (L.tot >= h.stack) L.allin = true;
      h.acted = {}; // everyone else acts again
    }
    h.acts.push({ st: h.street, p: p, a: a === 'raise' && L.allin ? 'allin' : a, to: a === 'raise' || a === 'bet' ? h.bet : null, amt: L.put });
    h.acted[p] = true; h.toAct.shift();
    if (a === 'raise' || a === 'bet') { var rest = order(h, h.street); var i = rest.indexOf(p); h.toAct = rest.slice(i + 1).concat(rest.slice(0, i)); }
    var left2 = inHand(h);
    if (left2.length === 1) { h.done = true; h.winner = left2[0]; return; }
    if (!h.toAct.length) nextStreet(h);
  }
  function nextStreet(h) {
    var nx = { P: 'F', F: 'T', T: 'R', R: 'S' }[h.street];
    h.seats.forEach(function (p) { h.live[p].put = 0; }); h.bet = 0; h.lastRaise = 1; h.acted = {};
    h.street = nx; if (nx === 'S') { h.done = true; return; }
    h.toAct = order(h, nx); if (h.toAct.length <= 1) { // all-in: deal out the board
      h.street = nx; h.allinRun = true; }
  }
  function sizes(h) {
    var p = pot(h), L = h.live[actor(h)] || { put: 0 };
    if (h.street === 'P') { if (h.bet <= 1) return [['', 2.5], ['', 3], ['', 4]]; return [['3x', h.bet * 3], ['4x', h.bet * 4], ['5x', h.bet * 5]]; }
    if (h.bet === 0) return [['⅓ pot', p / 3], ['½ pot', p / 2], ['¾ pot', p * 0.75], ['Pot', p]];
    var call = h.bet - L.put; return [['3x', h.bet * 3], ['½ pot', h.bet + (p + call) / 2], ['Pot', h.bet + p + call]];
  }

  // ---------- the hand history the journal reads
  function toHH(h, s, i) {
    var bbV = parseFloat(h.bbv) || parseFloat(s.bb) || 1, cur = s.cur === 'GBP' ? '£' : s.cur === 'EUR' ? '€' : '$', m = function (x) { return cur + r2(x * bbV).toFixed(2); };
    var d = new Date(h.at), pad = function (n) { return String(n).padStart(2, '0'); };
    var name = function (p) { return p === h.pos ? 'Hero' : p.replace('+', ''); };
    var seatNo = {}; h.seats.forEach(function (p, k) { seatNo[p] = k + 1; });
    var L = [];
    L.push('PokerStars Hand #' + (9e11 + (h.at % 1e11)) + ':  Hold\'em No Limit (' + m(0.5) + '/' + m(1) + ' ' + (s.cur || 'USD') + ') - ' + d.getFullYear() + '/' + pad(d.getMonth() + 1) + '/' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + ' ET');
    L.push('Table \'' + String(s.venue || 'Live').replace(/'/g, '') + '\' ' + h.max + '-max Seat #' + seatNo.BTN + ' is the button');
    h.seats.forEach(function (p) { L.push('Seat ' + seatNo[p] + ': ' + name(p) + ' (' + m(h.stack) + ' in chips)'); });
    L.push(name('SB') + ': posts small blind ' + m(0.5)); L.push(name('BB') + ': posts big blind ' + m(1));
    L.push('*** HOLE CARDS ***'); L.push('Dealt to Hero [' + h.cards.join(' ') + ']');
    var put = {}, bet = 1, street = 'P'; h.seats.forEach(function (p) { put[p] = 0; }); put.SB = 0.5; put.BB = 1;
    var B = h.board, head = { F: function () { return '*** FLOP *** [' + B.slice(0, 3).join(' ') + ']'; }, T: function () { return '*** TURN *** [' + B.slice(0, 3).join(' ') + '] [' + B[3] + ']'; }, R: function () { return '*** RIVER *** [' + B.slice(0, 4).join(' ') + '] [' + B[4] + ']'; } };
    h.acts.forEach(function (a) {
      if (a.st !== street) { street = a.st; h.seats.forEach(function (p) { put[p] = 0; }); bet = 0; if (head[street] && B.length >= { F: 3, T: 4, R: 5 }[street]) L.push(head[street]()); }
      var n = name(a.p);
      if (a.a === 'fold') L.push(n + ': folds');
      else if (a.a === 'check') L.push(n + ': checks');
      else if (a.a === 'call') { L.push(n + ': calls ' + m(a.amt - put[a.p])); put[a.p] = a.amt; }
      else { if (bet === 0) L.push(n + ': bets ' + m(a.to)); else L.push(n + ': raises ' + m(a.to - bet) + ' to ' + m(a.to)); put[a.p] = a.to; bet = a.to; }
    });
    ['F', 'T', 'R'].forEach(function (st) { var need = { F: 3, T: 4, R: 5 }[st]; if (B.length >= need && !L.some(function (x) { return x.indexOf(head[st]().slice(0, 12)) === 0; })) L.push(head[st]()); });
    var total = pot(h), heroWon = h.result != null ? h.result >= 0 : h.winner === h.pos;
    Object.keys(h.shown || {}).forEach(function (p) { if (h.shown[p]) L.push(name(p) + ': shows [' + h.shown[p] + ']'); });
    var winner = h.winner || (heroWon ? h.pos : (inHand(h).find(function (p) { return p !== h.pos; }) || 'BB'));
    var others = h.seats.filter(function (p) { return p !== winner; }).map(function (p) { return h.live[p].tot; }), unc = r2(h.live[winner].tot - Math.max.apply(null, others));
    if (h.winner && unc > 0) { L.push('Uncalled bet (' + m(unc) + ') returned to ' + name(winner)); total = r2(total - unc); }
    var rk = Math.min(rakeOf(h), total); L.push(name(winner) + ' collected ' + m(total - rk) + ' from pot');
    L.push('*** SUMMARY ***'); L.push('Total pot ' + m(total) + ' | Rake ' + m(rk)); if (B.length) L.push('Board [' + B.join(' ') + ']');
    return L.join('\n');
  }
  // rake (cash games): a share of the pot up to a cap, taken only once a flop is dealt ("no flop, no drop")
  function rakeOf(h) { if (!h.rk || !h.rk.pct || (h.street === 'P' && h.board.length < 3)) return 0; var P = pot(h); if (h.winner) { var mx = Math.max.apply(null, h.seats.filter(function (p) { return p !== h.winner; }).map(function (p) { return h.live[p].tot; })); P = P - Math.max(0, h.live[h.winner].tot - mx); } return Math.min(Math.round(P * h.rk.bbv * h.rk.pct) / 100, h.rk.cap) / h.rk.bbv; }
  function heroResult(h) { var t = h.live[h.pos].tot; if (h.result != null) return r4(h.result); var won = h.winner ? h.winner === h.pos : false; return r4(won ? pot(h) - rakeOf(h) - t : -t); }
  function potType(h) { var n = h.acts.filter(function (a) { return a.st === 'P' && (a.a === 'raise' || a.a === 'allin'); }).length; return n === 0 ? 'Limped pot' : n === 1 ? 'Single-raised pot' : n === 2 ? '3-bet pot' : '4-bet+ pot'; }

  // ---------- the screen
  function open(root, s, onSave) {
    var m = s.loggerPrefs || {}; var h = newHand({ max: m.max || 6, pos: m.pos || 'BTN', stack: m.stack || 100 }); var pick = null;
    var CS = s.cur === 'EUR' ? '€' : s.cur === 'USD' ? '$' : '£', uOpen = false, setup = !m.setupDone, texMode = false;
    function prefs(o) { s.loggerPrefs = Object.assign({}, s.loggerPrefs, o); m = s.loggerPrefs; }
    if (!(parseFloat(m.bbv) > 0)) prefs({ bbv: parseFloat(s.bb) || '' });
    var RAKES = [['r5', 5, 10], ['r10', 10, 5], ['time', 0, 0]];
    function rakeLabel(o) { return o[1] ? o[1] + '% · ' + CS + o[2] + ' cap' : 'Time charge (no pot rake)'; }
    function applyRake() { var o = RAKES.filter(function (x) { return x[0] === m.rake; })[0], bbv = parseFloat(m.bbv) || parseFloat(s.bb) || 0; h.rk = o && o[1] && bbv && s.game !== 'MTT' ? { pct: o[1], cap: o[2], bbv: bbv } : null; }
    function money() { return m.unit === 'money' && parseFloat(m.bbv) > 0; }
    // an amount held in big blinds, shown in the unit picked (bb, or money at the big blind's value)
    function fmt(x) { if (!money()) return r2(x) + 'bb'; var v = r2(x * parseFloat(m.bbv)); return CS + (v % 1 ? v.toFixed(2) : String(v)); }
    function unitBar() {
      var bbv = parseFloat(m.bbv) || '', pre = [0.5, 1, 2, 3, 4, 5, 10];
      return '<div class="lg-unit"><span class="lg-seg"><button class="chip' + (money() ? '' : ' on') + '" data-unit="bb">bb</button><button class="chip' + (money() ? ' on' : '') + '" data-unit="money">' + CS + '</button></span>' +
        '<label class="lg-bbv">1bb = ' + CS + '<input id="lg-bbv" inputmode="decimal" placeholder="?" value="' + esc(bbv) + '"></label></div>' +
        (uOpen ? '<div class="lg-chips lg-bbvs">' + pre.map(function (v) { return '<button class="chip' + (+bbv === v ? ' on' : '') + '" data-bbv="' + v + '">' + (v < 1 && CS === '£' ? v * 100 + 'p' : CS + v) + '</button>'; }).join('') + '</div>' : '');
    }
    function draw() {
      applyRake();
      var a = actor(h), need = h.cards.length < 2, boardNeed = !h.done && h.street !== 'P' && h.board.length < { F: 3, T: 4, R: 5 }[h.street];
      var head = '<div class="lg-top"><button class="ghost small" id="lg-x">Close</button><span class="lg-brand">' + LOGO + '<span class="mute small">' + esc(s.stakes || '') + ' · ' + fmt(h.stack) + ' · ' + h.max + '-max</span></span><button class="ghost small" id="lg-flag">' + (h.flag ? '★ Flagged' : '☆ Flag') + '</button></div>' + unitBar();
      // Thumb layout (3.20.3): what you read sits at the top; everything you tap sits at the bottom of the screen.
      var foot = '';
      var seatHtml = '<div class="lg-lab">Your seat</div><div class="lg-chips lg-seats">' + h.seats.map(function (p) { return '<button class="chip' + (p === h.pos ? ' on' : '') + '" data-pos="' + p + '">' + p + '</button>'; }).join('') + '</div>';
      var cardsLab = '<div class="lg-lab">Your cards' + (h.board.length ? ' and the board' : '') + (h.cards.length ? ' <button class="ghost small" id="lg-cc">Clear</button>' : '') + '</div>';
      // One section a screen (3.20.3): seat and table -> your cards -> the action -> the board -> the result. Next and Back, no scrolling.
      var stackHtml = '<div class="lg-lab">Effective stack</div><div class="lg-chips">' + [15, 25, 40, 60, 100, 150, 200, 300].map(function (n) { return '<button class="chip' + (n === h.stack ? ' on' : '') + '" data-stack="' + n + '">' + n + 'bb' + (money() ? ' · ' + fmt(n) : '') + '</button>'; }).join('') + '</div>' +
        (s.game === 'MTT' ? '' : '<div class="lg-lab mt">Rake</div><div class="lg-chips">' + RAKES.map(function (o) { return '<button class="chip' + (m.rake === o[0] ? ' on' : '') + '" data-rake="' + o[0] + '">' + rakeLabel(o) + '</button>'; }).join('') + '</div>');
      var logHtml = '<div class="lg-log small mute">' + (h.acts.length ? h.acts.map(function (x) { return (x.p === h.pos ? 'You' : x.p) + ' ' + x.a + (x.to ? ' ' + fmt(x.to) : ''); }).join(' · ') + ' <button class="ghost small" id="lg-undo">Undo</button>' : 'No actions yet') + '</div>';
      var myCards = '<div class="lg-hand">' + card(h.cards[0], 1) + card(h.cards[1], 1) + (h.board.length ? '<span class="lg-gap"></span>' + h.board.map(function (c) { return card(c, 1); }).join('') : '') + '</div>';
      if (!h.acts.length && setup && (need || (pick && !pick.b))) {
        head += '<div class="lg-step">1 of 2 · Seat and table</div><div class="lg-sec">' + stackHtml + '</div>';
        foot += '<div class="lg-sec">' + seatHtml + '</div><button id="lg-next" class="lg-next">Next: your cards ›</button>';
      } else if (need || (pick && !pick.b)) {
        head += (!h.acts.length ? '<div class="lg-step">2 of 2 · Your cards · ' + h.pos + ' · ' + fmt(h.stack) + '</div>' : '') + '<div class="lg-sec">' + cardsLab + myCards + '</div>';
        foot += '<div class="lg-sec">' + picker() + '</div>' + (!h.acts.length ? '<button class="ghost lg-next" id="lg-back">‹ Back: seat and table</button>' : '');
      } else {
        head += '<div class="lg-sec lg-info">' + cardsLab + myCards + '</div>';
        if (boardNeed) {
          head += logHtml;
          if (texMode) foot += '<div class="lg-sec"><div class="lg-lab">The ' + { F: 'flop', T: 'turn', R: 'river' }[h.street] + ' by its shape</div><div class="lg-chips">' + TEX.map(function (t) { return '<button class="chip' + (h.tex.indexOf(t) >= 0 ? ' on' : '') + '" data-tex="' + t + '">' + t + '</button>'; }).join('') + '</div></div><button class="lg-next" id="lg-skipb">Next: the action ›</button><button class="ghost lg-next" id="lg-texoff">‹ Back: pick the cards</button>';
          else foot += '<div class="lg-sec"><div class="lg-lab">' + { F: 'Flop', T: 'Turn', R: 'River' }[h.street] + ' ' + h.board.map(card).join('') + '</div>' + picker(true) + '</div><button class="ghost lg-next" id="lg-texon">Don\'t know the cards? Its shape instead ›</button>';
        } else if (!h.done) {
          var L = h.live[a], call = r2(h.bet - L.put);
          head += logHtml + '<div class="lg-hold">Press and hold Fold, Call or the player to act for every choice in a circle.</div>';
          foot += '<div class="lg-sec lg-dock"><div class="lg-lab">' + { P: 'Preflop', F: 'Flop', T: 'Turn', R: 'River' }[h.street] + ' · pot ' + fmt(pot(h)) + '</div>' +
            '<div class="lg-actor" data-hold="act">' + (a === h.pos ? '<b>You</b> (' + a + ')' : a) + ' to act</div>' +
            (h.toAct.length > 1 ? '<div class="lg-lab">Folds round to</div><div class="lg-chips">' + h.toAct.slice(1).map(function (p) { return '<button class="chip" data-foldto="' + p + '">' + (p === h.pos ? 'Me (' + p + ')' : p) + '</button>'; }).join('') + '</div>' : '') +
            '<div class="lg-amt"><input id="lg-amt" inputmode="decimal" placeholder="' + (h.bet ? 'Raise to' : 'Bet') + ' (' + (money() ? CS : 'bb') + ')"><button class="chip" id="lg-amtgo">' + (h.bet ? 'Raise' : 'Bet') + '</button></div>' +
            '<div class="lg-lab mt">' + (h.bet ? 'Raise to' : 'Bet') + '</div><div class="lg-sizes">' + sizes(h).map(function (z) { return '<button class="chip" data-to="' + r2(z[1]) + '">' + (z[0] ? z[0].replace(' pot', '') + ' · ' : '') + fmt(z[1]) + '</button>'; }).join('') + '<button class="chip" data-to="999">All-in</button></div>' +
            '<div class="lg-acts" data-hold="act"><button class="act fold" data-a="fold">Fold</button>' + (call > 0 ? '<button class="act" data-a="call">Call ' + fmt(call) + '</button>' : '<button class="act" data-a="check">Check</button>') + '</div></div>';
        } else {
          var res = heroResult(h);
          head += logHtml;
          foot += '<div class="lg-sec"><div class="lg-lab">Result</div><div class="res ' + (res >= 0 ? 'pos' : 'neg') + '">' + (res >= 0 ? '+' : '-') + fmt(Math.abs(res)) + (money() ? ' <span class="small mute">(' + r2(res) + 'bb)</span>' : '') + (rakeOf(h) && res > 0 ? ' <span class="small mute">after ' + fmt(rakeOf(h)) + ' rake</span>' : '') + '</div>' +
            (!h.winner ? '<div class="lg-chips"><button class="chip' + (h.result != null && h.result >= 0 ? ' on' : '') + '" id="lg-won">I won</button><button class="chip' + (h.result != null && h.result < 0 ? ' on' : '') + '" id="lg-lost">I lost</button><button class="chip" id="lg-split">Split</button></div>' : '') +
            '<div class="lg-lab mt">Note (optional: tap the microphone on your keyboard to talk)</div><textarea id="lg-note">' + esc(h.note) + '</textarea><button class="ghost" id="lg-same">Save and start the same spot</button><button id="lg-save">Save this hand</button></div>';
        }
      }
      root.innerHTML = '<div class="lg-wrap"><div class="lg-head">' + head + '</div><div class="lg-foot">' + foot + '</div></div>'; wire();
      root.scrollTop = 0;
    }
    function picker(board) {
      var used = h.cards.concat(h.board);
      return '<div class="lg-ranks">' + R.map(function (r) { return '<button class="rk' + (pick && pick.r === r && !!pick.b === !!board ? ' on' : '') + '" data-r="' + r + '" data-b="' + (board ? 1 : 0) + '">' + r + '</button>'; }).join('') + '</div><div class="lg-suits">' + S.map(function (x) { var c = (pick ? pick.r : '') + x[0]; return '<button class="st s-' + x[0] + '" data-s="' + x[0] + '" data-b="' + (board ? 1 : 0) + '"' + (!pick || !!pick.b !== !!board || used.indexOf(c) >= 0 ? ' disabled' : '') + '>' + x[1] + '</button>'; }).join('') + '</div>';
    }
    function q(sel) { return root.querySelector(sel); }
    function wire() {
      root.querySelectorAll('[data-pos]').forEach(function (b) { b.onclick = function () { h.pos = b.dataset.pos; prefs({ pos: h.pos }); draw(); }; });
      root.querySelectorAll('[data-r]').forEach(function (b) { b.onclick = function () { pick = { r: b.dataset.r, b: b.dataset.b === '1' }; draw(); }; });
      root.querySelectorAll('[data-s]').forEach(function (b) { b.onclick = function () { var c = pick.r + b.dataset.s; pick = null; addCard(c, b.dataset.b === '1'); draw(); }; });
      root.querySelectorAll('[data-tex]').forEach(function (b) { b.onclick = function () { var t = b.dataset.tex, i = h.tex.indexOf(t); if (i >= 0) h.tex.splice(i, 1); else h.tex.push(t); draw(); }; });
      root.querySelectorAll('[data-a]').forEach(function (b) { b.onclick = function () { act(h, b.dataset.a); draw(); }; });
      root.querySelectorAll('[data-to]').forEach(function (b) { b.onclick = function () { act(h, h.bet ? 'raise' : 'bet', +b.dataset.to); draw(); }; });
      var f; root.querySelectorAll('[data-r],[data-s],[data-a],[data-to]').forEach(function (b) { var oc = b.onclick; b.onclick = function (e) { if (Date.now() < quietClick) { e.preventDefault(); return; } oc.call(b, e); }; });
      if ((f = q('#lg-x'))) f.onclick = function () { root.innerHTML = ''; root.dispatchEvent(new Event('closed')); };
      if ((f = q('#lg-flag'))) f.onclick = function () { h.flag = !h.flag; draw(); };
      if ((f = q('#lg-cc'))) f.onclick = function () { h.cards = []; pick = null; draw(); };
      if ((f = q('#lg-skipb'))) f.onclick = function () { while (h.board.length < { F: 3, T: 4, R: 5 }[h.street]) h.board.push(''); h.board = h.board.filter(Boolean); h.skipBoard = true; texMode = false; if (h.allinRun) { h.done = true; } draw(); };
      root.querySelectorAll('[data-foldto]').forEach(function (b) { b.onclick = function () { var t = b.dataset.foldto; while (actor(h) && actor(h) !== t && !h.done) act(h, 'fold'); draw(); }; });
      root.querySelectorAll('[data-stack]').forEach(function (b) { b.onclick = function () { var c = h.cards, pos = h.pos, flag = h.flag; h = newHand({ max: h.max, pos: pos, stack: +b.dataset.stack }); h.cards = c; h.flag = flag; prefs({ stack: h.stack }); draw(); }; });
      if ((f = q('#lg-next'))) f.onclick = function () { setup = false; prefs({ setupDone: true }); draw(); };
      if ((f = q('#lg-back'))) f.onclick = function () { setup = true; pick = null; draw(); };
      if ((f = q('#lg-texon'))) f.onclick = function () { texMode = true; draw(); };
      if ((f = q('#lg-texoff'))) f.onclick = function () { texMode = false; draw(); };
      root.querySelectorAll('[data-rake]').forEach(function (b) { b.onclick = function () { prefs({ rake: m.rake === b.dataset.rake ? '' : b.dataset.rake }); draw(); }; });
      root.querySelectorAll('[data-unit]').forEach(function (b) { b.onclick = function () { var u = b.dataset.unit; prefs({ unit: u }); uOpen = u === 'money' && (!(parseFloat(m.bbv) > 0) || !uOpen); draw(); }; });
      root.querySelectorAll('[data-bbv]').forEach(function (b) { b.onclick = function () { prefs({ bbv: +b.dataset.bbv, unit: 'money' }); uOpen = false; draw(); }; });
      if ((f = q('#lg-bbv'))) { f.onchange = function () { var v = parseFloat(String(f.value).replace(',', '.')); prefs({ bbv: v > 0 ? r2(v) : '' }); uOpen = false; draw(); }; }
      if ((f = q('#lg-amtgo'))) f.onclick = function () { var i = q('#lg-amt'), v = parseFloat(String(i.value).replace(',', '.')); if (!(v > 0)) { i.focus(); return; } var x = money() ? v / parseFloat(m.bbv) : v; act(h, h.bet ? 'raise' : 'bet', r2(x)); draw(); };
      if ((f = q('#lg-amt'))) f.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); q('#lg-amtgo').click(); } };
      holds();
      if ((f = q('#lg-undo'))) f.onclick = function () { var keep = h.acts.slice(0, -1), cards = h.cards, board = h.board, tex = h.tex, pos = h.pos, flag = h.flag; h = newHand({ max: h.max, pos: pos, stack: h.stack }); h.cards = cards; h.tex = tex; h.flag = flag; keep.forEach(function (x) { if (x.st !== h.street && h.street !== 'S') { /* streets advance by themselves */ } act(h, x.a === 'allin' ? (h.bet ? 'raise' : 'bet') : x.a, x.a === 'allin' ? 999 : x.to); }); h.board = board.slice(0, { P: 0, F: 3, T: 4, R: 5, S: 5 }[h.street] || board.length); draw(); };
      if ((f = q('#lg-won'))) f.onclick = function () { h.result = r4(pot(h) - rakeOf(h) - h.live[h.pos].tot); draw(); };
      if ((f = q('#lg-lost'))) f.onclick = function () { h.result = -h.live[h.pos].tot; draw(); };
      if ((f = q('#lg-split'))) f.onclick = function () { h.result = r4((pot(h) - rakeOf(h)) / 2 - h.live[h.pos].tot); draw(); };
      var done = function (again) { var n = q('#lg-note'); h.note = n ? n.value : ''; h.resultBB = heroResult(h); h.bbv = parseFloat(m.bbv) || ''; h.potType = potType(h); onSave(h); if (again) { var p = h.pos; h = newHand({ max: h.max, pos: p, stack: h.stack }); draw(); } else { root.innerHTML = ''; root.dispatchEvent(new Event('closed')); } };
      if ((f = q('#lg-save'))) f.onclick = function () { done(false); };
      if ((f = q('#lg-same'))) f.onclick = function () { done(true); };
    }
    // ---- press and hold: a circle of choices around your finger (slide to one and let go, or tap one)
    var quietClick = 0;
    function radial(x, y, hub, items, onPick) {
      var o = document.createElement('div'); o.className = 'rad'; var c = document.createElement('div'); c.className = 'rad-c';
      var R = items.length > 6 ? 108 : 92, cx = Math.min(innerWidth - R - 36, Math.max(R + 36, x)), cy = Math.min(innerHeight - R - 36, Math.max(R + 36, y));
      c.style.left = cx + 'px'; c.style.top = cy + 'px'; c.innerHTML = '<div class="rad-hub">' + hub + '</div>';
      items.forEach(function (it, i) { var ang = -Math.PI / 2 + i * 2 * Math.PI / items.length, b = document.createElement('button');
        b.className = 'rad-i' + (it.cls ? ' ' + it.cls : ''); b.innerHTML = it.label; b.disabled = !!it.off; b.style.left = Math.cos(ang) * R + 'px'; b.style.top = Math.sin(ang) * R + 'px'; b.dataset.i = i;
        b.onclick = function (e) { e.stopPropagation(); close(); onPick(it); }; c.appendChild(b); });
      o.appendChild(c); document.body.appendChild(o);
      var hot = null;
      function close() { o.remove(); document.removeEventListener('pointermove', mv, true); document.removeEventListener('pointerup', up, true); }
      function mv(e) { var dx = e.clientX - cx, dy = e.clientY - cy; if (Math.hypot(dx, dy) < 34) { setHot(null); return; }
        var a = Math.atan2(dy, dx) + Math.PI / 2; if (a < 0) a += 2 * Math.PI; var i = Math.round(a / (2 * Math.PI / items.length)) % items.length; setHot(items[i].off ? null : i); }
      function setHot(i) { if (hot === i) return; hot = i; c.querySelectorAll('.rad-i').forEach(function (b) { b.classList.toggle('hot', +b.dataset.i === i); }); if (i != null && navigator.vibrate) navigator.vibrate(8); }
      function up() { document.removeEventListener('pointermove', mv, true); document.removeEventListener('pointerup', up, true); quietClick = Date.now() + 250; if (hot != null) { close(); onPick(items[hot]); } }
      document.addEventListener('pointermove', mv, true); document.addEventListener('pointerup', up, true);
      o.addEventListener('click', function (e) { if (e.target === o) close(); });
      return { close: close };
    }
    function hold(el, open) {
      var t = 0, sx = 0, sy = 0;
      el.addEventListener('pointerdown', function (e) { sx = e.clientX; sy = e.clientY; clearTimeout(t); t = setTimeout(function () { if (navigator.vibrate) navigator.vibrate(15); quietClick = Date.now() + 600; open(sx, sy); }, 300); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { el.addEventListener(ev, function () { clearTimeout(t); }); });
      el.addEventListener('pointermove', function (e) { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 12) clearTimeout(t); });
      el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    }
    function holds() {
      // a rank: its four suits around it
      root.querySelectorAll('.rk[data-r]').forEach(function (b) { hold(b, function (x, y) {
        var r = b.dataset.r, board = b.dataset.b === '1', used = h.cards.concat(h.board);
        radial(x, y, r, S.map(function (z) { return { label: z[1], cls: 'big' + (z[0] === 'h' || z[0] === 'd' ? ' red' : ''), off: used.indexOf(r + z[0]) >= 0, c: r + z[0] }; }), function (it) { pick = null; addCard(it.c, board); draw(); });
      }); });
      // the action: every choice for the player to act
      root.querySelectorAll('[data-hold="act"]').forEach(function (el) { hold(el, function (x, y) {
        var a = actor(h); if (!a || h.done) return; var L = h.live[a], call = r2(h.bet - L.put), its = [{ label: 'Fold', v: ['fold'] }, call > 0 ? { label: 'Call<br>' + fmt(call), v: ['call'] } : { label: 'Check', v: ['check'] }];
        sizes(h).forEach(function (z) { its.push({ label: (h.bet ? 'Raise<br>' : 'Bet<br>') + (z[0] || fmt(z[1])), v: [h.bet ? 'raise' : 'bet', r2(z[1])] }); }); its.push({ label: 'All-in', v: [h.bet ? 'raise' : 'bet', 999] });
        radial(x, y, a === h.pos ? 'You' : a, its, function (it) { act(h, it.v[0], it.v[1]); draw(); });
      }); });
    }
    function addCard(c, board) {
      if (board) { h.board.push(c); if (h.allinRun && h.board.length >= 5) { h.done = true; } else if (h.allinRun && h.board.length === { F: 3, T: 4, R: 5 }[h.street]) nextStreet(h); }
      else if (h.cards.length < 2) h.cards.push(c);
    }
    draw();
  }
  window.PJLOG = { rakeOf: rakeOf, open: open, toHH: toHH, newHand: newHand, act: act, pot: pot, heroResult: heroResult, potType: potType };
})();
