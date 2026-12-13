# Tamagotchi 3D Hover Viewer

A transparent React Three Fiber viewer using the supplied `tamagotchi.glb`.

## Interaction

Move the mouse over the viewer to tilt the model horizontally and vertically. No click, drag, or mouse button hold is required. When the pointer leaves the viewer, the model eases back to its neutral pose.

## Run locally

Requires Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

The GLB is served from `public/assets/tamagotchi.glb`.
