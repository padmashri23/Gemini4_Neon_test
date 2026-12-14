import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/** Post-processing pipeline: Render -> Half-Res Bloom -> Relativistic Lensing -> ACES OutputPass. */
export class PostFXManager {
  constructor(renderer, scene, camera) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(window.innerWidth * 0.5)), Math.max(1, Math.floor(window.innerHeight * 0.5))),
      0.52,
      0.30,
      0.72
    );
    this.composer.addPass(this.bloomPass);

    this.fxPass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uTime: { value: 0.0 },
        uBlackHoleUV: { value: new THREE.Vector2(0.68, 0.56) },
        uBlackHoleRadius: { value: 0.082 },
        uLensingStrength: { value: 0.095 },
        uChromaticAberration: { value: 0.0012 },
        uVignette: { value: 0.45 },
        uWarpIntensity: { value: 0.0 },
        uDamageFlash: { value: 0.0 },
        uAspect: { value: window.innerWidth / Math.max(1, window.innerHeight) },
      },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float uTime;
        uniform vec2 uBlackHoleUV;
        uniform float uBlackHoleRadius;
        uniform float uLensingStrength;
        uniform float uChromaticAberration;
        uniform float uVignette;
        uniform float uWarpIntensity;
        uniform float uDamageFlash;
        uniform float uAspect;
        varying vec2 vUv;

        float rand(vec2 co) {
          return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
        }

        void main() {
          vec2 uv = vUv;
          vec2 bhDelta = uv - uBlackHoleUV;
          vec2 bhAspectDelta = vec2(bhDelta.x * uAspect, bhDelta.y);
          float dist = length(bhAspectDelta);
          float r = max(uBlackHoleRadius, 0.001);

          float einsteinRing = 0.0;
          float anamorphicFlare = 0.0;
          if (uBlackHoleRadius > 0.005) {
            if (dist > r * 0.94 && dist < r * 4.4) {
              float pull = uLensingStrength * (r * r) / (dist * dist + 0.0045);
              uv -= normalize(bhDelta) * min(pull, dist - r * 0.92);
              einsteinRing = exp(-pow((dist - r * 1.10) / (r * 0.16), 2.0));
            }
            float flareX = exp(-abs(bhAspectDelta.x + r * 0.72) * 3.8);
            float flareY = exp(-abs(bhDelta.y + r * 0.08) * 95.0);
            anamorphicFlare = flareX * flareY * 0.28 * smoothstep(r * 0.78, r * 1.12, dist);
          }

          vec2 centerDelta = uv - 0.5;
          float centerDist = length(centerDelta);
          float ca = uChromaticAberration + uWarpIntensity * 0.0085 + uDamageFlash * 0.011;
          vec2 caOffset = centerDelta * ca * (1.0 + centerDist * 1.5);

          vec3 col = vec3(
            texture2D(tDiffuse, clamp(uv + caOffset, 0.001, 0.999)).r,
            texture2D(tDiffuse, clamp(uv, 0.001, 0.999)).g,
            texture2D(tDiffuse, clamp(uv - caOffset, 0.001, 0.999)).b
          );

          col += vec3(1.0, 0.80, 0.48) * einsteinRing * 0.28;
          col += vec3(0.90, 0.86, 0.94) * anamorphicFlare;

          float vig = smoothstep(1.02, 0.26, centerDist * (1.0 + uVignette * 0.45));
          col *= mix(1.0, vig, uVignette);
          col += (rand(uv * 1.7 + fract(uTime * 0.37)) - 0.5) * 0.011;
          col = mix(col, vec3(0.88, 0.18, 0.10), uDamageFlash * smoothstep(0.25, 0.85, centerDist) * 0.65);
          gl_FragColor = vec4(max(col, 0.0), 1.0);
        }
      `,
    });
    this.composer.addPass(this.fxPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  resize(w, h) {
    this.composer.setSize(w, h);
    this.bloomPass.setSize(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
    this.fxPass.uniforms.uAspect.value = w / Math.max(1, h);
  }

  updateUniforms(time, bhWorldPos, camera, radius, warp, damageFlash) {
    this.fxPass.uniforms.uTime.value = time;
    const viewPos = bhWorldPos.clone().applyMatrix4(camera.matrixWorldInverse);
    if (viewPos.z < -2.0) {
      const proj = bhWorldPos.clone().project(camera);
      this.fxPass.uniforms.uBlackHoleUV.value.set(proj.x * 0.5 + 0.5, proj.y * 0.5 + 0.5);
      this.fxPass.uniforms.uBlackHoleRadius.value = radius;
    } else {
      this.fxPass.uniforms.uBlackHoleRadius.value = 0.0;
    }
    this.fxPass.uniforms.uWarpIntensity.value = warp;
    this.fxPass.uniforms.uDamageFlash.value = damageFlash;
  }

  render() {
    this.composer.render();
  }
}
