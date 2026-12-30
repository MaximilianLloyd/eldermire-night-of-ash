import * as THREE from 'three';
import type { GameSettings, GraphicsPreset } from './types';

export const PS1_UNIFORMS = {
  uJitter: { value: 1.0 },
  uTime: { value: 0.0 },
};

interface PresetConfig {
  targetHeight: number;
  colorLevels: number;
  ditherStrength: number;
  jitter: number;
  scanlineStrength: number;
  vignetteStrength: number;
}

const PRESET_CONFIGS: Record<GraphicsPreset, PresetConfig> = {
  ps1: {
    targetHeight: 270,
    colorLevels: 24.0,
    ditherStrength: 1.0,
    jitter: 1.15,
    scanlineStrength: 0.16,
    vignetteStrength: 0.42,
  },
  ps2: {
    targetHeight: 400,
    colorLevels: 44.0,
    ditherStrength: 0.72,
    jitter: 0.55,
    scanlineStrength: 0.11,
    vignetteStrength: 0.36,
  },
  crisp: {
    targetHeight: 720,
    colorLevels: 128.0,
    ditherStrength: 0.35,
    jitter: 0.2,
    scanlineStrength: 0.06,
    vignetteStrength: 0.28,
  },
};

const PS1_VERTEX_UNIFORMS_HEADER =
  'uniform float uPs1Jitter;\nuniform float uPs1JitterScale;\n';

const PS1_PROJECT_VERTEX_CHUNK = `#include <project_vertex>
{
  float ps1Strength = max(uPs1Jitter * uPs1JitterScale, 0.0);
  if (ps1Strength > 0.001 && gl_Position.w > 0.05) {
    vec2 ps1Grid = vec2(240.0, 180.0) / max(1.0, ps1Strength);
    vec2 ps1HalfGrid = ps1Grid * 0.5;
    vec2 ps1Ndc = gl_Position.xy / gl_Position.w;
    vec2 ps1Snapped = floor(ps1Ndc * ps1HalfGrid + 0.5) / ps1HalfGrid;
    float ps1Blend = clamp(ps1Strength, 0.0, 1.0) * smoothstep(0.05, 0.25, gl_Position.w);
    gl_Position.xy = mix(gl_Position.xy, ps1Snapped * gl_Position.w, ps1Blend);
  }
}`;

const patchedScaleUniforms = new WeakMap<THREE.Material, { value: number }>();

function injectPs1VertexHeader(vertexShader: string): string {
  const versionMatch = vertexShader.match(/^\s*#version[^\n]*\n/);
  if (versionMatch) {
    const idx = versionMatch[0].length;
    return (
      vertexShader.slice(0, idx) +
      PS1_VERTEX_UNIFORMS_HEADER +
      vertexShader.slice(idx)
    );
  }
  return PS1_VERTEX_UNIFORMS_HEADER + vertexShader;
}

/**
 * Patches a Three.js material to snap clip-space vertices to a classic PS1 GTE
 * virtual grid (240x180) blended by `PS1_UNIFORMS.uJitter * jitterScale`.
 * Preserves any prior `onBeforeCompile` hook and enables material dithering.
 */
export function applyPS1Material<T extends THREE.Material>(
  mat: T,
  jitterScale = 1.0,
): T {
  const safeScale = Number.isFinite(jitterScale) ? Math.max(0, jitterScale) : 1.0;

  if ('dithering' in mat) {
    mat.dithering = true;
  }

  const existingScale = patchedScaleUniforms.get(mat);
  if (existingScale) {
    existingScale.value = safeScale;
    return mat;
  }

  const scaleUniform = { value: safeScale };
  patchedScaleUniforms.set(mat, scaleUniform);

  const prevOnBeforeCompile = mat.onBeforeCompile;
  const hasCustomCacheKey =
    typeof mat.customProgramCacheKey === 'function' &&
    mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey;
  const prevCacheKeyFn = hasCustomCacheKey
    ? mat.customProgramCacheKey.bind(mat)
    : null;
  const prevHookKey =
    typeof prevOnBeforeCompile === 'function'
      ? prevOnBeforeCompile.toString()
      : '';

  mat.customProgramCacheKey = () =>
    `${prevCacheKeyFn ? prevCacheKeyFn() : prevHookKey}|ps1_gte_v1`;

  mat.onBeforeCompile = (
    shader: THREE.WebGLProgramParametersWithUniforms,
    renderer: THREE.WebGLRenderer,
  ) => {
    if (typeof prevOnBeforeCompile === 'function') {
      prevOnBeforeCompile.call(mat, shader, renderer);
    }

    if (
      !shader.vertexShader ||
      !shader.vertexShader.includes('#include <project_vertex>')
    ) {
      return;
    }

    shader.uniforms.uPs1Jitter = PS1_UNIFORMS.uJitter;
    shader.uniforms.uPs1JitterScale = scaleUniform;

    if (!shader.vertexShader.includes('uPs1Jitter')) {
      shader.vertexShader = injectPs1VertexHeader(
        shader.vertexShader.replace(
          '#include <project_vertex>',
          PS1_PROJECT_VERTEX_CHUNK,
        ),
      );
    }
  };

  mat.needsUpdate = true;
  return mat;
}

const POST_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const POST_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uResolution;
uniform float uTime;
uniform float uColorLevels;
uniform float uDitherEnabled;
uniform float uDitherStrength;
uniform float uScanlines;
uniform float uScanlineStrength;
uniform float uVignetteStrength;
uniform float uDamageFlash;
uniform float uParryFlash;

varying vec2 vUv;

// Branch-free, GLSL ES 1.00-compatible 4x4 ordered Bayer matrix in [0.5/16, 15.5/16]
float bayer4x4(vec2 pos) {
  vec2 p = mod(floor(pos), 4.0);
  vec4 rowSel = vec4(
    step(p.y, 0.5),
    step(0.5, p.y) * step(p.y, 1.5),
    step(1.5, p.y) * step(p.y, 2.5),
    step(2.5, p.y)
  );
  vec4 colSel = vec4(
    step(p.x, 0.5),
    step(0.5, p.x) * step(p.x, 1.5),
    step(1.5, p.x) * step(p.x, 2.5),
    step(2.5, p.x)
  );
  vec4 r0 = vec4( 0.0,  8.0,  2.0, 10.0);
  vec4 r1 = vec4(12.0,  4.0, 14.0,  6.0);
  vec4 r2 = vec4( 3.0, 11.0,  1.0,  9.0);
  vec4 r3 = vec4(15.0,  7.0, 13.0,  5.0);
  vec4 row = r0 * rowSel.x + r1 * rowSel.y + r2 * rowSel.z + r3 * rowSel.w;
  return (dot(row, colSel) + 0.5) / 16.0;
}

void main() {
  vec4 texel = texture2D(tDiffuse, vUv);
  gl_FragColor = vec4(texel.rgb, 1.0);

  // Convert linear offscreen buffer with ACESFilmic tone mapping + sRGB encoding
  #include <tonemapping_fragment>
  #include <colorspace_fragment>

  vec3 col = clamp(gl_FragColor.rgb, 0.0, 1.0);

  // Subtle nocturnal moonlight shadow tint (cool indigo lift in shadows, neutral highlights)
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  float shadowWeight = pow(1.0 - clamp(luma, 0.0, 1.0), 2.0);
  col = clamp(col + vec3(0.012, 0.020, 0.036) * shadowWeight, 0.0, 1.0);
  col *= mix(vec3(0.95, 0.98, 1.04), vec3(1.0), smoothstep(0.08, 0.55, luma));

  // 4x4 Bayer ordered dithering before color depth quantization on the low-res pixel grid
  if (uDitherEnabled > 0.5) {
    vec2 pixelPos = floor(vUv * uResolution);
    float bayer = bayer4x4(pixelPos) - 0.5;
    float levels = max(uColorLevels - 1.0, 1.0);
    col = clamp(col + (bayer * uDitherStrength) / levels, 0.0, 1.0);
    col = floor(col * levels + 0.5) / levels;
  }

  // Subtle CRT horizontal scanlines + nocturnal vignette
  vec2 centered = vUv - 0.5;
  float distSq = dot(centered, centered);

  if (uScanlines > 0.5) {
    float scanRows = min(uResolution.y, 360.0);
    float scanWave = 0.5 + 0.5 * sin(vUv.y * scanRows * 6.2831853 - 1.5707963);
    float hum = 0.985 + 0.015 * sin(vUv.y * 18.0 - uTime * 2.4);
    float scanMask = 1.0 - uScanlineStrength * (1.0 - scanWave);
    col *= scanMask * hum;

    float vig = smoothstep(0.16, 0.76, distSq * 2.2);
    col *= 1.0 - vig * uVignetteStrength;
  } else {
    float vig = smoothstep(0.24, 0.85, distSq * 2.0);
    col *= 1.0 - vig * (uVignetteStrength * 0.45);
  }

  // Crimson damage flash (arterial edge surge + light screen wash)
  if (uDamageFlash > 0.001) {
    float dmg = clamp(uDamageFlash, 0.0, 1.0);
    float edgeMask = smoothstep(0.08, 0.58, sqrt(distSq));
    float bloodOverlay = dmg * (0.14 + 0.52 * edgeMask);
    vec3 crimson = vec3(0.68, 0.04, 0.06);
    col = mix(col, crimson, clamp(bloodOverlay, 0.0, 0.78));
    col += vec3(0.32, 0.015, 0.02) * dmg * edgeMask;
  }

  // Cyan/white parry flash (luminous radial steel-cyan shockwave)
  if (uParryFlash > 0.001) {
    float parry = clamp(uParryFlash, 0.0, 1.0);
    float radial = 1.0 - smoothstep(0.0, 0.75, sqrt(distSq));
    vec3 parryTint = vec3(0.76, 0.96, 1.0);
    col = mix(col, parryTint, parry * (0.28 + 0.24 * radial));
    col += vec3(0.28, 0.42, 0.48) * parry * (0.5 + 0.5 * radial);
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

interface PostUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  tDiffuse: THREE.IUniform<THREE.Texture | null>;
  uResolution: THREE.IUniform<THREE.Vector2>;
  uTime: THREE.IUniform<number>;
  uColorLevels: THREE.IUniform<number>;
  uDitherEnabled: THREE.IUniform<number>;
  uDitherStrength: THREE.IUniform<number>;
  uScanlines: THREE.IUniform<number>;
  uScanlineStrength: THREE.IUniform<number>;
  uVignetteStrength: THREE.IUniform<number>;
  uDamageFlash: THREE.IUniform<number>;
  uParryFlash: THREE.IUniform<number>;
}

export class PS1Renderer {
  readonly renderer: THREE.WebGLRenderer;

  private readonly renderTarget: THREE.WebGLRenderTarget;
  private readonly postScene: THREE.Scene;
  private readonly postCamera: THREE.OrthographicCamera;
  private readonly postGeometry: THREE.PlaneGeometry;
  private readonly postMaterial: THREE.ShaderMaterial;
  private readonly postUniforms: PostUniforms;

  private settings: GameSettings;
  private displayWidth: number;
  private displayHeight: number;
  private lastTimeSec = 0;
  private hasRendered = false;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, settings: GameSettings) {
    this.settings = { ...settings };

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.displayWidth = Math.max(
      1,
      canvas.clientWidth || canvas.width || window.innerWidth || 1280,
    );
    this.displayHeight = Math.max(
      1,
      canvas.clientHeight || canvas.height || window.innerHeight || 720,
    );
    this.renderer.setSize(this.displayWidth, this.displayHeight);

    const preset = this.getPresetConfig(this.settings.graphicsPreset);
    const { width: rtWidth, height: rtHeight } = this.computeTargetSize(
      preset.targetHeight,
    );

    const supportsHalfFloat =
      this.renderer.extensions.has('EXT_color_buffer_half_float') ||
      this.renderer.extensions.has('EXT_color_buffer_float');

    this.renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      type: supportsHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
      generateMipmaps: false,
    });

    this.postUniforms = {
      tDiffuse: { value: this.renderTarget.texture },
      uResolution: { value: new THREE.Vector2(rtWidth, rtHeight) },
      uTime: { value: 0.0 },
      uColorLevels: { value: preset.colorLevels },
      uDitherEnabled: { value: this.settings.dithering ? 1.0 : 0.0 },
      uDitherStrength: { value: preset.ditherStrength },
      uScanlines: { value: this.settings.scanlines ? 1.0 : 0.0 },
      uScanlineStrength: { value: preset.scanlineStrength },
      uVignetteStrength: { value: preset.vignetteStrength },
      uDamageFlash: { value: 0.0 },
      uParryFlash: { value: 0.0 },
    };

    this.postMaterial = new THREE.ShaderMaterial({
      uniforms: this.postUniforms,
      vertexShader: POST_VERTEX_SHADER,
      fragmentShader: POST_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
      toneMapped: true,
    });

    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postScene = new THREE.Scene();
    this.postGeometry = new THREE.PlaneGeometry(2, 2);
    const quad = new THREE.Mesh(this.postGeometry, this.postMaterial);
    quad.frustumCulled = false;
    this.postScene.add(quad);

    this.applySettings(this.settings);
  }

  private getPresetConfig(preset: GraphicsPreset): PresetConfig {
    return PRESET_CONFIGS[preset] ?? PRESET_CONFIGS.ps2;
  }

  private computeTargetSize(targetHeight: number): { width: number; height: number } {
    const aspect =
      this.displayHeight > 0 ? this.displayWidth / this.displayHeight : 16 / 9;
    const height = Math.max(1, Math.round(targetHeight));
    const width = Math.max(1, Math.min(4096, Math.round(height * aspect)));
    return { width, height };
  }

  private updateRenderTargetSize(): void {
    const preset = this.getPresetConfig(this.settings.graphicsPreset);
    const { width, height } = this.computeTargetSize(preset.targetHeight);
    if (this.renderTarget.width !== width || this.renderTarget.height !== height) {
      this.renderTarget.setSize(width, height);
    }
    this.postUniforms.uResolution.value.set(width, height);
  }

  applySettings(settings: GameSettings): void {
    if (this.disposed) return;

    // Single locked signature PS1/PS2 dark-gothic visual style
    this.settings = {
      ...settings,
      graphicsPreset: 'ps2',
      vertexJitter: true,
      dithering: true,
      scanlines: true,
    };
    const preset = this.getPresetConfig('ps2');

    PS1_UNIFORMS.uJitter.value = preset.jitter;

    this.postUniforms.uColorLevels.value = preset.colorLevels;
    this.postUniforms.uDitherEnabled.value = 1.0;
    this.postUniforms.uDitherStrength.value = preset.ditherStrength;
    this.postUniforms.uScanlines.value = 1.0;
    this.postUniforms.uScanlineStrength.value = preset.scanlineStrength;
    this.postUniforms.uVignetteStrength.value = preset.vignetteStrength;

    this.updateRenderTargetSize();
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;

    const safeW = Math.max(1, Math.floor(width));
    const safeH = Math.max(1, Math.floor(height));
    this.displayWidth = safeW;
    this.displayHeight = safeH;

    this.renderer.setSize(safeW, safeH);
    this.updateRenderTargetSize();
  }

  render(scene: THREE.Scene, camera: THREE.Camera, timeSec: number): void {
    if (this.disposed) return;

    const safeTime = Number.isFinite(timeSec) ? timeSec : 0;
    const dt = this.hasRendered
      ? Math.min(Math.max(safeTime - this.lastTimeSec, 0), 0.1)
      : 0;
    this.lastTimeSec = safeTime;
    this.hasRendered = true;

    PS1_UNIFORMS.uTime.value = safeTime;
    this.postUniforms.uTime.value = safeTime;

    const prevAutoClear = this.renderer.autoClear;
    this.renderer.autoClear = true;

    // Pass 1: Render scene into low-resolution offscreen render target
    this.renderer.setRenderTarget(this.renderTarget);
    this.renderer.render(scene, camera);

    // Pass 2: Blit offscreen target to display with PS1/PS2 post-processing
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);

    this.renderer.autoClear = prevAutoClear;

    // Decay transient flashes after rendering so both per-frame updates and one-shot calls behave smoothly
    if (dt > 0) {
      if (this.postUniforms.uDamageFlash.value > 0) {
        this.postUniforms.uDamageFlash.value = Math.max(
          0,
          this.postUniforms.uDamageFlash.value - dt * 2.4,
        );
      }
      if (this.postUniforms.uParryFlash.value > 0) {
        this.postUniforms.uParryFlash.value = Math.max(
          0,
          this.postUniforms.uParryFlash.value - dt * 3.4,
        );
      }
    }
  }

  setDamageFlash(intensity: number): void {
    const clamped = Number.isFinite(intensity)
      ? Math.min(Math.max(intensity, 0), 1)
      : 0;
    this.postUniforms.uDamageFlash.value = clamped;
  }

  setParryFlash(intensity: number): void {
    const clamped = Number.isFinite(intensity)
      ? Math.min(Math.max(intensity, 0), 1)
      : 0;
    this.postUniforms.uParryFlash.value = clamped;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.renderTarget.dispose();
    this.postGeometry.dispose();
    this.postMaterial.dispose();
    this.renderer.dispose();
  }
}
