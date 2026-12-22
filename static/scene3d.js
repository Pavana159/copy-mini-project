// =========================================================
// FarmShift AI  |  scene3d.js
// Modular Three.js 3D Visualizations with WebGL Fallback
// 1. Hero: Rotating Earth + Orbiting Satellite + Floating Farm
// 2. Farmland Twin: Orbitable 6-Plot Farm + Layered Soil Block
// 3. Satellite Globe: Orbit + Real GPS Beacon Pin
// 4. Recommended Crop: Animated 3D Crop Growth Visualizer
// =========================================================

const REDUCED_MOTION = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const IS_MOBILE = window.innerWidth < 768;

const state = {
  soil: { n: null, p: null, k: null, ph: null, type: null },
  weather: { temp: null, humidity: null, rain: null },
  gps: null,
  recommendedCrop: null,
  farmAutoRotate: !REDUCED_MOTION,
};

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl") || c.getContext("experimental-webgl")));
  } catch {
    return false;
  }
}

function markFallback(shellId) {
  const el = document.getElementById(shellId);
  if (el) el.classList.add("is-fallback");
}

function noopApi() {
  return {
    available: false,
    setFarmLocation() {},
    updateSoil() {},
    updateWeather() {},
    showRecommendedCrop() {},
    resetFarmCamera() {},
    toggleFarmAutoRotate() { return false; },
  };
}

// ---------- Procedural Canvas Earth Texture (Zero external CORS/404) ----------
function createEarthTexture(THREE) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  // Deep ocean gradient
  const ocean = ctx.createLinearGradient(0, 0, 0, 256);
  ocean.addColorStop(0, "#0b2c3a");
  ocean.addColorStop(0.5, "#063b4b");
  ocean.addColorStop(1, "#082430");
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, 512, 256);

  // Stylized glowing emerald continents (including clear India peninsula silhouette)
  ctx.fillStyle = "#14532d";
  ctx.strokeStyle = "rgba(163, 230, 53, 0.35)";
  ctx.lineWidth = 1.5;

  const drawBlob = (pts) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };

  // Eurasia & India
  drawBlob([
    [255, 58], [305, 42], [395, 46], [442, 68], [430, 108],
    [390, 118], [362, 134], [352, 152], [344, 134], [318, 124],
    [282, 116], [260, 96], [250, 74],
  ]);
  // Africa
  drawBlob([
    [248, 106], [292, 108], [314, 136], [300, 186],
    [276, 206], [256, 168], [238, 136],
  ]);
  // Americas
  drawBlob([[74, 48], [142, 54], [156, 94], [128, 126], [108, 124], [84, 92]]);
  drawBlob([[126, 134], [164, 148], [158, 198], [134, 224], [122, 178]]);
  // Australia
  drawBlob([[396, 174], [436, 170], [446, 198], [412, 206]]);

  // Highlight India softly in bright emerald-lime
  ctx.fillStyle = "rgba(52, 211, 153, 0.72)";
  drawBlob([[342, 112], [364, 112], [368, 128], [352, 152], [340, 128]]);

  // Subtle latitude/longitude grid lines
  ctx.strokeStyle = "rgba(134, 239, 172, 0.08)";
  ctx.lineWidth = 1;
  for (let x = 0; x < 512; x += 32) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
  }
  for (let y = 0; y < 256; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------- Reusable Satellite Model ----------
function createSatellite(THREE) {
  const sat = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.14, 0.18),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.78, roughness: 0.28 })
  );
  sat.add(body);

  const panelMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x0369a1,
    emissiveIntensity: 0.45,
    metalness: 0.6,
    roughness: 0.25,
  });
  const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.02, 0.15), panelMat);
  wingL.position.x = -0.32;
  const wingR = wingL.clone();
  wingR.position.x = 0.32;
  sat.add(wingL, wingR);

  const dish = new THREE.Mesh(
    new THREE.ConeGeometry(0.08, 0.06, 12),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.5, roughness: 0.4 })
  );
  dish.position.y = -0.11;
  sat.add(dish);

  // Faint nadir scan beam
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(0.24, 1.05, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xa3e635,
      transparent: true,
      opacity: 0.13,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  beam.position.y = -0.62;
  sat.add(beam);

  return sat;
}

// ---------- Helper: Lat/Lon to 3D Sphere Point ----------
function latLonToVec3(THREE, lat, lon, radius) {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

// ---------- Helper: Visibility Observer to Pause Offscreen Loops ----------
function observeVisibility(element, onChange) {
  if (!("IntersectionObserver" in window)) {
    onChange(true);
    return;
  }
  const io = new IntersectionObserver(
    (entries) => onChange(entries[0].isIntersecting),
    { threshold: 0.05 }
  );
  io.observe(element);
}

// ---------- Helper: Crisp Renderer Setup ----------
function createRenderer(THREE, canvas, shell) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const w = Math.max(shell.clientWidth, 1);
  const h = Math.max(shell.clientHeight, 1);
  renderer.setSize(w, h, false);
  return renderer;
}

function attachResize(shell, camera, renderer) {
  if (!("ResizeObserver" in window)) return;
  const ro = new ResizeObserver(() => {
    const w = Math.max(shell.clientWidth, 1);
    const h = Math.max(shell.clientHeight, 1);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  });
  ro.observe(shell);
}

// =========================================================
// SCENE 1: HERO (Earth + Satellite + Floating Farmland)
// =========================================================
function initHeroScene(THREE) {
  const shell = document.getElementById("heroCanvasShell");
  const canvas = document.getElementById("heroCanvas");
  if (!shell || !canvas) return null;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, Math.max(shell.clientWidth, 1) / Math.max(shell.clientHeight, 1), 0.1, 100);
  camera.position.set(0.3, 1.35, 6.2);

  const renderer = createRenderer(THREE, canvas, shell);
  attachResize(shell, camera, renderer);

  scene.add(new THREE.AmbientLight(0xd1fae5, 0.72));
  const sun = new THREE.DirectionalLight(0xfef9c3, 1.5);
  sun.position.set(6, 5, 6);
  scene.add(sun);
  const rim = new THREE.PointLight(0xa3e635, 2.2, 18);
  rim.position.set(-4, -2, 3);
  scene.add(rim);

  // Rotating Earth
  const earthGroup = new THREE.Group();
  earthGroup.position.set(0.35, 0.3, -0.3);
  scene.add(earthGroup);

  const earthTex = createEarthTexture(THREE);
  const earthMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.48, 48, 36),
    new THREE.MeshStandardMaterial({
      map: earthTex,
      roughness: 0.62,
      metalness: 0.12,
    })
  );
  // Orient India facing the viewer nicely
  earthMesh.rotation.y = -Math.PI * 0.85;
  earthGroup.add(earthMesh);

  // Soft atmospheric glow ring
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(1.62, 36, 28),
    new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.12,
      side: THREE.BackSide,
    })
  );
  earthGroup.add(atmo);

  // Wireframe orbital ring
  const orbitRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.15, 0.012, 8, 96),
    new THREE.MeshBasicMaterial({ color: 0xa3e635, transparent: true, opacity: 0.42 })
  );
  orbitRing.rotation.x = Math.PI * 0.41;
  orbitRing.rotation.y = -0.2;
  earthGroup.add(orbitRing);

  // Orbiting Satellite
  const satPivot = new THREE.Group();
  satPivot.rotation.x = Math.PI * 0.41;
  satPivot.rotation.y = -0.2;
  const satellite = createSatellite(THREE);
  satellite.position.set(2.15, 0, 0);
  satellite.rotation.z = Math.PI * 0.5;
  satPivot.add(satellite);
  earthGroup.add(satPivot);

  // Floating 3D Farmland Island in foreground
  const island = new THREE.Group();
  island.position.set(-1.35, -1.12, 1.35);
  island.rotation.set(0.18, 0.55, -0.05);
  scene.add(island);

  const rock = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 0.55, 0.45, 6),
    new THREE.MeshStandardMaterial({ color: 0x4b3421, roughness: 0.9 })
  );
  rock.position.y = -0.25;
  island.add(rock);

  const grass = new THREE.Mesh(
    new THREE.CylinderGeometry(1.08, 1.04, 0.1, 6),
    new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.72 })
  );
  island.add(grass);

  // Miniature crop plot tiles & stalks
  const plotColors = [0x84cc16, 0x22c55e, 0x4ade80, 0x15803d];
  for (let i = 0; i < 4; i++) {
    const px = (i % 2 - 0.5) * 0.62;
    const pz = (Math.floor(i / 2) - 0.5) * 0.62;
    const tile = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.05, 0.52),
      new THREE.MeshStandardMaterial({ color: plotColors[i], roughness: 0.6 })
    );
    tile.position.set(px, 0.06, pz);
    island.add(tile);

    for (let s = 0; s < 4; s++) {
      const stalk = new THREE.Mesh(
        new THREE.ConeGeometry(0.05, 0.24 + (s % 2) * 0.08, 5),
        new THREE.MeshStandardMaterial({ color: i === 0 ? 0xfacc15 : 0x86efac, roughness: 0.55 })
      );
      stalk.position.set(px + (s % 2 - 0.5) * 0.22, 0.2, pz + (Math.floor(s / 2) - 0.5) * 0.22);
      island.add(stalk);
    }
  }

  // Subtle starfield / telemetry particles
  const particleCount = IS_MOBILE ? 90 : 220;
  const positions = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 14;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 9;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 8 - 2;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: 0xa3e635, size: 0.04, transparent: true, opacity: 0.55 })
  );
  scene.add(stars);

  // Smooth mouse parallax
  const pointer = { x: 0, y: 0 };
  shell.addEventListener("pointermove", (e) => {
    const r = shell.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / r.width - 0.5) * 0.6;
    pointer.y = ((e.clientY - r.top) / r.height - 0.5) * 0.4;
  });

  let visible = true;
  observeVisibility(shell, (v) => { visible = v; });

  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    if (!visible) return;
    const t = clock.getElapsedTime();

    if (!REDUCED_MOTION) {
      earthMesh.rotation.y += 0.0022;
      satPivot.rotation.z = t * 0.55;
      island.position.y = -1.12 + Math.sin(t * 1.1) * 0.1;
      island.rotation.y = 0.55 + Math.sin(t * 0.4) * 0.12;
      stars.rotation.y = t * 0.02;
    }

    camera.position.x += (0.3 + pointer.x - camera.position.x) * 0.04;
    camera.position.y += (1.35 - pointer.y - camera.position.y) * 0.04;
    camera.lookAt(0, -0.05, 0);
    renderer.render(scene, camera);
  }
  animate();

  return { renderer, scene };
}

// =========================================================
// SCENE 2: INTERACTIVE 3D FARMLAND DIGITAL TWIN
// =========================================================
function initFarmScene(THREE, OrbitControls) {
  const shell = document.getElementById("farmCanvasShell");
  const canvas = document.getElementById("farmCanvas");
  if (!shell || !canvas) return null;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, Math.max(shell.clientWidth, 1) / Math.max(shell.clientHeight, 1), 0.1, 100);
  const defaultCamPos = new THREE.Vector3(5.8, 4.9, 6.2);
  camera.position.copy(defaultCamPos);

  const renderer = createRenderer(THREE, canvas, shell);
  attachResize(shell, camera, renderer);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.minDistance = 4.2;
  controls.maxDistance = 12;
  controls.autoRotate = state.farmAutoRotate;
  controls.autoRotateSpeed = 0.7;

  scene.add(new THREE.AmbientLight(0xd1fae5, 0.78));
  const key = new THREE.DirectionalLight(0xfef9c3, 1.35);
  key.position.set(6, 10, 6);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x34d399, 0.45);
  fill.position.set(-6, 4, -5);
  scene.add(fill);

  // Layered 3D Soil Block Cross-Section
  const farmGroup = new THREE.Group();
  scene.add(farmGroup);

  const topsoilMat = new THREE.MeshStandardMaterial({ color: 0x3f2814, roughness: 0.92 });
  const bedrockLayer = new THREE.Mesh(
    new THREE.BoxGeometry(6.2, 0.45, 4.4),
    new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.95 })
  );
  bedrockLayer.position.y = -0.82;
  farmGroup.add(bedrockLayer);

  const subsoilLayer = new THREE.Mesh(
    new THREE.BoxGeometry(6.2, 0.42, 4.4),
    new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 })
  );
  subsoilLayer.position.y = -0.4;
  farmGroup.add(subsoilLayer);

  const topsoilLayer = new THREE.Mesh(
    new THREE.BoxGeometry(6.22, 0.36, 4.42),
    topsoilMat
  );
  topsoilLayer.position.y = -0.02;
  farmGroup.add(topsoilLayer);

  // 6 Crop Plots
  const plots = [
    { name: "Paddy", family: "Cereal · Flooded Furrow", color: 0x4ade80, accent: 0xfacc15, x: -2, z: -1.05, kind: "stalks" },
    { name: "Maize", family: "Cereal · Tall Canopy", color: 0x22c55e, accent: 0xfde047, x: 0, z: -1.05, kind: "tall" },
    { name: "Groundnut", family: "Legume · Nitrogen Fixer", color: 0x84cc16, accent: 0xd97706, x: 2, z: -1.05, kind: "bush" },
    { name: "Blackgram", family: "Legume · Soil Builder", color: 0x16a34a, accent: 0xbef264, x: -2, z: 1.05, kind: "bush" },
    { name: "Coconut", family: "Plantation · Palm", color: 0x15803d, accent: 0x84cc16, x: 0, z: 1.05, kind: "palm" },
    { name: "Arecanut", family: "Plantation · Tall Palm", color: 0x10b981, accent: 0xf97316, x: 2, z: 1.05, kind: "palm" },
  ];

  const hitMeshes = [];
  const swayingPlants = [];

  plots.forEach((plot) => {
    const plotGroup = new THREE.Group();
    plotGroup.position.set(plot.x, 0.17, plot.z);

    const bedMat = new THREE.MeshStandardMaterial({
      color: plot.color,
      roughness: 0.72,
      emissive: 0x000000,
    });
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.08, 1.72), bedMat);
    bed.userData = { plot, bedMat };
    plotGroup.add(bed);
    hitMeshes.push(bed);

    const cropHolder = new THREE.Group();
    if (plot.kind === "stalks" || plot.kind === "tall") {
      const count = IS_MOBILE ? 9 : 16;
      const perRow = Math.sqrt(count);
      for (let i = 0; i < count; i++) {
        const sx = (i % perRow - (perRow - 1) / 2) * 0.36;
        const sz = (Math.floor(i / perRow) - (perRow - 1) / 2) * 0.36;
        const h = plot.kind === "tall" ? 0.72 : 0.45;
        const stem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.04, h, 5),
          new THREE.MeshStandardMaterial({ color: plot.color, roughness: 0.6 })
        );
        stem.position.set(sx, h / 2 + 0.04, sz);
        const head = new THREE.Mesh(
          new THREE.ConeGeometry(0.06, 0.18, 5),
          new THREE.MeshStandardMaterial({ color: plot.accent, roughness: 0.5 })
        );
        head.position.set(sx, h + 0.1, sz);
        cropHolder.add(stem, head);
      }
    } else if (plot.kind === "bush") {
      for (let i = 0; i < 9; i++) {
        const bx = (i % 3 - 1) * 0.46;
        const bz = (Math.floor(i / 3) - 1) * 0.46;
        const bush = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.18, 0),
          new THREE.MeshStandardMaterial({ color: plot.color, roughness: 0.68 })
        );
        bush.position.set(bx, 0.2, bz);
        cropHolder.add(bush);
      }
    } else {
      // Palm trees
      for (const [px, pz] of [[-0.4, -0.35], [0.4, 0.35]]) {
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.045, 0.07, 1.05, 7),
          new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.9 })
        );
        trunk.position.set(px, 0.56, pz);
        cropHolder.add(trunk);
        for (let f = 0; f < 5; f++) {
          const leaf = new THREE.Mesh(
            new THREE.ConeGeometry(0.12, 0.55, 4),
            new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.55 })
          );
          leaf.position.set(px, 1.08, pz);
          leaf.rotation.z = Math.PI * 0.38;
          leaf.rotation.y = (f / 5) * Math.PI * 2;
          leaf.translateY(0.18);
          cropHolder.add(leaf);
        }
      }
    }

    plotGroup.add(cropHolder);
    swayingPlants.push(cropHolder);
    farmGroup.add(plotGroup);
  });

  // Hover Raycaster
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2(-10, -10);
  const hoverName = document.getElementById("plotHoverName");
  const hoverMeta = document.getElementById("plotHoverMeta");
  let activeBed = null;

  shell.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  });
  shell.addEventListener("pointerleave", () => {
    pointer.set(-10, -10);
    if (activeBed) {
      activeBed.userData.bedMat.emissive.setHex(0x000000);
      activeBed = null;
    }
    if (hoverName) hoverName.textContent = "Hover a plot";
    if (hoverMeta) hoverMeta.textContent = "Drag to rotate · Scroll to zoom";
  });

  let visible = true;
  observeVisibility(shell, (v) => { visible = v; });

  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    if (!visible) return;
    const t = clock.getElapsedTime();

    if (!REDUCED_MOTION) {
      swayingPlants.forEach((p, idx) => {
        p.rotation.z = Math.sin(t * 1.4 + idx) * 0.028;
      });
    }

    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(hitMeshes);
    if (hits.length) {
      const hit = hits[0].object;
      if (activeBed !== hit) {
        if (activeBed) activeBed.userData.bedMat.emissive.setHex(0x000000);
        activeBed = hit;
        activeBed.userData.bedMat.emissive.setHex(0x1f5f2e);
        const p = activeBed.userData.plot;
        if (hoverName) hoverName.textContent = p.name;
        const phText = state.soil.ph !== null ? ` · pH ${state.soil.ph}` : "";
        if (hoverMeta) hoverMeta.textContent = `${p.family}${phText}`;
      }
    } else if (activeBed) {
      activeBed.userData.bedMat.emissive.setHex(0x000000);
      activeBed = null;
      if (hoverName) hoverName.textContent = "Hover a plot";
      if (hoverMeta) hoverMeta.textContent = "Drag to rotate · Scroll to zoom";
    }

    controls.update();
    renderer.render(scene, camera);
  }
  animate();

  return {
    resetCamera() {
      camera.position.copy(defaultCamPos);
      controls.target.set(0, 0, 0);
      controls.update();
    },
    toggleAutoRotate() {
      state.farmAutoRotate = !state.farmAutoRotate;
      controls.autoRotate = state.farmAutoRotate;
      return state.farmAutoRotate;
    },
    updateSoilTint(ph, soilType) {
      if (soilType === "Red" || soilType === "Laterite") {
        topsoilMat.color.setHex(0x7c2d12);
      } else if (soilType === "Black") {
        topsoilMat.color.setHex(0x1c1917);
      } else if (soilType === "Sandy" || soilType === "Sandy Loam") {
        topsoilMat.color.setHex(0x92623a);
      } else if (Number.isFinite(ph)) {
        topsoilMat.color.setHex(ph < 5.8 ? 0x6b3f1e : ph > 7.8 ? 0x4b4636 : 0x3f2814);
      }
    },
  };
}

// =========================================================
// SCENE 3: SATELLITE ORBIT & REAL GPS BEACON GLOBE
// =========================================================
function initSatelliteScene(THREE) {
  const shell = document.getElementById("satCanvasShell");
  const canvas = document.getElementById("satelliteCanvas");
  if (!shell || !canvas) return null;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, Math.max(shell.clientWidth, 1) / Math.max(shell.clientHeight, 1), 0.1, 100);
  camera.position.set(0, 0.8, 5.4);

  const renderer = createRenderer(THREE, canvas, shell);
  attachResize(shell, camera, renderer);

  scene.add(new THREE.AmbientLight(0xd1fae5, 0.85));
  const dir = new THREE.DirectionalLight(0xffffff, 1.2);
  dir.position.set(5, 4, 5);
  scene.add(dir);

  const globeGroup = new THREE.Group();
  scene.add(globeGroup);

  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(1.5, 42, 32),
    new THREE.MeshStandardMaterial({ map: createEarthTexture(THREE), roughness: 0.65, metalness: 0.15 })
  );
  earth.rotation.y = -Math.PI * 0.85;
  globeGroup.add(earth);

  const wire = new THREE.Mesh(
    new THREE.SphereGeometry(1.54, 18, 12),
    new THREE.MeshBasicMaterial({ color: 0x34d399, wireframe: true, transparent: true, opacity: 0.14 })
  );
  earth.add(wire);

  // Beacon marker placed at real GPS coordinates when detected
  const beacon = new THREE.Group();
  beacon.visible = false;
  const pin = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 14, 14),
    new THREE.MeshBasicMaterial({ color: 0xa3e635 })
  );
  const pulseRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.14, 0.018, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xa3e635, transparent: true, opacity: 0.85 })
  );
  beacon.add(pin, pulseRing);
  earth.add(beacon);

  const orbitRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.05, 0.01, 8, 80),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.5 })
  );
  orbitRing.rotation.x = Math.PI * 0.36;
  globeGroup.add(orbitRing);

  const satPivot = new THREE.Group();
  satPivot.rotation.x = Math.PI * 0.36;
  const sat = createSatellite(THREE);
  sat.position.set(2.05, 0, 0);
  satPivot.add(sat);
  globeGroup.add(satPivot);

  let visible = true;
  observeVisibility(shell, (v) => { visible = v; });

  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    if (!visible) return;
    const t = clock.getElapsedTime();

    if (!REDUCED_MOTION) {
      earth.rotation.y += 0.0028;
      satPivot.rotation.z = t * 0.7;
      if (beacon.visible) {
        const s = 1 + Math.sin(t * 4) * 0.32;
        pulseRing.scale.set(s, s, 1);
      }
    }
    renderer.render(scene, camera);
  }
  animate();

  return {
    setLocation(lat, lon) {
      const pos = latLonToVec3(THREE, lat, lon, 1.56);
      beacon.position.copy(pos);
      beacon.lookAt(pos.clone().multiplyScalar(2));
      beacon.visible = true;
    },
  };
}

// =========================================================
// SCENE 4: ANIMATED 3D RECOMMENDED CROP GROWTH
// =========================================================
function initCropResultScene(THREE) {
  const shell = document.getElementById("cropResultShell");
  const canvas = document.getElementById("cropResultCanvas");
  if (!shell || !canvas) return null;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, Math.max(shell.clientWidth, 1) / Math.max(shell.clientHeight, 1), 0.1, 100);
  camera.position.set(0, 1.5, 4.1);
  camera.lookAt(0, 0.7, 0);

  const renderer = createRenderer(THREE, canvas, shell);
  attachResize(shell, camera, renderer);

  scene.add(new THREE.AmbientLight(0xd1fae5, 0.9));
  const sun = new THREE.DirectionalLight(0xfef9c3, 1.4);
  sun.position.set(4, 7, 5);
  scene.add(sun);
  const rim = new THREE.PointLight(0xa3e635, 1.8, 12);
  rim.position.set(-2, 2, 2);
  scene.add(rim);

  // Pedestal soil mound
  const mound = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 0.92, 0.32, 24),
    new THREE.MeshStandardMaterial({ color: 0x3f2814, roughness: 0.92 })
  );
  mound.position.y = -0.16;
  scene.add(mound);

  const grassCap = new THREE.Mesh(
    new THREE.CylinderGeometry(1.12, 1.15, 0.06, 24),
    new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.7 })
  );
  grassCap.position.y = 0.02;
  scene.add(grassCap);

  const cropRoot = new THREE.Group();
  scene.add(cropRoot);

  let growProgress = 1;

  function buildCropModel(cropName) {
    while (cropRoot.children.length) {
      cropRoot.remove(cropRoot.children[0]);
    }
    const lower = String(cropName || "").toLowerCase();

    const isPalm = /coconut|areca|banana|palm/.test(lower);
    const isFruiting = /tomato|chilli|brinjal|cotton|grapes|coffee|mango/.test(lower);
    const isLegume = /gram|pea|bean|lentil|cowpea|groundnut|soybean|horsegram/.test(lower);

    if (isPalm) {
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.17, 1.7, 10),
        new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.9 })
      );
      trunk.position.y = 0.85;
      cropRoot.add(trunk);
      for (let i = 0; i < 7; i++) {
        const frond = new THREE.Mesh(
          new THREE.ConeGeometry(0.22, 1.1, 5),
          new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.55 })
        );
        frond.position.y = 1.72;
        frond.rotation.z = Math.PI * 0.36;
        frond.rotation.y = (i / 7) * Math.PI * 2;
        frond.translateY(0.45);
        cropRoot.add(frond);
      }
      const nut = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 12, 12),
        new THREE.MeshStandardMaterial({ color: /areca/.test(lower) ? 0xf97316 : 0x84cc16 })
      );
      nut.position.set(0.16, 1.56, 0.08);
      cropRoot.add(nut);
    } else if (isFruiting) {
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.09, 1.1, 8),
        new THREE.MeshStandardMaterial({ color: 0x15803d })
      );
      stem.position.y = 0.55;
      cropRoot.add(stem);
      const canopy = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.68, 1),
        new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.65 })
      );
      canopy.position.y = 1.25;
      cropRoot.add(canopy);
      const fruitColor = /chilli/.test(lower) ? 0xef4444 : /cotton/.test(lower) ? 0xf8fafc : 0xf97316;
      for (const [fx, fy, fz] of [[-0.36, 1.18, 0.42], [0.32, 1.38, 0.38], [0.1, 1.05, 0.52], [-0.22, 1.48, -0.35]]) {
        const fruit = new THREE.Mesh(
          new THREE.SphereGeometry(0.13, 12, 12),
          new THREE.MeshStandardMaterial({ color: fruitColor, roughness: 0.35 })
        );
        fruit.position.set(fx, fy, fz);
        cropRoot.add(fruit);
      }
    } else if (isLegume) {
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2;
        const r = i === 0 ? 0 : 0.42;
        const foliage = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.32 + (i % 2) * 0.08, 0),
          new THREE.MeshStandardMaterial({ color: i % 2 ? 0x4ade80 : 0x16a34a, roughness: 0.65 })
        );
        foliage.position.set(Math.cos(angle) * r, 0.52 + (i % 2) * 0.14, Math.sin(angle) * r);
        cropRoot.add(foliage);
        const pod = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.05, 0.22, 4, 8),
          new THREE.MeshStandardMaterial({ color: 0xa3e635, roughness: 0.45 })
        );
        pod.position.set(Math.cos(angle) * (r + 0.15), 0.36, Math.sin(angle) * (r + 0.15));
        pod.rotation.z = 0.5;
        cropRoot.add(pod);
      }
    } else {
      // Cereal / Grain stalks (Rice, Maize, Wheat, Ragi, Jowar, etc.)
      for (let i = 0; i < 7; i++) {
        const angle = (i / 7) * Math.PI * 2;
        const r = i === 0 ? 0 : 0.38;
        const h = i === 0 ? 1.55 : 1.15 + (i % 3) * 0.16;
        const stalk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.032, 0.05, h, 6),
          new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.6 })
        );
        stalk.position.set(Math.cos(angle) * r, h / 2, Math.sin(angle) * r);
        stalk.rotation.z = Math.cos(angle) * 0.08;
        cropRoot.add(stalk);

        const ear = new THREE.Mesh(
          new THREE.ConeGeometry(0.11, 0.46, 8),
          new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0x713f12, emissiveIntensity: 0.2, roughness: 0.42 })
        );
        ear.position.set(Math.cos(angle) * (r + 0.04), h + 0.14, Math.sin(angle) * (r + 0.04));
        cropRoot.add(ear);
      }
    }

    growProgress = REDUCED_MOTION ? 1 : 0.05;
    cropRoot.scale.setScalar(growProgress);
  }

  let visible = false;
  observeVisibility(shell, (v) => { visible = v; });

  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    if (!visible) return;
    const t = clock.getElapsedTime();

    if (growProgress < 1) {
      growProgress = Math.min(1, growProgress + 0.025);
      const eased = 1 - Math.pow(1 - growProgress, 3);
      cropRoot.scale.set(eased, eased, eased);
    }
    if (!REDUCED_MOTION) {
      cropRoot.rotation.y = t * 0.5;
    }
    renderer.render(scene, camera);
  }
  animate();

  return {
    show(cropName) {
      buildCropModel(cropName);
      visible = true;
    },
  };
}

// =========================================================
// BOOTSTRAP ALL 3D SCENES SAFELY
// =========================================================
async function boot() {
  if (!hasWebGL()) {
    ["heroCanvasShell", "farmCanvasShell", "satCanvasShell", "cropResultShell"].forEach(markFallback);
    window.FarmShift3D = noopApi();
    return;
  }

  try {
    const THREE = await import("three");
    const { OrbitControls } = await import("three/addons/controls/OrbitControls.js");

    const hero = initHeroScene(THREE);
    const farm = initFarmScene(THREE, OrbitControls);
    const sat = initSatelliteScene(THREE);
    const cropResult = initCropResultScene(THREE);

    window.FarmShift3D = {
      available: true,
      heroReady: Boolean(hero),
      setFarmLocation(lat, lon) {
        state.gps = { lat, lon };
        if (sat) sat.setLocation(lat, lon);
      },
      updateSoil(soil) {
        state.soil = { ...state.soil, ...soil };
        if (farm) farm.updateSoilTint(Number(state.soil.ph), state.soil.type);
      },
      updateWeather(weather) {
        state.weather = { ...state.weather, ...weather };
      },
      showRecommendedCrop(name) {
        state.recommendedCrop = name;
        if (cropResult) cropResult.show(name);
      },
      resetFarmCamera() {
        if (farm) farm.resetCamera();
      },
      toggleFarmAutoRotate() {
        return farm ? farm.toggleAutoRotate() : false;
      },
    };
  } catch (err) {
    console.warn("3D scenes falling back to CSS mode:", err);
    ["heroCanvasShell", "farmCanvasShell", "satCanvasShell", "cropResultShell"].forEach(markFallback);
    window.FarmShift3D = noopApi();
  }
}

boot();
