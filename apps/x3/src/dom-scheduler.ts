import { debug } from "./debug";

type Task = { run: () => void; text: boolean; selector?: string };
const changed = new Set<Element>();
let full = false;
let lastPath = "";
const tasks = new Set<Task>();
let observer: MutationObserver | undefined;
let frame = 0;
let dirtyText = false;
let dirtyTree = false;

function internal(node: Node) {
  const element = node instanceof Element ? node : node.parentElement;
  return Boolean(element?.closest("#x3-root,[data-x3-portal]"));
}

function flush() {
  frame = 0;
  const roots = [...changed];
  changed.clear();
  const all = full || lastPath !== location.pathname;
  full = false;
  lastPath = location.pathname;
  const tree = dirtyTree;
  const text = dirtyText;
  dirtyTree = dirtyText = false;
  for (const task of tasks) {
    if (!tree && !(text && task.text)) continue;
    if (
      !all &&
      task.selector &&
      !roots.some(
        (root) =>
          root.matches(task.selector!) ||
          root.closest(task.selector!) ||
          root.querySelector(task.selector!),
      )
    )
      continue;
    try {
      task.run();
    } catch (error) {
      debug("scheduler", "error", "reconcile", String(error));
    }
  }
}

export function observeDom(run: () => void, text = false, selector?: string) {
  const task = { run, text, selector };
  tasks.add(task);
  if (!observer) {
    observer = new MutationObserver((records) => {
      for (const record of records) {
        if (internal(record.target)) continue;
        if (record.type === "characterData") {
          dirtyText = true;
          if (record.target.parentElement)
            changed.add(record.target.parentElement);
        } else {
          const nodes = [...record.addedNodes, ...record.removedNodes];
          const removedLists = Array.from(record.removedNodes).some(
            (node) =>
              node instanceof Element && node.matches("[data-x3-lists]"),
          );

          if (
            !removedLists &&
            nodes.length &&
            nodes.every(
              (node) =>
                node instanceof Element &&
                node.matches("[data-x3-portal],[data-x3-lists],#x3-root"),
            )
          )
            continue;
          dirtyTree = true;
          for (const node of nodes) {
            if (node instanceof Element) changed.add(node);
            else if (record.target instanceof Element)
              changed.add(record.target);
          }
          if (record.removedNodes.length) full = true;
        }
        if (changed.size > 128) {
          full = true;
          changed.clear();
        }
      }
      if ((dirtyTree || dirtyText) && !frame)
        frame = requestAnimationFrame(flush);
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }
  return () => {
    tasks.delete(task);
    if (tasks.size) return;
    observer?.disconnect();
    observer = undefined;
    cancelAnimationFrame(frame);
    frame = 0;
    dirtyTree = dirtyText = false;
    changed.clear();
    full = false;
  };
}
