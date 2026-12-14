import * as THREE from 'three';

/** Holographic ghost replay of the best recorded run. */
export class GhostSystem {
  constructor(scene) {
    this.scene = scene;
    const geo = new THREE.ConeGeometry(0.65, 3.5, 5);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x7fd3f4, wireframe: true, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending,
    });
    mat.userData.baseWireframe = true;
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.visible = false;
    this.scene.add(this.mesh);
    this.currentRec = [];
    this.bestGhost = this.loadBest();
    this.recTimer = 0;
  }

  loadBest() {
    try {
      const raw = localStorage.getItem('nebula_runner_ghost_v2');
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }

  startRun() {
    this.currentRec = [];
    this.recTimer = 0;
    this.mesh.visible = Boolean(this.bestGhost && this.bestGhost.frames && this.bestGhost.frames.length > 2);
  }

  update(dt, runTime, shipPos, shipRoll, active) {
    if (!active) { this.mesh.visible = false; return; }
    this.recTimer += dt;
    if (this.recTimer >= 0.25 && this.currentRec.length < 700) {
      this.recTimer = 0;
      this.currentRec.push([+shipPos.x.toFixed(2), +shipPos.y.toFixed(2), +shipRoll.toFixed(2)]);
    }
    if (this.bestGhost && this.bestGhost.frames && this.bestGhost.frames.length > 2) {
      const idx = Math.min(this.bestGhost.frames.length - 2, Math.floor(runTime / 0.25));
      const frac = (runTime / 0.25) - idx;
      const f1 = this.bestGhost.frames[idx], f2 = this.bestGhost.frames[idx + 1];
      this.mesh.visible = true;
      this.mesh.position.set(THREE.MathUtils.lerp(f1[0], f2[0], frac), THREE.MathUtils.lerp(f1[1], f2[1], frac), -1.8);
      this.mesh.rotation.z = THREE.MathUtils.lerp(f1[2], f2[2], frac);
    }
  }

  finishRun(score) {
    this.mesh.visible = false;
    if (!this.bestGhost || score > (this.bestGhost.score || 0)) {
      this.bestGhost = { score, frames: this.currentRec };
      try { localStorage.setItem('nebula_runner_ghost_v2', JSON.stringify(this.bestGhost)); } catch {}
    }
  }
}

/** HUD, modal overlays, local leaderboard, and 1200x630 PNG pilot card exporter. */
export class HUDController {
  constructor() {
    this.hudEl = document.getElementById('hud');
    this.bannerEl = document.getElementById('tactical-banner');
    this.popupEl = document.getElementById('graze-popup');
    this.bannerTimer = 0;
    this.popupTimer = 0;
    this.lastEndSummary = null;
    this._cache = {};
    this.refreshBestPill();
  }

  _setText(id, val) {
    if (this._cache[`t:${id}`] === val) return;
    this._cache[`t:${id}`] = val;
    document.getElementById(id).textContent = val;
  }

  _setWidth(id, pct) {
    const w = `${pct}%`;
    if (this._cache[`w:${id}`] === w) return;
    this._cache[`w:${id}`] = w;
    document.getElementById(id).style.width = w;
  }

  getLeaderboard() {
    try {
      const raw = localStorage.getItem('nebula_runner_lb_v2');
      return raw ? JSON.parse(raw) : [];
    } catch { return []; }
  }

  saveRecord(entry) {
    const list = this.getLeaderboard();
    list.push(entry);
    list.sort((a, b) => b.score - a.score);
    const top = list.slice(0, 5);
    try { localStorage.setItem('nebula_runner_lb_v2', JSON.stringify(top)); } catch {}
    this.refreshBestPill();
    return top;
  }

  refreshBestPill() {
    const list = this.getLeaderboard();
    const best = list.length ? list[0].score : 0;
    document.getElementById('menu-best-pill').textContent = `BEST: ${best.toLocaleString()}`;
  }

  showBanner(text, danger = false, duration = 2.6) {
    this.bannerEl.textContent = text;
    this.bannerEl.classList.toggle('danger', danger);
    this.bannerEl.classList.add('show');
    this.bannerTimer = duration;
  }

  showPopup(text) {
    this.popupEl.textContent = text;
    this.popupEl.classList.add('show');
    this.popupTimer = 0.85;
  }

  tickTimers(dt) {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerEl.classList.remove('show');
    }
    if (this.popupTimer > 0) {
      this.popupTimer -= dt;
      if (this.popupTimer <= 0) this.popupEl.classList.remove('show');
    }
  }

  updateHUD(engine) {
    const ship = engine.ship;
    const hpPct = Math.round((ship.health / ship.maxHealth) * 100);
    this._setText('hud-score', Math.floor(engine.score).toLocaleString());
    this._setText('hud-multiplier', `x${engine.multiplier}`);
    this._setText('hud-hp-text', `${hpPct}%`);
    this._setWidth('hud-hp-fill', hpPct);
    const hpCritical = hpPct < 30;
    if (this._cache.hpCritical !== hpCritical) {
      this._cache.hpCritical = hpCritical;
      document.getElementById('hud-hp-fill').classList.toggle('critical', hpCritical);
    }

    const shPct = Math.min(100, Math.round(ship.shield));
    this._setText('hud-shield-text', `${shPct}%`);
    this._setWidth('hud-shield-fill', shPct);

    const enPct = Math.round(ship.energy);
    this._setText('hud-energy-text', `${enPct}%`);
    this._setWidth('hud-energy-fill', enPct);

    const htPct = Math.round(ship.barrelHeat * 100);
    this._setText('hud-heat-text', ship.overheated ? 'OVERHEAT' : `${htPct}%`);
    this._setWidth('hud-heat-fill', htPct);

    const mPct = Math.round(engine.missiles.charge);
    this._setText('hud-missile-text', mPct >= 35 ? 'READY' : `${mPct}%`);
    this._setWidth('hud-missile-fill', mPct);

    this._setText('hud-enemy-count', `HOSTILES: ${engine.drones.length + (engine.boss.active ? 1 : 0)}`);

    const dmgOp = (engine.cockpitMode && hpPct < 40) ? +(((40 - hpPct) / 40) * 0.95).toFixed(2) : 0;
    if (this._cache.dmgOp !== dmgOp) {
      this._cache.dmgOp = dmgOp;
      document.getElementById('cockpit-damage-overlay').style.opacity = dmgOp;
    }

    const secWrap = document.getElementById('sector-bar-wrap');
    const bossWrap = document.getElementById('boss-bar-wrap');
    const escWrap = document.getElementById('escape-bar-wrap');

    if (engine.state === 'BOSS_FIGHT') {
      if (this._cache.modeBar !== 'BOSS') {
        this._cache.modeBar = 'BOSS';
        secWrap.style.display = 'none'; bossWrap.classList.add('active'); escWrap.classList.remove('active');
      }
      const corePct = Math.round(engine.boss.getCoreHpPct() * 100);
      this._setText('boss-hp-pct', `${corePct}%`);
      this._setWidth('boss-hp-fill', corePct);
      const partsHtml = engine.boss.parts
        .filter((p) => p.type !== 'core')
        .map((p) => `<span class="part-pill ${p.alive ? '' : 'dead'}">${p.id}</span>`)
        .join('');
      if (this._cache.partsHtml !== partsHtml) {
        this._cache.partsHtml = partsHtml;
        document.getElementById('boss-parts-row').innerHTML = partsHtml;
      }
    } else if (engine.state === 'ESCAPE_SEQUENCE') {
      if (this._cache.modeBar !== 'ESCAPE') {
        this._cache.modeBar = 'ESCAPE';
        secWrap.style.display = 'none'; bossWrap.classList.remove('active'); escWrap.classList.add('active');
      }
      this._setText('escape-timer-text', `COLLAPSE IN ${Math.max(0, engine.escapeTimer).toFixed(1)}s — ENTER PORTAL!`);
      const distPct = Math.round(Math.min(100, Math.max(0, (1 - (engine.escapePortalZ / -210)) * 100)));
      this._setWidth('escape-dist-fill', distPct);
    } else {
      if (this._cache.modeBar !== 'SECTOR') {
        this._cache.modeBar = 'SECTOR';
        secWrap.style.display = 'block'; bossWrap.classList.remove('active'); escWrap.classList.remove('active');
      }
      const names = ['SECTOR 01 // ACCRETION RIM', 'SECTOR 02 // GRAVITY BASIN', 'SECTOR 03 // EVENT HORIZON'];
      this._setText('hud-level-name', names[engine.level - 1] || names[2]);
      this._setWidth('hud-sector-fill', Math.round(Math.min(100, (engine.sectorProgress / engine.sectorTarget) * 100)));
    }
  }

  refreshUpgradeBadges(upgrades) {
    document.getElementById('hud-upgrades').innerHTML = upgrades.map((u) => `<span class="upg-badge">${u.icon} ${u.name}</span>`).join('');
  }

  showUpgradeDraft(choices, onSelect) {
    const grid = document.getElementById('upgrade-grid');
    grid.innerHTML = '';
    choices.forEach((upg) => {
      const card = document.createElement('div');
      card.className = 'upgrade-card';
      card.innerHTML = `<div class="upgrade-icon">${upg.icon}</div><div class="upgrade-name">${upg.name}</div><div class="upgrade-desc">${upg.desc}</div>`;
      card.addEventListener('click', () => {
        document.getElementById('upgrade-modal').classList.add('hidden');
        onSelect(upg);
      });
      grid.appendChild(card);
    });
    document.getElementById('upgrade-modal').classList.remove('hidden');
  }

  showEndScreen(isVictory, engine) {
    this.hudEl.classList.remove('active');
    document.getElementById('reticle').style.display = 'none';
    document.getElementById('touch-controls').classList.remove('active');

    const acc = engine.shotsFired > 0 ? Math.min(100, Math.round((engine.shotsHit / engine.shotsFired) * 100)) : 0;
    const mins = Math.floor(engine.runTime / 60);
    const secs = Math.floor(engine.runTime % 60).toString().padStart(2, '0');
    const timeStr = `${mins}:${secs}`;
    const score = Math.floor(engine.score);

    let rank = 'C';
    if (isVictory && score >= 14000) rank = 'S';
    else if (isVictory || score >= 9500) rank = 'A';
    else if (score >= 4500) rank = 'B';

    document.getElementById('end-kicker').textContent = isVictory ? 'SINGULARITY ESCAPED' : 'HULL BREACHED';
    const title = document.getElementById('end-title');
    title.textContent = isVictory ? 'MISSION ACCOMPLISHED' : 'CONSUMED BY THE VOID';
    title.style.color = isVictory ? '#6bd4a5' : '#e04f3e';
    document.getElementById('end-rank').textContent = rank;

    document.getElementById('stat-score').textContent = score.toLocaleString();
    document.getElementById('stat-acc').textContent = `${acc}%`;
    document.getElementById('stat-graze').textContent = `${engine.maxGraze}`;
    document.getElementById('stat-kills').textContent = `${engine.kills}`;
    document.getElementById('stat-crystals').textContent = `${engine.crystals}`;
    document.getElementById('stat-time').textContent = timeStr;

    const record = { score, rank, ship: engine.ship.classId, victory: isVictory, ts: Date.now() };
    const top = this.saveRecord(record);
    document.getElementById('lb-rows').innerHTML = top.map((r, i) => `
      <div class="lb-row ${r.ts === record.ts ? 'current' : ''}">
        <span>#${i + 1} ${r.ship} [${r.rank}]</span>
        <span>${r.score.toLocaleString()}</span>
      </div>
    `).join('');

    this.lastEndSummary = {
      isVictory, rank, score, acc, maxGraze: engine.maxGraze, kills: engine.kills,
      timeStr, shipName: engine.ship.stats.name, upgrades: engine.activeUpgrades.map((u) => u.name),
    };
    document.getElementById('end-screen').classList.remove('hidden');
  }

  downloadPilotCard() {
    const s = this.lastEndSummary;
    if (!s) return;
    const c = document.createElement('canvas');
    c.width = 1200; c.height = 630;
    const ctx = c.getContext('2d');

    const bg = ctx.createLinearGradient(0, 0, 1200, 630);
    bg.addColorStop(0, '#090b10'); bg.addColorStop(0.55, '#12151c'); bg.addColorStop(1, '#261510');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 1200, 630);

    for (let i = 0; i < 180; i++) {
      ctx.fillStyle = i % 4 === 0 ? 'rgba(244,197,122,0.75)' : i % 3 === 0 ? 'rgba(127,211,244,0.65)' : 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.arc(Math.random() * 1200, Math.random() * 630, Math.random() * 1.8, 0, Math.PI * 2); ctx.fill();
    }

    ctx.strokeStyle = '#f4c57a'; ctx.lineWidth = 3;
    ctx.strokeRect(26, 26, 1148, 578);
    ctx.strokeStyle = 'rgba(127,211,244,0.35)'; ctx.lineWidth = 1.5;
    ctx.strokeRect(36, 36, 1128, 558);

    ctx.fillStyle = '#f4c57a'; ctx.font = 'bold 48px Orbitron, sans-serif';
    ctx.fillText('NEBULA RUNNER', 68, 108);
    ctx.fillStyle = '#d8d5ce'; ctx.font = 'bold 20px Orbitron, sans-serif';
    ctx.fillText('ESCAPE THE SINGULARITY  //  FLIGHT RECORDER LOG', 68, 144);

    ctx.beginPath(); ctx.arc(1030, 165, 82, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(244,197,122,0.12)'; ctx.fill();
    ctx.strokeStyle = '#f4c57a'; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = '#f4c57a'; ctx.font = 'bold 92px Orbitron, sans-serif';
    ctx.textAlign = 'center'; ctx.fillText(s.rank, 1030, 198);
    ctx.font = 'bold 16px Orbitron, sans-serif'; ctx.fillText('PILOT RANK', 1030, 228);
    ctx.textAlign = 'left';

    const boxes = [
      ['FINAL SCORE', s.score.toLocaleString()],
      ['STARFIGHTER', s.shipName],
      ['ACCURACY', `${s.acc}%`],
      ['MAX GRAZE STREAK', `${s.maxGraze}`],
      ['HOSTILES DESTROYED', `${s.kills}`],
      ['MISSION TIME', s.timeStr],
    ];
    boxes.forEach((b, i) => {
      const bx = 68 + (i % 3) * 355;
      const by = 275 + Math.floor(i / 3) * 125;
      ctx.fillStyle = 'rgba(11,13,18,0.86)'; ctx.fillRect(bx, by, 330, 102);
      ctx.strokeStyle = 'rgba(244,197,122,0.38)'; ctx.lineWidth = 1.5; ctx.strokeRect(bx, by, 330, 102);
      ctx.fillStyle = '#7fd3f4'; ctx.font = 'bold 15px Orbitron, sans-serif'; ctx.fillText(b[0], bx + 20, by + 34);
      ctx.fillStyle = '#fff8eb'; ctx.font = 'bold 30px Orbitron, sans-serif'; ctx.fillText(b[1], bx + 20, by + 78);
    });

    ctx.fillStyle = s.isVictory ? '#6bd4a5' : '#e04f3e';
    ctx.font = 'bold 20px Orbitron, sans-serif';
    ctx.fillText(s.isVictory ? 'STATUS: SINGULARITY ESCAPED' : 'STATUS: LOST IN EVENT HORIZON', 68, 565);
    ctx.fillStyle = '#f4c57a'; ctx.font = '18px Rajdhani, sans-serif';
    ctx.fillText(`UPGRADES: ${s.upgrades.length ? s.upgrades.join(' • ') : 'STOCK LOADOUT'}`, 520, 565);

    const link = document.createElement('a');
    link.download = `nebula-runner-pilot-card-${s.rank}.png`;
    link.href = c.toDataURL('image/png');
    link.click();
  }
}
