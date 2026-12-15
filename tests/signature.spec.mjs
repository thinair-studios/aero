// The signature motion (src/signature.css) and the live reduced-motion check in aero.js.
import { test, expect } from "@playwright/test";

const P = "/tests/signature.html";
const prop = (page, id, name, pseudo) => page.evaluate(([id, name, pseudo]) => {
  const cs = getComputedStyle(document.getElementById(id), pseudo || null);
  return name.startsWith("--") ? cs.getPropertyValue(name).trim() : cs[name];
}, [id, name, pseudo]);
const names = (page, id) => page.evaluate((id) => document.getElementById(id).getAnimations({ subtree: true }).map((a) => a.animationName), id);

test("draw outline: draws on hover and undraws on leave, with either prefix", async ({ page }) => {
  await page.goto(P);
  for (const id of ["draw", "draw-ae"]) {
    expect(await prop(page, id, "--aero-outline-p")).toBe("0deg");
    await page.hover(`#${id}`);
    await page.waitForTimeout(500); // the draw lasts 2s here: it is part way, which also shows the property is registered
    const mid = parseFloat(await prop(page, id, "--aero-outline-p"));
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(360);
    await page.mouse.move(600, 600);
  }
  await page.evaluate(() => document.getElementById("draw").style.setProperty("--aero-draw-duration", "0.05s"));
  await page.hover("#draw");
  await expect.poll(() => prop(page, "draw", "--aero-outline-p")).toBe("360deg");
  expect(await prop(page, "draw", "maskImage", "::before")).toContain("conic-gradient");
  await page.mouse.move(600, 600);
  await expect.poll(() => prop(page, "draw", "--aero-outline-p")).toBe("0deg");
});

test("echo: a second line appears outside the edge on focus", async ({ page }) => {
  await page.goto(P);
  expect(await prop(page, "echo", "opacity", "::after")).toBe("0");
  await page.keyboard.press("Tab"); // the first thing that takes focus, by keyboard, so :focus-visible
  await expect.poll(() => prop(page, "echo", "opacity", "::after")).toBe("1");
  expect(await prop(page, "echo", "top", "::after")).toBe("-3px");
});

test("trace: the dash chases round the box, looping", async ({ page }) => {
  await page.goto(P);
  expect(await names(page, "trace")).toContain("aero-trace");
  const a = parseFloat(await prop(page, "trace", "--aero-trace-a"));
  await page.waitForTimeout(300);
  expect(parseFloat(await prop(page, "trace", "--aero-trace-a"))).not.toBe(a);
  expect(await page.evaluate(() => document.getElementById("trace").getAnimations()[0].effect.getTiming().iterations)).toBe(Infinity);
});

test("mark: a line box shows, then fades away; replay plays it again", async ({ page }) => {
  await page.goto(P);
  expect(await names(page, "mark")).toContain("aero-mark");
  await page.evaluate(() => { document.getAnimations().forEach((a) => { if (a.animationName === "aero-mark") { a.pause(); a.currentTime = 1000; } }); });
  expect(await prop(page, "mark", "opacity", "::after")).toBe("1");
  await page.evaluate(() => { for (const a of document.getAnimations()) if (a.animationName === "aero-mark") a.currentTime = 2999; });
  expect(+(await prop(page, "mark", "opacity", "::after"))).toBeLessThan(0.05);
  await page.evaluate(() => Aero.replay(document.getElementById("mark")));
  const t = await page.evaluate(() => document.getAnimations().find((a) => a.animationName === "aero-mark").currentTime);
  expect(t).toBeLessThan(500);
});

test("condense and recondense: blur and opacity to sharp, and a short blur when content changes", async ({ page }) => {
  await page.goto(P);
  await page.evaluate(() => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = 0; }));
  expect(await prop(page, "condense", "filter")).toContain("blur(12px)");
  expect(await prop(page, "condense", "opacity")).toBe("0");
  await page.evaluate(() => document.getAnimations().forEach((a) => { a.currentTime = a.effect.getTiming().duration * 0.3; }));
  expect(await prop(page, "recondense", "filter")).toMatch(/blur\([1-9]/);
  await page.evaluate(() => document.getAnimations().forEach((a) => { if (a.effect.getTiming().iterations !== Infinity) a.finish(); }));
  expect(await prop(page, "condense", "opacity")).toBe("1");
  expect(await prop(page, "recondense", "filter")).toMatch(/blur\(0px\)|none/);
});

test("extrude: a 30 degree edge that grows on hover and collapses on press, with settable thickness", async ({ page }) => {
  await page.goto(P);
  const px = async (id, name, pseudo) => parseFloat(await prop(page, id, name, pseudo));
  expect(await px("extrude", "width", "::after")).toBeCloseTo(4 * 0.866, 1);
  expect(await px("extrude", "height", "::before")).toBeCloseTo(2, 1);
  const skew = (await prop(page, "extrude", "transform", "::after")).match(/-?[\d.]+/g).map(Number); // matrix(1, tan(-30), 0, 1, 0, 0)
  expect(skew[1]).toBeCloseTo(-Math.tan(Math.PI / 6), 2);
  expect(await px("extrude-ae", "width", "::after")).toBeCloseTo(10 * 0.866, 1);
  await page.hover("#extrude");
  await expect.poll(() => px("extrude", "width", "::after")).toBeCloseTo(6 * 0.866, 1);
  await page.mouse.down();
  await expect.poll(() => px("extrude", "width", "::after")).toBeCloseTo(0.866, 1);
  await page.mouse.up();
});

test("assemble: slides in and fades up, then the edge extrudes", async ({ page }) => {
  await page.goto(P);
  expect(await names(page, "assemble")).toContain("aero-assemble");
  const at = async (f) => page.evaluate((f) => {
    const el = document.getElementById("assemble"), a = el.getAnimations().find((x) => x.animationName === "aero-assemble");
    a.pause(); a.currentTime = a.effect.getTiming().duration * f;
    const cs = getComputedStyle(el);
    return { opacity: +cs.opacity, t: parseFloat(cs.getPropertyValue("--aero-extrude-t")), y: parseFloat(cs.translate.split(" ")[1] || 0) };
  }, f);
  const start = await at(0), mid = await at(0.3), end = await at(1);
  expect(start.opacity).toBe(0);
  expect(start.y).toBeGreaterThan(0);
  expect(mid.opacity).toBeGreaterThan(0.5);
  expect(mid.t).toBe(0);
  expect(end).toEqual({ opacity: 1, t: 4, y: 0 });
});

test("rebuild: Aero.rebuild collapses, swaps the content at the collapsed moment, and rebuilds", async ({ page }) => {
  await page.goto(P);
  await page.evaluate(() => document.getElementById("rebuild").getAnimations().forEach((a) => a.finish()));
  const got = await page.evaluate(async () => {
    const el = document.getElementById("rebuild");
    let atUpdate = null, calls = 0;
    const done = await Aero.rebuild(el, () => { calls++; el.textContent = "2"; atUpdate = { at: el.getAnimations().find((a) => /^aero-rebuild/.test(a.animationName)).currentTime / 500 }; });
    return { same: done === el, calls, atUpdate, text: el.textContent, opacity: +getComputedStyle(el).opacity, t: getComputedStyle(el).getPropertyValue("--aero-extrude-t") };
  });
  expect(got.same).toBe(true);
  expect(got.calls).toBe(1);
  expect(got.atUpdate.at).toBeGreaterThanOrEqual(0.4); // not before the collapsed moment
  expect(got).toMatchObject({ text: "2", opacity: 1, t: "4px" });
});

test("rebuild without the class yet adds it and still updates", async ({ page }) => {
  await page.goto(P);
  const got = await page.evaluate(async () => {
    const el = document.createElement("div");
    el.style.setProperty("--aero-rebuild-duration", "0.2s");
    document.body.append(el);
    let calls = 0;
    await Aero.rebuild(el, () => calls++);
    return { calls, cls: el.className };
  });
  expect(got.calls).toBe(1);
  expect(got.cls).toBe("aero-rebuild ae-rebuild");
});

test("reduced motion (opt-in): lines appear at once, loops stop, big movements become fades", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(P + "?reduce");
  expect(await names(page, "trace")).toEqual([]);
  expect(await names(page, "recondense")).toEqual([]);
  expect(await names(page, "assemble")).toEqual(["aero-assemble-calm"]);
  expect(await names(page, "condense")).toEqual(["aero-condense-calm"]);
  expect(await names(page, "mark")).toEqual(["aero-mark-calm"]);
  expect(await names(page, "rebuild")).toEqual(["aero-rebuild-calm"]);
  for (const id of ["draw", "extrude"]) expect(await prop(page, id, "transitionDuration")).toBe("0s");
  expect(await prop(page, "echo", "transitionDuration", "::after")).toBe("0s");
  // Aero.rebuild still swaps the content, now with a plain fade.
  const text = await page.evaluate(async () => { const el = document.getElementById("rebuild"); await Aero.rebuild(el, () => { el.textContent = "3"; }); return el.textContent; });
  expect(text).toBe("3");
});

test("without the class, reduced motion in the OS changes nothing", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(P);
  expect(await names(page, "trace")).toEqual(["aero-trace"]);
});

test.describe("aero.js follows aero-reduce-motion live", () => {
  test.beforeEach(async ({ page }) => { await page.emulateMedia({ reducedMotion: "reduce" }); });

  test("adding the class finishes a running counter and shows waiting entrances", async ({ page }) => {
    await page.goto(P);
    await page.locator("#count").scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    expect(await page.textContent("#count")).not.toBe("€1,250+"); // counting, with the OS asking but the class absent
    await page.evaluate(() => document.documentElement.classList.add("aero-reduce-motion"));
    await expect(page.locator("#count")).toHaveText("€1,250+");
    await page.waitForTimeout(200);
    expect(await page.textContent("#count")).toBe("€1,250+"); // and stays there
    await expect(page.locator("#late-enter")).toHaveClass(/\baero-in\b/);
  });

  test("adding the class shows a counter that has not come into view yet", async ({ page }) => {
    await page.goto(P);
    expect(await page.textContent("#count")).toBe("€0+");
    await page.evaluate(() => document.documentElement.classList.add("aero-reduce-motion"));
    await expect(page.locator("#count")).toHaveText("€1,250+");
    await expect(page.locator("#late-enter")).toHaveClass(/\baero-in\b/);
  });

  test("with the class from the start, a counter shows its number at once", async ({ page }) => {
    await page.goto(P + "?reduce");
    await expect(page.locator("#count")).toHaveText("€1,250+");
  });
});

test("when the OS setting changes at runtime, aero.js follows", async ({ page }) => {
  await page.goto(P + "?reduce");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(P + "?reduce"); // class on, OS not asking: motion plays
  expect(await page.textContent("#count")).toBe("€0+");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("#count")).toHaveText("€1,250+");
});

test("lift: rises and scales a little with a shadow on hover and focus, without moving anything else", async ({ page }) => {
  await page.goto(P);
  const box = (id) => page.evaluate((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [r.top + scrollY, r.left, r.height]; }, id);
  const next = await box("lift-next");
  expect(await prop(page, "lift", "boxShadow")).toBe("none");
  await page.hover("#lift");
  await expect.poll(() => prop(page, "lift", "translate")).toBe("0px -2px");
  expect(await prop(page, "lift", "scale")).toBe("1.008");
  expect(await prop(page, "lift", "boxShadow")).toContain("rgba(0, 0, 0, 0.07)");
  expect(await box("lift-next")).toEqual(next); // neighbours stay put
  expect(await prop(page, "lift", "zIndex")).toBe("1");
  await page.mouse.move(600, 600);
  await expect.poll(() => prop(page, "lift", "translate")).toBe("none");
  // keyboard focus lifts it too, and the settings are tunable
  await page.evaluate(() => { const el = document.getElementById("lift"); el.tabIndex = 0; el.style.setProperty("--aero-lift-distance", "4px"); el.style.setProperty("--aero-lift-scale", "1.01"); el.style.setProperty("--aero-lift-shadow", "0 2px 3px rgb(1 2 3)"); });
  await page.keyboard.press("Tab"); // #echo, the first thing that takes focus
  await page.locator("#lift").focus();
  await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab"); // back onto it by keyboard
  await expect.poll(() => prop(page, "lift", "translate")).toBe("0px -4px");
  expect(await prop(page, "lift", "scale")).toBe("1.01");
  expect(await prop(page, "lift", "boxShadow")).toContain("rgb(1, 2, 3)");
});

test("lift under reduced motion (opt-in): no movement, the shadow stays", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(P + "?reduce");
  await page.hover("#lift");
  await expect.poll(() => prop(page, "lift", "boxShadow")).not.toBe("none");
  expect(await prop(page, "lift", "translate")).toBe("none");
  expect(await prop(page, "lift", "scale")).toBe("none");
  expect(await prop(page, "lift", "transitionDuration")).toBe("0s");
});

test.describe("aero-motion-off: the site's own switch, whatever the OS says", () => {
  test.beforeEach(async ({ page }) => { await page.emulateMedia({ reducedMotion: "no-preference" }); });

  test("?off: the class alone calms the CSS and aero.js, with the OS set to no preference", async ({ page }) => {
    await page.goto(P + "?off");
    expect(await names(page, "trace")).toEqual([]);
    expect(await names(page, "recondense")).toEqual([]);
    expect(await names(page, "assemble")).toEqual(["aero-assemble-calm"]);
    expect(await names(page, "condense")).toEqual(["aero-condense-calm"]);
    expect(await names(page, "mark")).toEqual(["aero-mark-calm"]);
    for (const id of ["draw", "extrude"]) expect(await prop(page, id, "transitionDuration")).toBe("0s");
    await expect(page.locator("#count")).toHaveText("€1,250+"); // no counting
    await expect(page.locator("#late-enter")).toHaveClass(/\baero-in\b/);
    await page.hover("#lift");
    expect(await prop(page, "lift", "translate")).toBe("none");
  });

  test("?offae: the short prefix works the same, for ae- classes", async ({ page }) => {
    await page.goto(P + "?offae");
    expect(await names(page, "trace-ae")).toEqual([]);
    await expect(page.locator("#count")).toHaveText("€1,250+");
  });

  test("turning it on and off at runtime", async ({ page }) => {
    await page.goto(P);
    expect(await names(page, "trace")).toEqual(["aero-trace"]);
    await page.locator("#count").scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    expect(await page.textContent("#count")).not.toBe("€1,250+"); // counting
    await page.evaluate(() => document.documentElement.classList.add("aero-motion-off"));
    await expect(page.locator("#count")).toHaveText("€1,250+");
    expect(await names(page, "trace")).toEqual([]);
    await page.evaluate(() => document.documentElement.classList.remove("aero-motion-off"));
    expect(await names(page, "trace")).toEqual(["aero-trace"]);
  });

  test("on a container, it calms what is inside and nothing else", async ({ page }) => {
    await page.goto(P);
    expect(await names(page, "trace2")).toEqual(["aero-trace"]);
    await page.locator("#count2").scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    expect(await page.textContent("#count2")).not.toBe("7,000 km");
    await page.evaluate(() => document.getElementById("calmbox").classList.add("aero-motion-off"));
    await expect(page.locator("#count2")).toHaveText("7,000 km");
    expect(await names(page, "trace2")).toEqual([]);
    expect(await names(page, "trace")).toEqual(["aero-trace"]); // outside the container: still moving
  });

  test("aero-reduce-motion alone still does nothing without the OS preference", async ({ page }) => {
    await page.goto(P + "?reduce");
    expect(await names(page, "trace")).toEqual(["aero-trace"]);
    expect(await page.textContent("#count")).toBe("€0+");
  });
});
