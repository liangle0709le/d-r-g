import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

document.documentElement.dataset.appStage = "module-loaded";

const canvas = document.querySelector("#scene-canvas");
const loadingScreen = document.querySelector("#loading-screen");
const loadProgress = document.querySelector("#load-progress");
const loadPercent = document.querySelector("#load-percent");
const errorBanner = document.querySelector("#error-banner");
const errorText = document.querySelector("#error-text");
const labelsRoot = document.querySelector("#labels");

const state = {
  hour: 11.2,
  film: 100,
  shade: 45,
  insect: 100,
  vent: 35,
  filmVisible: true,
  roofVisible: true,
  insectVisible: true,
  structureVisible: true,
  crop: "ginger",
  mode: "solid",
  labels: true,
  tour: true,
  cameraIndex: 0,
};

const cropMeta = {
  ginger: {
    label: "生姜",
    kicker: "PARAMETRIC AGRICULTURE / BAGGED GINGER",
    status: "生姜 · 3,392 袋",
    toggleLabel: "切西洋参",
    lod0Tris: 2372,
    lod1Tris: 156,
    lod2Tris: 38,
  },
  ginseng: {
    label: "西洋参",
    kicker: "PARAMETRIC AGRICULTURE / BAGGED AMERICAN GINSENG",
    status: "西洋参 · 3,392 袋",
    toggleLabel: "切生姜",
    lod0Tris: 730,
    lod1Tris: 110,
    lod2Tris: 30,
  },
};

const cameraViews = [
  { name: "整体全景", position: new THREE.Vector3(38, 17.5, 29), target: new THREE.Vector3(0, 2.2, 0) },
  { name: "正立面", position: new THREE.Vector3(33, 5.2, 11.5), target: new THREE.Vector3(0, 2.3, 0) },
  { name: "双脊通风", position: new THREE.Vector3(18.5, 9.6, 15.5), target: new THREE.Vector3(0, 4.1, -0.4) },
  { name: "中央走廊", position: new THREE.Vector3(-15.5, 1.95, 0), target: new THREE.Vector3(8.5, 1.35, 0) },
  { name: "作业巡检", position: new THREE.Vector3(-5.0, 1.50, 1.38), target: new THREE.Vector3(2.8, 0.56, 3.95) },
  { name: "单株特写", position: new THREE.Vector3(-1.85, 0.88, 0.30), target: new THREE.Vector3(-0.95, 0.44, 1.55) },
  { name: "内景纵览", position: new THREE.Vector3(-14.2, 2.75, -1.65), target: new THREE.Vector3(9.5, 0.95, 2.6) },
  { name: "侧廊细节", position: new THREE.Vector3(8.5, 1.45, -5.05), target: new THREE.Vector3(-4.0, 0.72, -5.05) },
  { name: "规划俯视", position: new THREE.Vector3(0.01, 45, 0.01), target: new THREE.Vector3(0, 0, 0) },
];

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc8dfec);
scene.fog = new THREE.FogExp2(0xd5e4e8, 0.0022);

// Build lightweight procedural daytime sky/ground IBL (PMREM) so galvanized steel,
// translucent film, black PE bags, and waxy ginger leaves reflect crisp daylight naturally!
function buildDaylightEnvironment() {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(
    new THREE.SphereGeometry(20, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 groundCol = vec3(0.30, 0.34, 0.28);
          vec3 horizonCol = vec3(0.84, 0.90, 0.92);
          vec3 zenithCol = vec3(0.42, 0.68, 0.92);
          vec3 col = mix(groundCol, horizonCol, smoothstep(0.32, 0.52, h));
          col = mix(col, zenithCol, smoothstep(0.50, 0.94, h));
          float sunDot = max(dot(normalize(vDir), normalize(vec3(0.45, 0.78, -0.35))), 0.0);
          col += vec3(1.0, 0.95, 0.84) * (pow(sunDot, 12.0) * 0.32 + pow(sunDot, 80.0) * 1.1);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  envScene.add(envSky);
  const envRT = pmrem.fromScene(envScene, 0.03);
  pmrem.dispose();
  envSky.geometry.dispose();
  envSky.material.dispose();
  return envRT.texture;
}
scene.environment = buildDaylightEnvironment();
scene.environmentIntensity = 0.52;

const skyUniforms = {
  uTopColor: { value: new THREE.Color(0x7faec8) },
  uHorizonColor: { value: new THREE.Color(0xc8d8d1) },
  uGroundColor: { value: new THREE.Color(0x596858) },
  uSunColor: { value: new THREE.Color(0xffe7bd) },
  uSunDirection: { value: new THREE.Vector3(0, 1, 0) },
  uDaylight: { value: 1 },
};

const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(180, 40, 24),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDirection;
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDirection;
      uniform float uDaylight;
      void main() {
        float h = clamp(vDirection.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 lower = mix(uGroundColor, uHorizonColor, smoothstep(0.18, 0.51, h));
        vec3 sky = mix(lower, uTopColor, smoothstep(0.46, 0.96, h));
        float sunAmount = max(dot(normalize(vDirection), normalize(uSunDirection)), 0.0);
        float halo = pow(sunAmount, 20.0) * 0.16 + pow(sunAmount, 220.0) * 0.8;
        sky += uSunColor * halo * mix(0.16, 1.0, uDaylight);
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  }),
);
skyDome.renderOrder = -1000;
skyDome.frustumCulled = false;
scene.add(skyDome);

const camera = new THREE.PerspectiveCamera(
  42,
  window.innerWidth / window.innerHeight,
  0.1,
  400,
);
camera.position.copy(cameraViews[0].position);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.target.copy(cameraViews[0].target);
controls.minDistance = 0.8;
controls.maxDistance = 105;
controls.minPolarAngle = 0.04;
controls.maxPolarAngle = Math.PI * 0.965;
controls.screenSpacePanning = true;
controls.zoomToCursor = true;
controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
controls.mouseButtons.MIDDLE = THREE.MOUSE.DOLLY;
controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
function syncCameraReadout() {
  canvas.dataset.cameraPosition = camera.position
    .toArray()
    .map((value) => value.toFixed(3))
    .join(",");
}
controls.addEventListener("change", syncCameraReadout);
window.__greenhouseDemo = {
  camera,
  controls,
  renderer,
  scene,
  state,
};
document.documentElement.dataset.appStage = "controls-ready";

const hemisphere = new THREE.HemisphereLight(0xd4ecfa, 0x5c6852, 0.95);
scene.add(hemisphere);

const sun = new THREE.DirectionalLight(0xfff4dc, 2.35);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -28;
sun.shadow.camera.right = 28;
sun.shadow.camera.top = 22;
sun.shadow.camera.bottom = -22;
sun.shadow.camera.near = 2;
sun.shadow.camera.far = 96;
sun.shadow.bias = -0.0004;
scene.add(sun);

const rim = new THREE.DirectionalLight(0xbbe0ef, 0.55);
rim.position.set(-28, 18, 26);
scene.add(rim);

const fillBounce = new THREE.DirectionalLight(0xffeed0, 0.28);
fillBounce.position.set(16, 10, 32);
scene.add(fillBounce);

const moon = new THREE.DirectionalLight(0x9bbbd1, 0.0);
moon.position.set(-24, 30, 18);
scene.add(moon);

const ground = new THREE.Mesh(
  new THREE.CircleGeometry(78, 72),
  new THREE.MeshStandardMaterial({
    color: 0x74816e,
    roughness: 0.95,
    metalness: 0.0,
  }),
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.055;
ground.receiveShadow = true;
scene.add(ground);

// Clean bright greenhouse interior weed-barrier ground mat & concrete central aisle
const interiorFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(39.6, 17.2),
  new THREE.MeshStandardMaterial({
    color: 0x626860,
    roughness: 0.94,
    metalness: 0.0,
  }),
);
interiorFloor.rotation.x = -Math.PI / 2;
interiorFloor.position.y = -0.004;
interiorFloor.receiveShadow = true;
scene.add(interiorFloor);

const mainAisle = new THREE.Mesh(
  new THREE.PlaneGeometry(39.6, 2.25),
  new THREE.MeshStandardMaterial({
    color: 0xadb4aa,
    roughness: 0.88,
    metalness: 0.02,
  }),
);
mainAisle.rotation.x = -Math.PI / 2;
mainAisle.position.y = 0.001;
mainAisle.receiveShadow = true;
scene.add(mainAisle);

const grid = new THREE.GridHelper(108, 54, 0x6f7f72, 0x8d9b8f);
grid.position.y = 0.005;
grid.material.transparent = true;
grid.material.opacity = 0.22;
scene.add(grid);

for (const radius of [24, 31.5, 40]) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(radius, radius + 0.035, 96),
    new THREE.MeshBasicMaterial({
      color: radius === 24 ? 0x8fa08e : 0xaab7aa,
      transparent: true,
      opacity: radius === 24 ? 0.38 : 0.22,
      side: THREE.DoubleSide,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.018;
  scene.add(ring);
}

const starPositions = [];
for (let i = 0; i < 520; i += 1) {
  const theta = Math.random() * Math.PI * 2;
  const radius = 85 + Math.random() * 120;
  const height = 15 + Math.random() * 90;
  starPositions.push(Math.cos(theta) * radius, height, Math.sin(theta) * radius);
}
const starGeometry = new THREE.BufferGeometry();
starGeometry.setAttribute("position", new THREE.Float32BufferAttribute(starPositions, 3));
const stars = new THREE.Points(
  starGeometry,
  new THREE.PointsMaterial({
    color: 0xdde7dc,
    size: 0.22,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  }),
);
scene.add(stars);

const modelRoot = new THREE.Group();
scene.add(modelRoot);

const roleGroups = {
  structure: [],
  foundation: [],
  "roof-film": [],
  "roof-net": [],
  "roof-net-fixed": [],
  "perimeter-film": [],
  "perimeter-net": [],
  "ginger-bags": [],
  "vent-cover": [],
  drainage: [],
  door: [],
  crop: [],
  "soil-bed": [],
  detail: [],
};

const netVertexShader = `
  varying vec3 vLocalPosition;
  varying vec3 vViewNormal;
  void main() {
    vLocalPosition = position;
    vViewNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const netFragmentShader = `
  varying vec3 vLocalPosition;
  varying vec3 vViewNormal;
  uniform vec3 uColor;
  uniform float uGridSize;
  uniform float uLineWidth;
  uniform float uOpacity;
  uniform float uHoleOpacity;
  uniform float uCoverage;
  uniform float uMinY;
  uniform float uMaxY;

  float gridAxis(float value, float width) {
    float q = value / uGridSize;
    float d = abs(fract(q + 0.5) - 0.5);
    float aa = max(fwidth(q) * 1.15, 0.005);
    return 1.0 - smoothstep(width, width + aa, d);
  }

  void main() {
    float deployedMinY = mix(uMaxY, uMinY, uCoverage);
    if (vLocalPosition.y < deployedMinY - 0.006) discard;

    vec3 n = abs(normalize(vViewNormal));
    float gx;
    float gy;
    if (n.y > n.x && n.y > n.z) {
      gx = gridAxis(vLocalPosition.x, uLineWidth);
      gy = gridAxis(vLocalPosition.z, uLineWidth);
    } else if (n.x > n.z) {
      gx = gridAxis(vLocalPosition.y, uLineWidth);
      gy = gridAxis(vLocalPosition.z, uLineWidth);
    } else {
      gx = gridAxis(vLocalPosition.x, uLineWidth);
      gy = gridAxis(vLocalPosition.y, uLineWidth);
    }
    float line = max(gx, gy);
    float alpha = mix(uHoleOpacity, uOpacity, line);
    vec3 color = mix(uColor * 0.72, uColor * 1.18, line);
    gl_FragColor = vec4(color, alpha);
  }
`;

const filmVertexShader = `
  varying vec3 vLocalPosition;
  varying vec3 vViewNormal;
  varying vec3 vViewPosition;
  void main() {
    vLocalPosition = position;
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vViewNormal = normalize(normalMatrix * normal);
    vViewPosition = -viewPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const filmFragmentShader = `
  varying vec3 vLocalPosition;
  varying vec3 vViewNormal;
  varying vec3 vViewPosition;
  uniform vec3 uColor;
  uniform float uCoverage;
  uniform float uMinY;
  uniform float uMaxY;
  uniform float uOpacity;
  uniform float uSheen;

  void main() {
    float deployedMinY = mix(uMaxY, uMinY, uCoverage);
    if (vLocalPosition.y < deployedMinY - 0.008) discard;

    vec3 normal = normalize(vViewNormal);
    vec3 viewDirection = normalize(vViewPosition);
    float facing = abs(dot(normal, viewDirection));
    float fresnel = pow(1.0 - facing, 2.1);
    float crease = 0.5 + 0.5 * sin(vLocalPosition.x * 3.7 + vLocalPosition.z * 2.1 + vLocalPosition.y * 4.3);
    float drift = 0.5 + 0.5 * sin(vLocalPosition.x * 1.25 - vLocalPosition.z * 4.8);
    float hem = 1.0 - smoothstep(0.0, 0.075, vLocalPosition.y - deployedMinY);

    vec3 shadowTint = uColor * 0.78;
    vec3 sheenTint = mix(vec3(0.91, 0.98, 0.97), uColor, 0.22);
    vec3 color = mix(shadowTint, sheenTint, clamp(fresnel * 0.72 + drift * 0.16 + hem * 0.2, 0.0, 1.0));
    float alpha = uOpacity + fresnel * uSheen + crease * 0.035 + hem * 0.24;
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.8));
  }
`;

function makeNetMaterial({ color, gridSize, lineWidth, lineOpacity, holeOpacity }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uGridSize: { value: gridSize },
      uLineWidth: { value: lineWidth },
      uOpacity: { value: lineOpacity },
      uHoleOpacity: { value: holeOpacity },
      uCoverage: { value: 1 },
      uMinY: { value: 0 },
      uMaxY: { value: 6 },
    },
    vertexShader: netVertexShader,
    fragmentShader: netFragmentShader,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

const shadeMaterial = makeNetMaterial({
  color: 0x262d2b,
  gridSize: 0.095,
  lineWidth: 0.017,
  lineOpacity: 0.66,
  holeOpacity: 0.025,
});

const insectMaterial = makeNetMaterial({
  color: 0xdbe3e1,
  gridSize: 0.18,
  lineWidth: 0.022,
  lineOpacity: 0.56,
  holeOpacity: 0.02,
});

function makeFilmMaterial({ color, opacity, sheen }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uCoverage: { value: 1 },
      uMinY: { value: 0 },
      uMaxY: { value: 6 },
      uOpacity: { value: opacity },
      uSheen: { value: sheen },
    },
    vertexShader: filmVertexShader,
    fragmentShader: filmFragmentShader,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

const filmMaterial = makeFilmMaterial({
  color: 0xd8eeeb,
  opacity: 0.085,
  sheen: 0.22,
});

const roleMaterials = {
  structure: new THREE.MeshStandardMaterial({
    color: 0x9faeb2,
    metalness: 0.72,
    roughness: 0.28,
  }),
  foundation: new THREE.MeshStandardMaterial({
    color: 0xaab0a8,
    metalness: 0.04,
    roughness: 0.86,
  }),
  drainage: new THREE.MeshStandardMaterial({
    color: 0xc2cdd0,
    metalness: 0.72,
    roughness: 0.24,
  }),
  door: new THREE.MeshStandardMaterial({
    color: 0x586d75,
    metalness: 0.48,
    roughness: 0.34,
  }),
  crop: new THREE.MeshStandardMaterial({
    color: 0x457d3b,
    roughness: 0.82,
  }),
  "soil-bed": new THREE.MeshStandardMaterial({
    color: 0x523927,
    roughness: 0.94,
  }),
  detail: new THREE.MeshStandardMaterial({
    color: 0x889390,
    metalness: 0.32,
    roughness: 0.46,
  }),
};

function prepareVentCover(mesh) {
  mesh.geometry.computeBoundingBox();
  const top = mesh.geometry.boundingBox.max.y;
  mesh.geometry.translate(0, -top, 0);
  mesh.position.y += top;
  mesh.userData.ventTop = top;
}

const allAnimatedMeshes = [];
const roofMaterialInstances = [];
const roofCenterMaterialInstances = [];
const filmMaterialInstances = [];
const insectMaterialInstances = [];
let rollerSet = null;

function cloneNetMaterial(template, mesh, coverage = 1) {
  const mat = template.clone();
  mat.uniforms = THREE.UniformsUtils.clone(template.uniforms);
  mesh.geometry.computeBoundingBox();
  mat.uniforms.uMinY.value = mesh.geometry.boundingBox.min.y;
  mat.uniforms.uMaxY.value = mesh.geometry.boundingBox.max.y;
  mat.uniforms.uCoverage.value = coverage;
  return mat;
}

function cloneFilmMaterial(template, mesh, coverage = 1) {
  const mat = template.clone();
  mat.uniforms = THREE.UniformsUtils.clone(template.uniforms);
  mesh.geometry.computeBoundingBox();
  mat.uniforms.uMinY.value = mesh.geometry.boundingBox.min.y;
  mat.uniforms.uMaxY.value = mesh.geometry.boundingBox.max.y;
  mat.uniforms.uCoverage.value = coverage;
  return mat;
}

function applyImportedMaterial(mesh) {
  const role = mesh.userData.viewer_role || "detail";
  if (role === "roof-net") {
    const mat = cloneNetMaterial(shadeMaterial, mesh, state.shade / 100);
    mesh.material = mat;
    roofMaterialInstances.push(mat);
  } else if (role === "roof-net-fixed") {
    const mat = cloneNetMaterial(shadeMaterial, mesh, 1);
    mesh.material = mat;
    roofCenterMaterialInstances.push(mat);
  } else if (role === "perimeter-net") {
    const mat = cloneNetMaterial(insectMaterial, mesh, state.insect / 100);
    mesh.material = mat;
    insectMaterialInstances.push(mat);
  } else if (role === "roof-film") {
    const mat = cloneFilmMaterial(filmMaterial, mesh, state.filmVisible ? state.film / 100 : 0);
    mesh.material = mat;
    mesh.renderOrder = 2;
    filmMaterialInstances.push(mat);
  } else if (role === "perimeter-film") {
    mesh.material = cloneFilmMaterial(filmMaterial, mesh, 1);
    mesh.renderOrder = 2;
  } else if (role === "vent-cover") {
    prepareVentCover(mesh);
    mesh.material = cloneFilmMaterial(filmMaterial, mesh, 1);
    mesh.renderOrder = 3;
  } else {
    mesh.material = roleMaterials[role] || roleMaterials.detail;
  }
  const isFilm = role === "roof-film" || role === "perimeter-film" || role === "vent-cover";
  const isNet = role === "roof-net" || role === "roof-net-fixed" || role === "perimeter-net";
  mesh.castShadow = !isFilm && !isNet;
  mesh.receiveShadow = true;
  mesh.userData.basePosition = mesh.position.clone();
  if (roleGroups[role]) {
    roleGroups[role].push(mesh);
  }
  allAnimatedMeshes.push(mesh);
}

const loader = new GLTFLoader();
function loadGLTF(url, onProgress) {
  return new Promise((resolve, reject) => {
    loader.load(url, resolve, onProgress, reject);
  });
}

/**
 * Multi-Crop Pooled 3-Tier Spatial-Chunked LOD Instanced Planting Engine.
 * Supports instant zero-lag switching between Ginger (生姜) and American Ginseng (西洋参),
 * rendering all 3,392 grow bags in <= 12 instanced draw calls at silky smooth frame rates.
 */
const cropSystems = {};
let activeCropKey = "ginger";
let sharedCropChunks = [];
const _lodCamPos = new THREE.Vector3();
const _lodCamDir = new THREE.Vector3();
const _lodToChunk = new THREE.Vector3();
const _lodLastCamPos = new THREE.Vector3(1e9, 1e9, 1e9);
const _lodLastCamDir = new THREE.Vector3(0, 0, 0);

function configureCropMaterial(material, tier = 0, cropKey = "ginger") {
  const isFoliage = material.name.includes("foliage");
  const isGinseng = cropKey === "ginseng";
  if (isFoliage) {
    if (tier >= 1) {
      const lambert = new THREE.MeshLambertMaterial({
        name: `${cropKey}_${material.name}_fast`,
        map: material.map,
        color: new THREE.Color(isGinseng ? 0xeef8d8 : 0xe0f2cc),
        emissive: new THREE.Color(isGinseng ? 0x264414 : 0x1b330c),
        emissiveIntensity: isGinseng ? 0.36 : 0.24,
        alphaTest: 0.45,
        transparent: false,
        depthWrite: true,
        side: THREE.DoubleSide,
      });
      if (lambert.map) lambert.map.anisotropy = 4;
      return lambert;
    }
    material.alphaTest = 0.44;
    material.transparent = false;
    material.depthWrite = true;
    material.side = THREE.DoubleSide;
    material.color.setRGB(isGinseng ? 0.64 : 0.74, isGinseng ? 0.78 : 0.87, isGinseng ? 0.54 : 0.66);
    material.roughness = isGinseng ? 0.56 : 0.48;
    material.metalness = 0.0;
    material.envMapIntensity = isGinseng ? 0.22 : 0.34;
    if (material.map) {
      material.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    }
    material.emissive = new THREE.Color(0x0a1804);
    material.emissiveIntensity = 0.12;
  } else {
    if (tier >= 1) {
      const lambert = new THREE.MeshLambertMaterial({
        name: `${cropKey}_${material.name}_fast`,
        map: material.map,
        color: new THREE.Color(0xdad6ce),
        transparent: false,
        depthWrite: true,
        side: THREE.FrontSide,
      });
      if (lambert.map) lambert.map.anisotropy = 4;
      return lambert;
    }
    material.transparent = false;
    material.depthWrite = true;
    material.side = THREE.FrontSide;
    material.color.setRGB(0.84, 0.82, 0.78);
    material.roughness = isGinseng ? 0.78 : 0.86;
    material.metalness = 0.0;
    material.envMapIntensity = 0.36;
    if (material.map) {
      material.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    }
  }
  material.needsUpdate = true;
  return material;
}

function buildSharedCropChunks(layout) {
  const NX = 16;
  const NZ = 6;
  const minX = -18.2;
  const maxX = 18.2;
  const minZ = -7.6;
  const maxZ = 7.6;
  const chunkBuckets = Array.from({ length: NX * NZ }, () => []);

  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const scl = new THREE.Vector3();
  const mat4 = new THREE.Matrix4();

  function hash01(seed) {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  const precomputed = layout.instances.map((placement) => {
    const [origV, bx, by, yaw] = placement;
    const tx = bx;
    const tz = -by;
    const seed = bx * 19.3 + by * 37.7 + origV * 7.1;
    const hScale = 0.88 + hash01(seed) * 0.24;
    const wScale = 0.90 + hash01(seed + 13.4) * 0.20;
    pos.set(tx, 0, tz);
    quat.setFromAxisAngle(yAxis, yaw);
    scl.set(wScale, hScale, wScale);
    mat4.compose(pos, quat, scl);
    const tint = hash01(seed + 41.2);
    const luma = 0.85 + hash01(seed + 79.5) * 0.25;
    const fCol = new THREE.Color(
      luma * (0.91 + tint * 0.15),
      luma * (0.96 + (1 - tint) * 0.09),
      luma * (0.86 + tint * 0.14),
    );
    const bLuma = 0.92 + hash01(seed + 53.1) * 0.14;
    const bCol = new THREE.Color(bLuma, bLuma, bLuma);
    return { origV, tx, tz, matrix: mat4.clone(), fCol, bCol };
  });

  precomputed.forEach((item) => {
    const ix = Math.min(NX - 1, Math.max(0, Math.floor(((item.tx - minX) / (maxX - minX)) * NX)));
    const iz = Math.min(NZ - 1, Math.max(0, Math.floor(((item.tz - minZ) / (maxZ - minZ)) * NZ)));
    chunkBuckets[iz * NX + ix].push(item);
  });

  const chunks = [];
  chunkBuckets.forEach((items, idx) => {
    if (!items.length) return;
    let cx = 0;
    let cz = 0;
    for (const it of items) {
      cx += it.tx;
      cz += it.tz;
    }
    cx /= items.length;
    cz /= items.length;
    chunks.push({
      id: idx,
      centerLocal: new THREE.Vector3(cx, 0.50, cz),
      centerWorld: new THREE.Vector3(),
      items,
    });
  });
  return chunks;
}

function registerCropSystem(model, cropKey, templateGltf, totalBags) {
  const templates = [
    Array.from({ length: 5 }, () => []),
    Array.from({ length: 3 }, () => []),
    Array.from({ length: 2 }, () => []),
  ];
  const configuredMaterials = new Map();

  templateGltf.scene.updateMatrixWorld(true);
  templateGltf.scene.traverse((child) => {
    if (!child.isMesh) return;
    const lod = Number(child.userData.lod ?? child.parent?.userData.lod ?? 0);
    const variant = Number(child.userData.variant ?? child.parent?.userData.variant ?? -1);
    if (lod < 0 || lod > 2 || variant < 0 || variant >= templates[lod].length) return;
    const matKey = `${cropKey}_${child.material.name}_t${lod >= 1 ? 1 : 0}`;
    let mat = configuredMaterials.get(matKey);
    if (!mat) {
      mat = configureCropMaterial(child.material, lod >= 1 ? 1 : 0, cropKey);
      configuredMaterials.set(matKey, mat);
    }
    templates[lod][variant].push({ geometry: child.geometry, material: mat, name: child.name });
  });

  const root = new THREE.Group();
  root.name = `袋式种植区_${cropKey}`;
  root.visible = cropKey === activeCropKey;

  function makePooledLod(lod, variantCount, capacity) {
    const variants = [];
    for (let v = 0; v < variantCount; v += 1) {
      const parts = templates[lod][v];
      const meshes = parts.map((part) => {
        const isFoliage = part.material.name.includes("foliage");
        const im = new THREE.InstancedMesh(part.geometry, part.material, capacity);
        im.name = `${cropKey}_pool_l${lod}_v${v}_${part.name}`;
        im.userData.viewer_role = "ginger-bags";
        im.userData.isFoliage = isFoliage;
        im.castShadow = false;
        im.receiveShadow = lod === 0;
        im.frustumCulled = false;
        im.count = 0;
        root.add(im);
        return im;
      });
      variants.push(meshes);
    }
    return variants;
  }

  // Up to 2 variants per LOD -> <= 12 instanced draw calls per crop!
  const pools = [
    makePooledLod(0, 2, 160),
    makePooledLod(1, 2, 460),
    makePooledLod(2, 2, totalBags),
  ];

  model.add(root);
  roleGroups["ginger-bags"].push(root);
  cropSystems[cropKey] = {
    key: cropKey,
    root,
    pools,
    chunkStates: new Int8Array(sharedCropChunks.length).fill(-1),
  };
}

function addInstancedCropPlantings(model, gingerGltf, layout) {
  sharedCropChunks = buildSharedCropChunks(layout);
  registerCropSystem(model, "ginger", gingerGltf, layout.instances.length);

  window.__gingerPlantingStats = {
    crop: activeCropKey,
    bags: layout.instances.length,
    chunks: sharedCropChunks.length,
    lods: 3,
    availableCrops: ["ginger"],
  };
  document.documentElement.dataset.gingerBags = String(layout.instances.length);
  document.documentElement.dataset.gingerChunks = String(sharedCropChunks.length);
  document.documentElement.dataset.activeCrop = activeCropKey;
}

let loadedModelRef = null;
let loadedTotalBags = 0;
let ginsengLoadPromise = null;
let pendingCropSwitch = null;

function ensureGinsengLoaded() {
  if (cropSystems.ginseng) return Promise.resolve(cropSystems.ginseng);
  if (!ginsengLoadPromise) {
    ginsengLoadPromise = loadGLTF("./assets/ginseng_bag_templates.glb?v=arch-5")
      .then((ginsengGltf) => {
        if (loadedModelRef && !cropSystems.ginseng) {
          registerCropSystem(loadedModelRef, "ginseng", ginsengGltf, loadedTotalBags);
          if (window.__gingerPlantingStats) {
            window.__gingerPlantingStats.availableCrops = Object.keys(cropSystems);
          }
          if (pendingCropSwitch === "ginseng") {
            pendingCropSwitch = null;
            setActiveCrop("ginseng");
          }
        }
        return cropSystems.ginseng;
      })
      .catch((err) => {
        console.error("Failed to load ginseng templates:", err);
        ginsengLoadPromise = null;
      });
  }
  return ginsengLoadPromise;
}

function setActiveCrop(cropKey) {
  if (cropKey === "ginseng" && !cropSystems.ginseng) {
    pendingCropSwitch = "ginseng";
    const quickBtn = document.querySelector("#btn-quick-crop");
    if (quickBtn) quickBtn.textContent = "加载西洋参…";
    ensureGinsengLoaded();
    return;
  }
  if (!cropSystems[cropKey]) return;
  pendingCropSwitch = null;
  activeCropKey = cropKey;
  state.crop = cropKey;
  for (const [key, sys] of Object.entries(cropSystems)) {
    sys.root.visible = key === cropKey;
  }
  const meta = cropMeta[cropKey] || cropMeta.ginger;
  const kicker = document.querySelector("#brand-kicker");
  if (kicker) kicker.textContent = meta.kicker;
  const cropStatus = document.querySelector("#crop-status");
  if (cropStatus) cropStatus.textContent = meta.status;
  const quickBtn = document.querySelector("#btn-quick-crop");
  if (quickBtn) quickBtn.textContent = meta.toggleLabel;
  document.querySelectorAll(".crop-pill").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.crop === cropKey);
  });
  document.documentElement.dataset.activeCrop = cropKey;
  updateGingerLOD(true);
}

function updateGingerLOD(force = false) {
  const sys = cropSystems[activeCropKey];
  if (!sys || !sharedCropChunks.length) return;
  _lodCamPos.copy(camera.position);
  camera.getWorldDirection(_lodCamDir);
  if (
    !force &&
    _lodCamPos.distanceToSquared(_lodLastCamPos) < 0.20 &&
    _lodCamDir.dot(_lodLastCamDir) > 0.992
  ) {
    return;
  }
  _lodLastCamPos.copy(_lodCamPos);
  _lodLastCamDir.copy(_lodCamDir);

  const pools = sys.pools;
  const states = sys.chunkStates;
  const modelPos = modelRoot.children[0]?.position;
  const distToGreenhouseBox = Math.max(
    0,
    Math.abs(_lodCamPos.x) - 20.5,
    Math.abs(_lodCamPos.z) - 9.0,
    _lodCamPos.y - 6.0,
  );
  const farOnly = distToGreenhouseBox > 8.0;

  let changed = force;
  let lod0Bags = 0;
  let lod1Bags = 0;
  let lod2Bags = 0;

  if (farOnly) {
    for (let i = 0; i < sharedCropChunks.length; i += 1) {
      if (states[i] !== 2) {
        states[i] = 2;
        changed = true;
      }
      lod2Bags += sharedCropChunks[i].items.length;
    }
  } else {
    const candidates = [];
    for (let i = 0; i < sharedCropChunks.length; i += 1) {
      const chunk = sharedCropChunks[i];
      chunk.centerWorld.copy(chunk.centerLocal);
      if (modelPos) chunk.centerWorld.add(modelPos);
      _lodToChunk.subVectors(chunk.centerWorld, _lodCamPos);
      const dist = _lodToChunk.length();
      const dot = dist > 0.01 ? _lodToChunk.dot(_lodCamDir) / dist : 1.0;
      const inFront = dot > 0.25 || dist < 3.2;
      candidates.push({ index: i, chunk, dist, inFront });
    }
    candidates.sort((a, b) => a.dist - b.dist);

    // American ginseng is ~3x lighter per plant (730 tris vs 2,372 tris), so allow slightly wider LOD0 radius for ginseng!
    const isGinseng = activeCropKey === "ginseng";
    const MAX_LOD0_BAGS = isGinseng ? 128 : 54;
    const MAX_LOD1_BAGS = 340;
    const LOD0_DIST = isGinseng ? 5.2 : 3.7;

    for (const { index, chunk, dist, inFront } of candidates) {
      let targetLod = 2;
      if (inFront && dist < LOD0_DIST && lod0Bags + chunk.items.length <= MAX_LOD0_BAGS) {
        targetLod = 0;
      } else if (inFront && dist < 10.8 && lod1Bags + chunk.items.length <= MAX_LOD1_BAGS) {
        targetLod = 1;
      }
      if (states[index] !== targetLod) {
        states[index] = targetLod;
        changed = true;
      }
      if (targetLod === 0) lod0Bags += chunk.items.length;
      else if (targetLod === 1) lod1Bags += chunk.items.length;
      else lod2Bags += chunk.items.length;
    }
  }

  if (changed) {
    const cursors = [
      [0, 0],
      [0, 0],
      [0, 0],
    ];
    for (let i = 0; i < sharedCropChunks.length; i += 1) {
      const lod = states[i];
      const lodPools = pools[lod];
      const vCount = lodPools.length;
      for (const item of sharedCropChunks[i].items) {
        const v = item.origV % vCount;
        const idx = cursors[lod][v];
        const meshes = lodPools[v];
        if (idx >= meshes[0].instanceMatrix.count) continue;
        cursors[lod][v] = idx + 1;
        for (const im of meshes) {
          im.setMatrixAt(idx, item.matrix);
          im.setColorAt(idx, im.userData.isFoliage ? item.fCol : item.bCol);
        }
      }
    }
    for (let lod = 0; lod < 3; lod += 1) {
      for (let v = 0; v < pools[lod].length; v += 1) {
        const cnt = cursors[lod][v];
        for (const im of pools[lod][v]) {
          im.count = cnt;
          im.visible = cnt > 0;
          im.instanceMatrix.needsUpdate = true;
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
        }
      }
    }
  }

  const meta = cropMeta[activeCropKey] || cropMeta.ginger;
  if (window.__gingerPlantingStats) {
    window.__gingerPlantingStats.crop = activeCropKey;
    window.__gingerPlantingStats.mode = farOnly ? "global-far" : "pooled-lod";
    window.__gingerPlantingStats.activeLod0Bags = lod0Bags;
    window.__gingerPlantingStats.activeLod1Bags = lod1Bags;
    window.__gingerPlantingStats.activeLod2Bags = lod2Bags;
    window.__gingerPlantingStats.estimatedRenderedTris =
      lod0Bags * meta.lod0Tris + lod1Bags * meta.lod1Tris + lod2Bags * meta.lod2Tris;
  }
}

// Track real combined progress across all 3 initial downloads (greenhouse + ginger + layout)
const dlProgress = { gh: 0, ginger: 0, layout: 0 };
function syncLoadProgress() {
  const pct = Math.min(99, Math.round(dlProgress.gh * 52 + dlProgress.ginger * 38 + dlProgress.layout * 10));
  loadProgress.style.width = `${pct}%`;
  loadPercent.textContent = `${pct}%`;
}

const greenhousePromise = loadGLTF(
  "./assets/double_ridge_greenhouse.glb?v=arch-5",
  (event) => {
    if (!event.total) return;
    dlProgress.gh = Math.min(1, event.loaded / event.total);
    syncLoadProgress();
  },
);
const gingerTemplatesPromise = loadGLTF(
  "./assets/ginger_bag_templates.glb?v=arch-5",
  (event) => {
    if (!event.total) return;
    dlProgress.ginger = Math.min(1, event.loaded / event.total);
    syncLoadProgress();
  },
);
const gingerLayoutPromise = fetch("./assets/ginger_bag_layout.json?v=arch-5").then((response) => {
  if (!response.ok) throw new Error(`Crop layout request failed: ${response.status}`);
  dlProgress.layout = 1;
  syncLoadProgress();
  return response.json();
});

Promise.all([greenhousePromise, gingerTemplatesPromise, gingerLayoutPromise])
  .then(([gltf, gingerGltf, layout]) => {
    const model = gltf.scene;
    model.updateMatrixWorld(true);
    const shadeNetSources = [];
    const shadeCenterSources = [];

    model.traverse((child) => {
      if (!child.isMesh) return;
      const role =
        child.userData.viewer_role ||
        child.parent?.userData.viewer_role ||
        "detail";
      child.userData.viewer_role = role;
      applyImportedMaterial(child);
      const sourceName = child.name || child.parent?.name || "";
      if (role === "roof-film" && sourceName.includes("屋面完整覆膜")) {
        shadeNetSources.push(child);
      } else if (role === "roof-film" && sourceName.includes("屋脊间倾斜连接面")) {
        shadeCenterSources.push(child);
      }
    });

    const shadeClones = [
      ...shadeNetSources.map((source) => ({ source, role: "roof-net" })),
      ...shadeCenterSources.map((source) => ({ source, role: "roof-net-fixed" })),
    ];
    for (const { source, role } of shadeClones) {
      const netClone = new THREE.Mesh(source.geometry);
      netClone.name = `${source.name}_遮阳网`;
      netClone.position.copy(source.position);
      netClone.position.y -= 0.07;
      netClone.quaternion.copy(source.quaternion);
      netClone.scale.copy(source.scale);
      netClone.userData.viewer_role = role;
      netClone.renderOrder = 0;
      model.add(netClone);
      applyImportedMaterial(netClone);
    }

    // Merge static role meshes (structure: 105 meshes -> 1, foundation: 52 -> 1, drainage: 9 -> 1, door: 6 -> 1)
    // to slash scene draw calls by ~170 per frame AND cut shadow-pass cost dramatically!
    const mergeRoles = ["structure", "foundation", "drainage", "door"];
    for (const role of mergeRoles) {
      const list = roleGroups[role];
      if (!list || list.length <= 1) continue;
      const geoms = [];
      const mat = list[0].material;
      for (const m of list) {
        m.updateWorldMatrix(true, false);
        const cloned = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        cloned.applyMatrix4(m.matrixWorld);
        // Keep only position + normal so mergeGeometries never rejects attribute mismatches
        for (const attr of Object.keys(cloned.attributes)) {
          if (attr !== "position" && attr !== "normal") cloned.deleteAttribute(attr);
        }
        geoms.push(cloned);
      }
      const mergedGeo = mergeGeometries(geoms, false);
      geoms.forEach((g) => g.dispose());
      if (!mergedGeo) continue;

      for (const m of list) {
        m.parent?.remove(m);
        const idx = allAnimatedMeshes.indexOf(m);
        if (idx !== -1) allAnimatedMeshes.splice(idx, 1);
      }

      const mergedMesh = new THREE.Mesh(mergedGeo, mat);
      mergedMesh.name = `merged_${role}`;
      mergedMesh.userData.viewer_role = role;
      mergedMesh.userData.basePosition = new THREE.Vector3(0, 0, 0);
      mergedMesh.castShadow = true;
      mergedMesh.receiveShadow = true;
      model.add(mergedMesh);
      roleGroups[role] = [mergedMesh];
      allAnimatedMeshes.push(mergedMesh);
    }

    const initialBox = new THREE.Box3().setFromObject(model);
    const center = initialBox.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= initialBox.min.y;
    loadedModelRef = model;
    loadedTotalBags = layout.instances.length;
    addInstancedCropPlantings(model, gingerGltf, layout);
    modelRoot.add(model);

    buildAirflow();
    buildRollers();
    updateNetVisuals();
    updateVentVisuals();
    buildLabels();
    updateNetVisuals();
    setCameraView(0, true);
    setActiveCrop(state.crop);
    updateSunVisual();
    updateChart();
    loadProgress.style.width = "100%";
    loadPercent.textContent = "100%";
    loadingScreen.classList.add("hidden");
    window.setTimeout(() => loadingScreen.remove(), 450);

    // Preload lightweight American ginseng GLB (266 KB) silently in the background right after first paint!
    window.setTimeout(() => ensureGinsengLoaded(), 180);
  })
  .catch((error) => {
    console.error(error);
    loadingScreen.classList.add("hidden");
    errorBanner.hidden = false;
    errorText.textContent =
      "请确认 assets 中的温室、生姜模板与种植布局文件存在，并通过本地服务器打开页面。";
  });

let airflow;
const airflowPaths = [];
const airflowPoints = [];

function buildAirflow() {
  const positions = [];
  const pathXs = [-12, -4, 4, 12];
  for (const [rowIndex, zSign] of [-1, 1].entries()) {
    pathXs.forEach((x, index) => {
      const path = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x, 0.8, zSign * 8.1),
        new THREE.Vector3(x, 2.0, zSign * 5.2),
        new THREE.Vector3(x, 3.0, zSign * 2.1),
        new THREE.Vector3(x, 4.25, zSign * 0.78),
        new THREE.Vector3(x, 4.95, zSign * 0.72),
      ]);
      path.userData = { phase: (rowIndex * 4 + index) * 0.08 };
      airflowPaths.push(path);
      for (let p = 0; p < 8; p += 1) {
        const point = path.getPoint(0);
        positions.push(point.x, point.y, point.z);
        airflowPoints.push({ path, offset: p / 8 });
      }
    });
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  airflow = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      color: 0x8ad6c1,
      size: 0.2,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  scene.add(airflow);
}

function updateAirflow(elapsed) {
  if (!airflow) return;
  airflow.visible = state.vent > 3;
  airflow.material.opacity = 0.06 + state.vent * 0.007;
  const attribute = airflow.geometry.attributes.position;
  airflowPoints.forEach((item, index) => {
    const t = (elapsed * 0.11 + item.offset + item.path.userData.phase) % 1;
    const point = item.path.getPoint(t);
    attribute.setXYZ(index, point.x, point.y, point.z);
  });
  attribute.needsUpdate = true;
}

const labelData = [
  { text: "圆弧拱顶 · 矢高 500 mm", className: "", position: new THREE.Vector3(0, 5.68, 0.18) },
  { text: "通长顶部通风", className: "", position: new THREE.Vector3(4.5, 4.45, -0.82) },
  { text: "两列 × 13 根中柱", className: "", position: new THREE.Vector3(-3.5, 2.9, -0.9) },
  { text: "四周大孔防虫网", className: "mint", position: new THREE.Vector3(8.5, 1.3, -8.4) },
  { text: "可收放圆弧透明外膜", className: "film", position: new THREE.Vector3(-10, 3.95, 4.5) },
  { text: "圆弧屋面细密遮阳网", className: "", position: new THREE.Vector3(9.5, 3.78, -4.6) },
];
const labels = [];

function buildLabels() {
  for (const item of labelData) {
    const element = document.createElement("div");
    element.className = `scene-label ${item.className}`.trim();
    element.textContent = item.text;
    labelsRoot.append(element);
    labels.push({ element, position: item.position });
  }
}

function updateLabels() {
  if (!labels.length) return;
  const width = window.innerWidth;
  const height = window.innerHeight;
  for (const label of labels) {
    const projected = label.position.clone().project(camera);
    const visible =
      state.labels && projected.z > -1 && projected.z < 1 && label.element.dataset.roleVisible !== "0";
    if (!visible) {
      label.element.style.opacity = "0";
      continue;
    }
    const x = (projected.x * 0.5 + 0.5) * width;
    const y = (-projected.y * 0.5 + 0.5) * height;
    label.element.style.opacity = "1";
    label.element.style.transform = `translate3d(${x + 18}px, ${y - 8}px, 0)`;
  }
}

function updateNetVisuals() {
  renderer.shadowMap.needsUpdate = true;
  const filmLevel = state.filmVisible ? state.film / 100 : 0;
  const roofLevel = state.roofVisible ? state.shade / 100 : 0;
  const roofCenterLevel = THREE.MathUtils.clamp(roofLevel / 0.12, 0, 1);
  const insectLevel = state.insectVisible ? state.insect / 100 : 0;
  for (const material of filmMaterialInstances) {
    material.uniforms.uCoverage.value = filmLevel;
  }
  for (const material of roofMaterialInstances) {
    material.uniforms.uOpacity.value = 0.66;
    material.uniforms.uHoleOpacity.value = 0.025;
    material.uniforms.uCoverage.value = roofLevel;
  }
  for (const material of roofCenterMaterialInstances) {
    material.uniforms.uOpacity.value = 0.66;
    material.uniforms.uHoleOpacity.value = 0.025;
    material.uniforms.uCoverage.value = roofCenterLevel;
  }
  for (const material of insectMaterialInstances) {
    material.uniforms.uOpacity.value = 0.56;
    material.uniforms.uHoleOpacity.value = 0.02;
    material.uniforms.uCoverage.value = insectLevel;
  }

  for (const mesh of roleGroups["roof-film"]) {
    mesh.visible = filmLevel > 0.01 && state.mode !== "cutaway";
  }
  for (const mesh of roleGroups["roof-net"]) {
    mesh.visible = roofLevel > 0.01 && state.mode !== "cutaway";
  }
  for (const mesh of roleGroups["roof-net-fixed"]) {
    mesh.visible = roofLevel > 0.01 && state.mode !== "cutaway";
  }
  for (const mesh of roleGroups["vent-cover"]) {
    mesh.visible = state.filmVisible && state.mode !== "cutaway";
  }
  for (const mesh of roleGroups["perimeter-film"]) {
    mesh.visible = state.filmVisible;
  }
  for (const mesh of roleGroups["perimeter-net"]) {
    mesh.visible = insectLevel > 0.01;
  }
  for (const mesh of roleGroups.structure) {
    mesh.visible = state.structureVisible;
  }

  const insectLabel = labels.find((label) => label.element.textContent.includes("防虫网"));
  if (insectLabel) insectLabel.element.dataset.roleVisible = state.insectVisible ? "1" : "0";
  const roofLabel = labels.find((label) => label.element.textContent.includes("遮阳网"));
  if (roofLabel) roofLabel.element.dataset.roleVisible = state.roofVisible ? "1" : "0";
  const filmLabel = labels.find((label) => label.element.textContent.includes("外膜"));
  if (filmLabel) filmLabel.element.dataset.roleVisible = state.filmVisible && state.film > 1 ? "1" : "0";

  const filmStatus = document.querySelector("#film-status");
  const roofStatus = document.querySelector("#roof-status");
  const insectStatus = document.querySelector("#insect-status");
  if (filmStatus) filmStatus.textContent = `透明膜 · ${state.film}%`;
  if (roofStatus) roofStatus.textContent = `细密网 · ${state.shade}%`;
  if (insectStatus) insectStatus.textContent = `防虫网 · ${state.insect}%`;
  updateRollerPositions();
}

function updateVentVisuals() {
  const opening = THREE.MathUtils.clamp(state.vent / 100, 0, 1);
  for (const mesh of roleGroups["vent-cover"]) {
    mesh.scale.y = 1 - opening * 0.92;
  }
}

// Exact circular arch geometry matching Blender side_arch_z (f = 500 mm, R = 17.5725 m)
const ARCH_R = 17.572512;
const ARCH_ZC = 0.032746;
const ARCH_YC = -13.557867;
const ARCH_Y_MIN = 1.70;
const ARCH_Y_MAX = 4.00;

function roofSurfaceY(z) {
  const az = THREE.MathUtils.clamp(Math.abs(z), 0.75, 8.75);
  const dz = az - ARCH_ZC;
  return ARCH_YC + Math.sqrt(Math.max(1e-6, ARCH_R * ARCH_R - dz * dz));
}

function roofArchZFromY(y) {
  const cy = THREE.MathUtils.clamp(y, ARCH_Y_MIN, ARCH_Y_MAX);
  const dy = cy - ARCH_YC;
  return THREE.MathUtils.clamp(ARCH_ZC + Math.sqrt(Math.max(1e-6, ARCH_R * ARCH_R - dy * dy)), 0.76, 8.72);
}

function makeRoller(length, radius, color, axis, { metalness = 0.68, roughness = 0.34 } = {}) {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, length, 18),
    new THREE.MeshStandardMaterial({
      color,
      metalness,
      roughness,
    }),
  );
  if (axis === "x") mesh.rotation.z = Math.PI / 2;
  if (axis === "z") mesh.rotation.x = Math.PI / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function buildRollers() {
  rollerSet = {
    roofSouth: makeRoller(39.6, 0.16, 0x111514, "x"),
    roofNorth: makeRoller(39.6, 0.16, 0x111514, "x"),
    filmSouth: makeRoller(39.6, 0.125, 0xaecbc5, "x", { metalness: 0.34, roughness: 0.26 }),
    filmNorth: makeRoller(39.6, 0.125, 0xaecbc5, "x", { metalness: 0.34, roughness: 0.26 }),
    sideSouth: makeRoller(39.6, 0.11, 0x7a817a, "x"),
    sideNorth: makeRoller(39.6, 0.11, 0x7a817a, "x"),
    endEast: makeRoller(17.1, 0.11, 0x7a817a, "z"),
    endWest: makeRoller(17.1, 0.11, 0x7a817a, "z"),
  };
  updateRollerPositions();
}

function updateRollerPositions() {
  if (!rollerSet) return;
  const filmProgress = state.filmVisible ? state.film / 100 : 0;
  const roofProgress = state.roofVisible ? state.shade / 100 : 0;
  const insectProgress = state.insectVisible ? state.insect / 100 : 0;
  const exploded = state.mode === "exploded";

  // Match the exact shader vertical clipping height deployedMinY = mix(maxY, minY, coverage)
  // and solve the circular arch equation for |z| so rollers stay glued to the curved film/net edge!
  const roofClipY = THREE.MathUtils.lerp(ARCH_Y_MAX, ARCH_Y_MIN, roofProgress);
  const filmClipY = THREE.MathUtils.lerp(ARCH_Y_MAX, ARCH_Y_MIN, filmProgress);
  const roofEdge = roofArchZFromY(roofClipY);
  const filmEdge = roofArchZFromY(filmClipY);
  const roofY = roofClipY + 0.035 + (exploded ? 4.5 : 0);
  const filmY = filmClipY + 0.165 + (exploded ? 4.5 : 0);

  rollerSet.roofSouth.position.set(0, roofY, -roofEdge);
  rollerSet.roofNorth.position.set(0, roofY, roofEdge);
  rollerSet.filmSouth.position.set(0, filmY, -filmEdge);
  rollerSet.filmNorth.position.set(0, filmY, filmEdge);
  rollerSet.roofSouth.visible = state.roofVisible && state.mode !== "cutaway";
  rollerSet.roofNorth.visible = state.roofVisible && state.mode !== "cutaway";
  rollerSet.filmSouth.visible = state.filmVisible && state.mode !== "cutaway";
  rollerSet.filmNorth.visible = state.filmVisible && state.mode !== "cutaway";

  const sideRollY = 1.69 - insectProgress * 1.16 + (exploded ? 2.1 : 0);
  rollerSet.sideSouth.position.set(0, sideRollY, -8.77);
  rollerSet.sideNorth.position.set(0, sideRollY, 8.77);
  rollerSet.endEast.position.set(20.02, sideRollY, 0);
  rollerSet.endWest.position.set(-20.02, sideRollY, 0);
  for (const roller of [
    rollerSet.sideSouth,
    rollerSet.sideNorth,
    rollerSet.endEast,
    rollerSet.endWest,
  ]) {
    roller.visible = state.insectVisible;
  }
}

function applyMode(mode) {
  state.mode = mode;
  document.querySelectorAll(".mode-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.mode === mode);
  });
  updateNetVisuals();
}

function updateExplodedPositions(delta) {
  const blend = 1 - Math.exp(-delta * 5.2);
  let moved = false;
  for (const mesh of allAnimatedMeshes) {
    const role = mesh.userData.viewer_role;
    const offset =
      state.mode === "exploded"
        ? role === "roof-net" || role === "roof-net-fixed" || role === "roof-film" || role === "vent-cover"
          ? 4.5
          : role === "perimeter-net" || role === "perimeter-film"
            ? 2.1
            : 0
        : 0;
    const targetY = mesh.userData.basePosition.y + offset;
    if (Math.abs(mesh.position.y - targetY) > 0.001) {
      mesh.position.y += (targetY - mesh.position.y) * blend;
      moved = true;
    } else {
      mesh.position.y = targetY;
    }
  }
  if (moved) renderer.shadowMap.needsUpdate = true;
}

const cameraTween = {
  active: false,
  startedAt: 0,
  duration: 950,
  fromPosition: new THREE.Vector3(),
  toPosition: new THREE.Vector3(),
  fromTarget: new THREE.Vector3(),
  toTarget: new THREE.Vector3(),
};

function setCameraView(index, immediate = false) {
  const view = cameraViews[index];
  if (!view) return;
  state.cameraIndex = index;
  document.querySelectorAll(".camera-button").forEach((button) => {
    button.classList.toggle("active", Number(button.dataset.view) === index);
  });
  if (immediate) {
    camera.position.copy(view.position);
    controls.target.copy(view.target);
    controls.update();
    return;
  }
  cameraTween.fromPosition.copy(camera.position);
  cameraTween.fromTarget.copy(controls.target);
  cameraTween.toPosition.copy(view.position);
  cameraTween.toTarget.copy(view.target);
  cameraTween.startedAt = performance.now();
  cameraTween.active = true;
}

function updateCameraTween(now) {
  if (!cameraTween.active) return;
  const raw = Math.min(1, (now - cameraTween.startedAt) / cameraTween.duration);
  const t = 1 - Math.pow(1 - raw, 3);
  camera.position.lerpVectors(cameraTween.fromPosition, cameraTween.toPosition, t);
  controls.target.lerpVectors(cameraTween.fromTarget, cameraTween.toTarget, t);
  if (raw >= 1) cameraTween.active = false;
}

function updateSunVisual() {
  const solarAngle = ((state.hour - 6) / 12) * Math.PI;
  const elevation = Math.sin(solarAngle);
  const daylight = THREE.MathUtils.smoothstep(elevation, -0.08, 0.52);
  const nightAmount = 1 - daylight;
  const twilight = Math.exp(-Math.pow((elevation - 0.04) / 0.24, 2));

  const sunDirection = new THREE.Vector3(
    Math.cos(solarAngle) * 0.92,
    elevation,
    -0.34,
  ).normalize();
  sun.position.copy(sunDirection).multiplyScalar(62);
  sun.intensity = 0.08 + daylight * 2.45;
  sun.color
    .set(0xfff5e0)
    .lerp(new THREE.Color(0xffb56e), twilight * 0.65);

  moon.position.copy(sunDirection).multiplyScalar(-46);
  moon.position.y = Math.max(8, moon.position.y);
  moon.intensity = nightAmount * 0.68;
  hemisphere.color.set(0xd2ebfa).lerp(new THREE.Color(0x567090), nightAmount * 0.68);
  hemisphere.groundColor.set(daylight > 0.45 ? 0x5d6a54 : 0x222c2b);
  hemisphere.intensity = 0.42 + daylight * 0.68;
  rim.intensity = 0.22 + daylight * 0.42 + nightAmount * 0.36;
  fillBounce.intensity = 0.08 + daylight * 0.28;
  scene.environmentIntensity = 0.16 + daylight * 0.44;
  stars.material.opacity = 0.02 + nightAmount * 0.72;
  renderer.toneMappingExposure = 0.86 + daylight * 0.24;

  const skyTopDay = new THREE.Color(0x76b8e0);
  const skyTopNight = new THREE.Color(0x0c1b33);
  const horizonDay = new THREE.Color(0xdcece6);
  const horizonNight = new THREE.Color(0x1b3048);
  const groundDay = new THREE.Color(0x889982);
  const groundNight = new THREE.Color(0x131d20);
  const sunset = new THREE.Color(0xeda76d);

  skyUniforms.uTopColor.value.copy(skyTopNight).lerp(skyTopDay, daylight);
  skyUniforms.uHorizonColor.value
    .copy(horizonNight)
    .lerp(horizonDay, daylight)
    .lerp(sunset, twilight * 0.48);
  skyUniforms.uGroundColor.value.copy(groundNight).lerp(groundDay, daylight);
  skyUniforms.uSunColor.value
    .set(0xfff4da)
    .lerp(sunset, twilight * 0.72);
  skyUniforms.uSunDirection.value.copy(sunDirection);
  skyUniforms.uDaylight.value = daylight;

  const background = skyUniforms.uHorizonColor.value.clone().multiplyScalar(0.90);
  scene.background.copy(background);
  scene.fog.color.copy(background);
  const wash = document.querySelector(".ambient-wash");
  if (wash) wash.style.opacity = String(0.06 + nightAmount * 0.48);

  const hours = Math.floor(state.hour);
  const minutes = Math.round((state.hour - hours) * 60);
  document.querySelector("#sun-value").textContent =
    `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  document.querySelector("#weather-symbol").textContent =
    daylight > 0.5 ? "DAY" : elevation > -0.16 ? "DUSK" : "NIGHT";
  document.documentElement.style.setProperty("--sun-daylight", daylight.toFixed(3));
  renderer.shadowMap.needsUpdate = true;
  updateEnvironmentNumbers();
}

function outsideTemperature(hour) {
  return 21.5 + 7.8 * Math.sin(((hour - 8.5) / 24) * Math.PI * 2);
}

function insideTemperature(hour) {
  const outside = outsideTemperature(hour);
  const solarGain = 1.8 * Math.max(0, Math.sin(((hour - 6) / 12) * Math.PI));
  const filmEffect = state.filmVisible ? state.film / 100 : 0;
  const shadeEffect = 2.8 * (state.shade / 100);
  const ventEffect = 2.4 * (state.vent / 100);
  return outside + (1.2 + solarGain) * filmEffect - shadeEffect * 0.42 * filmEffect - ventEffect;
}

function updateEnvironmentNumbers() {
  const outside = outsideTemperature(state.hour);
  const inside = insideTemperature(state.hour);
  document.querySelector("#outside-temp").textContent = `${outside.toFixed(1)}°`;
  document.querySelector("#inside-temp").textContent = `${inside.toFixed(1)}°`;
}

function linePath(values) {
  const minTemp = 10;
  const maxTemp = 38;
  return values
    .map((value, index) => {
      const x = 18 + (index / (values.length - 1)) * 244;
      const y = 94 - ((value - minTemp) / (maxTemp - minTemp)) * 82;
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

function updateChart() {
  const outside = [];
  const inside = [];
  for (let h = 0; h <= 24; h += 1) {
    outside.push(outsideTemperature(h));
    inside.push(insideTemperature(h));
  }
  const outsidePath = linePath(outside);
  const insidePath = linePath(inside);
  document.querySelector("#chart-outside").setAttribute("d", outsidePath);
  document.querySelector("#chart-inside").setAttribute("d", insidePath);
  document.querySelector("#chart-area").setAttribute("d", `${insidePath} L262 96 L18 96 Z`);
  const marker = document.querySelector("#chart-now");
  const x = 18 + (state.hour / 24) * 244;
  marker.setAttribute("x1", x.toFixed(1));
  marker.setAttribute("x2", x.toFixed(1));
}

function setRangeFill(input) {
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const value = Number(input.value);
  input.style.setProperty("--range-fill", `${((value - min) / (max - min)) * 100}%`);
}

document.querySelectorAll(".range").forEach(setRangeFill);

document.querySelector("#sun-hour").addEventListener("input", (event) => {
  state.hour = Number(event.target.value);
  state.tour = false;
  syncTourButton();
  setRangeFill(event.target);
  updateSunVisual();
  updateChart();
});

document.querySelector("#film-level").addEventListener("input", (event) => {
  state.film = Number(event.target.value);
  document.querySelector("#film-value").textContent = `${state.film}%`;
  setRangeFill(event.target);
  updateNetVisuals();
  updateEnvironmentNumbers();
  updateChart();
});

document.querySelector("#shade-level").addEventListener("input", (event) => {
  state.shade = Number(event.target.value);
  document.querySelector("#shade-value").textContent = `${state.shade}%`;
  setRangeFill(event.target);
  updateNetVisuals();
  updateEnvironmentNumbers();
  updateChart();
});

document.querySelector("#insect-level").addEventListener("input", (event) => {
  state.insect = Number(event.target.value);
  document.querySelector("#insect-value").textContent = `${state.insect}%`;
  setRangeFill(event.target);
  updateNetVisuals();
});

document.querySelector("#vent-level").addEventListener("input", (event) => {
  state.vent = Number(event.target.value);
  document.querySelector("#vent-value").textContent = `${state.vent}%`;
  setRangeFill(event.target);
  updateVentVisuals();
  updateEnvironmentNumbers();
  updateChart();
});

document.querySelectorAll(".mode-button").forEach((button) => {
  button.addEventListener("click", () => applyMode(button.dataset.mode));
});

document.querySelectorAll(".camera-button").forEach((button) => {
  button.addEventListener("click", () => setCameraView(Number(button.dataset.view)));
});

document.querySelectorAll(".crop-pill").forEach((button) => {
  button.addEventListener("click", () => {
    setActiveCrop(button.dataset.crop);
  });
});

document.querySelector("#btn-quick-crop")?.addEventListener("click", () => {
  setActiveCrop(activeCropKey === "ginger" ? "ginseng" : "ginger");
});

document.querySelectorAll(".layer-row").forEach((button) => {
  button.addEventListener("click", () => {
    const layer = button.dataset.layer;
    if (layer === "film") state.filmVisible = !state.filmVisible;
    if (layer === "roof") state.roofVisible = !state.roofVisible;
    if (layer === "insect") state.insectVisible = !state.insectVisible;
    if (layer === "structure") state.structureVisible = !state.structureVisible;
    const active =
      layer === "film"
        ? state.filmVisible
        : layer === "roof"
          ? state.roofVisible
          : layer === "insect"
            ? state.insectVisible
            : state.structureVisible;
    button.classList.toggle("active", active);
    button.querySelector("em").textContent = active ? "显示" : "隐藏";
    updateNetVisuals();
    if (layer === "film") {
      updateEnvironmentNumbers();
      updateChart();
    }
  });
});

document.querySelector("#btn-labels").addEventListener("click", () => {
  state.labels = !state.labels;
  const button = document.querySelector("#btn-labels");
  button.classList.toggle("active", state.labels);
  button.textContent = `标注 ${state.labels ? "ON" : "OFF"}`;
});

document.querySelector("#btn-reset").addEventListener("click", resetAll);

function resetAll() {
  state.hour = 11.2;
  state.film = 100;
  state.shade = 45;
  state.insect = 100;
  state.vent = 35;
  state.filmVisible = true;
  state.roofVisible = true;
  state.insectVisible = true;
  state.structureVisible = true;
  state.labels = true;
  state.tour = true;
  state.cameraIndex = 0;
  document.querySelector("#sun-hour").value = String(state.hour);
  document.querySelector("#film-level").value = String(state.film);
  document.querySelector("#shade-level").value = String(state.shade);
  document.querySelector("#insect-level").value = String(state.insect);
  document.querySelector("#vent-level").value = String(state.vent);
  document.querySelector("#film-value").textContent = `${state.film}%`;
  document.querySelector("#shade-value").textContent = `${state.shade}%`;
  document.querySelector("#insect-value").textContent = `${state.insect}%`;
  document.querySelector("#vent-value").textContent = `${state.vent}%`;
  document.querySelectorAll(".range").forEach(setRangeFill);
  document.querySelectorAll(".layer-row").forEach((button) => {
    button.classList.add("active");
    button.querySelector("em").textContent = "显示";
  });
  const labelButton = document.querySelector("#btn-labels");
  labelButton.classList.add("active");
  labelButton.textContent = "标注 ON";
  applyMode("solid");
  setActiveCrop("ginger");
  syncTourButton();
  setCameraView(0);
  updateVentVisuals();
  updateSunVisual();
  updateChart();
}

function syncTourButton() {
  const button = document.querySelector("#btn-tour");
  button.classList.toggle("active", state.tour);
  button.setAttribute("aria-pressed", String(state.tour));
}

document.querySelector("#btn-tour").addEventListener("click", () => {
  state.tour = !state.tour;
  syncTourButton();
});

const helpDialog = document.querySelector("#help-dialog");
document.querySelector("#btn-help").addEventListener("click", () => helpDialog.showModal());
document.querySelector("#btn-close-help").addEventListener("click", () => helpDialog.close());
helpDialog.addEventListener("click", (event) => {
  if (event.target === helpDialog) helpDialog.close();
});

document.querySelector("#btn-mobile-left").addEventListener("click", () => {
  document.querySelector("#left-panel").classList.toggle("open");
  document.querySelector("#right-panel").classList.remove("open");
});

document.querySelector("#btn-mobile-right").addEventListener("click", () => {
  document.querySelector("#right-panel").classList.toggle("open");
  document.querySelector("#left-panel").classList.remove("open");
});

controls.addEventListener("start", () => {
  state.tour = false;
  cameraTween.active = false;
  syncTourButton();
});

window.addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLButtonElement) {
    return;
  }
  if (/^[1-9]$/.test(event.key)) setCameraView(Number(event.key) - 1);
  if (event.key.toLowerCase() === "g") {
    setActiveCrop(activeCropKey === "ginger" ? "ginseng" : "ginger");
  }
  if (event.key.toLowerCase() === "s") applyMode("solid");
  if (event.key.toLowerCase() === "c") applyMode("cutaway");
  if (event.key.toLowerCase() === "e") applyMode("exploded");
  if (event.key.toLowerCase() === "l") document.querySelector("#btn-labels").click();
  if (event.code === "Space") {
    event.preventDefault();
    state.tour = !state.tour;
    syncTourButton();
  }
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let autoTourElapsed = 0;
let fpsFrameCount = 0;
let fpsSampleStart = performance.now();
const clock = new THREE.Clock();

function animate() {
  const delta = Math.min(clock.getDelta(), 0.05);
  const now = performance.now();
  const elapsed = clock.elapsedTime;

  if (state.tour) {
    state.hour = (state.hour + delta * 0.08) % 24;
    if (state.hour < 7.5 || state.hour > 17.5) state.hour = 8.5;
    document.querySelector("#sun-hour").value = state.hour.toFixed(1);
    setRangeFill(document.querySelector("#sun-hour"));
    updateSunVisual();
    updateChart();
    autoTourElapsed += delta;
    if (autoTourElapsed > 8.5) {
      autoTourElapsed = 0;
      setCameraView((state.cameraIndex + 1) % cameraViews.length);
    }
  }

  updateCameraTween(now);
  updateExplodedPositions(delta);
  updateAirflow(elapsed);
  controls.update();
  updateGingerLOD(false);
  renderer.render(scene, camera);

  fpsFrameCount += 1;
  if (now - fpsSampleStart >= 500) {
    const fps = (fpsFrameCount * 1000) / (now - fpsSampleStart);
    document.documentElement.dataset.fps = fps.toFixed(1);
    document.documentElement.dataset.drawCalls = String(renderer.info.render.calls);
    document.documentElement.dataset.renderedTris = String(renderer.info.render.triangles);
    fpsFrameCount = 0;
    fpsSampleStart = now;
  }

  syncCameraReadout();
  updateLabels();
  requestAnimationFrame(animate);
}

window.__greenhouseDemo = {
  camera,
  controls,
  renderer,
  scene,
  state,
  setCameraView,
  setActiveCrop,
  updateGingerLOD,
};

syncTourButton();
updateSunVisual();
updateChart();
animate();
