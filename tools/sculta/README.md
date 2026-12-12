# Hack City offline mesh authoring
Original low-poly vehicle, clothing, boot and architectural shell designs are authored in Sculta-Pipe and baked into the game's TypeScript mesh data. The Sculta engine is only an offline authoring tool; the browser uses Three.js and does not download the Sculta engine.
 
Regenerate using the Sculta checkout at commit `379a724` (or a compatible version):

```sh
git clone https://github.com/wrong-nebula/sculta.git ../sculta
node tools/sculta/bake.mjs ../sculta
```

The script requires strict manifold exports for every asset, converts Z-up OBJ geometry to Y-up, triangulates the convex faces, and emits deterministic position arrays. The game computes flat bevel normals once for each mesh type and scales reusable geometry to fit the original collision bounds. Original character rigs, car wheel pivots and gameplay remain intact.
