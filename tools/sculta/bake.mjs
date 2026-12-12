// Offline authoring only. Usage: node tools/sculta/bake.mjs /path/to/sculta
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const folder = dirname(fileURLToPath(import.meta.url));
const cli = resolve(process.argv[2] || '../sculta', 'bin/sculta.mjs');
const dir = mkdtempSync(join(tmpdir(), 'hack-city-meshes-'));
const parts = {};
try {
  for (const file of readdirSync(folder).filter(x => x.endsWith('.sculta')).sort()) {
    const name = file.slice(0, -7);
    const out = join(dir, name + '.obj');
    const report = execFileSync(process.execPath, [cli, 'eval', '--strict', '--out', out, join(folder, file)], { encoding: 'utf8' });
    if (!report.includes('WT=ok NM=0 B=0')) throw new Error('Non-watertight mesh: ' + name);
    console.log(report.trim());
    const points = [], faces = [];
    for (const line of readFileSync(out, 'utf8').split('\n')) {
      const words = line.trim().split(/\s+/);
      if (words[0] === 'v') {
        const [x,y,z] = words.slice(1).map(Number);
        // Sculta Z-up -> Three Y-up, preserving winding.
        points.push([x,z,-y]);
      } else if (words[0] === 'f') {
        const ids = words.slice(1).map(x => Number(x.split('/')[0])-1);
        for (let i=1;i<ids.length-1;i++) faces.push(...points[ids[0]], ...points[ids[i]], ...points[ids[i+1]]);
      }
    }
    if (!faces.length || !faces.every(Number.isFinite)) throw new Error('Invalid export ' + name);
    let volume = 0;
    for(let i=0;i<faces.length;i+=9) {
      const [ax,ay,az,bx,by,bz,cx,cy,cz]=faces.slice(i,i+9);
      const u=[bx-ax,by-ay,bz-az], v=[cx-ax,cy-ay,cz-az];
      const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
      if(Math.hypot(...n)<1e-7) throw new Error('Degenerate triangle: '+name);
      volume+=(ax*n[0]+ay*n[1]+az*n[2])/6;
    }
    if(volume<=0) throw new Error('Inverted mesh: '+name);
    parts[name] = faces.map(x=>Math.round(x*100000)/100000);
  }
  writeFileSync(resolve(folder, '../../src/game/sculptedMeshes.generated.ts'),
    '// Generated from original Sculta-Pipe models by tools/sculta/bake.mjs. Do not edit.\n' +
    'export const sculptedPositions = ' + JSON.stringify(parts,null,0) + ';\n');
} finally { rmSync(dir, { recursive: true, force: true }); }
