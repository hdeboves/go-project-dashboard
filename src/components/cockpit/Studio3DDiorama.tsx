"use client";

import { ChevronDown, ChevronUp, RotateCcw, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

interface StudioTaskBubble {
  tache: string;
  owner: string | null;
  status: string;
}

interface Studio3DDioramaProps {
  projectName: string;
  codeProjet: string;
  tasksPct: number;
  doneTasks: number;
  totalTasks: number;
  pendingInvoices: number;
  tasks: StudioTaskBubble[];
}

interface WorkerAgent {
  id: number;
  name: string;
  role: string;
  shirt: string;
  shirtDark: string;
  hair: string;
  skin: string;
  accessory: "headset" | "beanie" | "glasses" | "cap";
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  z: number;
  vz: number;
  facing: number;
  state: "typing" | "walking" | "coffee" | "board" | "celebrating";
  stateTimer: number;
  targetX: number;
  targetY: number;
  bubble: string;
  bubbleTimer: number;
  blinkOffset: number;
}

interface SparkleParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  color: string;
}

const DEFAULT_ROSTER: Array<{
  name: string;
  role: string;
  shirt: string;
  shirtDark: string;
  hair: string;
  skin: string;
  accessory: WorkerAgent["accessory"];
  homeX: number;
  homeY: number;
}> = [
  {
    name: "Paul",
    role: "Prod",
    shirt: "#6366f1",
    shirtDark: "#4338ca",
    hair: "#3b2f2f",
    skin: "#fde2c8",
    accessory: "headset",
    homeX: 1.55,
    homeY: 1.85,
  },
  {
    name: "Hugo",
    role: "Direction",
    shirt: "#10b981",
    shirtDark: "#047857",
    hair: "#5c4033",
    skin: "#f9d5b8",
    accessory: "glasses",
    homeX: 3.55,
    homeY: 1.85,
  },
  {
    name: "Créa",
    role: "Design",
    shirt: "#8b5cf6",
    shirtDark: "#6d28d9",
    hair: "#27272a",
    skin: "#f6c9a5",
    accessory: "beanie",
    homeX: 5.55,
    homeY: 1.85,
  },
  {
    name: "Dev",
    role: "Studio",
    shirt: "#f59e0b",
    shirtDark: "#b45309",
    hair: "#4a3728",
    skin: "#fde2c8",
    accessory: "cap",
    homeX: 2.4,
    homeY: 4.35,
  },
];

function shortBubble(text: string, maxLen = 19): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export function Studio3DDiorama({
  projectName,
  codeProjet,
  tasksPct,
  doneTasks,
  totalTasks,
  pendingInvoices,
  tasks,
}: Studio3DDioramaProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Compact/collapsed by default on Google Project Hub so priorities & tasks stay above the fold
  const [collapsed, setCollapsed] = useState(true);
  void codeProjet;
  const [yaw, setYaw] = useState(0);
  const yawRef = useRef(0);
  const draggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragStartYawRef = useRef(0);
  const workersRef = useRef<WorkerAgent[]>([]);
  const particlesRef = useRef<SparkleParticle[]>([]);

  const bubblePool = useMemo(() => {
    const taskLabels = tasks
      .map((t) => shortBubble(t.tache))
      .filter((s) => s.length > 0);
    const base = [
      ...taskLabels.map((l) => `💻 ${l}`),
      ...(pendingInvoices > 0
        ? [`📄 ${pendingInvoices} fact. à valider`]
        : ["📄 Compta OK ✓"]),
      `🚀 ${tasksPct}% accompli`,
      "☕ Espresso studio",
      "🎬 Prep Weekly",
      "✨ En prod !",
    ];
    return base;
  }, [tasks, pendingInvoices, tasksPct]);

  const rosterNames = useMemo(() => {
    const uniqueOwners = Array.from(
      new Set(
        tasks
          .map((t) => (t.owner ?? "").trim().split(/\s+/)[0])
          .filter((n) => n.length >= 2)
      )
    );
    return DEFAULT_ROSTER.map((preset, idx) => ({
      ...preset,
      name: uniqueOwners[idx] ?? preset.name,
    }));
  }, [tasks]);

  useEffect(() => {
    yawRef.current = yaw;
  }, [yaw]);

  useEffect(() => {
    workersRef.current = rosterNames.map((r, idx) => ({
      id: idx,
      name: r.name,
      role: r.role,
      shirt: r.shirt,
      shirtDark: r.shirtDark,
      hair: r.hair,
      skin: r.skin,
      accessory: r.accessory,
      homeX: r.homeX,
      homeY: r.homeY,
      x: r.homeX,
      y: r.homeY,
      z: 0,
      vz: 0,
      facing: 0,
      state: "typing",
      stateTimer: 3 + idx * 2.1,
      targetX: r.homeX,
      targetY: r.homeY,
      bubble: bubblePool[idx % bubblePool.length] ?? "💻 En prod !",
      bubbleTimer: idx === 0 ? 4.5 : 1.5 + idx * 2.5,
      blinkOffset: idx * 1.37,
    }));
  }, [rosterNames, bubblePool]);

  useEffect(() => {
    if (collapsed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let lastTime = performance.now();

    const ROOM_W = 7.4;
    const ROOM_D = 5.6;

    function getProjection(width: number, height: number) {
      const angle = (Math.PI / 4) + yawRef.current;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const scale = Math.min(width / 12.6, height / 6.8);
      const cx = width * 0.5;
      const cy = height * 0.57;

      const project = (x: number, y: number, z: number) => {
        const dx = x - ROOM_W / 2;
        const dy = y - ROOM_D / 2;
        const rx = dx * cosA - dy * sinA;
        const ry = dx * sinA + dy * cosA;
        return {
          sx: cx + rx * scale * 1.12,
          sy: cy + ry * scale * 0.56 - z * scale * 0.92,
          depth: ry,
        };
      };

      return { project, scale };
    }

    function drawPoly(
      pts: Array<{ sx: number; sy: number }>,
      fill: string,
      stroke?: string,
      lineWidth = 1
    ) {
      if (!ctx) return;
      ctx.beginPath();
      ctx.moveTo(pts[0].sx, pts[0].sy);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].sx, pts[i].sy);
      }
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        ctx.stroke();
      }
    }

    function drawBox(
      project: (x: number, y: number, z: number) => {
        sx: number;
        sy: number;
        depth: number;
      },
      x: number,
      y: number,
      z: number,
      w: number,
      d: number,
      h: number,
      colors: { top: string; left: string; right: string; stroke?: string }
    ) {
      const p100 = project(x + w, y, z);
      const p110 = project(x + w, y + d, z);
      const p010 = project(x, y + d, z);
      const p001 = project(x, y, z + h);
      const p101 = project(x + w, y, z + h);
      const p111 = project(x + w, y + d, z + h);
      const p011 = project(x, y + d, z + h);

      // Left/front-left face
      drawPoly([p010, p110, p111, p011], colors.left, colors.stroke, 0.7);
      // Right/front-right face
      drawPoly([p100, p110, p111, p101], colors.right, colors.stroke, 0.7);
      // Top face
      drawPoly([p001, p101, p111, p011], colors.top, colors.stroke, 0.7);
    }

    function drawDeskStation(
      project: (x: number, y: number, z: number) => {
        sx: number;
        sy: number;
        depth: number;
      },
      x: number,
      y: number,
      dark: boolean,
      glowColor: string,
      t: number
    ) {
      // Desk legs
      const legCol = dark
        ? { top: "#27272a", left: "#18181b", right: "#1f1f23" }
        : { top: "#94a3b8", left: "#64748b", right: "#475569" };
      drawBox(project, x + 0.05, y + 0.05, 0, 0.08, 0.08, 0.62, legCol);
      drawBox(project, x + 1.15, y + 0.05, 0, 0.08, 0.08, 0.62, legCol);
      drawBox(project, x + 0.05, y + 0.56, 0, 0.08, 0.08, 0.62, legCol);
      drawBox(project, x + 1.15, y + 0.56, 0, 0.08, 0.08, 0.62, legCol);

      // Desk tabletop
      drawBox(
        project,
        x,
        y,
        0.62,
        1.28,
        0.68,
        0.09,
        dark
          ? {
              top: "#2e313d",
              left: "#1f222c",
              right: "#252834",
              stroke: "rgba(255,255,255,0.06)",
            }
          : {
              top: "#f3e5d0",
              left: "#d9c2a3",
              right: "#c7ad8a",
              stroke: "rgba(15,23,42,0.08)",
            }
      );

      // Monitor stand + glowing screen
      drawBox(project, x + 0.56, y + 0.14, 0.71, 0.16, 0.12, 0.16, legCol);
      const pulse = 0.78 + 0.22 * Math.sin(t * 2.4 + x);
      drawBox(project, x + 0.28, y + 0.1, 0.85, 0.72, 0.07, 0.44, {
        top: dark ? "#3f3f46" : "#334155",
        left: glowColor,
        right: dark ? "#18181b" : "#1e293b",
      });

      // Soft monitor glow halo on desk
      if (ctx) {
        const screenCenter = project(x + 0.64, y + 0.32, 0.72);
        const grad = ctx.createRadialGradient(
          screenCenter.sx,
          screenCenter.sy,
          2,
          screenCenter.sx,
          screenCenter.sy,
          28
        );
        grad.addColorStop(0, `${glowColor}${Math.round(pulse * 55).toString(16).padStart(2, "0")}`);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(screenCenter.sx, screenCenter.sy, 28, 0, Math.PI * 2);
        ctx.fill();
      }

      // Tiny keyboard + coffee mug
      drawBox(project, x + 0.38, y + 0.4, 0.71, 0.48, 0.18, 0.03, {
        top: dark ? "#52525b" : "#e2e8f0",
        left: "#3f3f46",
        right: "#27272a",
      });
      drawBox(project, x + 1.02, y + 0.36, 0.71, 0.13, 0.13, 0.14, {
        top: "#fef3c7",
        left: "#f59e0b",
        right: "#d97706",
      });
    }

    function drawPlant(
      project: (x: number, y: number, z: number) => {
        sx: number;
        sy: number;
        depth: number;
      },
      scale: number,
      x: number,
      y: number,
      t: number
    ) {
      if (!ctx) return;
      // Terracotta pot
      drawBox(project, x, y, 0, 0.44, 0.44, 0.38, {
        top: "#7c4a32",
        left: "#d97757",
        right: "#b85d3f",
      });
      const sway = Math.sin(t * 1.8 + x) * 1.4;
      const leaves = [
        { ox: 0.22, oy: 0.22, oz: 0.62, r: 0.22, c: "#10b981" },
        { ox: 0.08, oy: 0.15, oz: 0.52, r: 0.17, c: "#059669" },
        { ox: 0.35, oy: 0.28, oz: 0.54, r: 0.18, c: "#34d399" },
        { ox: 0.2, oy: 0.35, oz: 0.72, r: 0.16, c: "#22c55e" },
      ];
      for (const leaf of leaves) {
        const p = project(x + leaf.ox, y + leaf.oy, leaf.oz);
        ctx.fillStyle = leaf.c;
        ctx.beginPath();
        ctx.arc(p.sx + sway, p.sy, leaf.r * scale * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function drawCoffeeBar(
      project: (x: number, y: number, z: number) => {
        sx: number;
        sy: number;
        depth: number;
      },
      scale: number,
      x: number,
      y: number,
      dark: boolean,
      t: number
    ) {
      if (!ctx) return;
      drawBox(
        project,
        x,
        y,
        0,
        1.15,
        0.62,
        0.74,
        dark
          ? { top: "#323644", left: "#1c1f28", right: "#242834" }
          : { top: "#e7d7c1", left: "#c4ad91", right: "#b3997c" }
      );
      // Espresso machine
      drawBox(project, x + 0.18, y + 0.12, 0.74, 0.42, 0.34, 0.44, {
        top: "#ef4444",
        left: "#dc2626",
        right: "#991b1b",
      });
      // Rising steam puffs
      for (let i = 0; i < 3; i++) {
        const phase = (t * 0.7 + i * 0.33) % 1;
        const sp = project(
          x + 0.4 + Math.sin(t * 2 + i) * 0.04,
          y + 0.3,
          1.22 + phase * 0.45
        );
        ctx.fillStyle = dark
          ? `rgba(255,255,255,${(1 - phase) * 0.28})`
          : `rgba(100,116,139,${(1 - phase) * 0.25})`;
        ctx.beginPath();
        ctx.arc(sp.sx, sp.sy, (2.2 + phase * 3.5) * (scale / 38), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function drawCuteWorker(
      project: (x: number, y: number, z: number) => {
        sx: number;
        sy: number;
        depth: number;
      },
      scale: number,
      w: WorkerAgent,
      dark: boolean,
      t: number
    ) {
      if (!ctx) return;
      const bounce =
        w.state === "walking"
          ? Math.abs(Math.sin(t * 11 + w.id)) * 0.1
          : Math.sin(t * 3.4 + w.id * 1.5) * 0.03;
      const zBase = w.z + bounce;

      // Ground contact shadow
      const shadow = project(w.x, w.y, 0.01);
      ctx.fillStyle = dark ? "rgba(0,0,0,0.45)" : "rgba(15,23,42,0.16)";
      ctx.beginPath();
      ctx.ellipse(
        shadow.sx,
        shadow.sy,
        scale * 0.24,
        scale * 0.12,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Cute stubby legs
      const legSwing =
        w.state === "walking" ? Math.sin(t * 11 + w.id) * 0.08 : 0;
      const footL = project(w.x - 0.09, w.y + legSwing, zBase + 0.12);
      const footR = project(w.x + 0.09, w.y - legSwing, zBase + 0.12);
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.arc(footL.sx, footL.sy, scale * 0.08, 0, Math.PI * 2);
      ctx.arc(footR.sx, footR.sy, scale * 0.08, 0, Math.PI * 2);
      ctx.fill();

      // Rounded chibi hoodie body
      const bodyPos = project(w.x, w.y, zBase + 0.36);
      const bodyW = scale * 0.24;
      const bodyH = scale * 0.28;
      const grad = ctx.createLinearGradient(
        bodyPos.sx - bodyW,
        bodyPos.sy - bodyH,
        bodyPos.sx + bodyW,
        bodyPos.sy + bodyH
      );
      grad.addColorStop(0, w.shirt);
      grad.addColorStop(1, w.shirtDark);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(
        bodyPos.sx - bodyW,
        bodyPos.sy - bodyH * 0.65,
        bodyW * 2,
        bodyH * 1.45,
        bodyW * 0.8
      );
      ctx.fill();

      // Cute animated arms (typing or waving!)
      const armWave =
        w.state === "celebrating"
          ? -scale * 0.22 + Math.sin(t * 18) * 3
          : w.state === "typing"
            ? Math.sin(t * 16 + w.id) * 2.2
            : Math.sin(t * 6 + w.id) * 1.5;
      ctx.fillStyle = w.shirt;
      ctx.beginPath();
      ctx.arc(
        bodyPos.sx - bodyW * 0.95,
        bodyPos.sy + armWave * 0.5,
        scale * 0.075,
        0,
        Math.PI * 2
      );
      ctx.arc(
        bodyPos.sx + bodyW * 0.95,
        bodyPos.sy - armWave * 0.5,
        scale * 0.075,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Big adorable chibi head
      const headPos = project(w.x, w.y, zBase + 0.78);
      const headR = scale * 0.25;
      ctx.fillStyle = w.skin;
      ctx.beginPath();
      ctx.arc(headPos.sx, headPos.sy, headR, 0, Math.PI * 2);
      ctx.fill();

      // Hair cap
      ctx.fillStyle = w.hair;
      ctx.beginPath();
      ctx.arc(
        headPos.sx,
        headPos.sy - headR * 0.14,
        headR * 1.03,
        Math.PI * 1.04,
        Math.PI * 1.96
      );
      ctx.fill();

      // Cute accessories
      if (w.accessory === "headset") {
        ctx.strokeStyle = "#818cf8";
        ctx.lineWidth = Math.max(1.5, scale * 0.05);
        ctx.beginPath();
        ctx.arc(headPos.sx, headPos.sy - headR * 0.05, headR * 1.12, Math.PI * 1.05, Math.PI * 1.95);
        ctx.stroke();
        ctx.fillStyle = "#4f46e5";
        ctx.beginPath();
        ctx.arc(headPos.sx - headR * 1.06, headPos.sy + headR * 0.05, headR * 0.25, 0, Math.PI * 2);
        ctx.arc(headPos.sx + headR * 1.06, headPos.sy + headR * 0.05, headR * 0.25, 0, Math.PI * 2);
        ctx.fill();
      } else if (w.accessory === "beanie") {
        ctx.fillStyle = "#a78bfa";
        ctx.beginPath();
        ctx.arc(headPos.sx, headPos.sy - headR * 0.28, headR * 0.98, Math.PI, 0);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(headPos.sx, headPos.sy - headR * 1.22, headR * 0.24, 0, Math.PI * 2);
        ctx.fill();
      } else if (w.accessory === "cap") {
        ctx.fillStyle = "#f59e0b";
        ctx.beginPath();
        ctx.arc(headPos.sx, headPos.sy - headR * 0.24, headR * 1.02, Math.PI, 0);
        ctx.fill();
        ctx.fillRect(headPos.sx - headR * 0.2, headPos.sy - headR * 0.35, headR * 1.35, headR * 0.2);
      }

      // Expressive blinking eyes + rosy cheeks
      const blinking = Math.sin(t * 1.4 + w.blinkOffset) > 0.975;
      ctx.fillStyle = "#18181b";
      if (blinking) {
        ctx.fillRect(headPos.sx - headR * 0.42, headPos.sy + headR * 0.06, headR * 0.26, 1.4);
        ctx.fillRect(headPos.sx + headR * 0.16, headPos.sy + headR * 0.06, headR * 0.26, 1.4);
      } else {
        ctx.beginPath();
        ctx.arc(headPos.sx - headR * 0.3, headPos.sy + headR * 0.06, headR * 0.13, 0, Math.PI * 2);
        ctx.arc(headPos.sx + headR * 0.3, headPos.sy + headR * 0.06, headR * 0.13, 0, Math.PI * 2);
        ctx.fill();
        // Tiny eye shine
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(headPos.sx - headR * 0.33, headPos.sy + headR * 0.02, headR * 0.045, 0, Math.PI * 2);
        ctx.arc(headPos.sx + headR * 0.27, headPos.sy + headR * 0.02, headR * 0.045, 0, Math.PI * 2);
        ctx.fill();
      }

      // Rosy cheeks
      ctx.fillStyle = "rgba(244, 114, 182, 0.45)";
      ctx.beginPath();
      ctx.ellipse(headPos.sx - headR * 0.54, headPos.sy + headR * 0.24, headR * 0.16, headR * 0.09, 0, 0, Math.PI * 2);
      ctx.ellipse(headPos.sx + headR * 0.54, headPos.sy + headR * 0.24, headR * 0.16, headR * 0.09, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tiny happy smile
      ctx.strokeStyle = "#52525b";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(headPos.sx, headPos.sy + headR * 0.2, headR * 0.16, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();

      // Glasses accessory
      if (w.accessory === "glasses") {
        ctx.strokeStyle = "#3f3f46";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(headPos.sx - headR * 0.3, headPos.sy + headR * 0.06, headR * 0.22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(headPos.sx + headR * 0.3, headPos.sy + headR * 0.06, headR * 0.22, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Name pill below character
      ctx.font = "600 10px ui-sans-serif, system-ui, sans-serif";
      const nameW = ctx.measureText(w.name).width + 10;
      const pillY = shadow.sy + 5;
      ctx.fillStyle = dark ? "rgba(17,18,22,0.84)" : "rgba(255,255,255,0.9)";
      ctx.strokeStyle = dark ? "rgba(255,255,255,0.12)" : "rgba(15,23,42,0.1)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(shadow.sx - nameW / 2, pillY, nameW, 15, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = dark ? "#e4e4e7" : "#18181b";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(w.name, shadow.sx, pillY + 7.5);

      // Cute floating speech bubble
      if (w.bubble && w.bubbleTimer > 0) {
        const alpha = Math.min(1, w.bubbleTimer * 2);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = "600 10.5px ui-sans-serif, system-ui, sans-serif";
        const bw = ctx.measureText(w.bubble).width + 14;
        const bh = 20;
        const bx = headPos.sx - bw / 2;
        const by = headPos.sy - headR - 26;
        ctx.fillStyle = dark ? "#1d202b" : "#ffffff";
        ctx.strokeStyle = dark
          ? "rgba(129,140,248,0.4)"
          : "rgba(79,70,229,0.22)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 9);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = dark ? "#f4f4f5" : "#18181b";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(w.bubble, headPos.sx, by + bh / 2);
        ctx.restore();
      }
    }

    function updateWorkers(dt: number) {
      for (const w of workersRef.current) {
        // Vertical jump physics
        if (w.z > 0 || w.vz !== 0) {
          w.z += w.vz * dt;
          w.vz -= 12 * dt;
          if (w.z <= 0) {
            w.z = 0;
            w.vz = 0;
            if (w.state === "celebrating") {
              w.state = "typing";
            }
          }
        }

        if (w.bubbleTimer > 0) {
          w.bubbleTimer -= dt;
        }

        w.stateTimer -= dt;
        if (w.state === "walking") {
          const dx = w.targetX - w.x;
          const dy = w.targetY - w.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 0.08) {
            w.x = w.targetX;
            w.y = w.targetY;
            w.state =
              Math.hypot(w.x - 6.1, w.y - 3.9) < 0.8 ? "coffee" : "typing";
            w.stateTimer = 3.5 + Math.random() * 4;
            if (w.state === "coffee") {
              w.bubble = "☕ Pause espresso";
              w.bubbleTimer = 3.2;
            }
          } else {
            const speed = 1.15;
            w.x += (dx / dist) * speed * dt;
            w.y += (dy / dist) * speed * dt;
          }
        } else if (w.stateTimer <= 0) {
          const roll = Math.random();
          if (roll < 0.22 && w.state !== "coffee") {
            // Walk to coffee bar
            w.state = "walking";
            w.targetX = 5.9 + (Math.random() - 0.5) * 0.4;
            w.targetY = 3.95 + (Math.random() - 0.5) * 0.3;
          } else if (roll < 0.55) {
            // Return to desk and pop a fresh live task bubble
            w.state = "walking";
            w.targetX = w.homeX;
            w.targetY = w.homeY;
            w.bubble =
              bubblePool[Math.floor(Math.random() * bubblePool.length)] ??
              "💻 En prod !";
            w.bubbleTimer = 4.2;
          } else {
            w.state = "typing";
            w.stateTimer = 4 + Math.random() * 4;
            if (Math.random() < 0.65) {
              w.bubble =
                bubblePool[Math.floor(Math.random() * bubblePool.length)] ??
                "✨ Focus";
              w.bubbleTimer = 3.8;
            }
          }
        }
      }

      // Update sparkle particles
      particlesRef.current = particlesRef.current
        .map((p) => ({
          ...p,
          x: p.x + p.vx * dt,
          y: p.y + p.vy * dt,
          z: p.z + p.vz * dt,
          vz: p.vz - 2.2 * dt,
          life: p.life - dt,
        }))
        .filter((p) => p.life > 0);
    }

    function render(now: number) {
      if (!canvas || !ctx) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const t = now / 1000;

      if (!reducedMotion && !document.hidden) {
        updateWorkers(dt);
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(300, Math.round(rect.width));
      const height = Math.max(200, Math.round(rect.height));
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const dark = document.documentElement.classList.contains("dark");
      const { project, scale } = getProjection(width, height);

      // 1. Studio 3D Floor Slab
      drawBox(
        project,
        0,
        0,
        -0.28,
        ROOM_W,
        ROOM_D,
        0.28,
        dark
          ? {
              top: "#181a22",
              left: "#101118",
              right: "#13151d",
              stroke: "rgba(255,255,255,0.06)",
            }
          : {
              top: "#faf8f5",
              left: "#e2e8f0",
              right: "#cbd5e1",
              stroke: "rgba(15,23,42,0.06)",
            }
      );

      // Subtle isometric floor grid
      ctx.strokeStyle = dark
        ? "rgba(255,255,255,0.035)"
        : "rgba(15,23,42,0.04)";
      ctx.lineWidth = 1;
      for (let gx = 1; gx < ROOM_W; gx += 1) {
        const a = project(gx, 0, 0);
        const b = project(gx, ROOM_D, 0);
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();
      }
      for (let gy = 1; gy < ROOM_D; gy += 1) {
        const a = project(0, gy, 0);
        const b = project(ROOM_W, gy, 0);
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();
      }

      // Cozy center studio rug
      drawPoly(
        [
          project(1.7, 2.9, 0.01),
          project(4.7, 2.9, 0.01),
          project(4.7, 4.9, 0.01),
          project(1.7, 4.9, 0.01),
        ],
        dark ? "rgba(99, 102, 241, 0.14)" : "rgba(99, 102, 241, 0.09)",
        dark ? "rgba(129, 140, 248, 0.25)" : "rgba(79, 70, 229, 0.18)",
        1
      );

      // 2. Back Architectural Walls
      // Back wall (y = 0)
      drawPoly(
        [
          project(0, 0, 0),
          project(ROOM_W, 0, 0),
          project(ROOM_W, 0, 2.35),
          project(0, 0, 2.35),
        ],
        dark ? "#13151d" : "#f1f5f9",
        dark ? "rgba(255,255,255,0.07)" : "rgba(15,23,42,0.08)",
        1
      );
      // Left wall (x = 0)
      drawPoly(
        [
          project(0, 0, 0),
          project(0, ROOM_D, 0),
          project(0, ROOM_D, 2.35),
          project(0, 0, 2.35),
        ],
        dark ? "#10121a" : "#e9eef5",
        dark ? "rgba(255,255,255,0.07)" : "rgba(15,23,42,0.08)",
        1
      );

      // Glowing Neon "GO" Studio Sign on left wall
      const signCenter = project(0.06, 2.55, 1.45);
      ctx.save();
      ctx.font = `800 ${Math.max(12, Math.round(scale * 0.42))}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillStyle = dark ? "#818cf8" : "#4f46e5";
      ctx.shadowColor = "rgba(99, 102, 241, 0.85)";
      ctx.shadowBlur = dark ? 14 : 6;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("GO", signCenter.sx, signCenter.sy);
      ctx.restore();

      // Live Project Progress Screen on back wall
      drawPoly(
        [
          project(2.5, 0.04, 1.05),
          project(4.9, 0.04, 1.05),
          project(4.9, 0.04, 1.98),
          project(2.5, 0.04, 1.98),
        ],
        dark ? "#090a0f" : "#1e1b4b",
        dark ? "rgba(129,140,248,0.45)" : "rgba(79,70,229,0.5)",
        1.2
      );
      const boardMid = project(3.7, 0.06, 1.6);
      ctx.save();
      ctx.font = "700 10px ui-monospace, monospace";
      ctx.fillStyle = "#a5b4fc";
      ctx.textAlign = "center";
      ctx.fillText(`CP ${codeProjet} · ${tasksPct}%`, boardMid.sx, boardMid.sy - 2);
      // Mini progress bar on screen
      const barLeft = project(2.85, 0.06, 1.28);
      const barRight = project(4.55, 0.06, 1.28);
      const barFill = project(
        2.85 + ((4.55 - 2.85) * Math.max(6, tasksPct)) / 100,
        0.06,
        1.28
      );
      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(barLeft.sx, barLeft.sy);
      ctx.lineTo(barRight.sx, barRight.sy);
      ctx.stroke();
      ctx.strokeStyle = "#34d399";
      ctx.beginPath();
      ctx.moveTo(barLeft.sx, barLeft.sy);
      ctx.lineTo(barFill.sx, barFill.sy);
      ctx.stroke();
      ctx.restore();

      // 3. Depth-sorted scene objects (Desks, Plants, Coffee bar, Cute Workers!)
      const renderables: Array<{ depth: number; draw: () => void }> = [
        {
          depth: project(0.4, 0.4, 0).depth,
          draw: () => drawPlant(project, scale, 0.25, 0.25, t),
        },
        {
          depth: project(1.55, 1.15, 0).depth,
          draw: () => drawDeskStation(project, 0.9, 0.72, dark, "#6366f1", t),
        },
        {
          depth: project(3.55, 1.15, 0).depth,
          draw: () => drawDeskStation(project, 2.9, 0.72, dark, "#10b981", t),
        },
        {
          depth: project(5.55, 1.15, 0).depth,
          draw: () => drawDeskStation(project, 4.9, 0.72, dark, "#8b5cf6", t),
        },
        {
          depth: project(2.4, 3.65, 0).depth,
          draw: () => drawDeskStation(project, 1.75, 3.3, dark, "#f59e0b", t),
        },
        {
          depth: project(6.3, 3.8, 0).depth,
          draw: () => drawCoffeeBar(project, scale, 5.75, 3.45, dark, t),
        },
        {
          depth: project(6.7, 0.4, 0).depth,
          draw: () => drawPlant(project, scale, 6.65, 0.32, t + 1.2),
        },
        {
          depth: project(0.5, 4.8, 0).depth,
          draw: () => drawPlant(project, scale, 0.35, 4.7, t + 2.4),
        },
      ];

      for (const worker of workersRef.current) {
        renderables.push({
          depth: project(worker.x, worker.y, 0).depth + 0.05,
          draw: () => drawCuteWorker(project, scale, worker, dark, t),
        });
      }

      renderables.sort((a, b) => a.depth - b.depth);
      for (const item of renderables) {
        item.draw();
      }

      // 4. Sparkle particles
      for (const p of particlesRef.current) {
        const sp = project(p.x, p.y, p.z);
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(sp.sx, sp.sy, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
      if (!reducedMotion) {
        rafId = requestAnimationFrame(render);
      }
    }

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [collapsed, codeProjet, tasksPct, bubblePool]);

  function handleCanvasClick(e: React.MouseEvent<HTMLCanvasElement>) {
    if (Math.abs(e.clientX - dragStartXRef.current) > 6) return;
    // Make a random or nearest worker jump joyfully with sparkles!
    const workers = workersRef.current;
    if (workers.length === 0) return;
    const chosen = workers[Math.floor(Math.random() * workers.length)];
    chosen.vz = 4.4;
    chosen.state = "celebrating";
    chosen.bubble = "✨ Let's go !";
    chosen.bubbleTimer = 2.6;

    const colors = ["#818cf8", "#34d399", "#fbbf24", "#f472b6"];
    for (let i = 0; i < 8; i++) {
      particlesRef.current.push({
        x: chosen.x,
        y: chosen.y,
        z: 1.0,
        vx: (Math.random() - 0.5) * 2.2,
        vy: (Math.random() - 0.5) * 2.2,
        vz: 1.4 + Math.random() * 1.8,
        life: 0.75 + Math.random() * 0.35,
        color: colors[i % colors.length],
      });
    }
  }

  return (
    <section
      data-testid="cockpit-studio-3d"
      className="go-card overflow-hidden rounded-2xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 px-5 py-3 dark:border-white/[0.06]">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-2xs">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-xs font-bold tracking-tight text-zinc-950 dark:text-white">
              Studio 3D en direct · {projectName}
            </h2>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/12 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_5px_rgba(16,185,129,0.8)]" />
            {rosterNames.length} en prod · {doneTasks}/{totalTasks}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {!collapsed && yaw !== 0 && (
            <button
              type="button"
              onClick={() => setYaw(0)}
              title="Recentrer la vue 3D"
              className="go-tactile inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-50 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-zinc-300"
            >
              <RotateCcw className="h-3 w-3" />
              Recentrer
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="go-tactile inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-50 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-zinc-300 dark:hover:bg-white/[0.08]"
          >
            {collapsed ? (
              <>
                Afficher le studio
                <ChevronDown className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                Réduire
                <ChevronUp className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="relative select-none bg-gradient-to-b from-indigo-500/[0.03] to-transparent dark:from-indigo-500/[0.06] dark:to-transparent">
          <canvas
            ref={canvasRef}
            onPointerDown={(e) => {
              draggingRef.current = true;
              dragStartXRef.current = e.clientX;
              dragStartYawRef.current = yawRef.current;
              (e.currentTarget as HTMLCanvasElement).setPointerCapture(
                e.pointerId
              );
            }}
            onPointerMove={(e) => {
              if (!draggingRef.current) return;
              const delta = (e.clientX - dragStartXRef.current) * 0.0055;
              const clamped = Math.max(
                -0.42,
                Math.min(0.42, dragStartYawRef.current + delta)
              );
              setYaw(clamped);
            }}
            onPointerUp={() => {
              draggingRef.current = false;
            }}
            onClick={handleCanvasClick}
            aria-label={`Espace de travail 3D illustrant la production du projet ${projectName}`}
            className="h-[230px] w-full cursor-grab active:cursor-grabbing sm:h-[255px]"
          />
          <p className="pointer-events-none absolute right-3 bottom-2 rounded-md bg-white/80 px-2 py-0.5 font-mono text-[11px] text-slate-600 backdrop-blur-xs dark:bg-black/50 dark:text-slate-300">
            Glisser pour pivoter · Cliquer pour encourager l&apos;équipe
          </p>
        </div>
      )}
    </section>
  );
}
