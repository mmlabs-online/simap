import { describe, expect, it } from "vitest";
import {
  applySidebarChoice,
  SIDEBAR_INIT_SCRIPT,
  SIDEBAR_STORAGE_KEY,
  defaultCollapsed,
  parseSidebar,
  readStoredSidebar,
  resolveSidebar,
  writeStoredSidebar,
} from "./sidebar";

describe("parseSidebar", () => {
  it("accepts only collapsed and expanded", () => {
    expect(parseSidebar("collapsed")).toBe("collapsed");
    expect(parseSidebar("expanded")).toBe("expanded");
    for (const v of [null, undefined, "", "Collapsed", "x"]) expect(parseSidebar(v)).toBeNull();
  });
});

describe("defaultCollapsed", () => {
  it("collapses below 1280 px only", () => {
    expect(defaultCollapsed(0)).toBe(true);
    expect(defaultCollapsed(1279)).toBe(true);
    expect(defaultCollapsed(1280)).toBe(false);
    expect(defaultCollapsed(5000)).toBe(false);
  });
});

describe("resolveSidebar", () => {
  it("lets a stored choice win at any width, else uses the width default", () => {
    expect(resolveSidebar("expanded", 1024)).toBe("expanded");
    expect(resolveSidebar("collapsed", 1920)).toBe("collapsed");
    expect(resolveSidebar(null, 1024)).toBe("collapsed");
    expect(resolveSidebar(null, 1440)).toBe("expanded");
  });
});

describe("read/write storage", () => {
  it("round-trips and survives blocked storage", () => {
    const data: Record<string, string> = {};
    const ok = {
      getItem: (k: string) => data[k] ?? null,
      setItem: (k: string, v: string) => {
        data[k] = v;
      },
    };
    writeStoredSidebar(ok, "collapsed");
    expect(data[SIDEBAR_STORAGE_KEY]).toBe("collapsed");
    expect(readStoredSidebar(ok)).toBe("collapsed");
    const boom = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readStoredSidebar(boom)).toBeNull();
    expect(() => writeStoredSidebar(boom, "expanded")).not.toThrow();
  });
});

describe("SIDEBAR_INIT_SCRIPT", () => {
  function run(stored: string | null | "throw") {
    const doc = { documentElement: { dataset: {} as Record<string, string> } };
    const localStorage = {
      getItem: () => {
        if (stored === "throw") throw new Error("blocked");
        return stored;
      },
    };
    new Function("localStorage", "document", SIDEBAR_INIT_SCRIPT)(localStorage, doc);
    return doc.documentElement.dataset.nav;
  }
  it("sets data-nav only from a valid stored choice", () => {
    expect(run("collapsed")).toBe("collapsed");
    expect(run("expanded")).toBe("expanded");
    expect(run(null)).toBeUndefined();
    expect(run("nope")).toBeUndefined();
    expect(run("throw")).toBeUndefined();
  });
});

describe("applySidebarChoice", () => {
  it("sets data-nav and stores the choice", () => {
    const root = { dataset: {} as Record<string, string | undefined> };
    const set: [string, string][] = [];
    applySidebarChoice(root, () => ({ setItem: (k, v) => void set.push([k, v]) }), "collapsed");
    expect(root.dataset.nav).toBe("collapsed");
    expect(set).toEqual([[SIDEBAR_STORAGE_KEY, "collapsed"]]);
  });

  it("does not throw and still sets data-nav when the storage getter throws", () => {
    const root = { dataset: {} as Record<string, string | undefined> };
    const getStorage = () => {
      throw new Error("SecurityError");
    };
    expect(() => applySidebarChoice(root, getStorage, "expanded")).not.toThrow();
    expect(root.dataset.nav).toBe("expanded");
  });

  it("does not throw and still sets data-nav when setItem throws", () => {
    const root = { dataset: {} as Record<string, string | undefined> };
    const storage = {
      setItem: () => {
        throw new Error("QuotaExceeded");
      },
    };
    expect(() => applySidebarChoice(root, () => storage, "collapsed")).not.toThrow();
    expect(root.dataset.nav).toBe("collapsed");
  });
});
