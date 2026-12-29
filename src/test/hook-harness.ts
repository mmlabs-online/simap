/**
 * Runs one hook (or a component with no children of its own) with its effects, without a DOM. A test file mocks
 * "react" with `hookReact`, then `render`s and `flush`es after timers or promises.
 */
type Effect = { deps?: readonly unknown[]; cleanup?: void | (() => void) };

let slots: unknown[] = [];
let index = 0;
let dirty = false;
let queued: (() => void)[] = [];
let current: (() => unknown) | null = null;

export const hooks = { renders: 0, result: undefined as unknown };

const changed = (a?: readonly unknown[], b?: readonly unknown[]) =>
  !a || !b || a.length !== b.length || a.some((x, i) => !Object.is(x, b[i]));

function useState<T>(initial: T | (() => T)) {
  const i = index++;
  // A function is the lazy initial value, as in React.
  if (!(i in slots)) slots[i] = typeof initial === "function" ? (initial as () => T)() : initial;
  const set = (next: T | ((prev: T) => T)) => {
    const value =
      typeof next === "function" ? (next as (prev: T) => T)(slots[i] as T) : (next as T);
    if (Object.is(value, slots[i])) return;
    slots[i] = value;
    dirty = true;
  };
  return [slots[i] as T, set] as const;
}

function useRef<T>(initial: T) {
  const i = index++;
  if (!(i in slots)) slots[i] = { current: initial };
  return slots[i] as { current: T };
}

function useMemo<T>(make: () => T, deps: readonly unknown[]): T {
  const i = index++;
  const kept = slots[i] as { deps: readonly unknown[]; value: T } | undefined;
  if (!kept || changed(kept.deps, deps)) slots[i] = { deps, value: make() };
  return (slots[i] as { value: T }).value;
}

const useCallback = <T>(fn: T, deps: readonly unknown[]): T => useMemo(() => fn, deps);

function useEffect(run: () => void | (() => void), deps?: readonly unknown[]) {
  const i = index++;
  const kept = slots[i] as Effect | undefined;
  if (kept && !changed(kept.deps, deps)) return;
  queued.push(() => {
    kept?.cleanup?.();
    slots[i] = { deps, cleanup: run() } satisfies Effect;
  });
}

export const hookReact = {
  useState,
  useRef,
  useMemo,
  useCallback,
  useEffect,
  useLayoutEffect: useEffect,
};

function once() {
  index = 0;
  dirty = false;
  queued = [];
  hooks.renders += 1;
  hooks.result = current!();
  for (const effect of queued) effect();
}

/** Renders again while a state change asks for it. */
export function flush() {
  while (dirty) once();
}

export function render<T>(hook: () => T): T {
  current = hook;
  once();
  flush();
  return hooks.result as T;
}

export function unmount() {
  for (const slot of slots) (slot as Effect | undefined)?.cleanup?.();
  slots = [];
  dirty = false;
  current = null;
  hooks.renders = 0;
}
