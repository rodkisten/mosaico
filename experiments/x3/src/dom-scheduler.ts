import { debug } from './debug';

type Task = { run: () => void; text: boolean };
const tasks = new Set<Task>();
let observer: MutationObserver | undefined;
let frame = 0;
let dirtyText = false;
let dirtyTree = false;

function internal(node: Node) {
  const element = node instanceof Element ? node : node.parentElement;
  return Boolean(element?.closest('#x3-root,[data-x3-portal]'));
}

function flush() {
  frame = 0;
  const tree = dirtyTree;
  const text = dirtyText;
  dirtyTree = dirtyText = false;
  for (const task of tasks) {
    if (!tree && !(text && task.text)) continue;
    try {
      task.run();
    } catch (error) {
      debug('scheduler', 'error', 'reconcile', String(error));
    }
  }
}

export function observeDom(run: () => void, text = false) {
  const task = { run, text };
  tasks.add(task);
  if (!observer) {
    observer = new MutationObserver((records) => {
      for (const record of records) {
        if (internal(record.target)) continue;
        if (record.type === 'characterData') dirtyText = true;
        else dirtyTree = true;
      }
      if ((dirtyTree || dirtyText) && !frame) frame = requestAnimationFrame(flush);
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
  };
}
