import * as THREE from 'three';
import { SHIP_CLASSES } from './constants.js';

/** Additive exhaust contrail ribbons trailing behind thruster nozzles. */
export class TrailSystem {
  constructor(scene, maxPoints = 22) {
    this.scene = scene;
    this.maxPoints = maxPoints;
    this.trails = [this.createRibbon(), this.createRibbon()];
  }

  createRibbon() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.maxPoints * 6), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.maxPoints * 6), 3));
    const idx = [];
    for (let i = 0; i < this.maxPoints - 1; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.42,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return { mesh, geo, history: Array.from({ length: this.maxPoints }, () => new THREE.Vector3()), init: false };
  }

  reset(l, r) {
    [l, r].forEach((p, idx) => {
      this.trails[idx].history.forEach((h) => h.copy(p));
      this.trails[idx].init = true;
    });
  }

  update(dt, l, r, boosting, speedMult, visible = true) {
    const headCol = boosting ? new THREE.Color(0xc2ecff) : new THREE.Color(0x7fd3f4);
    const tailCol = boosting ? new THREE.Color(0xf4c57a) : new THREE.Color(0x1e4c6b);
    [l, r].forEach((pos, idx) => {
      const t = this.trails[idx];
      t.mesh.visible = visible;
      if (!t.init) { t.history.forEach((h) => h.copy(pos)); t.init = true; }
      for (let i = this.maxPoints - 1; i > 0; i--) {
        t.history[i].copy(t.history[i - 1]);
        t.history[i].z += 30 * speedMult * dt;
      }
      t.history[0].copy(pos);
      const pa = t.geo.attributes.position.array, ca = t.geo.attributes.color.array;
      for (let i = 0; i < this.maxPoints; i++) {
        const frac = 1 - i / (this.maxPoints - 1);
        const w = (boosting ? 0.22 : 0.11) * frac;
        const p = t.history[i]; const vi = i * 6;
        pa[vi] = p.x; pa[vi + 1] = p.y + w; pa[vi + 2] = p.z;
        pa[vi + 3] = p.x; pa[vi + 4] = p.y - w; pa[vi + 5] = p.z;
        const c = headCol.clone().lerp(tailCol, 1 - frac).multiplyScalar(frac * frac);
        ca[vi] = c.r; ca[vi + 1] = c.g; ca[vi + 2] = c.b;
        ca[vi + 3] = c.r; ca[vi + 4] = c.g; ca[vi + 5] = c.b;
      }
      t.geo.attributes.position.needsUpdate = true;
      t.geo.attributes.color.needsUpdate = true;
    });
  }
}

/** Player starfighter system: PBR ship classes, Fresnel shield, muzzle flashes, and diegetic cockpit HUD. */
export class ShipSystem {
  constructor(scene, hullTextures) {
    this.scene = scene;
    this.hullTex = hullTextures;
    this.group = new THREE.Group();
    this.chassisGroup = new THREE.Group();
    this.group.add(this.chassisGroup);

    this.classId = 'INTERCEPTOR';
    this.stats = SHIP_CLASSES.INTERCEPTOR;
    this.velocity = new THREE.Vector3();
    this.bounds = { x: 16, y: 9.2 };
    this.health = 100; this.maxHealth = 100;
    this.shield = 25; this.energy = 100;
    this.isBoosting = false; this.invulnTimer = 0;
    this.fireCooldown = 0; this.barrelHeat = 0;
    this.overheated = false;
    this.rollTimer = 0; this.rollDir = 1; this.rollCooldown = 0;
    this.sparkTimer = 0;
    this._hudKey = '';

    this.engineLight = new THREE.PointLight(0x7fd3f4, 4.2, 13, 1.8);
    this.engineLight.position.set(0, 0.2, 3.2);
    this.group.add(this.engineLight);

    this.muzzleLight = new THREE.PointLight(0x9ce3ff, 0, 14, 1.6);
    this.muzzleLight.position.set(0, 0.1, -3.2);
    this.group.add(this.muzzleLight);
    this.muzzleLightTimer = 0;

    this.buildMuzzleFlashes();
    this.buildShieldAndCockpit();
    this.setClass('INTERCEPTOR');
    this.scene.add(this.group);
  }

  get isRolling() { return this.rollTimer > 0; }

  buildMuzzleFlashes() {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(180,235,255,0.85)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;

    this.flashes = Array.from({ length: 4 }, () => {
      const mat = new THREE.SpriteMaterial({
        map: tex, color: 0x9ce3ff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      this.scene.add(sp);
      return { sp, mat, life: 0 };
    });
  }

  triggerMuzzleFlash(origins, colorHex = 0x9ce3ff) {
    this.muzzleLight.color.setHex(colorHex);
    this.muzzleLight.intensity = 5.0;
    this.muzzleLightTimer = 0.065;
    origins.forEach((orig, idx) => {
      const f = this.flashes[idx % this.flashes.length];
      f.sp.position.copy(orig);
      f.sp.scale.set(1.5, 1.5, 1.5);
      f.mat.color.setHex(colorHex);
      f.mat.opacity = 0.95;
      f.sp.visible = true;
      f.life = 0.06;
    });
  }

  buildShieldAndCockpit() {
    this.shieldMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 }, uOpacity: { value: 0 },
        uHitPoint: { value: new THREE.Vector3(0, 0, -2.8) }, uHitTime: { value: 10.0 },
      },
      vertexShader: `
        varying vec3 vNormal; varying vec3 vViewDir; varying vec3 vLocalPos;
        void main() {
          vLocalPos = position;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uTime; uniform float uOpacity; uniform vec3 uHitPoint; uniform float uHitTime;
        varying vec3 vNormal; varying vec3 vViewDir; varying vec3 vLocalPos;
        void main() {
          float fresnel = pow(1.0 - abs(dot(vNormal, vViewDir)), 3.0);
          vec3 p = vLocalPos * 4.2;
          float hex = abs(sin(p.x * 1.73 + p.y) * sin(p.y * 1.73 - p.z) * sin(p.z * 1.73 + p.x));
          float grid = smoothstep(0.18, 0.28, hex);
          float d = distance(vLocalPos, uHitPoint);
          float wave = exp(-pow((d - uHitTime * 7.5) * 3.2, 2.0)) * exp(-uHitTime * 2.2);
          vec3 col = mix(vec3(0.28, 0.56, 0.78), vec3(0.55, 0.85, 0.98), fresnel) + vec3(0.96, 0.77, 0.48) * wave * 2.0;
          gl_FragColor = vec4(col, clamp((fresnel * 0.55 + grid * 0.08) * uOpacity + wave * 0.85, 0.0, 0.92));
        }
      `,
    });
    this.shieldMesh = new THREE.Mesh(new THREE.SphereGeometry(3.15, 28, 22), this.shieldMat);
    this.group.add(this.shieldMesh);

    this.cockpitGroup = new THREE.Group();
    const strutMat = new THREE.MeshStandardMaterial({
      color: 0x3b4047, map: this.hullTex.map, bumpMap: this.hullTex.bumpMap, bumpScale: 0.04,
      metalness: 0.78, roughness: 0.42,
    });
    [-1, 1].forEach((side) => {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.68, 2.4), strutMat);
      strut.position.set(side * 1.06, 0.35, -1.2);
      strut.rotation.z = side * 0.36;
      this.cockpitGroup.add(strut);
    });
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.09, 0.16), strutMat);
    topBar.position.set(0, 1.02, -1.65);
    this.cockpitGroup.add(topBar);

    const holoArcMat = new THREE.MeshBasicMaterial({ color: 0x7fd3f4, transparent: true, opacity: 0.34, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const arc1 = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.47, 32, 1, -0.6, 1.2), holoArcMat);
    arc1.position.set(0, 0.15, -1.55);
    this.cockpitGroup.add(arc1);
    const arc2 = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.47, 32, 1, Math.PI - 0.6, 1.2), holoArcMat);
    arc2.position.set(0, 0.15, -1.55);
    this.cockpitGroup.add(arc2);

    // Diegetic 3D Cockpit Holographic Canopy Visor
    this.cockpitHudCanvas = document.createElement('canvas');
    this.cockpitHudCanvas.width = 256;
    this.cockpitHudCanvas.height = 128;
    this.cockpitHudCtx = this.cockpitHudCanvas.getContext('2d');
    this.cockpitHudTex = new THREE.CanvasTexture(this.cockpitHudCanvas);
    this.cockpitHudTex.colorSpace = THREE.SRGBColorSpace;
    const visorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.96, 0.42),
      new THREE.MeshBasicMaterial({
        map: this.cockpitHudTex, transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      })
    );
    visorMesh.position.set(0, 0.10, -1.55);
    visorMesh.rotation.x = -0.14;
    this.cockpitGroup.add(visorMesh);

    this.cockpitGroup.visible = false;
    this.group.add(this.cockpitGroup);
  }

  updateCockpitGauges() {
    if (!this.cockpitGroup.visible || !this.cockpitHudCtx) return;
    const hp = Math.round((this.health / this.maxHealth) * 100);
    const sh = Math.min(100, Math.round(this.shield));
    const ht = Math.round(this.barrelHeat * 100);
    const en = Math.round(this.energy);
    const vel = Math.round(this.velocity.length() * 12);
    const roll = Math.round(this.group.rotation.z * 20);
    const key = `${hp}|${sh}|${ht}|${en}|${vel}|${roll}|${this.overheated ? 1 : 0}`;
    if (key === this._hudKey) return;
    this._hudKey = key;

    const ctx = this.cockpitHudCtx;
    ctx.clearRect(0, 0, 256, 128);

    const drawBar = (x, y, w, h, pct, col, label) => {
      ctx.strokeStyle = 'rgba(127, 211, 244, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, w, h);
      ctx.fillStyle = col;
      ctx.fillRect(x + 2, y + 2, Math.max(0, (w - 4) * (pct / 100)), h - 4);
      ctx.fillStyle = '#e8f7ff';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(label, x, y - 4);
    };

    drawBar(10, 26, 68, 12, hp, hp < 30 ? '#e04f3e' : '#6bd4a5', `HULL ${hp}%`);
    drawBar(10, 62, 68, 12, sh, '#7fd3f4', `SHLD ${sh}%`);
    drawBar(178, 26, 68, 12, ht, (this.overheated || ht > 80) ? '#e04f3e' : '#d4893b', this.overheated ? 'OVERHEAT' : `HEAT ${ht}%`);
    drawBar(178, 62, 68, 12, en, '#f4c57a', `BOOST ${en}%`);

    // Artificial horizon & speed telemetry in center
    ctx.save();
    ctx.translate(128, 52);
    ctx.rotate(-this.group.rotation.z * 0.6);
    ctx.strokeStyle = 'rgba(244, 197, 122, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-26, 0); ctx.lineTo(-9, 0);
    ctx.moveTo(9, 0); ctx.lineTo(26, 0);
    ctx.moveTo(-9, 0); ctx.lineTo(-9, 5);
    ctx.moveTo(9, 0); ctx.lineTo(9, 5);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#7fd3f4';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`VEL ${vel} KTS`, 128, 108);
    ctx.textAlign = 'left';

    this.cockpitHudTex.needsUpdate = true;
  }

  addThrusterAssembly(x, y, z, radius, length, nozzleMat, innerMat) {
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.92, radius * 1.12, length * 0.48, 16, 1, true), nozzleMat);
    bell.rotation.x = Math.PI / 2; bell.position.set(x, y, z);
    this.chassisGroup.add(bell);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.04, radius * 0.11, 8, 18), nozzleMat);
    rim.position.set(x, y, z + length * 0.22);
    this.chassisGroup.add(rim);

    const core = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.88, 16), innerMat);
    core.position.set(x, y, z + length * 0.14);
    this.chassisGroup.add(core);

    const plumeGroup = new THREE.Group();
    plumeGroup.position.set(x, y, z + length * 0.22);
    const outerPlume = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.95, length * 2.1, 14, 1, true), this.thrusterOuterMat);
    outerPlume.rotation.x = Math.PI / 2; outerPlume.position.z = length * 1.05;
    plumeGroup.add(outerPlume);
    const innerPlume = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.52, length * 1.35, 12, 1, true), this.thrusterCoreMat);
    innerPlume.rotation.x = Math.PI / 2; innerPlume.position.z = length * 0.68;
    plumeGroup.add(innerPlume);
    this.chassisGroup.add(plumeGroup);
    this.thrusters.push(plumeGroup);
  }

  setClass(classId) {
    this.classId = classId;
    this.stats = SHIP_CLASSES[classId] || SHIP_CLASSES.INTERCEPTOR;
    while (this.chassisGroup.children.length > 0) {
      const c = this.chassisGroup.children[0];
      this.chassisGroup.remove(c);
      c.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material && !Array.isArray(child.material)) child.material.dispose();
      });
    }

    const hullTint = classId === 'VANGUARD' ? 0x878d94 : classId === 'PHANTOM' ? 0x5c626b : 0x7b8189;
    const hullMat = new THREE.MeshStandardMaterial({
      color: hullTint, map: this.hullTex.map, bumpMap: this.hullTex.bumpMap, bumpScale: 0.045,
      roughnessMap: this.hullTex.roughnessMap, metalness: 0.76, roughness: 0.48,
    });
    const darkArmorMat = new THREE.MeshStandardMaterial({
      color: 0x393e44, map: this.hullTex.map, bumpMap: this.hullTex.bumpMap, bumpScale: 0.055,
      roughnessMap: this.hullTex.roughnessMap, metalness: 0.82, roughness: 0.52,
    });
    const nozzleMat = new THREE.MeshStandardMaterial({
      color: 0x26292e, metalness: 0.9, roughness: 0.34, side: THREE.DoubleSide,
    });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0x121922, emissive: 0x3a2a18, emissiveIntensity: 0.32, metalness: 0.95, roughness: 0.08,
    });
    const innerCoreMat = new THREE.MeshBasicMaterial({ color: 0xe2f8ff });

    this.barrelMat = new THREE.MeshStandardMaterial({
      color: 0x33383e, emissive: 0x111518, emissiveIntensity: 0.25, metalness: 0.9, roughness: 0.3,
    });
    this.portNavMat = new THREE.MeshBasicMaterial({ color: 0xff3b2f });
    this.stbdNavMat = new THREE.MeshBasicMaterial({ color: 0x7fd3f4 });
    this.thrusterOuterMat = new THREE.MeshBasicMaterial({
      color: 0x56b6e6, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    this.thrusterCoreMat = new THREE.MeshBasicMaterial({
      color: 0xdff7ff, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    this.thrusters = [];

    if (classId === 'VANGUARD') {
      const core = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.76, 3.1), hullMat);
      this.chassisGroup.add(core);
      const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.95, 1.9, 6), hullMat);
      nose.rotation.x = -Math.PI / 2; nose.scale.set(1.25, 1, 0.56); nose.position.set(0, -0.05, -2.3);
      this.chassisGroup.add(nose);
      [-1.75, 1.75].forEach((x) => {
        const boom = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.62, 4.1), darkArmorMat);
        boom.position.set(x, -0.04, -0.2); this.chassisGroup.add(boom);
        const wingBridge = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.24, 1.9), hullMat);
        wingBridge.position.set(x * 0.58, -0.02, 0.2); this.chassisGroup.add(wingBridge);
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 1.1, 8), this.barrelMat);
        barrel.rotation.x = Math.PI / 2; barrel.position.set(x, -0.04, -2.55); this.chassisGroup.add(barrel);
      });
      const centerGun = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 1.0, 8), this.barrelMat);
      centerGun.rotation.x = Math.PI / 2; centerGun.position.set(0, -0.26, -2.5); this.chassisGroup.add(centerGun);
      this.addThrusterAssembly(-0.62, -0.02, 1.85, 0.34, 1.5, nozzleMat, innerCoreMat);
      this.addThrusterAssembly(0.62, -0.02, 1.85, 0.34, 1.5, nozzleMat, innerCoreMat);
      this.addThrusterAssembly(-1.75, -0.04, 1.95, 0.26, 1.25, nozzleMat, innerCoreMat);
      this.addThrusterAssembly(1.75, -0.04, 1.95, 0.26, 1.25, nozzleMat, innerCoreMat);
    } else if (classId === 'PHANTOM') {
      const spear = new THREE.Mesh(new THREE.ConeGeometry(0.62, 5.2, 4), hullMat);
      spear.rotation.x = -Math.PI / 2; spear.scale.set(1.5, 1, 0.45); spear.position.set(0, 0, -0.5);
      this.chassisGroup.add(spear);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.12, 1.45), darkArmorMat);
      wing.position.set(0, -0.04, 0.65); this.chassisGroup.add(wing);
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 1.9, 8), this.barrelMat);
      rail.rotation.x = Math.PI / 2; rail.position.set(0, -0.18, -2.6); this.chassisGroup.add(rail);
      this.addThrusterAssembly(-0.55, -0.03, 1.85, 0.3, 1.6, nozzleMat, innerCoreMat);
      this.addThrusterAssembly(0.55, -0.03, 1.85, 0.3, 1.6, nozzleMat, innerCoreMat);
    } else {
      const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.82, 2.6, 6), hullMat);
      nose.rotation.x = -Math.PI / 2; nose.scale.set(1.32, 1, 0.58); nose.position.set(0, -0.04, -1.75);
      this.chassisGroup.add(nose);

      const midHull = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.62, 2.55), hullMat);
      midHull.position.set(0, -0.02, 0.45); this.chassisGroup.add(midHull);

      const spineDeck = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 1.95), darkArmorMat);
      spineDeck.position.set(0, 0.34, 0.55); this.chassisGroup.add(spineDeck);
      const turretBase = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.26, 12), darkArmorMat);
      turretBase.position.set(0, 0.48, -0.08); this.chassisGroup.add(turretBase);
      [-0.12, 0.12].forEach((tx) => {
        const tb = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.95, 8), this.barrelMat);
        tb.rotation.x = Math.PI / 2; tb.position.set(tx, 0.53, -0.55); this.chassisGroup.add(tb);
      });

      [-1.18, 1.18].forEach((sx) => {
        const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.44, 2.1), darkArmorMat);
        shoulder.position.set(sx, -0.06, 0.52); shoulder.rotation.y = sx > 0 ? -0.18 : 0.18;
        this.chassisGroup.add(shoulder);
      });

      const ws = new THREE.Shape();
      ws.moveTo(0, 0.45); ws.lineTo(2.75, -0.95); ws.lineTo(2.85, -1.48); ws.lineTo(1.25, -1.25); ws.lineTo(0, -1.25); ws.closePath();
      const wg = new THREE.ExtrudeGeometry(ws, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 2 });
      const rw = new THREE.Mesh(wg, hullMat); rw.rotation.x = Math.PI / 2; rw.position.set(0.75, -0.02, 0.22);
      this.chassisGroup.add(rw);
      const lw = rw.clone(); lw.scale.x = -1; lw.position.x = -0.75; this.chassisGroup.add(lw);

      const fs = new THREE.Shape();
      fs.moveTo(0, 0); fs.lineTo(0.85, 0.95); fs.lineTo(1.38, 0.88); fs.lineTo(1.18, 0); fs.closePath();
      const fg = new THREE.ExtrudeGeometry(fs, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1 });
      [-1, 1].forEach((side) => {
        const fin = new THREE.Mesh(fg, hullMat);
        fin.rotation.y = Math.PI / 2; fin.rotation.z = side * -0.26;
        fin.position.set(side * 1.12, 0.16, 1.85);
        this.chassisGroup.add(fin);
        const tipBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), this.portNavMat);
        tipBeacon.position.set(side * 1.38, 1.02, 1.1);
        this.chassisGroup.add(tipBeacon);
      });

      [-2.95, 2.95].forEach((wx) => {
        const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.05, 8), this.barrelMat);
        gun.rotation.x = Math.PI / 2; gun.position.set(wx * 0.88, -0.14, 0.72); this.chassisGroup.add(gun);
        const probe = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.03, 1.35, 6), nozzleMat);
        probe.rotation.x = Math.PI / 2; probe.position.set(wx * 1.15, -0.06, 0.95); this.chassisGroup.add(probe);
      });

      this.addThrusterAssembly(-0.62, -0.05, 1.98, 0.42, 1.75, nozzleMat, innerCoreMat);
      this.addThrusterAssembly(0.62, -0.05, 1.98, 0.42, 1.75, nozzleMat, innerCoreMat);
      this.addThrusterAssembly(-2.02, -0.08, 1.62, 0.22, 1.25, nozzleMat, innerCoreMat);
      this.addThrusterAssembly(2.02, -0.08, 1.62, 0.22, 1.25, nozzleMat, innerCoreMat);
    }

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 14), canopyMat);
    canopy.scale.set(0.92, 0.56, 2.05); canopy.position.set(0, 0.27, -1.12);
    this.chassisGroup.add(canopy);
    const canopyFrame = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.04, 6, 16, Math.PI), darkArmorMat);
    canopyFrame.position.set(0, 0.26, -1.18); this.chassisGroup.add(canopyFrame);

    const portNav = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), this.portNavMat);
    portNav.position.set(-3.2, -0.02, 1.45); this.chassisGroup.add(portNav);
    const stbdNav = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), this.stbdNavMat);
    stbdNav.position.set(3.2, -0.02, 1.45); this.chassisGroup.add(stbdNav);
  }

  reset() {
    this.maxHealth = this.stats.maxHealth;
    this.health = this.maxHealth;
    this.shield = this.stats.startShield;
    this.energy = 100;
    this.barrelHeat = 0;
    this.overheated = false;
    this.invulnTimer = 0;
    this.rollTimer = 0;
    this.rollCooldown = 0;
    this.velocity.set(0, 0, 0);
    this.group.position.set(0, 0, 0);
    this.group.rotation.set(0, 0, 0);
    this.muzzleLight.intensity = 0;
    this.flashes.forEach((f) => { f.sp.visible = false; f.life = 0; });
  }

  setCockpitMode(enabled) {
    this.cockpitGroup.visible = enabled;
    this.chassisGroup.visible = !enabled;
    if (enabled) this.updateCockpitGauges();
  }

  startRoll(dir = 1) {
    if (this.rollCooldown > 0 || this.rollTimer > 0) return false;
    this.rollTimer = 0.35;
    this.rollCooldown = 1.15;
    this.rollDir = dir >= 0 ? -1 : 1;
    return true;
  }

  takeDamage(amount, hitWorldPos) {
    if (this.invulnTimer > 0 || this.isRolling) return { damaged: false, shielded: false };
    this.invulnTimer = 0.35;
    if (this.shield > 0) {
      this.shield = Math.max(0, this.shield - amount);
      if (hitWorldPos) {
        const localHit = this.group.worldToLocal(hitWorldPos.clone()).normalize().multiplyScalar(3.15);
        this.shieldMat.uniforms.uHitPoint.value.copy(localHit);
        this.shieldMat.uniforms.uHitTime.value = 0.0;
      }
      return { damaged: true, shielded: true };
    }
    this.health = Math.max(0, this.health - amount);
    return { damaged: true, shielded: false };
  }

  update(dt, time, input, aimPoint, particles, cockpitMode) {
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.rollCooldown > 0) this.rollCooldown = Math.max(0, this.rollCooldown - dt);
    this.barrelHeat = Math.max(0, this.barrelHeat - dt * (this.overheated ? 0.52 : 0.38));
    if (this.overheated && this.barrelHeat < 0.35) this.overheated = false;

    if (this.muzzleLightTimer > 0) {
      this.muzzleLightTimer = Math.max(0, this.muzzleLightTimer - dt);
      this.muzzleLight.intensity = (this.muzzleLightTimer / 0.065) * 5.0;
    }
    for (const f of this.flashes) {
      if (f.life > 0) {
        f.life -= dt;
        const frac = Math.max(0, f.life / 0.06);
        f.mat.opacity = frac;
        f.sp.scale.setScalar(0.8 + frac * 0.9);
        if (f.life <= 0) f.sp.visible = false;
      }
    }

    const heatCol = new THREE.Color(0x1a1d22).lerp(new THREE.Color(0xff5518), this.barrelHeat);
    this.barrelMat.emissive.copy(heatCol);
    this.barrelMat.emissiveIntensity = 0.2 + this.barrelHeat * 2.8;

    if (this.health / this.maxHealth < 0.3 && this.health > 0) {
      this.portNavMat.color.setHex(Math.sin(time * 38) > 0 ? 0xff2a1f : 0xffaa33);
      this.sparkTimer -= dt;
      if (this.sparkTimer <= 0 && particles) {
        particles.spawnSparkle(this.group.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, 0.2, 0)), 0xf4c57a);
        this.sparkTimer = 0.24;
      }
    } else {
      this.portNavMat.color.setHex(0xff3b2f);
      this.stbdNavMat.color.setHex(0x7fd3f4);
    }

    this.isBoosting = input.boost && this.energy > 3;
    if (this.isBoosting) this.energy = Math.max(0, this.energy - 31 * dt);
    else this.energy = Math.min(100, this.energy + 15 * dt);

    const accel = this.isBoosting ? 98 : 68;
    const maxSpd = this.isBoosting ? this.stats.boostSpd : this.stats.maxSpd;
    this.velocity.x += input.moveX * accel * dt;
    this.velocity.y += input.moveY * accel * dt;
    this.velocity.multiplyScalar(Math.pow(0.04, dt));
    this.velocity.clampLength(0, maxSpd);

    this.group.position.x = THREE.MathUtils.clamp(this.group.position.x + this.velocity.x * dt, -this.bounds.x, this.bounds.x);
    this.group.position.y = THREE.MathUtils.clamp(this.group.position.y + this.velocity.y * dt, -this.bounds.y, this.bounds.y);

    if (this.rollTimer > 0) {
      this.rollTimer = Math.max(0, this.rollTimer - dt);
      const progress = 1 - this.rollTimer / 0.35;
      this.group.rotation.z = this.rollDir * progress * Math.PI * 2;
    } else {
      this.group.rotation.z = THREE.MathUtils.lerp(this.group.rotation.z, -this.velocity.x * 0.044, dt * 8.5);
    }
    const aimX = aimPoint ? THREE.MathUtils.clamp((aimPoint.x - this.group.position.x) * 0.012, -0.2, 0.2) : 0;
    const aimY = aimPoint ? THREE.MathUtils.clamp((aimPoint.y - this.group.position.y) * 0.012, -0.16, 0.16) : 0;
    this.group.rotation.x = THREE.MathUtils.lerp(this.group.rotation.x, this.velocity.y * 0.028 + aimY, dt * 8.5);
    this.group.rotation.y = THREE.MathUtils.lerp(this.group.rotation.y, -this.velocity.x * 0.014 - aimX, dt * 8.5);

    const len = 1.0 + (this.isBoosting ? 1.15 : 0) + Math.sin(time * 46) * 0.09;
    this.thrusterOuterMat.color.setHex(this.isBoosting ? 0x9ce6ff : 0x56b6e6);
    this.thrusterOuterMat.opacity = this.isBoosting ? 0.54 : 0.34;
    this.engineLight.intensity = this.isBoosting ? 7.0 : 4.2 + Math.sin(time * 38) * 0.4;
    this.thrusters.forEach((t) => t.scale.set(1, 1, len));

    this.shieldMat.uniforms.uTime.value = time;
    this.shieldMat.uniforms.uHitTime.value = Math.min(10.0, this.shieldMat.uniforms.uHitTime.value + dt);
    const targetOp = (this.shield > 0 || this.isRolling) ? (this.isRolling ? 0.72 : 0.14) : 0.0;
    this.shieldMat.uniforms.uOpacity.value = THREE.MathUtils.lerp(this.shieldMat.uniforms.uOpacity.value, targetOp, dt * 8);
    this.shieldMesh.visible = !cockpitMode && (this.shieldMat.uniforms.uOpacity.value > 0.01 || this.shieldMat.uniforms.uHitTime.value < 1.2);

    if (cockpitMode) this.updateCockpitGauges();
  }

  getWingtips() {
    this.group.updateMatrixWorld();
    return [
      new THREE.Vector3(-0.62, -0.05, 2.35).applyMatrix4(this.group.matrixWorld),
      new THREE.Vector3(0.62, -0.05, 2.35).applyMatrix4(this.group.matrixWorld),
    ];
  }

  getCannonOrigins() {
    this.group.updateMatrixWorld();
    if (this.classId === 'VANGUARD') {
      return [
        new THREE.Vector3(-1.75, -0.04, -2.8).applyMatrix4(this.group.matrixWorld),
        new THREE.Vector3(0, -0.26, -2.8).applyMatrix4(this.group.matrixWorld),
        new THREE.Vector3(1.75, -0.04, -2.8).applyMatrix4(this.group.matrixWorld),
      ];
    }
    if (this.classId === 'PHANTOM') {
      return [new THREE.Vector3(0, -0.18, -3.1).applyMatrix4(this.group.matrixWorld)];
    }
    return [
      new THREE.Vector3(-2.6, -0.14, 0.25).applyMatrix4(this.group.matrixWorld),
      new THREE.Vector3(2.6, -0.14, 0.25).applyMatrix4(this.group.matrixWorld),
    ];
  }
}
