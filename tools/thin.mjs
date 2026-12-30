// Fewer triangles for tools/people.py: folder with v (position, picture place, normal: 8 floats a point), i (triangles), k (1 = keep the point); writes o.
import { readFileSync, writeFileSync } from 'fs'; import { MeshoptSimplifier as M } from 'meshoptimizer';
const [d, want] = process.argv.slice(2), b = (n) => readFileSync(`${d}/${n}`), f = (x) => x.buffer.slice(x.byteOffset, x.byteOffset + x.length), V = new Float32Array(f(b('v'))), I = new Uint32Array(f(b('i'))), K = new Uint8Array(f(b('k'))), n = V.length / 8, P = new Float32Array(n * 3), A = new Float32Array(n * 5);
for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) P[i * 3 + k] = V[i * 8 + k]; for (let k = 0; k < 5; k++) A[i * 5 + k] = V[i * 8 + 3 + k]; }
await M.ready; M.useExperimentalFeatures = true; const [o] = M.simplifyWithAttributes(I, P, 3, A, 5, [1, 1, 1, 1, 1], K, want * 3, 1); writeFileSync(`${d}/o`, o);
