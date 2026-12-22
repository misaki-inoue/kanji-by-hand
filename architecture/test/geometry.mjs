import assert from 'node:assert/strict';

export function assertEdgesClear(view) {
  for (const e of view.edges) {
    for (let i = 1; i < e.pts.length; i++) {
      const [x1, y1] = e.pts[i - 1];
      const [x2, y2] = e.pts[i];
      assert.ok(Math.abs(x1 - x2) < 0.01 || Math.abs(y1 - y2) < 0.01, `${view.id}: ${e.a}>${e.b} has a slanted segment`);
      for (const n of view.nodes) {
        if (n.id === e.a || n.id === e.b) continue;
        const hit = Math.max(x1, x2) > n.x + 2 && Math.min(x1, x2) < n.x + n.w - 2 && Math.max(y1, y2) > n.y + 2 && Math.min(y1, y2) < n.y + n.h - 2;
        assert.ok(!hit, `${view.id}: ${e.a}>${e.b} crosses ${n.id}`);
      }
    }
  }
}
