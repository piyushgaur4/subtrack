import React, { useRef, useEffect } from "react";
import { Scene, PerspectiveCamera, MathUtils } from "three";
import {
  CSS3DObject,
  CSS3DRenderer,
} from "three/addons/renderers/CSS3DRenderer.js";

function coin(color) {
  const body = document.createElement("div");
  body.className = "mint " + color;
  for (let i = -6; i <= 6; i++) {
    const disc = document.createElement("div");
    disc.style.transform =
      "translateZ(" + i + "px)" + (i === -6 ? " rotateY(180deg)" : "");
    if (Math.abs(i) === 6) {
      disc.className = "face";
      disc.textContent = "₹";
    }
    body.appendChild(disc);
  }
  return new CSS3DObject(body);
}

export default function Coins({ period, enabled }) {
  const host = useRef(null),
    spin = useRef(() => {});
  useEffect(() => {
    const node = host.current,
      hero = node.parentElement;
    if (!CSS.supports("transform-style", "preserve-3d")) return;
    const renderer = new CSS3DRenderer(),
      scene = new Scene(),
      camera = new PerspectiveCamera(20, 1, 1, 2000);
    camera.position.z = 500;
    node.appendChild(renderer.domElement);
    const coins = [coin("jade"), coin("gold"), coin("jade")];
    scene.add(...coins);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let tx = 0,
      ty = 0,
      x = 0,
      y = 0,
      time = 0,
      frame = 0,
      last = 0,
      visible = false,
      turn = 0,
      target = 0,
      scale = 1;
    function draw() {
      const moving = enabled && !reduce.matches;
      coins.forEach((c, i) => {
        const phase = i * 2.3 + (moving ? time : 0);
        const size = [0.49, 0.89, 0.39][i];
        c.scale.setScalar(size * scale);
        c.position.set(
          ([-85, 0, 81][i] + x * (i === 1 ? 9 : 4)) * scale,
          ([13, 0, -17][i] +
            (moving ? Math.sin(phase * 1.18) * 4 + y * 4 : 0)) *
            scale,
          i === 1 ? 20 : -24,
        );
        c.rotation.set(
          [-0.42, 0.22, 0.35][i] + y * 0.28 + 0.1 * Math.sin(phase),
          [0.65, -0.44, 0.72][i] +
            x * 0.4 +
            0.15 * Math.cos(phase) +
            (i === 1 ? turn : 0),
          [0.4, -0.23, -0.42][i] + x * 0.12 + 0.08 * Math.sin(phase),
          "YXZ",
        );
      });
      renderer.render(scene, camera);
    }
    function animate(now) {
      const dt = Math.min(0.055, (now - last) / 1000);
      if (dt >= 1 / 36) {
        last = now;
        time += dt;
        x = MathUtils.damp(x, tx, 6, dt);
        y = MathUtils.damp(y, ty, 6, dt);
        turn = MathUtils.damp(turn, target, 5.8, dt);
        draw();
      }
      frame = requestAnimationFrame(animate);
    }
    function update() {
      cancelAnimationFrame(frame);
      last = performance.now();
      if (visible && enabled && !reduce.matches && !document.hidden)
        frame = requestAnimationFrame(animate);
      else {
        x = y = turn = target = 0;
        draw();
      }
    }
    function move(e) {
      const r = hero.getBoundingClientRect();
      tx = (2 * (e.clientX - r.left)) / r.width - 1;
      ty = 1 - (2 * (e.clientY - r.top)) / r.height;
    }
    function reset() {
      tx = ty = 0;
    }
    spin.current = () => {
      if (enabled && !reduce.matches) target += Math.PI * 2;
    };
    const resize = new ResizeObserver(() => {
      const w = node.clientWidth,
        h = node.clientHeight;
      if (!w || !h) return;
      scale = Math.min(w / 245, h / 125);
      camera.aspect = w / h;
      camera.fov = MathUtils.radToDeg(2 * Math.atan(h / 1000));
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      draw();
    });
    resize.observe(node);
    const observe = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observe.observe(node);
    reduce.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    hero.addEventListener("pointermove", move);
    hero.addEventListener("pointerleave", reset);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      observe.disconnect();
      reduce.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
      hero.removeEventListener("pointermove", move);
      hero.removeEventListener("pointerleave", reset);
      renderer.domElement.remove();
    };
  }, [enabled]);
  const prev = useRef(period);
  useEffect(() => {
    if (period !== prev.current) spin.current();
    prev.current = period;
  }, [period]);
  return (
    <div ref={host} className="coinStage" aria-hidden="true">
      <i />
      <i />
      <i />
    </div>
  );
}
