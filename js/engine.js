import * as THREE from 'three';
import { SHIP_CLASSES, UPGRADE_POOL } from './constants.js';
import { AudioEngine } from './audio.js';
import { ProceduralTextures } from './textures.js';
import { PostFXManager } from './postfx.js';
import { TrailSystem, ShipSystem } from './ship.js';
import { ParticleDissolveSystem, InstancedPoolManager, MissileSystem, BossSystem } from './combat.js';
import { GhostSystem, HUDController } from './ui.js';

/** Main game orchestration engine. */
export class GameEngine {
  constructor() {
    this.container = document.getElementById('game-container');
    this.audio = new AudioEngine();
    this.ui = new HUDController();

    this.state = 'ATTRACT_MENU';
    this.prevState = 'PLAYING';
    this.elapsed = 0;
    this.runTime = 0;
    this.level = 1;
    this.score = 0;
    this.multiplier = 1;
    this.multTimer = 0;
    this.sectorProgress = 0;
    this.sectorTarget = 220;
    this.kills = 0;
    this.crystals = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.grazeStreak = 0;
    this.maxGraze = 0;
    this.empGrazeCounter = 0;
    this.activeUpgrades = [];

    this.hitstopTimer = 0;
    this.screenShake = 0;
    this.damageFlash = 0;
    this.warpTimer = 0;
    this.escapeTimer = 30.0;
    this.escapePortalZ = -210;

    this.cockpitMode = false;
    this.photoMode = false;
    this.photoSlowMo = 0.0;
    this.architectOpen = false;
    this.archTimeScale = 1.0;
    this.wireframeOn = false;
    this.orbitYaw = -0.55; this.orbitPitch = 0.25; this.orbitDist = 11.5;
    this.orbitDragging = false;

    this.drones = [];
    this.gravityWells = [];
    this.asteroidTimer = 0.4;
    this.droneTimer = 1.5;
    this.wellTimer = 6.0;

    this.keys = {};
    this.mouseScreen = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
    this.mouseDown = false;
    this.rightMouseDown = false;
    this.touchMove = { x: 0, y: 0 };
    this.touchBoost = false;
    this.touchAutoFire = true;
    this.touchLock = false;
    this.isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.lastTapA = 0; this.lastTapD = 0;

    this.fpsFrames = 0; this.fpsClock = 0; this.currentFps = 60;

    this.initThree();
    this.initPMREMEnvironment();
    this.initEnvironment();
    this.initSystems();
    this.bindInputs();
    this.bindUI();

    setTimeout(() => {
      document.getElementById('loading-screen').classList.add('hidden');
      document.getElementById('main-menu').classList.remove('hidden');
    }, 360);

    this.lastTime = performance.now();
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  initThree() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x06080c);
    this.scene.fog = new THREE.FogExp2(0x07090e, 0.0028);
    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 650);
    this.camera.position.set(-5.2, 2.5, 9.2);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.info.autoReset = false;
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.container.appendChild(this.renderer.domElement);

    this.postFX = new PostFXManager(this.renderer, this.scene, this.camera);
    this.qualityLevels = ['LOW', 'HIGH', 'ULTRA'];

    let isSoftwareGL = false;
    try {
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const ren = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '';
        isSoftwareGL = /SwiftShader|llvmpipe|Software|Basic Render/i.test(ren);
      }
    } catch {}
    if (isSoftwareGL) document.body.classList.add('perf-no-blur');
    this.qualityIdx = (isSoftwareGL || window.innerWidth <= 768) ? 0 : 1;
    this.applyQuality();
  }

  applyQuality() {
    const q = this.qualityLevels[this.qualityIdx];
    const dpr = window.devicePixelRatio || 1;
    if (q === 'LOW') { this.renderer.setPixelRatio(1); this.postFX.bloomPass.enabled = false; }
    else if (q === 'HIGH') { this.renderer.setPixelRatio(Math.min(1.5, dpr)); this.postFX.bloomPass.enabled = true; this.postFX.bloomPass.strength = 0.52; }
    else { this.renderer.setPixelRatio(Math.min(2, dpr)); this.postFX.bloomPass.enabled = true; this.postFX.bloomPass.strength = 0.68; }
    this.postFX.resize(window.innerWidth, window.innerHeight);
    document.getElementById('btn-menu-quality').textContent = `QUALITY: ${q}`;
    document.getElementById('btn-pause-quality').textContent = `QUALITY: ${q}`;
    const slBloom = document.getElementById('sl-bloom');
    if (slBloom) {
      slBloom.value = this.postFX.bloomPass.enabled ? this.postFX.bloomPass.strength : 0;
      document.getElementById('val-bloom').textContent = (+slBloom.value).toFixed(2);
    }
  }

  initPMREMEnvironment() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(20, 28, 18),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          varying vec3 vDir;
          void main() {
            vec3 bhDir = normalize(vec3(0.45, 0.22, -0.86));
            float sun = pow(max(dot(vDir, bhDir), 0.0), 6.0);
            float broad = pow(max(dot(vDir, bhDir), 0.0), 2.0);
            float rustBand = smoothstep(-0.35, 0.35, vDir.y + sin(vDir.x * 3.0) * 0.25) * 0.22;
            vec3 col = vec3(0.02, 0.03, 0.05);
            col += vec3(0.28, 0.14, 0.08) * rustBand;
            col += vec3(0.95, 0.72, 0.42) * broad * 0.72;
            col += vec3(1.0, 0.94, 0.82) * sun * 2.1;
            col += vec3(0.16, 0.30, 0.44) * pow(max(dot(vDir, normalize(vec3(-0.6, 0.2, 0.7))), 0.0), 3.0) * 0.42;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      })
    );
    envScene.add(dome);
    this.scene.environment = pmrem.fromScene(envScene).texture;
    pmrem.dispose();
    dome.geometry.dispose(); dome.material.dispose();
  }

  initEnvironment() {
    this.scene.add(new THREE.AmbientLight(0x1a202b, 0.75));
    this.scene.add(new THREE.HemisphereLight(0x6e85a3, 0x26150f, 0.50));

    const bhKeyLight = new THREE.DirectionalLight(0xffd28e, 3.3);
    bhKeyLight.position.set(42, 22, -95);
    this.scene.add(bhKeyLight);

    const coolFill = new THREE.DirectionalLight(0x7ca6cc, 1.25);
    coolFill.position.set(-28, 12, 34);
    this.scene.add(coolFill);

    const starTex = ProceduralTextures.createStarSprite();
    const starCount = 4200;
    const sPos = new Float32Array(starCount * 3), sCol = new Float32Array(starCount * 3);
    const pal = [0xffffff, 0xfff5e4, 0xdcecff, 0xf4c57a, 0xa8c8e8, 0xd8b496].map((c) => new THREE.Color(c));
    for (let i = 0; i < starCount; i++) {
      sPos[i * 3] = (Math.random() - 0.5) * 320;
      sPos[i * 3 + 1] = (Math.random() - 0.5) * 210;
      sPos[i * 3 + 2] = -Math.random() * 380 + 30;
      const c = pal[i % pal.length].clone().multiplyScalar(0.5 + Math.random() * 0.45);
      sCol[i * 3] = c.r; sCol[i * 3 + 1] = c.g; sCol[i * 3 + 2] = c.b;
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
    this.stars = new THREE.Points(sGeo, new THREE.PointsMaterial({
      size: 0.95, map: starTex, vertexColors: true, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.scene.add(this.stars);

    const nebGeo = new THREE.PlaneGeometry(1, 1);
    [
      { p: [-72, 18, -175], s: 175, c1: 0x7d3e2b, c2: 0x26120d, seed: 1.3 },
      { p: [-24, -22, -210], s: 190, c1: 0x2a3b54, c2: 0x101724, seed: 4.1 },
      { p: [68, -28, -230], s: 185, c1: 0x6b3522, c2: 0x1e110d, seed: 7.7 },
      { p: [-10, 38, -250], s: 210, c1: 0x3b485e, c2: 0x12161f, seed: 2.9 },
    ].forEach((cfg) => {
      const nebTex = ProceduralTextures.createNebulaSprite(cfg.c1, cfg.c2, cfg.seed);
      const m = new THREE.Mesh(nebGeo, new THREE.MeshBasicMaterial({
        map: nebTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      m.position.set(...cfg.p); m.scale.set(cfg.s, cfg.s, 1);
      this.scene.add(m);
    });

    const tunGeo = new THREE.CylinderGeometry(24, 24, 260, 40, 32, true);
    tunGeo.rotateX(Math.PI / 2);
    this.wormholeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uDanger: { value: 0 } },
      vertexShader: `
        uniform float uTime; varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 pos = position;
          pos.x += sin(pos.z * 0.06 + uTime * 5.0) * 1.5;
          pos.y += cos(pos.z * 0.05 + uTime * 4.2) * 1.3;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime; uniform float uOpacity; uniform float uDanger; varying vec2 vUv;
        void main() {
          float s1 = sin(vUv.x * 34.0 + uTime * 2.8 + sin(vUv.y * 16.0 - uTime * 7.5));
          float s2 = cos(vUv.y * 40.0 - uTime * 13.0);
          float plasma = smoothstep(-0.2, 1.0, s1 * 0.5 + s2 * 0.5);
          vec3 col = mix(vec3(0.45, 0.72, 0.92), vec3(0.96, 0.77, 0.48), plasma);
          col = mix(col, vec3(0.92, 0.28, 0.14), uDanger * 0.72);
          float fade = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
          gl_FragColor = vec4(col * 1.15, plasma * 0.55 * fade * uOpacity);
        }
      `,
    });
    this.wormholeMesh = new THREE.Mesh(tunGeo, this.wormholeMat);
    this.wormholeMesh.position.z = -95;
    this.wormholeMesh.visible = false;
    this.scene.add(this.wormholeMesh);

    // Gargantua-Style Photorealistic Black Hole
    this.blackHoleGroup = new THREE.Group();
    this.blackHoleGroup.position.set(24, 10, -185);
    this.blackHoleGroup.add(new THREE.Mesh(new THREE.SphereGeometry(18.5, 48, 48), new THREE.MeshBasicMaterial({ color: 0x000000 })));

    this.accretionMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uDanger: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uTime; uniform float uDanger; varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          vec2 c = vUv - 0.5;
          float r = length(c) * 2.0;
          float a = atan(c.y, c.x);

          float swirl = a + 4.8 / (r + 0.25) - uTime * 0.55;
          float f1 = noise(vec2(r * 16.0 - uTime * 0.8, swirl * 2.5));
          float f2 = noise(vec2(r * 34.0, swirl * 5.0 + 3.1));
          float streaks = 0.45 + 0.55 * (f1 * 0.65 + f2 * 0.35);

          float doppler = 0.72 + 0.52 * smoothstep(0.6, -0.8, c.x * 2.0);
          float innerCut = smoothstep(0.26, 0.31, r);
          float outerFade = 1.0 - smoothstep(0.38, 0.98, r);
          float disk = innerCut * outerFade;
          float hotInner = exp(-pow((r - 0.33) * 16.0, 2.0));

          vec3 rust = vec3(0.49, 0.22, 0.11);
          vec3 amber = vec3(0.92, 0.58, 0.24);
          vec3 gold = vec3(1.0, 0.84, 0.55);
          vec3 whiteHot = vec3(1.0, 0.95, 0.85);

          vec3 col = mix(rust, amber, smoothstep(0.92, 0.48, r));
          col = mix(col, gold, smoothstep(0.55, 0.35, r));
          col = mix(col, whiteHot, hotInner * 0.65);
          col = mix(col, vec3(1.0, 0.26, 0.12), uDanger * 0.55);

          float intensity = disk * streaks * doppler * 1.15 + hotInner * 0.65;
          gl_FragColor = vec4(col * intensity, clamp(disk * streaks * 0.95 + hotInner * 0.45, 0.0, 1.0));
        }
      `,
    });
    this.accretionDisk = new THREE.Mesh(new THREE.PlaneGeometry(148, 148), this.accretionMat);
    this.accretionDisk.rotation.set(Math.PI * 0.42, 0.06, -0.2);
    this.blackHoleGroup.add(this.accretionDisk);

    this.lensedHaloMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uDanger: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uTime; uniform float uDanger; varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          vec2 c = vUv - 0.5;
          float r = length(c) * 2.0;
          float a = atan(c.y, c.x);

          float photonRing = exp(-pow((r - 0.365) * 52.0, 2.0)) * 1.35;
          float archBand = smoothstep(0.36, 0.45, r) * (1.0 - smoothstep(0.52, 0.88, r));
          float fil = 0.55 + 0.45 * noise(vec2(r * 26.0, a * 6.0 - uTime * 0.45));
          float outerLensingRings = exp(-pow((r - 0.43) * 14.0, 2.0)) * 0.55 + exp(-pow((r - 0.53) * 8.0, 2.0)) * 0.28;
          float verticalBias = 0.45 + 0.55 * pow(abs(sin(a)), 1.4);
          float coreMask = smoothstep(0.34, 0.375, r);

          vec3 rust = vec3(0.52, 0.24, 0.12);
          vec3 gold = vec3(1.0, 0.84, 0.54);
          vec3 whiteHot = vec3(1.0, 0.95, 0.86);

          vec3 col = mix(rust, gold, clamp(archBand * fil + outerLensingRings, 0.0, 1.0));
          col = mix(col, whiteHot, clamp(photonRing * 0.45, 0.0, 1.0));
          col = mix(col, vec3(1.0, 0.28, 0.14), uDanger * 0.55);

          float alpha = (photonRing + (archBand * fil + outerLensingRings) * verticalBias) * coreMask;
          gl_FragColor = vec4(col * alpha, clamp(alpha, 0.0, 1.0));
        }
      `,
    });
    this.lensedHalo = new THREE.Mesh(new THREE.PlaneGeometry(108, 108), this.lensedHaloMat);
    this.blackHoleGroup.add(this.lensedHalo);
    this.scene.add(this.blackHoleGroup);

    // Relativistic Escape Wormhole Portal
    this.escapePortal = new THREE.Group();
    const portalRing1 = new THREE.Mesh(
      new THREE.TorusGeometry(6.8, 0.38, 16, 48),
      new THREE.MeshBasicMaterial({ color: 0x7fd3f4, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending })
    );
    const portalRing2 = new THREE.Mesh(
      new THREE.TorusGeometry(5.6, 0.22, 12, 42),
      new THREE.MeshBasicMaterial({ color: 0xf4c57a, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending })
    );
    const portalCore = new THREE.Mesh(
      new THREE.CircleGeometry(5.5, 42),
      new THREE.MeshBasicMaterial({ color: 0xdff7ff, transparent: true, opacity: 0.42, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
    );
    this.escapePortal.add(portalRing1, portalRing2, portalCore);
    this.escapePortal.visible = false;
    this.scene.add(this.escapePortal);
  }

  initSystems() {
    this.hullTex = ProceduralTextures.createGunmetalHull();
    this.rockTex = ProceduralTextures.createAsteroidRock();

    this.particles = new ParticleDissolveSystem(this.scene);
    this.pools = new InstancedPoolManager(this.scene, this.rockTex);
    this.trails = new TrailSystem(this.scene);
    this.ship = new ShipSystem(this.scene, this.hullTex);
    this.missiles = new MissileSystem(this.scene);
    this.boss = new BossSystem(this.scene, this.hullTex);
    this.ghost = new GhostSystem(this.scene);

    this.raycaster = new THREE.Raycaster();
    this.aimPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 65);
    this.aimPoint = new THREE.Vector3(0, 0, -65);

    this.droneBodyGeo = new THREE.OctahedronGeometry(1.15, 0);
    this.droneWingGeo = new THREE.BoxGeometry(3.6, 0.16, 1.1);
    this.kamikazeBodyGeo = new THREE.ConeGeometry(0.85, 3.8, 5);
    this.kamikazeBodyGeo.rotateX(Math.PI / 2);
    this.kamikazeWingGeo = new THREE.BoxGeometry(3.2, 0.12, 1.4);
    this.mineBodyGeo = new THREE.IcosahedronGeometry(1.35, 1);
    this.mineRingGeo = new THREE.TorusGeometry(1.85, 0.14, 8, 20);
    this.wellCoreGeo = new THREE.SphereGeometry(1.35, 18, 14);
    this.wellRingGeo = new THREE.RingGeometry(2.2, 4.4, 32);

    this._sharedGeos = new Set([
      this.droneBodyGeo, this.droneWingGeo,
      this.kamikazeBodyGeo, this.kamikazeWingGeo,
      this.mineBodyGeo, this.mineRingGeo,
      this.wellCoreGeo, this.wellRingGeo,
    ]);
  }

  bindInputs() {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (!this.keys[code]) {
        const now = performance.now();
        if (code === 'KeyA' || code === 'ArrowLeft') {
          if (now - this.lastTapA < 260) this.triggerRoll(-1);
          this.lastTapA = now;
        }
        if (code === 'KeyD' || code === 'ArrowRight') {
          if (now - this.lastTapD < 260) this.triggerRoll(1);
          this.lastTapD = now;
        }
        if (code === 'KeyQ') this.triggerRoll(this.keys['KeyA'] || this.keys['ArrowLeft'] ? -1 : 1);
        if (code === 'KeyV') this.toggleCockpit();
        if (code === 'KeyC') this.togglePhotoMode();
        if (code === 'KeyT') this.toggleArchitect();
        if (code === 'KeyP' || code === 'Escape') {
          if (!document.getElementById('howto-modal').classList.contains('hidden')) {
            document.getElementById('howto-modal').classList.add('hidden');
          } else if (this.photoMode) {
            this.togglePhotoMode();
          } else {
            this.togglePause();
          }
        }
      }
      this.keys[code] = true;
      if ((code === 'Space' || code.startsWith('Arrow')) && this.isCombatState()) e.preventDefault();
    });

    window.addEventListener('keyup', (e) => {
      const code = e.code;
      if (code === 'KeyE' && this.isCombatState()) {
        this.fireMissileVolley();
      }
      this.keys[code] = false;
    });

    window.addEventListener('mousemove', (e) => {
      if (this.photoMode && this.orbitDragging) {
        this.orbitYaw -= e.movementX * 0.008;
        this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + e.movementY * 0.008, -1.2, 1.2);
        return;
      }
      this.mouseScreen.x = e.clientX;
      this.mouseScreen.y = e.clientY;
    });

    const canvas = this.renderer.domElement;
    canvas.addEventListener('mousedown', (e) => {
      this.audio.init();
      if (this.photoMode && e.button === 0) {
        this.orbitDragging = true;
        return;
      }
      if (!this.isCombatState()) return;
      if (e.button === 0) this.mouseDown = true;
      if (e.button === 2) this.rightMouseDown = true;
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.orbitDragging = false;
        this.mouseDown = false;
      }
      if (e.button === 2) {
        if (this.rightMouseDown && this.isCombatState()) this.fireMissileVolley();
        this.rightMouseDown = false;
      }
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      if (!this.photoMode) return;
      this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + e.deltaY * 0.01, 5.5, 28);
    }, { passive: true });

    const touchPad = document.getElementById('touch-pad');
    const touchKnob = document.getElementById('touch-knob');
    let moveTouchId = null;
    const updateMovePad = (t) => {
      const rect = touchPad.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const maxR = rect.width * 0.38;
      let dx = t.clientX - cx;
      let dy = t.clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
      this.touchMove.x = dx / maxR;
      this.touchMove.y = -dy / maxR;
      touchKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    };
    touchPad.addEventListener('touchstart', (e) => {
      this.audio.init();
      const t = e.changedTouches[0];
      moveTouchId = t.identifier;
      updateMovePad(t);
    }, { passive: true });
    touchPad.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) if (t.identifier === moveTouchId) updateMovePad(t);
    }, { passive: true });
    const resetMovePad = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === moveTouchId) {
          moveTouchId = null;
          this.touchMove.x = 0; this.touchMove.y = 0;
          touchKnob.style.transform = 'translate(-50%, -50%)';
        }
      }
    };
    touchPad.addEventListener('touchend', resetMovePad, { passive: true });
    touchPad.addEventListener('touchcancel', resetMovePad, { passive: true });

    const aimPad = document.getElementById('touch-aim-pad');
    let aimTouchId = null; let lastAimX = 0; let lastAimY = 0;
    aimPad.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      aimTouchId = t.identifier; lastAimX = t.clientX; lastAimY = t.clientY;
    }, { passive: true });
    aimPad.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === aimTouchId) {
          this.mouseScreen.x = THREE.MathUtils.clamp(this.mouseScreen.x + (t.clientX - lastAimX) * 1.8, 20, window.innerWidth - 20);
          this.mouseScreen.y = THREE.MathUtils.clamp(this.mouseScreen.y + (t.clientY - lastAimY) * 1.8, 20, window.innerHeight - 20);
          lastAimX = t.clientX; lastAimY = t.clientY;
        }
      }
    }, { passive: true });
    aimPad.addEventListener('touchend', (e) => {
      for (const t of e.changedTouches) if (t.identifier === aimTouchId) aimTouchId = null;
    }, { passive: true });

    document.getElementById('t-autofire').addEventListener('click', (e) => {
      this.touchAutoFire = !this.touchAutoFire;
      e.currentTarget.textContent = `AUTO: ${this.touchAutoFire ? 'ON' : 'OFF'}`;
      e.currentTarget.classList.toggle('active-toggle', this.touchAutoFire);
    });
    const tMissile = document.getElementById('t-missile');
    tMissile.addEventListener('touchstart', () => { this.touchLock = true; }, { passive: true });
    tMissile.addEventListener('touchend', () => { this.touchLock = false; this.fireMissileVolley(); }, { passive: true });
    document.getElementById('t-roll').addEventListener('touchstart', () => this.triggerRoll(this.touchMove.x || 1), { passive: true });
    const tBoost = document.getElementById('t-boost');
    tBoost.addEventListener('touchstart', () => { this.touchBoost = true; }, { passive: true });
    tBoost.addEventListener('touchend', () => { this.touchBoost = false; }, { passive: true });

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.postFX.resize(window.innerWidth, window.innerHeight);
    });
  }

  bindUI() {
    document.querySelectorAll('.hangar-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        this.audio.init();
        document.querySelectorAll('.hangar-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        const clsId = tab.dataset.class;
        this.ship.setClass(clsId);
        const st = SHIP_CLASSES[clsId];
        document.getElementById('hangar-desc').textContent = st.desc;
        document.getElementById('stat-speed').style.width = `${st.speed}%`;
        document.getElementById('stat-armor').style.width = `${st.armor}%`;
        document.getElementById('stat-power').style.width = `${st.power}%`;
      });
    });

    document.getElementById('btn-play').addEventListener('click', () => {
      this.audio.init();
      this.startNewMission();
    });
    document.getElementById('btn-howto').addEventListener('click', () => document.getElementById('howto-modal').classList.remove('hidden'));
    document.getElementById('btn-close-howto').addEventListener('click', () => document.getElementById('howto-modal').classList.add('hidden'));

    const cycleQuality = () => {
      this.qualityIdx = (this.qualityIdx + 1) % this.qualityLevels.length;
      this.applyQuality();
    };
    document.getElementById('btn-menu-quality').addEventListener('click', cycleQuality);
    document.getElementById('btn-pause-quality').addEventListener('click', cycleQuality);

    const toggleMute = () => {
      this.audio.init();
      this.audio.setMuted(!this.audio.muted);
      const lbl = `AUDIO: ${this.audio.muted ? 'OFF' : 'ON'}`;
      document.getElementById('btn-menu-mute').textContent = lbl;
      document.getElementById('btn-pause-mute').textContent = lbl;
      document.getElementById('btn-hud-mute').textContent = this.audio.muted ? '🔇' : '🔊';
    };
    document.getElementById('btn-menu-mute').addEventListener('click', toggleMute);
    document.getElementById('btn-pause-mute').addEventListener('click', toggleMute);
    document.getElementById('btn-hud-mute').addEventListener('click', toggleMute);

    document.getElementById('btn-hud-cockpit').addEventListener('click', () => this.toggleCockpit());
    document.getElementById('btn-pause-cockpit').addEventListener('click', () => this.toggleCockpit());
    document.getElementById('btn-hud-photo').addEventListener('click', () => this.togglePhotoMode());
    document.getElementById('btn-hud-arch').addEventListener('click', () => this.toggleArchitect());
    document.getElementById('btn-hud-pause').addEventListener('click', () => this.togglePause());

    document.getElementById('btn-resume').addEventListener('click', () => this.togglePause());
    document.getElementById('btn-pause-restart').addEventListener('click', () => {
      document.getElementById('pause-menu').classList.add('hidden');
      this.startNewMission();
    });
    document.getElementById('btn-pause-menu').addEventListener('click', () => this.returnToMenu());

    document.getElementById('btn-restart').addEventListener('click', () => {
      document.getElementById('end-screen').classList.add('hidden');
      this.startNewMission();
    });
    document.getElementById('btn-end-menu').addEventListener('click', () => this.returnToMenu());
    document.getElementById('btn-download-card').addEventListener('click', () => this.ui.downloadPilotCard());

    document.getElementById('btn-close-arch').addEventListener('click', () => this.toggleArchitect(false));
    document.getElementById('sl-lensing').addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      this.postFX.fxPass.uniforms.uLensingStrength.value = v;
      document.getElementById('val-lensing').textContent = v.toFixed(3);
    });
    document.getElementById('sl-bloom').addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      this.postFX.bloomPass.enabled = v > 0;
      this.postFX.bloomPass.strength = v;
      document.getElementById('val-bloom').textContent = v.toFixed(2);
    });
    document.getElementById('sl-timescale').addEventListener('input', (e) => {
      this.archTimeScale = parseFloat(e.target.value);
      document.getElementById('val-timescale').textContent = `${this.archTimeScale.toFixed(2)}x`;
    });
    document.getElementById('btn-arch-wireframe').addEventListener('click', (e) => {
      this.wireframeOn = !this.wireframeOn;
      e.currentTarget.textContent = `WIREFRAME: ${this.wireframeOn ? 'ON' : 'OFF'}`;
      this.scene.traverse((obj) => {
        if (obj.material && !Array.isArray(obj.material) && !obj.material.userData.baseWireframe) {
          if ('wireframe' in obj.material) obj.material.wireframe = this.wireframeOn;
        }
      });
    });

    document.getElementById('btn-photo-slowmo').addEventListener('click', (e) => {
      this.photoSlowMo = this.photoSlowMo === 0 ? 0.2 : 0.0;
      e.currentTarget.textContent = `SLOW-MO: ${this.photoSlowMo === 0 ? 'FROZEN' : '0.2x'}`;
    });
    document.getElementById('btn-photo-snap').addEventListener('click', () => {
      this.postFX.render();
      const a = document.createElement('a');
      a.download = `nebula-runner-shot-${Date.now()}.png`;
      a.href = this.renderer.domElement.toDataURL('image/png');
      a.click();
    });
    document.getElementById('btn-photo-exit').addEventListener('click', () => this.togglePhotoMode());
  }

  isCombatState() {
    return !this.photoMode && (this.state === 'PLAYING' || this.state === 'BOSS_FIGHT' || this.state === 'ESCAPE_SEQUENCE');
  }

  hasUpgrade(id) {
    return this.activeUpgrades.some((u) => u.id === id);
  }

  _disposeObject(obj) {
    this.scene.remove(obj);
    obj.traverse((c) => {
      if (c.geometry && !this._sharedGeos.has(c.geometry)) c.geometry.dispose();
      if (c.material && !Array.isArray(c.material)) c.material.dispose();
    });
  }

  clearDynamicObjects() {
    this.pools.clearAll();
    this.particles.clear();
    this.missiles.clear();
    this.boss.clear();
    this.drones.forEach((d) => this._disposeObject(d.mesh));
    this.drones = [];
    this.gravityWells.forEach((w) => this._disposeObject(w.group));
    this.gravityWells = [];
    this.escapePortal.visible = false;
    this.wormholeMesh.visible = false;
    this.wormholeMat.uniforms.uOpacity.value = 0;
    this.wormholeMat.uniforms.uDanger.value = 0;
    this.accretionMat.uniforms.uDanger.value = 0;
    this.lensedHaloMat.uniforms.uDanger.value = 0;
  }

  startNewMission() {
    this.clearDynamicObjects();
    this.ship.reset();
    this.ship.setCockpitMode(this.cockpitMode);
    const tips = this.ship.getWingtips();
    this.trails.reset(tips[0], tips[1]);
    this.ghost.startRun();

    this.state = 'PLAYING';
    this.level = 1;
    this.runTime = 0;
    this.score = 0;
    this.multiplier = 1;
    this.multTimer = 0;
    this.sectorProgress = 0;
    this.sectorTarget = 200;
    this.kills = 0;
    this.crystals = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.grazeStreak = 0;
    this.maxGraze = 0;
    this.empGrazeCounter = 0;
    this.activeUpgrades = [];
    this.ui.refreshUpgradeBadges([]);

    this.hitstopTimer = 0;
    this.screenShake = 0;
    this.damageFlash = 0;
    this.asteroidTimer = 0.5;
    this.droneTimer = 1.6;
    this.wellTimer = 7.0;

    document.getElementById('main-menu').classList.add('hidden');
    document.getElementById('pause-menu').classList.add('hidden');
    document.getElementById('end-screen').classList.add('hidden');
    document.getElementById('upgrade-modal').classList.add('hidden');
    document.getElementById('hud').classList.add('active');
    if (this.isTouchDevice) document.getElementById('touch-controls').classList.add('active');

    this.ui.showBanner('SECTOR 01 // ACCRETION RIM', false, 2.8);
  }

  returnToMenu() {
    this.clearDynamicObjects();
    this.ship.reset();
    this.ship.setCockpitMode(false);
    this.cockpitMode = false;
    this.photoMode = false;
    this.state = 'ATTRACT_MENU';
    this.audio.setEngineIdle();
    document.getElementById('photo-bar').classList.remove('active');
    document.getElementById('pause-menu').classList.add('hidden');
    document.getElementById('end-screen').classList.add('hidden');
    document.getElementById('upgrade-modal').classList.add('hidden');
    document.getElementById('hud').classList.remove('active');
    document.getElementById('reticle').style.display = 'none';
    document.getElementById('touch-controls').classList.remove('active');
    document.getElementById('cockpit-damage-overlay').style.opacity = 0;
    document.getElementById('main-menu').classList.remove('hidden');
  }

  togglePause() {
    if (this.state === 'PAUSED') {
      this.state = this.prevState;
      document.getElementById('pause-menu').classList.add('hidden');
      document.getElementById('hud').classList.add('active');
    } else if (this.state === 'PLAYING' || this.state === 'BOSS_FIGHT' || this.state === 'ESCAPE_SEQUENCE') {
      this.prevState = this.state;
      this.state = 'PAUSED';
      this.mouseDown = false;
      this.rightMouseDown = false;
      this.audio.setEngineIdle();
      document.getElementById('pause-menu').classList.remove('hidden');
    }
  }

  toggleCockpit() {
    if (this.state === 'ATTRACT_MENU') return;
    this.cockpitMode = !this.cockpitMode;
    this.ship.setCockpitMode(this.cockpitMode);
    document.getElementById('btn-pause-cockpit').textContent = `CAMERA: ${this.cockpitMode ? '1ST PERSON' : '3RD PERSON'}`;
  }

  togglePhotoMode() {
    if (this.state !== 'PLAYING' && this.state !== 'BOSS_FIGHT' && this.state !== 'ESCAPE_SEQUENCE') return;
    this.photoMode = !this.photoMode;
    this.orbitDragging = false;
    document.getElementById('photo-bar').classList.toggle('active', this.photoMode);
    document.getElementById('hud').classList.toggle('active', !this.photoMode);
    if (this.photoMode) {
      this.ship.setCockpitMode(false);
      document.getElementById('reticle').style.display = 'none';
      this.audio.setEngineIdle();
    } else {
      this.ship.setCockpitMode(this.cockpitMode);
    }
  }

  toggleArchitect(force = null) {
    this.architectOpen = force !== null ? force : !this.architectOpen;
    document.getElementById('architect-panel').classList.toggle('active', this.architectOpen);
  }

  triggerRoll(dir = 1) {
    if (!this.isCombatState()) return;
    if (this.ship.startRoll(dir)) this.audio.playBoost();
  }

  spawnDrone(forcedKind = null) {
    const roll = Math.random();
    const kind = forcedKind || (this.level >= 2 && roll > 0.72 ? 'mine' : (this.level >= 2 || this.sectorProgress > 90) && roll > 0.45 ? 'kamikaze' : 'swooper');

    const group = new THREE.Group();
    const x = (Math.random() - 0.5) * 26;
    const y = (Math.random() - 0.5) * 14;
    group.position.set(x, y, -165);

    let bodyMat;
    let ringMesh = null;
    let radius = 1.9;
    let hp = 2 + this.level * 1.5;
    let speed = 18 + this.level * 3;
    let scoreVal = 240;

    if (kind === 'kamikaze') {
      bodyMat = new THREE.MeshStandardMaterial({ color: 0x522022, emissive: 0xb02218, emissiveIntensity: 1.0, metalness: 0.85, roughness: 0.3 });
      const wingMat = new THREE.MeshStandardMaterial({ color: 0x262930, metalness: 0.9, roughness: 0.35 });
      const body = new THREE.Mesh(this.kamikazeBodyGeo, bodyMat);
      const wings = new THREE.Mesh(this.kamikazeWingGeo, wingMat);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3b2f }));
      tip.position.z = 1.75;
      group.add(body, wings, tip);
      radius = 1.75;
      hp = 1.8 + this.level;
      speed = 24 + this.level * 3;
      scoreVal = 320;
    } else if (kind === 'mine') {
      bodyMat = new THREE.MeshStandardMaterial({ color: 0x2c3038, emissive: 0x6b3214, emissiveIntensity: 0.85, metalness: 0.9, roughness: 0.32 });
      const body = new THREE.Mesh(this.mineBodyGeo, bodyMat);
      ringMesh = new THREE.Mesh(this.mineRingGeo, new THREE.MeshBasicMaterial({ color: 0xf4c57a, transparent: true, opacity: 0.85 }));
      group.add(body, ringMesh);
      radius = 2.15;
      hp = 4.5 + this.level * 1.8;
      speed = 15 + this.level * 2;
      scoreVal = 280;
    } else {
      bodyMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, emissive: 0x541812, emissiveIntensity: 0.7, metalness: 0.85, roughness: 0.35 });
      const wingMat = new THREE.MeshStandardMaterial({ color: 0x22262c, metalness: 0.9, roughness: 0.4 });
      const body = new THREE.Mesh(this.droneBodyGeo, bodyMat);
      const wings = new THREE.Mesh(this.droneWingGeo, wingMat);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 10), new THREE.MeshBasicMaterial({ color: 0xff6b3b }));
      eye.position.z = 0.8;
      group.add(body, wings, eye);
    }

    this.scene.add(group);
    this.drones.push({
      kind,
      mesh: group,
      bodyMat,
      ringMesh,
      pos: group.position,
      baseX: x,
      baseY: y,
      phase: Math.random() * Math.PI * 2,
      hp,
      maxHp: hp,
      radius,
      speed,
      scoreVal,
      fireTimer: 0.9 + Math.random() * 1.2,
      hitFlash: 0,
      grazed: false,
      charging: false,
      chargeLockTimer: 0,
      chargeVel: new THREE.Vector3(),
      alive: true,
    });
  }

  spawnGravityWell() {
    const group = new THREE.Group();
    const core = new THREE.Mesh(this.wellCoreGeo, new THREE.MeshBasicMaterial({ color: 0x040508 }));
    const ring = new THREE.Mesh(
      this.wellRingGeo,
      new THREE.MeshBasicMaterial({ color: 0xf4c57a, transparent: true, opacity: 0.65, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
    );
    group.add(core, ring);
    group.position.set((Math.random() - 0.5) * 24, (Math.random() - 0.5) * 12, -175);
    this.scene.add(group);
    this.gravityWells.push({ group, pos: group.position, ring, speed: 20 });
  }

  getLockCandidates() {
    const cands = [];
    for (const d of this.drones) {
      cands.push({ type: 'drone', ref: d, isAlive: () => d.alive, getPos: () => d.pos });
    }
    if (this.boss.active) {
      for (const p of this.boss.parts) {
        cands.push({
          type: 'bossPart',
          ref: p,
          isAlive: () => this.boss.active && p.alive,
          getPos: () => { const v = new THREE.Vector3(); p.mesh.getWorldPosition(v); return v; },
        });
      }
    }
    for (const a of this.pools.asteroids) {
      if (a.active && a.radius >= 2.1) {
        cands.push({ type: 'asteroid', ref: a, isAlive: () => a.active, getPos: () => a.pos });
      }
    }
    return cands;
  }

  fireMissileVolley() {
    const count = this.missiles.fireVolley(this.ship.group.position.clone().add(new THREE.Vector3(0, -0.2, -2)), this.audio);
    if (count > 0) this.screenShake = Math.max(this.screenShake, 0.25);
  }

  addScore(pts) {
    this.score += pts * this.multiplier;
    this.multTimer = 4.2;
  }

  bumpMultiplier() {
    this.multiplier = Math.min(8, this.multiplier + 1);
    this.multTimer = 4.5;
  }

  triggerArcLightning(originPos, excludeObj) {
    if (!this.hasUpgrade('chain')) return;
    let nearest = null; let bestDist = 24;
    for (const d of this.drones) {
      if (!d.alive || d === excludeObj) continue;
      const dist = d.pos.distanceTo(originPos);
      if (dist < bestDist) { bestDist = dist; nearest = d; }
    }
    if (nearest) {
      this.particles.spawnLightningArc(originPos, nearest.pos);
      this.damageDrone(nearest, 2.0);
    }
  }

  damageDrone(drone, dmg) {
    if (!drone.alive) return;
    drone.hp -= dmg;
    drone.hitFlash = 2;
    drone.bodyMat.emissive.setHex(0xffffff);
    if (drone.hp <= 0) {
      drone.alive = false;
      this.kills++;
      this.addScore(drone.scoreVal);
      this.sectorProgress += 10;
      this.particles.spawnDissolve(drone.pos, 1.5, drone.kind === 'mine' ? 0xf4c57a : 0x7fd3f4);
      this.particles.spawnExplosion(drone.pos, drone.kind === 'kamikaze' ? 0xe04f3e : 0xf4c57a, drone.kind === 'mine' ? 1.65 : 1.3);
      this.audio.playExplosion(1.1, drone.pos.x / 20);

      // Plasma Mine emits 4-way radial plasma burst upon detonation
      if (drone.kind === 'mine' && drone.pos.z < -8) {
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
          this.pools.spawnEnemyBoltVel(drone.pos, new THREE.Vector3(dx * 16, dy * 14, 38));
        });
      }

      this.pools.spawnItem(drone.pos);
      this._disposeObject(drone.mesh);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.025);
      this.screenShake = Math.max(this.screenShake, 0.3);
    }
  }

  damageAsteroid(ast, dmg) {
    if (!ast.active) return;
    ast.hp -= dmg;
    ast.hitFlash = 2;
    if (ast.hp <= 0) {
      ast.active = false;
      this.kills++;
      this.addScore(110);
      this.particles.spawnDissolve(ast.pos, ast.radius, 0xd4893b);
      this.particles.spawnExplosion(ast.pos, 0xd4893b, ast.radius * 0.6);
      this.audio.playExplosion(ast.radius * 0.45, ast.pos.x / 20);
      if (Math.random() < 0.42) this.pools.spawnItem(ast.pos);
    }
  }

  applyPlayerDamage(amount, hitPos) {
    const res = this.ship.takeDamage(amount, hitPos);
    if (!res.damaged) return;
    this.grazeStreak = 0;
    this.multiplier = 1;
    this.screenShake = Math.max(this.screenShake, res.shielded ? 0.45 : 0.9);
    if (res.shielded) {
      this.audio.playShieldHit();
    } else {
      this.damageFlash = 1.0;
      this.audio.playExplosion(1.3, 0);
    }
    if (this.ship.health <= 0) this.endMission(false);
  }

  triggerGraze(pos, bonusMult = 1) {
    this.grazeStreak++;
    this.maxGraze = Math.max(this.maxGraze, this.grazeStreak);
    this.ship.energy = Math.min(100, this.ship.energy + 9 * bonusMult);
    this.addScore(60 * bonusMult);
    this.audio.playGraze(pos.x / 20);
    this.particles.spawnSparkle(this.ship.group.position, 0xf4c57a);

    if (this.grazeStreak % 3 === 0) this.bumpMultiplier();
    this.ui.showPopup(`+GRAZE x${this.grazeStreak}!`);

    if (this.hasUpgrade('emp')) {
      this.empGrazeCounter++;
      if (this.empGrazeCounter >= 5) {
        this.empGrazeCounter = 0;
        this.particles.spawnExplosion(this.ship.group.position, 0x7fd3f4, 3.2);
        this.ui.showPopup('GRAZE EMP PULSE!');
        this.drones.forEach((d) => {
          if (d.alive && d.pos.distanceTo(this.ship.group.position) < 38) this.damageDrone(d, 99);
        });
      }
    }
  }

  startWarpToNextSector() {
    this.state = 'WARP_TRANSITION';
    this.warpTimer = 2.0;
    this.wormholeMesh.visible = true;
    this.wormholeMat.uniforms.uOpacity.value = 1.0;
    this.wormholeMat.uniforms.uDanger.value = 0.0;
    this.audio.playWarp();
    this.ui.showBanner(`SECTOR 0${this.level} CLEARED // ENTERING WORMHOLE`, false, 2.0);
  }

  openUpgradeDraft() {
    this.state = 'UPGRADE_DRAFT';
    this.mouseDown = false; this.rightMouseDown = false;
    this.audio.setEngineIdle();
    const available = UPGRADE_POOL.filter((u) => !this.hasUpgrade(u.id));
    const pool = available.length >= 3 ? available : UPGRADE_POOL;
    const choices = [...pool].sort(() => Math.random() - 0.5).slice(0, 3);
    this.ui.showUpgradeDraft(choices, (picked) => {
      if (!this.hasUpgrade(picked.id)) this.activeUpgrades.push(picked);
      if (picked.id === 'shieldcap' || available.length < 3) {
        this.ship.health = Math.min(this.ship.maxHealth, this.ship.health + 40);
        this.ship.shield = Math.min(100, this.ship.shield + 60);
      }
      this.ui.refreshUpgradeBadges(this.activeUpgrades);
      this.level++;
      this.sectorProgress = 0;
      this.sectorTarget = this.level === 2 ? 260 : 320;
      this.wormholeMesh.visible = false;
      this.wormholeMat.uniforms.uOpacity.value = 0;
      this.state = 'PLAYING';
      const names = ['', 'SECTOR 02 // GRAVITY BASIN', 'SECTOR 03 // EVENT HORIZON'];
      this.ui.showBanner(names[this.level - 1] || 'SECTOR 03 // EVENT HORIZON', false, 2.8);
    });
  }

  startBossEncounter() {
    this.state = 'BOSS_FIGHT';
    this.drones.forEach((d) => this._disposeObject(d.mesh));
    this.drones = [];
    this.boss.spawn();
    this.ui.showBanner('WARNING // THE SINGULARITY WARDEN', true, 3.2);
  }

  startEscapeSequence() {
    this.state = 'ESCAPE_SEQUENCE';
    this.escapeTimer = 30.0;
    this.escapePortalZ = -210;
    this.escapePortal.visible = true;
    this.escapePortal.position.set(0, 0, this.escapePortalZ);
    this.wormholeMesh.visible = true;
    this.wormholeMat.uniforms.uOpacity.value = 1.0;
    this.wormholeMat.uniforms.uDanger.value = 1.0;
    this.accretionMat.uniforms.uDanger.value = 1.0;
    this.lensedHaloMat.uniforms.uDanger.value = 1.0;
    this.audio.playWarp();
    this.ui.showBanner('SINGULARITY COLLAPSING // ENTER ESCAPE PORTAL!', true, 3.4);
  }

  endMission(isVictory) {
    this.state = isVictory ? 'VICTORY' : 'GAMEOVER';
    this.mouseDown = false; this.rightMouseDown = false;
    this.audio.setEngineIdle();
    this.ghost.finishRun(Math.floor(this.score));
    if (isVictory) {
      this.addScore(3500 + Math.floor(this.escapeTimer * 100));
      this.audio.playVictory();
    } else {
      this.particles.spawnExplosion(this.ship.group.position, 0xe04f3e, 2.8);
      this.audio.playDefeat();
    }
    this.clearDynamicObjects();
    this.ui.showEndScreen(isVictory, this);
  }

  updateSimulation(dt) {
    const shipPos = this.ship.group.position;
    const speedMult = this.ship.isBoosting ? 1.55 : 1.0;

    if (this.state === 'ATTRACT_MENU') {
      const targetX = Math.sin(this.elapsed * 0.62) * 2.2 - 1.0;
      const targetY = Math.cos(this.elapsed * 0.84) * 0.75 + 0.2;
      const attractInput = {
        moveX: THREE.MathUtils.clamp((targetX - shipPos.x) * 0.9, -0.7, 0.7),
        moveY: THREE.MathUtils.clamp((targetY - shipPos.y) * 0.9, -0.7, 0.7),
        boost: false,
      };
      this.ship.update(dt, this.elapsed, attractInput, null, this.particles, false);
      const tips = this.ship.getWingtips();
      this.trails.update(dt, tips[0], tips[1], false, 1.0, true);
      this.updateStarfield(dt, 1.0);
      return;
    }

    if (this.state === 'VICTORY' || this.state === 'GAMEOVER') {
      this.particles.update(dt);
      this.updateStarfield(dt, 0.75);
      return;
    }

    this.runTime += dt;
    if (this.multTimer > 0) {
      this.multTimer -= dt;
      if (this.multTimer <= 0 && this.multiplier > 1) {
        this.multiplier--;
        this.multTimer = 3.0;
      }
    }

    const ndcX = (this.mouseScreen.x / Math.max(1, window.innerWidth)) * 2 - 1;
    const ndcY = -(this.mouseScreen.y / Math.max(1, window.innerHeight)) * 2 + 1;
    this.raycaster.setFromCamera({ x: ndcX, y: ndcY }, this.camera);
    this.raycaster.ray.intersectPlane(this.aimPlane, this.aimPoint);

    const reticle = document.getElementById('reticle');
    if (this.isCombatState() && !this.isTouchDevice) {
      reticle.style.display = 'block';
      reticle.style.left = `${this.mouseScreen.x}px`;
      reticle.style.top = `${this.mouseScreen.y}px`;
      reticle.classList.toggle('locking', this.rightMouseDown || Boolean(this.keys['KeyE']));
    } else if (this.isCombatState() && this.isTouchDevice) {
      reticle.style.display = 'block';
      reticle.style.left = `${this.mouseScreen.x}px`;
      reticle.style.top = `${this.mouseScreen.y}px`;
    } else {
      reticle.style.display = 'none';
    }

    const moveX = THREE.MathUtils.clamp(
      (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) - (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) + this.touchMove.x,
      -1, 1
    );
    const moveY = THREE.MathUtils.clamp(
      (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) - (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) + this.touchMove.y,
      -1, 1
    );
    const boost = Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.touchBoost);

    this.ship.update(dt, this.elapsed, { moveX, moveY, boost }, this.aimPoint, this.particles, this.cockpitMode);

    for (const w of this.gravityWells) {
      const delta = new THREE.Vector3().subVectors(w.pos, shipPos);
      const d = delta.length();
      if (d < 26 && d > 1.2) {
        this.ship.velocity.addScaledVector(delta.normalize(), (220 / (d * d + 10)) * dt);
      }
    }

    const tips = this.ship.getWingtips();
    this.trails.update(dt, tips[0], tips[1], this.ship.isBoosting, speedMult, !this.cockpitMode);
    this.ghost.update(dt, this.runTime, shipPos, this.ship.group.rotation.z, this.isCombatState());

    const firing = this.isCombatState() && (this.mouseDown || Boolean(this.keys['Space']) || (this.isTouchDevice && this.touchAutoFire));
    const hasCryo = this.hasUpgrade('cooling');
    if (firing && this.ship.fireCooldown <= 0 && !this.ship.overheated) {
      const origins = this.ship.getCannonOrigins();
      const target = this.aimPoint.clone();
      const isPhantom = this.ship.classId === 'PHANTOM';
      const isVanguard = this.ship.classId === 'VANGUARD';
      origins.forEach((orig, idx) => {
        const t = target.clone();
        if (isVanguard && origins.length === 3) t.x += (idx - 1) * 1.4;
        this.pools.spawnPlayerBolt(
          orig, t, this.ship.stats.boltColor,
          isPhantom ? 2.4 : isVanguard ? 1.35 : 1.0,
          isPhantom,
          isPhantom ? 235 : 170
        );
        this.shotsFired++;
      });
      this.ship.triggerMuzzleFlash(origins, this.ship.stats.boltColor);
      this.ship.fireCooldown = this.ship.stats.fireRate * (hasCryo ? 0.8 : 1.0);
      this.ship.barrelHeat = Math.min(1.0, this.ship.barrelHeat + (hasCryo ? 0.026 : 0.052));
      if (this.ship.barrelHeat >= 1.0) this.ship.overheated = true;
      this.audio.playLaser(shipPos.x / 20, isPhantom ? 0.8 : isVanguard ? 0.92 : 1.06);
    }

    const holdingLock = this.isCombatState() && (this.rightMouseDown || Boolean(this.keys['KeyE']) || this.touchLock);
    const candidates = this.getLockCandidates();
    this.missiles.updateLocking(dt, holdingLock, this.mouseScreen, this.camera, candidates, this.audio, this.hasUpgrade('salvo') ? 1.65 : 1.0);
    this.missiles.updateMissiles(dt, this.particles, (target, pos) => {
      const dmg = this.hasUpgrade('salvo') ? 9 : 6;
      this.particles.spawnExplosion(pos, 0xf4c57a, 1.8);
      this.audio.playExplosion(1.4, pos.x / 20);
      this.screenShake = Math.max(this.screenShake, 0.45);
      if (target.type === 'drone') this.damageDrone(target.ref, dmg);
      else if (target.type === 'asteroid') this.damageAsteroid(target.ref, dmg);
      else if (target.type === 'bossPart' && this.boss.active) {
        this.boss.damagePart(target.ref, dmg, this.particles, this.audio,
          (part) => this.addScore(part.type === 'core' ? 3000 : 850),
          () => this.startEscapeSequence()
        );
      }
    });

    this.updateStarfield(dt, speedMult * (this.state === 'WARP_TRANSITION' ? 3.2 : 1.0));

    if (this.state === 'PLAYING') {
      this.sectorProgress += (this.ship.isBoosting ? 24 : 14) * dt;
      if (this.sectorProgress >= this.sectorTarget) {
        if (this.level < 3) this.startWarpToNextSector();
        else this.startBossEncounter();
      }

      this.asteroidTimer -= dt * speedMult;
      if (this.asteroidTimer <= 0) {
        this.asteroidTimer = Math.max(0.22, 0.58 - this.level * 0.1);
        this.pools.spawnAsteroid(
          (Math.random() - 0.5) * 34,
          (Math.random() - 0.5) * 19,
          -195,
          1.1 + Math.random() * 1.9,
          28 + this.level * 6 + Math.random() * 12
        );
      }

      this.droneTimer -= dt;
      if (this.droneTimer <= 0 && this.drones.length < 3 + this.level * 2) {
        this.droneTimer = Math.max(1.0, 2.3 - this.level * 0.35);
        this.spawnDrone();
      }

      if (this.level >= 2) {
        this.wellTimer -= dt;
        if (this.wellTimer <= 0 && this.gravityWells.length < 2) {
          this.wellTimer = 7.5;
          this.spawnGravityWell();
        }
      }
    } else if (this.state === 'WARP_TRANSITION') {
      this.warpTimer -= dt;
      if (this.warpTimer <= 0) this.openUpgradeDraft();
    } else if (this.state === 'BOSS_FIGHT') {
      this.boss.update(
        dt, shipPos, this.pools, this.audio,
        (hitPos) => this.applyPlayerDamage(22, hitPos),
        () => {
          this.ui.showBanner('CORE EXPOSED // WARDEN PHASE 2 OVERDRIVE!', true, 3.0);
          this.screenShake = Math.max(this.screenShake, 0.65);
        }
      );
    } else if (this.state === 'ESCAPE_SEQUENCE') {
      this.escapeTimer -= dt;
      this.escapePortalZ += (this.ship.isBoosting ? 15.5 : 9.8) * dt;
      this.escapePortal.position.z = this.escapePortalZ;
      this.escapePortal.position.x = Math.sin(this.runTime * 0.9) * 5.0;
      this.escapePortal.position.y = Math.cos(this.runTime * 1.1) * 3.0;
      this.escapePortal.rotation.z += dt * 2.2;

      this.asteroidTimer -= dt * speedMult;
      if (this.asteroidTimer <= 0) {
        this.asteroidTimer = 0.28;
        this.pools.spawnAsteroid((Math.random() - 0.5) * 32, (Math.random() - 0.5) * 18, -195, 1.2 + Math.random() * 1.6, 42);
      }

      if (this.escapePortalZ >= -4.5 && shipPos.distanceTo(this.escapePortal.position) < 9.0) {
        this.endMission(true);
        return;
      }
      if (this.escapeTimer <= 0 || this.escapePortalZ > 16) {
        this.endMission(false);
        return;
      }
    }

    // Update Drones (Swooper, Kamikaze, Plasma Mine)
    for (let i = this.drones.length - 1; i >= 0; i--) {
      const d = this.drones[i];
      if (!d.alive) { this.drones.splice(i, 1); continue; }
      d.phase += dt * 2.2;

      if (d.kind === 'kamikaze') {
        if (!d.charging && d.pos.z > -105) {
          d.charging = true;
          d.chargeLockTimer = 0.55;
          d.chargeVel.subVectors(shipPos, d.pos).normalize().multiplyScalar(50);
          this.audio.playLockBeep(2);
        }
        if (d.charging) {
          if (d.chargeLockTimer > 0) {
            d.chargeLockTimer -= dt;
            d.pos.z += d.speed * 0.45 * dt;
            d.bodyMat.emissive.setHex(Math.sin(this.elapsed * 45) > 0 ? 0xffffff : 0xff2211);
          } else {
            d.pos.addScaledVector(d.chargeVel, dt);
          }
        } else {
          d.pos.z += d.speed * speedMult * dt;
        }
        d.mesh.lookAt(shipPos);
      } else if (d.kind === 'mine') {
        d.pos.z += d.speed * speedMult * dt;
        d.pos.x = d.baseX + Math.sin(d.phase * 0.6) * 2.0;
        d.pos.y = d.baseY + Math.cos(d.phase * 0.5) * 1.5;
        if (d.ringMesh) {
          d.ringMesh.rotation.x += dt * 2.5;
          d.ringMesh.rotation.y += dt * 1.8;
        }
      } else {
        d.pos.z += d.speed * speedMult * dt;
        d.pos.x = d.baseX + Math.sin(d.phase) * 4.5;
        d.pos.y = d.baseY + Math.cos(d.phase * 0.8) * 2.4;
        d.mesh.lookAt(shipPos);
        d.fireTimer -= dt;
        if (d.fireTimer <= 0 && d.pos.z > -120 && d.pos.z < -12) {
          d.fireTimer = Math.max(0.9, 2.0 - this.level * 0.25);
          this.pools.spawnEnemyBolt(d.pos, shipPos, 44 + this.level * 5);
          this.audio.playEnemyShot(d.pos.x / 20);
        }
      }

      if (d.hitFlash > 0) {
        d.hitFlash--;
        d.bodyMat.emissive.setHex(d.hitFlash > 0 ? 0xffffff : (d.kind === 'kamikaze' ? 0xb02218 : d.kind === 'mine' ? 0x6b3214 : 0x541812));
      }

      const distToShip = d.pos.distanceTo(shipPos);
      if (distToShip < d.radius + 1.4) {
        this.damageDrone(d, 99);
        this.applyPlayerDamage(d.kind === 'mine' ? 28 : 22, d.pos);
        if (this.state === 'GAMEOVER') return;
        continue;
      } else if (!d.grazed && Math.abs(d.pos.z - shipPos.z) < 2.2 && distToShip < d.radius + 2.8 + this.ship.stats.grazeBonus) {
        d.grazed = true;
        this.triggerGraze(d.pos, d.kind === 'mine' ? 2 : 1);
      }

      if (d.pos.z > 20) {
        this._disposeObject(d.mesh);
        d.alive = false;
        this.drones.splice(i, 1);
      }
    }

    for (let i = this.gravityWells.length - 1; i >= 0; i--) {
      const w = this.gravityWells[i];
      w.pos.z += w.speed * speedMult * dt;
      w.ring.rotation.z += dt * 2.6;
      if (w.pos.distanceTo(shipPos) < 1.8) {
        this.applyPlayerDamage(18, w.pos);
        if (this.state === 'GAMEOVER') return;
      }
      if (w.pos.z > 22) {
        this._disposeObject(w.group);
        this.gravityWells.splice(i, 1);
      }
    }

    const magnetRange = this.hasUpgrade('magnet') ? 22.0 : 8.0;
    this.pools.update(dt, speedMult, shipPos, magnetRange, this.gravityWells, (type, pos) => {
      this.audio.playPickup(type);
      this.particles.spawnSparkle(pos, 0x7fd3f4);
      if (type === 'crystal') { this.crystals++; this.addScore(180); }
      else if (type === 'health') { this.ship.health = Math.min(this.ship.maxHealth, this.ship.health + 24); }
      else if (type === 'shield') { this.ship.shield = Math.min(100, this.ship.shield + 30); }
      else if (type === 'boost') { this.ship.energy = 100; }
      else if (type === 'multiplier') { this.bumpMultiplier(); }
    });

    const seg = new THREE.Line3();
    const closest = new THREE.Vector3();
    const segDist = (b, targetPos) => {
      seg.set(b.prevPos, b.pos);
      seg.closestPointToPoint(targetPos, true, closest);
      return closest.distanceTo(targetPos);
    };
    for (const b of this.pools.pBolts) {
      if (!b.active) continue;
      let hit = false;

      for (const d of this.drones) {
        if (d.alive && segDist(b, d.pos) < d.radius + 1.15) {
          this.shotsHit++;
          this.damageDrone(d, b.dmg);
          this.triggerArcLightning(d.pos, d);
          if (!b.pierce) { b.active = false; hit = true; break; }
        }
      }
      if (hit) continue;

      if (this.boss.active) {
        for (const p of this.boss.parts) {
          if (!this.boss.active || !p.alive) continue;
          const wp = new THREE.Vector3();
          p.mesh.getWorldPosition(wp);
          if (segDist(b, wp) < p.radius + 1.2) {
            this.shotsHit++;
            this.boss.damagePart(p, b.dmg, this.particles, this.audio,
              (part) => this.addScore(part.type === 'core' ? 3000 : 850),
              () => this.startEscapeSequence()
            );
            b.active = false; hit = true;
            break;
          }
        }
      }
      if (hit) continue;

      for (const a of this.pools.asteroids) {
        if (a.active && segDist(b, a.pos) < a.radius + 0.9) {
          this.shotsHit++;
          this.damageAsteroid(a, b.dmg);
          if (!b.pierce) { b.active = false; break; }
        }
      }
    }

    const grazeExtra = 2.6 + this.ship.stats.grazeBonus;
    for (const a of this.pools.asteroids) {
      if (!a.active) continue;
      const dist = a.pos.distanceTo(shipPos);
      if (dist < a.radius + 1.15) {
        a.active = false;
        this.particles.spawnExplosion(a.pos, 0xd4893b, a.radius * 0.7);
        this.applyPlayerDamage(24, a.pos);
        if (this.state === 'GAMEOVER') return;
      } else if (!a.grazed && Math.abs(a.pos.z - shipPos.z) < 2.2 && dist < a.radius + grazeExtra) {
        a.grazed = true;
        this.triggerGraze(a.pos);
      }
    }

    for (const eb of this.pools.eBolts) {
      if (!eb.active) continue;
      const dist = eb.pos.distanceTo(shipPos);
      if (this.ship.isRolling && dist < 4.5) {
        eb.active = false;
        this.audio.playDeflect(eb.pos.x / 20);
        this.particles.spawnSparkle(eb.pos, 0x7fd3f4);
        this.ui.showPopup('DEFLECT!');
        this.addScore(150);
        this.pools.spawnPlayerBolt(eb.pos, new THREE.Vector3(eb.pos.x, eb.pos.y, -120), 0x7fd3f4, 2.5, false, 185);
        continue;
      }
      if (dist < 1.85) {
        eb.active = false;
        this.applyPlayerDamage(16, eb.pos);
        if (this.state === 'GAMEOVER') return;
      } else if (!eb.grazed && Math.abs(eb.pos.z - shipPos.z) < 2.0 && dist < 4.2 + this.ship.stats.grazeBonus) {
        eb.grazed = true;
        this.triggerGraze(eb.pos);
      }
    }

    this.particles.update(dt);
    const speedRatio = Math.min(1, this.ship.velocity.length() / Math.max(1, this.ship.stats.maxSpd));
    this.audio.updateAdaptive(dt, speedRatio, this.ship.isBoosting, this.state === 'BOSS_FIGHT', this.state === 'ESCAPE_SEQUENCE', this.isCombatState());
  }

  updateStarfield(dt, speedMult) {
    const pos = this.stars.geometry.attributes.position.array;
    const speed = 38 * speedMult;
    for (let i = 2; i < pos.length; i += 3) {
      pos[i] += speed * dt;
      if (pos[i] > 35) pos[i] = -345;
    }
    this.stars.geometry.attributes.position.needsUpdate = true;
  }

  updateCamera(dt) {
    const shipPos = this.ship.group.position;

    if (this.state === 'ATTRACT_MENU') {
      const targetCam = new THREE.Vector3(-4.4 + Math.sin(this.elapsed * 0.35) * 0.8, 1.7 + Math.cos(this.elapsed * 0.45) * 0.35, 8.6);
      this.camera.position.lerp(targetCam, Math.min(1, dt * 3));
      this.camera.lookAt(shipPos.x + 2.6, shipPos.y + 0.9, -24);
      return;
    }

    if (this.photoMode) {
      const cx = shipPos.x + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist;
      const cy = shipPos.y + Math.sin(this.orbitPitch) * this.orbitDist;
      const cz = shipPos.z + Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist;
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(shipPos);
      return;
    }

    if (this.cockpitMode) {
      this.camera.position.set(shipPos.x, shipPos.y + 0.36, shipPos.z - 0.65);
      this.camera.lookAt(
        THREE.MathUtils.lerp(shipPos.x, this.aimPoint.x, 0.35),
        THREE.MathUtils.lerp(shipPos.y + 0.3, this.aimPoint.y, 0.35),
        -65
      );
      this.camera.rotateZ(this.ship.isRolling ? this.ship.group.rotation.z : this.ship.group.rotation.z * 0.45);
    } else {
      const desired = new THREE.Vector3(shipPos.x * 0.72, shipPos.y * 0.72 + 2.75, 11.4);
      this.camera.position.lerp(desired, Math.min(1, dt * 7.5));
      this.camera.lookAt(shipPos.x * 0.4, shipPos.y * 0.4, -36);
    }

    if (this.screenShake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.screenShake * 0.65;
      this.camera.position.y += (Math.random() - 0.5) * this.screenShake * 0.65;
      this.screenShake = Math.max(0, this.screenShake - dt * 2.4);
    }

    const targetFov = this.ship.isBoosting || this.state === 'WARP_TRANSITION' ? 68 : 58;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, dt * 6);
      this.camera.updateProjectionMatrix();
    }
  }

  updateArchitectMetrics(rawDt) {
    this.fpsFrames++;
    this.fpsClock += rawDt;
    if (this.fpsClock >= 0.4) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsClock);
      this.fpsFrames = 0;
      this.fpsClock = 0;
      if (this.architectOpen) {
        document.getElementById('arch-fps').textContent = `${this.currentFps}`;
        document.getElementById('arch-calls').textContent = `${this.renderer.info.render.calls}`;
        document.getElementById('arch-tris').textContent = `${this.renderer.info.render.triangles.toLocaleString()}`;
        const activeAst = this.pools.asteroids.filter((a) => a.active).length;
        document.getElementById('arch-ents').textContent = `${activeAst + this.drones.length + this.missiles.missiles.length + (this.boss.active ? 5 : 0)}`;
      }
    }
  }

  animate(now) {
    const wallDelta = now - this.lastTime;
    const wallSec = Math.max(0.001, wallDelta / 1000);
    const rawDt = Math.min(0.05, wallSec);
    this.lastTime = now;
    this.updateArchitectMetrics(wallSec);

    if (this.state === 'PAUSED' || this.state === 'UPGRADE_DRAFT') {
      this.renderer.info.reset();
      this.postFX.render();
      setTimeout(() => requestAnimationFrame(this.animate), 16);
      return;
    }

    let simScale = this.archTimeScale;
    if (this.photoMode) simScale = this.photoSlowMo;
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= rawDt;
      simScale *= 0.08;
    }

    const dt = rawDt * simScale;
    this.elapsed += dt;
    this.damageFlash = Math.max(0, this.damageFlash - rawDt * 2.2);

    this.ui.tickTimers(rawDt);

    if (dt > 0) {
      this.updateSimulation(dt);
      this.accretionMat.uniforms.uTime.value = this.elapsed;
      this.lensedHaloMat.uniforms.uTime.value = this.elapsed;
      this.wormholeMat.uniforms.uTime.value = this.elapsed;
    }

    this.lensedHalo.lookAt(this.camera.position);
    this.updateCamera(rawDt);

    if (this.isCombatState() || this.state === 'WARP_TRANSITION') {
      this.ui.updateHUD(this);
    }

    const warpFX = this.state === 'WARP_TRANSITION' ? 1.0 : this.ship.isBoosting ? 0.45 : 0.0;
    this.postFX.updateUniforms(this.elapsed, this.blackHoleGroup.position, this.camera, 0.082, warpFX, this.damageFlash);
    this.renderer.info.reset();
    this.postFX.render();

    if (wallDelta > 45) {
      setTimeout(() => requestAnimationFrame(this.animate), 16);
    } else {
      requestAnimationFrame(this.animate);
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__nebulaRunner = new GameEngine();
});
