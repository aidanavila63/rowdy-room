/* Vault Run's world leaderboard. A score is only ever submitted on a
 * successful Walk (never on a bust — per design, an unbanked run has
 * nothing to record). This talks to a small serverless API
 * (/api/vault-leaderboard, see /api/vault-leaderboard.js) backed by Vercel
 * KV, but it's written to degrade gracefully: if that endpoint isn't
 * reachable (not deployed yet, offline, KV not provisioned), every call
 * still works against a local "best runs on this device" list in
 * localStorage, so the feature is never broken, just less global.
 */
(function (global) {
  var API = '/api/vault-leaderboard';
  var LOCAL_KEY = 'vr.localBoard.v1';
  var FETCH_TIMEOUT_MS = 2500;

  function getLocal() {
    try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveLocal(list) {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(list.slice(0, 10))); } catch (e) {}
  }
  function addLocal(entry) {
    var list = getLocal();
    list.push(entry);
    list.sort(function (a, b) { return b.score - a.score; });
    list = list.slice(0, 10);
    saveLocal(list);
    return list;
  }

  function submit(name, score, allIns) {
    var entry = { name: String(name || 'Unnamed Crew').slice(0, 24), score: Math.max(0, score | 0), allIns: allIns || 0, date: Date.now() };
    addLocal(entry); /* always keep the local copy, network or not */
    try {
      fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry)
      }).catch(function () {});
    } catch (e) {}
  }

  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; reject(new Error('timeout')); } }, ms);
      promise.then(function (v) { if (!done) { done = true; clearTimeout(timer); resolve(v); } },
        function (e) { if (!done) { done = true; clearTimeout(timer); reject(e); } });
    });
  }

  function render(node) {
    if (!node) return;
    node.innerHTML = '';
    var loading = document.createElement('p');
    loading.className = 'tiny';
    loading.textContent = 'Loading leaderboard…';
    node.appendChild(loading);

    withTimeout(fetch(API).then(function (r) {
      if (!r.ok) throw new Error('bad response');
      return r.json();
    }), FETCH_TIMEOUT_MS).then(function (data) {
      renderList(node, (data && data.scores) || [], true);
    }).catch(function () {
      renderList(node, getLocal(), false);
    });
  }

  function renderList(node, list, isLive) {
    node.innerHTML = '';
    var heading = document.createElement('div');
    heading.className = 'kicker';
    heading.textContent = isLive ? '🌐 World leaderboard' : '📱 Best runs on this device';
    node.appendChild(heading);
    if (!isLive) {
      var note = document.createElement('p');
      note.className = 'tiny';
      note.style.marginTop = '0';
      note.textContent = "Can't reach the world leaderboard right now — showing your own best runs instead.";
      node.appendChild(note);
    }
    if (!list.length) {
      var p = document.createElement('p');
      p.className = 'tiny';
      p.textContent = 'No runs banked yet — be the first crew on the board.';
      node.appendChild(p);
      return;
    }
    list.slice(0, 10).forEach(function (r, i) {
      var row = document.createElement('div');
      row.className = 'qitem';
      var l = document.createElement('span');
      l.textContent = (i + 1) + '. ' + r.name;
      var sc = document.createElement('span');
      sc.className = 'tiny';
      sc.textContent = r.score + ' pts';
      row.appendChild(l); row.appendChild(sc);
      node.appendChild(row);
    });
  }

  global.MLT = global.MLT || {};
  global.MLT.VaultLeaderboard = { submit: submit, render: render };
})(typeof window !== 'undefined' ? window : globalThis);
