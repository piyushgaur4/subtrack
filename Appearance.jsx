import React, {
  useEffect,
  useState,
  useRef,
  createContext,
  useContext,
} from "react";
import { Sun, Moon, Monitor, CloudRain, CloudOff } from "lucide-react";
import {
  Scene,
  OrthographicCamera,
  BufferGeometry,
  Float32BufferAttribute,
  ShaderMaterial,
  Points,
  WebGLRenderer,
} from "three";

const Prefs = createContext(null);
const modes = [
  ["auto", "Match device", Monitor],
  ["light", "Light", Sun],
  ["dark", "Dark", Moon],
];
function stored(key, defaultValue) {
  try {
    return localStorage.getItem("subtrack-" + key) ?? defaultValue;
  } catch {
    return defaultValue;
  }
}

export function Appearance({ children }) {
  const [mode, choose] = useState(() => stored("theme", "auto"));
  const [rain, switchRain] = useState(() => stored("rain", "on") === "on");
  const [system, update] = useState(
    () => matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const dark = mode === "dark" || (mode === "auto" && system);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const change = () => update(mq.matches);
    mq.addEventListener("change", change);
    return () => mq.removeEventListener("change", change);
  }, []);
  React.useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    try {
      localStorage.setItem("subtrack-theme", mode);
      localStorage.setItem("subtrack-rain", rain ? "on" : "off");
    } catch {}
  }, [mode, rain, dark]);
  return (
    <Prefs.Provider value={{ mode, choose, rain, switchRain }}>
      {rain && <Rain dark={dark} />}
      {children}
    </Prefs.Provider>
  );
}

export function ThemeControls({ full = false }) {
  const { mode, choose, rain, switchRain } = useContext(Prefs);
  const Weather = rain ? CloudRain : CloudOff;
  return (
    <div className={"appearance" + (full ? " expanded" : "")}>
      <div role="group" aria-label="Theme">
        {modes.map(([id, title, Icon]) => (
          <button
            type="button"
            key={id}
            title={title}
            aria-label={title}
            aria-pressed={mode === id}
            onClick={() => choose(id)}
          >
            <Icon />
            {full && title}
          </button>
        ))}
      </div>
      <button
        type="button"
        aria-label="Falling squares"
        aria-pressed={rain}
        title={rain ? "Hide falling squares" : "Show falling squares"}
        onClick={() => switchRain(!rain)}
      >
        <Weather />
        {full && "Falling squares"}
      </button>
    </div>
  );
}

// Each lane has its own speed and phase. All squares share one GPU draw call.
function Rain({ dark }) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current,
      canvas = document.createElement("canvas");
    node.appendChild(canvas);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let w,
      h,
      dpr,
      frame,
      previous = 0,
      elapsed = 0,
      lanes = [],
      renderer,
      ctx,
      points;
    const scene = new Scene(),
      camera = new OrthographicCamera(0, 1, 1, 0, 0.1, 10);
    camera.position.z = 1;
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: false,
      powerPreference: "low-power",
    });
    if (gl) renderer = new WebGLRenderer({ canvas, context: gl, alpha: true });
    else ctx = canvas.getContext("2d");
    const material = new ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        seconds: { value: 0 },
        height: { value: 0 },
        ratio: { value: 1 },
        night: { value: dark ? 1 : 0 },
      },
      vertexShader: `
 attribute vec4 trail;
 uniform float seconds,height,ratio;
 varying float opacity;
 varying float hue;
 void main(){
 float y=mod(position.y+seconds*trail.x,height);
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position.x,height-y,0.,1.);
 gl_PointSize=trail.y*ratio;
 opacity=trail.z;
 hue=trail.w;
 }`,
      fragmentShader: `
 uniform float night;
 varying float opacity;
 varying float hue;
 void main(){
 vec3 light=mix(vec3(.015,.48,.32),vec3(.05,.57,.62),hue);
 vec3 deep=mix(vec3(.12,.94,.65),vec3(.28,.78,1.),hue);
 gl_FragColor=vec4(mix(light,deep,night),opacity);
 }`,
    });
    function paint() {
      if (renderer) {
        material.uniforms.seconds.value = elapsed;
        renderer.render(scene, camera);
      } else if (ctx) {
        ctx.clearRect(0, 0, w, h);
        for (const [x, y, speed, size, alpha, hue] of lanes) {
          ctx.fillStyle = dark
            ? hue > 0.5
              ? "#46c6ff"
              : "#21edab"
            : hue > 0.5
              ? "#068e96"
              : "#007e55";
          ctx.globalAlpha = alpha;
          ctx.fillRect(
            Math.round(x - size / 2),
            Math.round(((y + elapsed * speed) % h) - size / 2),
            size,
            size,
          );
        }
      }
    }
    function resize() {
      w = node.clientWidth;
      h = node.clientHeight;
      if (!w || !h) return;
      dpr = Math.min(devicePixelRatio, 1.75);
      let seed = 103;
      const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const positions = [],
        attrs = [];
      lanes = [];
      for (const side of [0, 1]) {
        let distance = 4;
        while (distance < w * 0.49) {
          const x = side ? w - distance : distance;
          const edge = Math.exp(-distance / Math.max(70, w * 0.12));
          const size = (w < 560 ? 1 : 2) + Math.floor(rand() * 3 + edge * 3);
          const speed = 23 + rand() * 49;
          const stride = 9 + rand() * 5;
          const hue = rand();
          const streams = Math.max(1, Math.round(h / 275));
          const phase = rand() * h;
          for (let j = 0; j < streams; j++) {
            const head = phase + (j * h) / streams;
            const length = 4 + Math.floor(rand() * 11);
            for (let i = 0; i < length; i++) {
              const y = head - i * stride + h;
              const a =
                (dark ? 0.74 : 0.56) *
                (0.07 + 0.93 * edge) *
                Math.pow(1 - i / length, 1.55) *
                (i === 0 ? 1 : 0.72);
              const s = Math.max(
                1,
                Math.round(size * (1 - (i / length) * 0.53)),
              );
              positions.push(x, y, 0);
              attrs.push(speed, s, a, hue);
              lanes.push([x, y, speed, s, a, hue]);
            }
          }
          distance +=
            (w < 560 ? 5 + rand() * 3 : 9 + rand() * 11) + (1 - edge) * 24;
        }
      }
      if (renderer) {
        renderer.setPixelRatio(dpr);
        renderer.setSize(w, h, false);
        camera.right = w;
        camera.top = h;
        camera.updateProjectionMatrix();
        if (points) {
          scene.remove(points);
          points.geometry.dispose();
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute(
          "position",
          new Float32BufferAttribute(positions, 3),
        );
        geometry.setAttribute("trail", new Float32BufferAttribute(attrs, 4));
        points = new Points(geometry, material);
        points.frustumCulled = false;
        scene.add(points);
        material.uniforms.height.value = h;
        material.uniforms.ratio.value = dpr;
      } else if (ctx) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        ctx.scale(dpr, dpr);
      }
      paint();
    }
    function step(t) {
      if (t - previous >= 32) {
        elapsed += Math.min(0.06, (t - previous) / 1000);
        previous = t;
        paint();
      }
      frame = requestAnimationFrame(step);
    }
    function start() {
      cancelAnimationFrame(frame);
      previous = performance.now();
      if (!reduced.matches && !document.hidden)
        frame = requestAnimationFrame(step);
      else paint();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    resize();
    start();
    document.addEventListener("visibilitychange", start);
    reduced.addEventListener("change", start);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      reduced.removeEventListener("change", start);
      document.removeEventListener("visibilitychange", start);
      points?.geometry.dispose();
      material.dispose();
      renderer?.dispose();
      renderer?.forceContextLoss();
      canvas.remove();
    };
  }, [dark]);
  return <div className="rain" ref={ref} aria-hidden="true" />;
}
