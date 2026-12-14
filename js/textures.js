import * as THREE from 'three';

/** Procedural PBR texture and sprite generator for hulls, rock, nebulae, and stars. */
export class ProceduralTextures {
  static createGunmetalHull() {
    const size = 512;
    const cMap = document.createElement('canvas'); cMap.width = cMap.height = size;
    const cBump = document.createElement('canvas'); cBump.width = cBump.height = size;
    const cRough = document.createElement('canvas'); cRough.width = cRough.height = size;
    const ctxM = cMap.getContext('2d'), ctxB = cBump.getContext('2d'), ctxR = cRough.getContext('2d');

    ctxM.fillStyle = '#474c52'; ctxM.fillRect(0, 0, size, size);
    ctxB.fillStyle = '#808080'; ctxB.fillRect(0, 0, size, size);
    ctxR.fillStyle = '#999999'; ctxR.fillRect(0, 0, size, size);

    const rows = [0, 64, 152, 240, 320, 416, 512];
    const cols = [0, 88, 192, 296, 392, 512];
    for (let r = 0; r < rows.length - 1; r++) {
      for (let c = 0; c < cols.length - 1; c++) {
        const x = cols[c], y = rows[r], w = cols[c + 1] - x, h = rows[r + 1] - y;
        const tone = 62 + ((r * 7 + c * 13) % 24);
        ctxM.fillStyle = `rgb(${tone}, ${tone + 4}, ${tone + 9})`;
        ctxM.fillRect(x + 2, y + 2, w - 4, h - 4);

        const rv = 115 + ((r * 11 + c * 5) % 55);
        ctxR.fillStyle = `rgb(${rv},${rv},${rv})`;
        ctxR.fillRect(x + 2, y + 2, w - 4, h - 4);

        ctxM.strokeStyle = '#1d2024'; ctxM.lineWidth = 3;
        ctxM.strokeRect(x + 1, y + 1, w - 2, h - 2);
        ctxB.strokeStyle = '#181818'; ctxB.lineWidth = 3;
        ctxB.strokeRect(x + 1, y + 1, w - 2, h - 2);

        ctxR.strokeStyle = '#444444'; ctxR.lineWidth = 2;
        ctxR.strokeRect(x + 3, y + 3, w - 6, h - 6);

        ctxM.fillStyle = '#25292e'; ctxB.fillStyle = '#c8c8c8';
        [[x + 8, y + 8], [x + w - 8, y + 8], [x + 8, y + h - 8], [x + w - 8, y + h - 8]].forEach(([rx, ry]) => {
          ctxM.beginPath(); ctxM.arc(rx, ry, 2, 0, Math.PI * 2); ctxM.fill();
          ctxB.beginPath(); ctxB.arc(rx, ry, 2, 0, Math.PI * 2); ctxB.fill();
        });
      }
    }

    for (let i = 0; i < 1600; i++) {
      const x = Math.random() * size, y = Math.random() * size;
      const dark = Math.random() > 0.35;
      ctxM.fillStyle = dark ? 'rgba(18,20,24,0.22)' : 'rgba(190,198,208,0.16)';
      ctxM.fillRect(x, y, 1 + Math.random() * 2, 1 + Math.random() * 5);
      ctxB.fillStyle = dark ? 'rgba(40,40,40,0.35)' : 'rgba(215,215,215,0.28)';
      ctxB.fillRect(x, y, 1.5, 1.5);
    }
    for (let i = 0; i < 45; i++) {
      const x = Math.random() * size, y = Math.random() * size;
      const len = 18 + Math.random() * 55;
      ctxM.strokeStyle = 'rgba(205, 212, 220, 0.14)'; ctxM.lineWidth = 1;
      ctxM.beginPath(); ctxM.moveTo(x, y); ctxM.lineTo(x + (Math.random() - 0.5) * 8, y + len); ctxM.stroke();
      ctxR.strokeStyle = 'rgba(55, 55, 55, 0.45)';
      ctxR.beginPath(); ctxR.moveTo(x, y); ctxR.lineTo(x + (Math.random() - 0.5) * 8, y + len); ctxR.stroke();
    }

    const wrap = (tex, srgb = false) => {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(2, 2);
      if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    };
    return {
      map: wrap(new THREE.CanvasTexture(cMap), true),
      bumpMap: wrap(new THREE.CanvasTexture(cBump), false),
      roughnessMap: wrap(new THREE.CanvasTexture(cRough), false),
    };
  }

  static createAsteroidRock() {
    const size = 512;
    const cMap = document.createElement('canvas'); cMap.width = cMap.height = size;
    const cBump = document.createElement('canvas'); cBump.width = cBump.height = size;
    const ctxM = cMap.getContext('2d'), ctxB = cBump.getContext('2d');

    ctxM.fillStyle = '#534f4a'; ctxM.fillRect(0, 0, size, size);
    ctxB.fillStyle = '#808080'; ctxB.fillRect(0, 0, size, size);

    for (let i = 0; i < 420; i++) {
      const x = Math.random() * size, y = Math.random() * size, r = 8 + Math.random() * 44;
      const v = 52 + Math.floor(Math.random() * 68);
      ctxM.fillStyle = `rgba(${v + 4}, ${v}, ${v - 4}, 0.28)`;
      ctxM.beginPath(); ctxM.arc(x, y, r, 0, Math.PI * 2); ctxM.fill();
      const bv = 90 + Math.floor(Math.random() * 85);
      ctxB.fillStyle = `rgba(${bv},${bv},${bv},0.22)`;
      ctxB.beginPath(); ctxB.arc(x, y, r, 0, Math.PI * 2); ctxB.fill();
    }

    for (let i = 0; i < 95; i++) {
      const x = Math.random() * size, y = Math.random() * size, r = 6 + Math.random() * 34;
      const rimGrad = ctxB.createRadialGradient(x, y, r * 0.55, x, y, r * 1.15);
      rimGrad.addColorStop(0, '#161616');
      rimGrad.addColorStop(0.75, '#e8e8e8');
      rimGrad.addColorStop(1, 'rgba(128,128,128,0)');
      ctxB.fillStyle = rimGrad;
      ctxB.beginPath(); ctxB.arc(x, y, r * 1.15, 0, Math.PI * 2); ctxB.fill();

      const colGrad = ctxM.createRadialGradient(x, y, r * 0.15, x, y, r * 1.05);
      colGrad.addColorStop(0, 'rgba(26,24,22,0.75)');
      colGrad.addColorStop(0.78, 'rgba(130,122,112,0.42)');
      colGrad.addColorStop(1, 'rgba(83,79,74,0)');
      ctxM.fillStyle = colGrad;
      ctxM.beginPath(); ctxM.arc(x, y, r * 1.05, 0, Math.PI * 2); ctxM.fill();
    }

    for (let i = 0; i < 4500; i++) {
      const x = Math.random() * size, y = Math.random() * size;
      const d = Math.random() > 0.5 ? 25 : 225;
      ctxB.fillStyle = `rgba(${d},${d},${d},0.24)`;
      ctxB.fillRect(x, y, 2, 2);
    }

    const map = new THREE.CanvasTexture(cMap); map.colorSpace = THREE.SRGBColorSpace;
    const bumpMap = new THREE.CanvasTexture(cBump);
    map.wrapS = map.wrapT = bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
    return { map, bumpMap };
  }

  static createNebulaSprite(c1Hex, c2Hex, seed = 1.0) {
    const size = 256;
    const c = document.createElement('canvas'); c.width = c.height = size;
    const ctx = c.getContext('2d');
    const c1 = new THREE.Color(c1Hex), c2 = new THREE.Color(c2Hex);
    const img = ctx.createImageData(size, size);
    const hash = (x, y) => {
      const s = Math.sin(x * 127.1 + y * 311.7 + seed * 19.3) * 43758.5453;
      return s - Math.floor(s);
    };
    const noise = (x, y) => {
      const ix = Math.floor(x), iy = Math.floor(y);
      const fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const a = hash(ix, iy), b = hash(ix + 1, iy), d = hash(ix, iy + 1), e = hash(ix + 1, iy + 1);
      return a + (b - a) * ux + (d - a) * uy + (a - b - d + e) * ux * uy;
    };
    const fbm = (x, y) => {
      let v = 0, a = 0.5;
      for (let i = 0; i < 4; i++) { v += a * noise(x, y); x *= 2.05; y *= 2.05; a *= 0.5; }
      return v;
    };
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const u = px / size - 0.5, v = py / size - 0.5;
        const r = Math.hypot(u, v);
        const radial = Math.max(0, Math.min(1, (0.5 - r) / 0.42));
        const n = fbm((px / size) * 4.2, (py / size) * 4.2);
        const dust = radial * radial * Math.max(0, Math.min(1, (n - 0.25) / 0.55));
        const idx = (py * size + px) * 4;
        img.data[idx] = Math.round((c2.r + (c1.r - c2.r) * n) * 255);
        img.data[idx + 1] = Math.round((c2.g + (c1.g - c2.g) * n) * 255);
        img.data[idx + 2] = Math.round((c2.b + (c1.b - c2.b) * n) * 255);
        img.data[idx + 3] = Math.round(dust * 96);
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  static createStarSprite() {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.22, 'rgba(255,250,240,0.85)');
    g.addColorStop(0.55, 'rgba(220,235,255,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
}
