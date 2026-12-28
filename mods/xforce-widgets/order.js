import { div } from "gpui-kit";
import { shared, setShared, window } from "herdr";

const KEY = "xfPublic.stripOrder";

function allIds(ids) {
  const saved = shared(KEY);
  return [...new Set([...(Array.isArray(saved) ? saved : []), ...ids]
    .filter(id => typeof id === "string" && id.trim()))];
}

export function ordered(ids) {
  return allIds(ids).filter(id => ids.includes(id));
}

function drop({ id, ids, target }, after) {
  const next = ids.filter(key => key !== id);
  const index = next.indexOf(target.id);
  if (index < 0 || !ids.includes(id)) return;
  next.splice(index + Number(after), 0, id);
  if (next.every((key, i) => ids[i] === key)) return;
  // Keep hidden cards in their saved slots across layout changes.
  let i = 0;
  setShared(KEY, allIds(ids).map(key => ids.includes(key) ? next[i++] : key));
}

function inside({ x, y }, box) {
  return x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;
}

function move(view, e, cx, id) {
  const d = view.stripDrag;
  if (!d) return;
  if (e.pressed_button !== "left") {
    view.stripDrag = null;
    return cx.notify();
  }
  const started = !d.moved;
  if (started && Math.hypot(e.position.x - d.start.x, e.position.y - d.start.y) < 5) return;
  d.moved = true;
  const prev = d.target;
  if (id) {
    d.target = id === d.id ? null : { id, bounds: e.bounds, after: e.local_position.x >= e.bounds.width / 2 };
  } else if (prev && !inside(e.position, prev.bounds)) {
    d.target = null;
  }
  if (started || prev?.id !== d.target?.id || prev?.after !== d.target?.after) cx.notify();
}

export function draggable(view, el, id, ids, t) {
  const d = view.stripDrag;
  el = el.id("strip-card-" + id).relative()
    .on_mouse_down("left", (e, cx) => {
      cx.stop_propagation();
      view.stripDrag = { id, ids, start: e.position };
    })
    .on_mouse_move((e, cx) => move(view, e, cx, id));
  if (!d?.moved) return el.cursor_grab();
  el = el.cursor_grabbing();
  if (id === d.id) return el.opacity(0.45);
  if (id !== d.target?.id) return el;
  const marker = div().absolute().top(4).bottom(4).w(3).rounded(1).bg(t.accent);
  return el.bg(t.selected).child(d.target.after ? marker.right(0) : marker.left(0));
}

export function trackDrag(view, root) {
  if (view.stripDrag && window()?.active === false) view.stripDrag = null;
  return root.on_window_mouse_move((e, cx) => move(view, e, cx))
    .on_window_mouse_up("left", (e, cx) => {
      const d = view.stripDrag;
      if (!d) return;
      view.stripDrag = null;
      const box = d.target?.bounds;
      if (box && inside(e.position, box)) drop(d, e.position.x >= box.x + box.width / 2);
      cx.notify();
    });
}
