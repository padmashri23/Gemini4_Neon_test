import * as THREE from 'three';

/** Particle bursts, expanding shockwave rings, lightning arcs, and GLSL dissolve shaders. */
export class ParticleDissolveSystem {
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.rings = [];
    this.dissolves = [];
    this.arcs = [];
    this.sparkGeo = new THREE.OctahedronGeometry(0.24, 0);
    this.ringGeo = new THREE.RingGeometry(0.65, 1.0, 28);
    this.dissolveGeo = new THREE.IcosahedronGeometry(1.0, 1);
  }

  spawnLightningArc(p1, p2) {
    const pts = [];
    for (let i = 0; i <= 5; i++) {
      const p = p1.clone().lerp(p2, i / 5);
      if (i > 0 && i < 5) p.add(new THREE.Vector3((Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 1.4, 0));
      pts.push(p);
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: 0x7fd3f4, transparent: true, opacity: 1 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.arcs.push({ line, geo, mat, life: 0.18 });
  }

  spawnDissolve(pos, radius, colorHex = 0xf4c57a) {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: { uProgress: { value: 0.0 }, uEdgeColor: { value: new THREE.Color(colorHex) } },
      vertexShader: `varying vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uProgress; uniform vec3 uEdgeColor; varying vec3 vPos;
        float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
        void main() {
          float n = hash(floor(vPos * 9.0));
          if (n < uProgress) discard;
          float edge = smoothstep(uProgress, uProgress + 0.18, n);
          vec3 col = mix(uEdgeColor * 2.2, vec3(0.22, 0.2, 0.19), edge);
          gl_FragColor = vec4(col, 1.0 - uProgress * 0.55);
        }
      `,
    });
    const mesh = new THREE.Mesh(this.dissolveGeo, mat);
    mesh.position.copy(pos); mesh.scale.setScalar(radius);
    this.scene.add(mesh);
    this.dissolves.push({ mesh, mat, progress: 0 });
  }

  spawnExplosion(pos, colorHex = 0xf4c57a, scale = 1.0) {
    const count = Math.min(26, Math.floor(15 * scale));
    for (let i = 0; i < count; i++) {
      const c = i % 3 === 0 ? 0xfff4dd : i % 3 === 1 ? colorHex : 0xc9521e;
      const mat = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 1, blending: THREE.AdditiveBlending });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(pos); mesh.scale.setScalar((0.55 + Math.random() * 1.15) * scale);
      const vel = new THREE.Vector3((Math.random() - 0.5) * 26 * scale, (Math.random() - 0.5) * 26 * scale, (Math.random() - 0.5) * 26 * scale);
      this.scene.add(mesh);
      this.particles.push({ mesh, vel, life: 0.45 + Math.random() * 0.3, maxLife: 0.75 });
    }
    const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.8, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    ring.position.copy(pos); ring.scale.setScalar(scale);
    this.scene.add(ring);
    this.rings.push({ mesh: ring, life: 0.42, maxLife: 0.42, speed: 16 * scale });
  }

  spawnSparkle(pos, colorHex = 0x7fd3f4) {
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1, blending: THREE.AdditiveBlending });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(pos); mesh.scale.setScalar(0.5);
      const vel = new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
      this.scene.add(mesh);
      this.particles.push({ mesh, vel, life: 0.3, maxLife: 0.3 });
    }
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += dt * 7; p.mesh.rotation.y += dt * 5;
      p.mesh.material.opacity = Math.max(0, p.life / p.maxLife);
      if (p.life <= 0) {
        this.scene.remove(p.mesh); p.mesh.material.dispose();
        this.particles.splice(i, 1);
      }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      r.mesh.scale.addScalar(r.speed * dt);
      r.mesh.material.opacity = Math.max(0, (r.life / r.maxLife) * 0.8);
      if (r.life <= 0) {
        this.scene.remove(r.mesh); r.mesh.material.dispose();
        this.rings.splice(i, 1);
      }
    }
    for (let i = this.dissolves.length - 1; i >= 0; i--) {
      const d = this.dissolves[i];
      d.progress += dt * 1.9;
      d.mat.uniforms.uProgress.value = d.progress;
      d.mesh.scale.multiplyScalar(1 + dt * 0.45);
      if (d.progress >= 1.0) {
        this.scene.remove(d.mesh); d.mat.dispose();
        this.dissolves.splice(i, 1);
      }
    }
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const a = this.arcs[i];
      a.life -= dt; a.mat.opacity = Math.max(0, a.life / 0.18);
      if (a.life <= 0) {
        this.scene.remove(a.line); a.geo.dispose(); a.mat.dispose();
        this.arcs.splice(i, 1);
      }
    }
  }

  clear() {
    this.particles.forEach((p) => { this.scene.remove(p.mesh); p.mesh.material.dispose(); });
    this.rings.forEach((r) => { this.scene.remove(r.mesh); r.mesh.material.dispose(); });
    this.dissolves.forEach((d) => { this.scene.remove(d.mesh); d.mat.dispose(); });
    this.arcs.forEach((a) => { this.scene.remove(a.line); a.geo.dispose(); a.mat.dispose(); });
    this.particles = []; this.rings = []; this.dissolves = []; this.arcs = [];
  }
}

/** Instanced object pools for asteroids, pickup crystals, player tracers, and enemy plasma bolts. */
export class InstancedPoolManager {
  constructor(scene, rockTextures) {
    this.scene = scene;
    this.dummy = new THREE.Object3D();
    this.zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

    const astGeo = new THREE.IcosahedronGeometry(1.0, 2);
    const pos = astGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(pos, i);
      const n1 = Math.sin(v.x * 3.4 + v.y * 1.9) * 0.14;
      const n2 = Math.cos(v.y * 4.2 - v.z * 2.7) * 0.11;
      const n3 = Math.sin(v.z * 5.8 + v.x * 3.1) * 0.06;
      const crater = Math.max(0, 0.22 - v.distanceTo(new THREE.Vector3(0.6, 0.5, 0.6)) * 0.35);
      v.multiplyScalar(0.86 + n1 + n2 + n3 - crater);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    astGeo.computeVertexNormals();
    this.maxAsteroids = 72;
    this.asteroidMesh = new THREE.InstancedMesh(
      astGeo,
      new THREE.MeshStandardMaterial({
        color: 0xffffff, map: rockTextures.map, bumpMap: rockTextures.bumpMap,
        bumpScale: 0.14, roughness: 0.9, metalness: 0.08,
      }),
      this.maxAsteroids
    );
    this.asteroidMesh.frustumCulled = false;
    this.asteroidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.asteroidMesh);
    this.asteroids = Array.from({ length: this.maxAsteroids }, () => ({
      active: false, pos: new THREE.Vector3(), rot: new THREE.Euler(), rotSpd: new THREE.Vector3(),
      radius: 1.5, speed: 30, hp: 2, hitFlash: 0, grazed: false, baseColor: new THREE.Color(0xc8c2b8),
    }));

    this.maxItems = 40;
    this.itemMesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.75, 0),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x3a3228, emissiveIntensity: 0.9, roughness: 0.16, metalness: 0.88 }),
      this.maxItems
    );
    this.itemMesh.frustumCulled = false;
    this.itemMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.itemMesh);
    this.items = Array.from({ length: this.maxItems }, () => ({
      active: false, pos: new THREE.Vector3(), rotY: 0, type: 'crystal', color: new THREE.Color(0x7fd3f4),
    }));

    const pBoltGeo = new THREE.CylinderGeometry(0.065, 0.065, 3.2, 6);
    pBoltGeo.rotateX(Math.PI / 2);
    this.maxPBolts = 110;
    this.pBoltMesh = new THREE.InstancedMesh(pBoltGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), this.maxPBolts);
    this.pBoltMesh.frustumCulled = false;
    this.pBoltMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.pBoltMesh);
    this.pBolts = Array.from({ length: this.maxPBolts }, () => ({
      active: false, pos: new THREE.Vector3(), prevPos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion(),
      life: 0, dmg: 1, pierce: false, color: new THREE.Color(0x9ce3ff),
    }));

    this.maxEBolts = 120;
    this.eBoltMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.4, 10, 10), new THREE.MeshBasicMaterial({ color: 0xff7b36 }), this.maxEBolts);
    this.eBoltMesh.frustumCulled = false;
    this.eBoltMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.eBoltMesh);
    this.eBolts = Array.from({ length: this.maxEBolts }, () => ({
      active: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, grazed: false,
    }));

    this.clearAll();
  }

  spawnAsteroid(x, y, z, radius, speed) {
    const s = this.asteroids.find((a) => !a.active);
    if (!s) return null;
    const rockTones = [0xd4cec4, 0xb8b2a8, 0xa89f96, 0xc9beb0, 0x9e9a95];
    s.active = true; s.pos.set(x, y, z); s.rot.set(Math.random() * 6, Math.random() * 6, 0);
    s.rotSpd.set((Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 0.7);
    s.radius = radius; s.speed = speed; s.hp = Math.ceil(radius * 1.25); s.hitFlash = 0; s.grazed = false;
    s.baseColor.setHex(rockTones[Math.floor(Math.random() * rockTones.length)]);
    return s;
  }

  spawnItem(pos, forcedType = null) {
    const s = this.items.find((it) => !it.active);
    if (!s) return;
    const r = Math.random();
    const type = forcedType || (r < 0.48 ? 'crystal' : r < 0.64 ? 'health' : r < 0.78 ? 'shield' : r < 0.9 ? 'boost' : 'multiplier');
    const cols = { crystal: 0x7fd3f4, health: 0x6bd4a5, shield: 0x5aa6d6, boost: 0xf4c57a, multiplier: 0xe68b45 };
    s.active = true; s.pos.copy(pos); s.rotY = 0; s.type = type; s.color.setHex(cols[type]);
  }

  spawnPlayerBolt(origin, target, colorHex = 0x9ce3ff, dmg = 1, pierce = false, speed = 165) {
    const s = this.pBolts.find((b) => !b.active);
    if (!s) return false;
    s.active = true; s.pos.copy(origin); s.prevPos.copy(origin);
    s.vel.subVectors(target, origin).normalize().multiplyScalar(speed);
    this.dummy.position.copy(origin); this.dummy.lookAt(target);
    s.quat.copy(this.dummy.quaternion);
    s.life = 1.55; s.dmg = dmg; s.pierce = pierce; s.color.setHex(colorHex);
    return true;
  }

  spawnEnemyBolt(origin, target, speed = 48) {
    const s = this.eBolts.find((b) => !b.active);
    if (!s) return;
    s.active = true; s.pos.copy(origin);
    s.vel.subVectors(target, origin).normalize().multiplyScalar(speed);
    s.life = 4.5; s.grazed = false;
  }

  spawnEnemyBoltVel(origin, vel) {
    const s = this.eBolts.find((b) => !b.active);
    if (!s) return;
    s.active = true; s.pos.copy(origin);
    s.vel.copy(vel);
    s.life = 4.5; s.grazed = false;
  }

  applyGravity(pos, vel, wells, dt, strength = 1.0) {
    for (const w of wells) {
      const delta = new THREE.Vector3().subVectors(w.pos, pos);
      const d = delta.length();
      if (d > 1.5 && d < 28) {
        vel.addScaledVector(delta.normalize(), (360 * strength / (d * d + 12)) * dt);
      }
    }
  }

  update(dt, speedMult, playerPos, magnetRange, gravityWells, onCollect) {
    const hitWhite = new THREE.Color(0xfff0d4);

    for (let i = 0; i < this.maxAsteroids; i++) {
      const a = this.asteroids[i];
      if (!a.active) { this.asteroidMesh.setMatrixAt(i, this.zeroMatrix); continue; }
      a.pos.z += a.speed * speedMult * dt;
      a.rot.x += a.rotSpd.x * dt; a.rot.y += a.rotSpd.y * dt;
      if (a.hitFlash > 0) a.hitFlash--;
      if (a.pos.z > 24) { a.active = false; this.asteroidMesh.setMatrixAt(i, this.zeroMatrix); continue; }
      this.dummy.position.copy(a.pos); this.dummy.rotation.copy(a.rot); this.dummy.scale.setScalar(a.radius);
      this.dummy.updateMatrix();
      this.asteroidMesh.setMatrixAt(i, this.dummy.matrix);
      this.asteroidMesh.setColorAt(i, a.hitFlash > 0 ? hitWhite : a.baseColor);
    }
    this.asteroidMesh.instanceMatrix.needsUpdate = true;
    if (this.asteroidMesh.instanceColor) this.asteroidMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < this.maxItems; i++) {
      const it = this.items[i];
      if (!it.active) { this.itemMesh.setMatrixAt(i, this.zeroMatrix); continue; }
      it.pos.z += 22 * speedMult * dt;
      it.rotY += dt * 3.2;
      const dist = it.pos.distanceTo(playerPos);
      if (dist < magnetRange) it.pos.lerp(playerPos, Math.min(1, dt * 8.5));
      if (dist < 2.6) {
        it.active = false; this.itemMesh.setMatrixAt(i, this.zeroMatrix);
        onCollect(it.type, it.pos);
        continue;
      }
      if (it.pos.z > 22) { it.active = false; this.itemMesh.setMatrixAt(i, this.zeroMatrix); continue; }
      this.dummy.position.copy(it.pos); this.dummy.rotation.set(0.4, it.rotY, 0.2); this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.itemMesh.setMatrixAt(i, this.dummy.matrix);
      this.itemMesh.setColorAt(i, it.color);
    }
    this.itemMesh.instanceMatrix.needsUpdate = true;
    if (this.itemMesh.instanceColor) this.itemMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < this.maxPBolts; i++) {
      const b = this.pBolts[i];
      if (!b.active) { this.pBoltMesh.setMatrixAt(i, this.zeroMatrix); continue; }
      if (gravityWells.length > 0) {
        this.applyGravity(b.pos, b.vel, gravityWells, dt, 0.85);
        this.dummy.position.copy(b.pos);
        this.dummy.lookAt(b.pos.x + b.vel.x, b.pos.y + b.vel.y, b.pos.z + b.vel.z);
        b.quat.copy(this.dummy.quaternion);
      }
      b.prevPos.copy(b.pos);
      b.pos.addScaledVector(b.vel, dt);
      b.life -= dt;
      if (b.life <= 0 || b.pos.z < -260) { b.active = false; this.pBoltMesh.setMatrixAt(i, this.zeroMatrix); continue; }
      this.dummy.position.copy(b.pos); this.dummy.quaternion.copy(b.quat); this.dummy.scale.set(1, 1, b.pierce ? 1.8 : 1);
      this.dummy.updateMatrix();
      this.pBoltMesh.setMatrixAt(i, this.dummy.matrix);
      this.pBoltMesh.setColorAt(i, b.color);
    }
    this.pBoltMesh.instanceMatrix.needsUpdate = true;
    if (this.pBoltMesh.instanceColor) this.pBoltMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < this.maxEBolts; i++) {
      const b = this.eBolts[i];
      if (!b.active) { this.eBoltMesh.setMatrixAt(i, this.zeroMatrix); continue; }
      b.pos.addScaledVector(b.vel, dt);
      b.life -= dt;
      if (b.life <= 0 || b.pos.z > 24) { b.active = false; this.eBoltMesh.setMatrixAt(i, this.zeroMatrix); continue; }
      this.dummy.position.copy(b.pos); this.dummy.rotation.set(0, 0, 0); this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.eBoltMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.eBoltMesh.instanceMatrix.needsUpdate = true;
  }

  clearAll() {
    this.asteroids.forEach((a, i) => { a.active = false; this.asteroidMesh.setMatrixAt(i, this.zeroMatrix); });
    this.items.forEach((it, i) => { it.active = false; this.itemMesh.setMatrixAt(i, this.zeroMatrix); });
    this.pBolts.forEach((b, i) => { b.active = false; this.pBoltMesh.setMatrixAt(i, this.zeroMatrix); });
    this.eBolts.forEach((b, i) => { b.active = false; this.eBoltMesh.setMatrixAt(i, this.zeroMatrix); });
    this.asteroidMesh.instanceMatrix.needsUpdate = true;
    this.itemMesh.instanceMatrix.needsUpdate = true;
    this.pBoltMesh.instanceMatrix.needsUpdate = true;
    this.eBoltMesh.instanceMatrix.needsUpdate = true;
  }
}

/** Multi-target Bezier homing missile lock-on system. */
export class MissileSystem {
  constructor(scene) {
    this.scene = scene;
    this.lockOverlay = document.getElementById('lock-overlay');
    this.lockedTargets = [];
    this.missiles = [];
    this.charge = 100;
    this.lockSweepTimer = 0;
    this.missileGeo = new THREE.ConeGeometry(0.18, 1.35, 6);
    this.missileGeo.rotateX(Math.PI / 2);
    this.missileMat = new THREE.MeshBasicMaterial({ color: 0xf4c57a });
  }

  updateLocking(dt, isHolding, reticleScreen, camera, candidates, audio, rechargeMult = 1.0) {
    this.charge = Math.min(100, this.charge + 18 * rechargeMult * dt);
    this.lockOverlay.innerHTML = '';

    if (!isHolding || this.charge < 35) return;

    this.lockSweepTimer -= dt;
    if (this.lockSweepTimer <= 0 && this.lockedTargets.length < 4) {
      for (const c of candidates) {
        if (this.lockedTargets.includes(c) || !c.isAlive()) continue;
        const proj = c.getPos().clone().project(camera);
        if (proj.z >= 1.0 || proj.z < -1.0) continue;
        const sx = (proj.x * 0.5 + 0.5) * window.innerWidth;
        const sy = (-proj.y * 0.5 + 0.5) * window.innerHeight;
        if (Math.hypot(sx - reticleScreen.x, sy - reticleScreen.y) < 175) {
          this.lockedTargets.push(c);
          this.lockSweepTimer = 0.14;
          audio.playLockBeep(this.lockedTargets.length);
          break;
        }
      }
    }

    this.lockedTargets = this.lockedTargets.filter((t) => t.isAlive());
    this.lockedTargets.forEach((t, idx) => {
      const proj = t.getPos().clone().project(camera);
      if (proj.z < 1.0 && proj.z > -1.0) {
        const sx = (proj.x * 0.5 + 0.5) * window.innerWidth;
        const sy = (-proj.y * 0.5 + 0.5) * window.innerHeight;
        const el = document.createElement('div');
        el.className = 'lock-bracket';
        el.style.left = `${sx}px`;
        el.style.top = `${sy}px`;
        el.innerHTML = `<span class="lock-label">LOCK 0${idx + 1}</span>`;
        this.lockOverlay.appendChild(el);
      }
    });
  }

  fireVolley(origin, audio) {
    if (this.lockedTargets.length === 0 || this.charge < 35) {
      this.lockedTargets = [];
      this.lockOverlay.innerHTML = '';
      return 0;
    }
    const count = this.lockedTargets.length;
    this.charge = Math.max(0, this.charge - (25 + count * 15));
    this.lockedTargets.forEach((target, idx) => {
      const mesh = new THREE.Mesh(this.missileGeo, this.missileMat);
      mesh.position.copy(origin);
      this.scene.add(mesh);
      const side = idx % 2 === 0 ? -1 : 1;
      const p0 = origin.clone();
      const p3 = target.getPos().clone();
      const p1 = p0.clone().add(new THREE.Vector3(side * (9 + idx * 3), 4 + Math.random() * 4, -14));
      const p2 = p3.clone().add(new THREE.Vector3(side * 5, 3, 18));
      this.missiles.push({ mesh, target, p0, p1, p2, t: 0, speed: 1.45 });
    });
    audio.playMissile(0);
    this.lockedTargets = [];
    this.lockOverlay.innerHTML = '';
    return count;
  }

  updateMissiles(dt, particles, onImpact) {
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.t += dt * m.speed;
      const p3 = m.target.isAlive() ? m.target.getPos() : m.p2;
      const u = Math.min(1, m.t), inv = 1 - u;
      const pos = new THREE.Vector3()
        .addScaledVector(m.p0, inv * inv * inv)
        .addScaledVector(m.p1, 3 * inv * inv * u)
        .addScaledVector(m.p2, 3 * inv * u * u)
        .addScaledVector(p3, u * u * u);
      m.mesh.lookAt(pos); m.mesh.position.copy(pos);
      if (Math.random() < 0.6) particles.spawnSparkle(pos, 0xf4c57a);
      if (m.t >= 1.0) { onImpact(m.target, pos); this.scene.remove(m.mesh); this.missiles.splice(i, 1); }
    }
  }

  clear() {
    this.lockedTargets = []; this.lockOverlay.innerHTML = '';
    this.missiles.forEach((m) => this.scene.remove(m.mesh));
    this.missiles = []; this.charge = 100;
  }
}

/** Telegraphed multi-part Boss: The Singularity Warden with Phase 2 overdrive. */
export class BossSystem {
  constructor(scene, hullTextures) {
    this.scene = scene; this.hullTex = hullTextures;
    this.active = false; this.group = null; this.parts = [];
    this.phase2 = false;
    this.ringTimer = 2.4;
    this.beamState = 'IDLE'; this.beamTimer = 2.8; this.beamLaneX = 0; this.beamLaneY = 0;
    this.telegraphLine = null; this.plasmaBeam = null;
  }

  spawn() {
    this.clear(); this.active = true; this.phase2 = false; this.ringTimer = 2.4;
    this.group = new THREE.Group();
    this.group.position.set(0, 2, -135);

    const armorMat = new THREE.MeshStandardMaterial({
      color: 0x4b5058, map: this.hullTex.map, bumpMap: this.hullTex.bumpMap, bumpScale: 0.06,
      metalness: 0.84, roughness: 0.42,
    });
    const coreMat = new THREE.MeshStandardMaterial({ color: 0xf4c57a, emissive: 0xd96b27, emissiveIntensity: 2.6 });
    const pylonMat = new THREE.MeshStandardMaterial({ color: 0x7fd3f4, emissive: 0x5ab8e0, emissiveIntensity: 2.2 });
    const turretMat = new THREE.MeshStandardMaterial({ color: 0x61666e, emissive: 0xc9521e, emissiveIntensity: 1.5, metalness: 0.8, roughness: 0.35 });

    this.group.add(new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.9, 16, 48), armorMat));
    const coreMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(3.1, 2), coreMat.clone());
    this.group.add(coreMesh);
    this.coreShieldMesh = new THREE.Mesh(new THREE.SphereGeometry(4.0, 22, 16), new THREE.MeshBasicMaterial({ color: 0x7fd3f4, transparent: true, opacity: 0.25, wireframe: true }));
    this.coreShieldMesh.userData.baseWireframe = true;
    this.group.add(this.coreShieldMesh);

    const lPylon = new THREE.Mesh(new THREE.OctahedronGeometry(1.7, 0), pylonMat.clone()); lPylon.position.set(-7.6, 3.2, 1.0); this.group.add(lPylon);
    const rPylon = new THREE.Mesh(new THREE.OctahedronGeometry(1.7, 0), pylonMat.clone()); rPylon.position.set(7.6, 3.2, 1.0); this.group.add(rPylon);
    const lTurret = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.8, 3.4), turretMat.clone()); lTurret.position.set(-7.2, -3.0, 1.5); this.group.add(lTurret);
    const rTurret = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.8, 3.4), turretMat.clone()); rTurret.position.set(7.2, -3.0, 1.5); this.group.add(rTurret);

    this.parts = [
      { id: 'L-PYLON', type: 'pylon', mesh: lPylon, hp: 22, maxHp: 22, radius: 2.2, hitFlash: 0, alive: true },
      { id: 'R-PYLON', type: 'pylon', mesh: rPylon, hp: 22, maxHp: 22, radius: 2.2, hitFlash: 0, alive: true },
      { id: 'L-TURRET', type: 'turret', mesh: lTurret, hp: 24, maxHp: 24, radius: 2.3, hitFlash: 0, alive: true },
      { id: 'R-TURRET', type: 'turret', mesh: rTurret, hp: 24, maxHp: 24, radius: 2.3, hitFlash: 0, alive: true },
      { id: 'CORE', type: 'core', mesh: coreMesh, hp: 90, maxHp: 90, radius: 3.8, hitFlash: 0, alive: true },
    ];

    const lineGeo = new THREE.CylinderGeometry(0.08, 0.08, 120, 6); lineGeo.rotateX(Math.PI / 2);
    this.telegraphLine = new THREE.Mesh(lineGeo, new THREE.MeshBasicMaterial({ color: 0xe04f3e, transparent: true, opacity: 0.78 }));
    this.telegraphLine.visible = false; this.scene.add(this.telegraphLine);

    const beamGeo = new THREE.CylinderGeometry(2.4, 2.4, 120, 16); beamGeo.rotateX(Math.PI / 2);
    this.plasmaBeam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xf4c57a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending }));
    this.plasmaBeam.visible = false; this.scene.add(this.plasmaBeam);

    this.scene.add(this.group);
    this.time = 0; this.fireTimer = 1.4; this.beamState = 'IDLE'; this.beamTimer = 3.2;
  }

  hasActivePylons() { return this.parts.some((p) => p.type === 'pylon' && p.alive); }
  getCoreHpPct() { const c = this.parts.find((p) => p.type === 'core'); return c ? Math.max(0, c.hp / c.maxHp) : 0; }

  update(dt, playerPos, pools, audio, onBeamHit, onPhase2 = null) {
    if (!this.active || !this.group) return;
    const pylonsUp = this.hasActivePylons();
    if (!pylonsUp && !this.phase2) {
      this.phase2 = true;
      if (onPhase2) onPhase2();
    }

    this.time += dt * (this.phase2 ? 1.35 : 1.0);
    this.group.position.z = THREE.MathUtils.lerp(this.group.position.z, -44, dt * 1.4);
    this.group.position.x = Math.sin(this.time * 0.75) * 9.5;
    this.group.position.y = Math.cos(this.time * 0.9) * 3.8 + 1.5;

    this.coreShieldMesh.visible = pylonsUp;
    this.coreShieldMesh.rotation.y += dt * 1.4;

    this.parts.forEach((p) => {
      if (!p.alive) return;
      if (p.hitFlash > 0) {
        p.hitFlash--;
        p.mesh.material.emissive.setHex(p.hitFlash > 0 ? 0xffffff : (p.type === 'pylon' ? 0x5ab8e0 : p.type === 'turret' ? 0xc9521e : (this.phase2 ? 0xff4422 : 0xd96b27)));
      }
    });

    // Turret plasma volleys
    this.fireTimer -= dt;
    if (this.fireTimer <= 0 && this.group.position.z > -58) {
      this.fireTimer = pylonsUp ? 1.25 : 0.85;
      this.parts.filter((p) => p.type === 'turret' && p.alive).forEach((t) => {
        const wp = new THREE.Vector3(); t.mesh.getWorldPosition(wp);
        pools.spawnEnemyBolt(wp, playerPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.5, (Math.random() - 0.5) * 2, 0)), 52);
      });
      audio.playEnemyShot(this.group.position.x / 20);
    }

    // Phase 2 radial plasma ring attack from exposed Core
    if (this.phase2 && this.group.position.z > -55) {
      this.ringTimer -= dt;
      if (this.ringTimer <= 0) {
        this.ringTimer = 2.6;
        const core = this.parts.find((p) => p.type === 'core');
        if (core && core.alive) {
          const cw = new THREE.Vector3(); core.mesh.getWorldPosition(cw);
          const toPlayer = new THREE.Vector3().subVectors(playerPos, cw).normalize();
          for (let k = 0; k < 8; k++) {
            const ang = (k / 8) * Math.PI * 2 + this.time * 0.6;
            const vel = toPlayer.clone().multiplyScalar(38);
            vel.x += Math.cos(ang) * 9.5;
            vel.y += Math.sin(ang) * 7.5;
            pools.spawnEnemyBoltVel(cw, vel);
          }
          audio.playEnemyShot(cw.x / 20);
        }
      }
    }

    // Telegraphed Singularity Beam attack
    this.beamTimer -= dt;
    if (this.beamState === 'IDLE' && this.beamTimer <= 0 && this.group.position.z > -55) {
      this.beamState = 'TELEGRAPH';
      this.beamTimer = this.phase2 ? 0.72 : 0.85;
      this.beamLaneX = playerPos.x;
      this.beamLaneY = playerPos.y;
      this.telegraphLine.position.set(this.beamLaneX, this.beamLaneY, -35);
      this.telegraphLine.visible = true;
      audio.playLockBeep(3);
    } else if (this.beamState === 'TELEGRAPH' && this.beamTimer <= 0) {
      this.beamState = 'FIRING';
      this.beamTimer = 1.05;
      this.telegraphLine.visible = false;
      this.plasmaBeam.position.set(this.beamLaneX, this.beamLaneY, -35);
      this.plasmaBeam.visible = true;
      audio.playExplosion(1.6, this.beamLaneX / 20);
    } else if (this.beamState === 'FIRING') {
      this.plasmaBeam.scale.setScalar(0.9 + Math.sin(this.time * 55) * 0.14);
      if (Math.hypot(playerPos.x - this.beamLaneX, playerPos.y - this.beamLaneY) < 3.1) {
        onBeamHit(new THREE.Vector3(this.beamLaneX, this.beamLaneY, 0));
      }
      if (this.beamTimer <= 0) {
        this.beamState = 'IDLE';
        this.beamTimer = this.phase2 ? 2.3 : 3.4;
        this.plasmaBeam.visible = false;
      }
    }
  }

  damagePart(part, dmg, particles, audio, onPartDead, onBossDead) {
    if (!part.alive) return false;
    if (part.type === 'core' && this.hasActivePylons()) { audio.playShieldHit(); return false; }
    part.hp -= dmg; part.hitFlash = 2; part.mesh.material.emissive.setHex(0xffffff);
    if (part.hp <= 0) {
      part.alive = false;
      const wp = new THREE.Vector3(); part.mesh.getWorldPosition(wp);
      part.mesh.visible = false;
      particles.spawnDissolve(wp, part.radius, part.type === 'core' ? 0xf4c57a : 0x7fd3f4);
      particles.spawnExplosion(wp, part.type === 'core' ? 0xf4c57a : 0xd4893b, part.type === 'core' ? 3.2 : 1.7);
      audio.playExplosion(part.type === 'core' ? 2.6 : 1.4, wp.x / 20);
      onPartDead(part);
      if (part.type === 'core') { this.clear(); onBossDead(); }
    }
    return true;
  }

  clear() {
    this.active = false; this.phase2 = false;
    if (this.group) {
      this.scene.remove(this.group);
      this.group.traverse((c) => {
        if (c.geometry) c.geometry.dispose();
        if (c.material && !Array.isArray(c.material)) c.material.dispose();
      });
      this.group = null;
    }
    if (this.telegraphLine) { this.scene.remove(this.telegraphLine); this.telegraphLine.geometry.dispose(); this.telegraphLine.material.dispose(); this.telegraphLine = null; }
    if (this.plasmaBeam) { this.scene.remove(this.plasmaBeam); this.plasmaBeam.geometry.dispose(); this.plasmaBeam.material.dispose(); this.plasmaBeam = null; }
    this.parts = [];
  }
}
