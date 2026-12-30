import * as THREE from 'three';

interface One { s: THREE.Sprite; c: HTMLCanvasElement; t: THREE.CanvasTexture; left: number; at: () => { x: number; y: number; z: number } | null }
/** Speech bubbles above heads: at most three, each a small picture that is drawn again only when somebody says something new. */
export class Bubbles {
  group = new THREE.Group(); private all: One[] = []; /** the last words, for the tests */ last = '';
  say(text: string, at: One['at'], sec = 2.6) {
    this.last = text; let o = this.all.find((q) => q.left <= 0); if (!o && this.all.length < 3) { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false })); s.renderOrder = 5; o = { s, c, t, left: 0, at }; this.all.push(o); this.group.add(s); }
    o ??= this.all.reduce((a, b) => (b.left < a.left ? b : a)); o.at = at; o.left = sec; const k = o.c.getContext('2d')!, H = 128; k.clearRect(0, 0, 512, H); let f = 44; do k.font = `700 ${f}px "Overpass Variable", system-ui, sans-serif`; while (k.measureText(text).width > 452 && (f -= 2) > 20);
    const w = k.measureText(text).width + 48, x = (512 - w) / 2; k.fillStyle = '#ffffff'; k.strokeStyle = '#13202c'; k.lineWidth = 5; k.beginPath(); k.roundRect(x, 6, w, 84, 26); k.fill(); k.stroke(); k.beginPath(); k.moveTo(240, 88); k.lineTo(256, 118); k.lineTo(276, 88); k.closePath(); k.fill(); k.beginPath(); k.moveTo(240, 90); k.lineTo(256, 118); k.lineTo(276, 90); k.stroke(); k.fillStyle = '#13202c'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(text, 256, 50); o.t.needsUpdate = true;
  }
  update(dt: number, ox: number, oz: number, cam: THREE.Vector3) {
    for (const o of this.all) { if (o.left <= 0) { o.s.visible = false; continue; } o.left -= dt; const p = o.at(); o.s.visible = !!p && o.left > 0; if (!p) { o.left = 0; continue; } o.s.position.set(p.x - ox, p.y, p.z - oz); const d = o.s.position.distanceTo(cam), h = Math.min(1.5, Math.max(0.3, d * 0.062)) * Math.min(1, o.left * 6); o.s.scale.set(h * 4, h, 1); o.s.position.y += h * 0.5; if (d > 45) o.s.visible = false; }
  }
  clear() { for (const o of this.all) { o.left = 0; o.s.visible = false; } }
  dispose() { for (const o of this.all) { o.t.dispose(); o.s.material.dispose(); } this.group.removeFromParent(); }
}
