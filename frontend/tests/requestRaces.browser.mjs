// Run from frontend with Node and Playwright installed, or set PLAYWRIGHT_MODULE.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { build } from "vite";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
// Measure production requests even when the parent test runner sets NODE_ENV=test.
process.env.NODE_ENV = "production";
const { output } = await build({
  configLoader: "runner", envFile: false, build: { write: false }, logLevel: "error",
});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
after(() => browser.close());

const account = { userId: "other", name: "Demo", username: "demo", admin: true, active: true };
const review = { _id: "review", bookingId: "example", amount: 20, type: "Cash" };
const delay = () => Promise.withResolvers();
const refresh = '[aria-label="อัปเดตข้อมูล"]';
const approve = '[aria-label="อนุมัติรายการ"]';
const tab = (page, section) => page.click('.manage__navigation a[href*="section=' + section + '"]');

async function open(t, path, respond, admin = true, now) {
  const page = await browser.newPage({ timezoneId: "Asia/Bangkok" });
  if (now) await page.clock.setFixedTime(new Date(now));
  page.setDefaultTimeout(3500);
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname !== "example.invalid") return route.abort();
    const path = url.pathname;
    if (path.startsWith("/api/")) {
      const key = path.slice(5);
      const result = await respond(key, request);
      if (result) return route.fulfill(result);
      const json = key === "auth/me"
        ? { user: { ...account, userId: "self", admin, settings: { initialPage: "/", spreadsheetColumnOrders: {} } } }
        : { staff: [], bookings: [], requests: [], booking: 0, finance: 0, count: 0,
            lateCheckIns: [], lateCheckOuts: [], users: [account], activities: [],
            byStaff: [], byAction: [], transactions: [], shifts: [], gaps: [],
            current: { operatingCash: 0 }, handoff: { operatingCash: 0 }, occupancy: 0, totalActions: 0 };
      return route.fulfill({ json });
    }
    const file = output.find(o => o.fileName === path.slice(1)) ?? output.find(o => o.fileName === "index.html");
    return route.fulfill({ body: file.code ?? file.source,
      contentType: file.fileName.endsWith("js") ? "application/javascript" :
        file.fileName.endsWith("css") ? "text/css" : "text/html" });
  });
  await page.goto("http://example.invalid/" + path);
  return page;
}

test("staff cannot edit the old list during a return visit", async t => {
  const pending = delay();
  let visits = 0;
  const page = await open(t, "manage?section=staff", key => {
    if (key === "auth/users" && ++visits === 2) return pending.promise;
  });
  await page.waitForSelector(".manage__user");
  await tab(page, "cash");
  await tab(page, "staff");
  await page.waitForTimeout(100);
  assert.equal(await page.locator(".manage__user:enabled:visible").count(), 0);
  pending.resolve({ json: { users: [] } });
});

test("failed reviews have retry instead of a false empty state", async t => {
  let attempts = 0;
  const page = await open(t, "manage?section=reviews", key => {
    if (key === "finance/review-events" && ++attempts === 1) return { status: 500, json: {} };
  });
  await page.getByText("ลองอีกครั้ง", { exact: true }).first().click();
  await page.getByText("ไม่มีรายการที่ต้องตรวจ").waitFor();
  assert.equal(attempts, 2);
});

test("manual Cash refresh reports failure and succeeds on retry", async t => {
  let reads = 0;
  const page = await open(t, "manage", key => {
    if (key === "finance/cash-shift-audit" && ++reads === 2) return { status: 503, json: {} };
  });
  await page.locator(".manage__cashChain:not([aria-busy])").waitFor();
  await page.click(refresh);
  await page.getByText("โหลดข้อมูลไม่สำเร็จ", { exact: true }).waitFor();
  const success = page.getByText("อัปเดตข้อมูลสำเร็จ", { exact: true });
  await page.getByText("เกิดข้อผิดพลาดในการอัปเดตข้อมูล", { exact: true }).waitFor();
  assert.equal(await success.count(), 0);
  await page.click(refresh);
  await success.waitFor();
  await page.locator(".manage__cashChain:not([aria-busy])").waitFor();
  assert.equal(reads, 3);
});

test("leaving Cash during a manual refresh dismisses its toast", async t => {
  const pending = delay();
  let reads = 0;
  const page = await open(t, "manage", key => {
    if (key === "finance/cash-shift-audit" && ++reads === 2) return pending.promise;
  });
  await page.locator(".manage__cashChain:not([aria-busy])").waitFor();
  await page.click(refresh);
  await page.getByText("กำลังอัปเดตข้อมูล...", { exact: true }).waitFor();
  await tab(page, "staff");
  await page.waitForSelector(".manage__user");
  pending.resolve({ json: { shifts: [], gaps: [] } });
  await page.getByText("กำลังอัปเดตข้อมูล...", { exact: true }).waitFor({ state: "hidden" });
  assert.equal(await page.getByText(/อัปเดตข้อมูลสำเร็จ|เกิดข้อผิดพลาดในการอัปเดตข้อมูล/).count(), 0);
});

test("old approval controls stay unavailable during rapid section changes", async t => {
  let calls = 0;
  const pending = delay();
  const page = await open(t, "manage?section=reviews", key => {
    if (key === "finance/review-events") return ++calls === 1
      ? { json: { transactions: [review] } } : pending.promise;
    if (key === "finance/cash-shift-audit") return pending.promise;
  });
  await page.waitForSelector(approve);
  await tab(page, "cash");
  await tab(page, "reviews");
  assert.equal(await page.locator(approve + ":visible:enabled").count(), 0);
  pending.resolve({ json: { transactions: [] } });
});

test("approval succeeds even when its refresh fails", async t => {
  let reads = 0, badges = 0;
  const page = await open(t, "manage?section=reviews", key => {
    if (key === "finance/sidebar-counts") badges++;
    if (key === "finance/review-events") return ++reads === 1
      ? { json: { transactions: [review] } } : { status: 500, json: {} };
  });
  await page.click(approve);
  await page.getByText("อนุมัติรายการสำเร็จ").waitFor();
  await page.getByText("ลองอีกครั้ง", { exact: true }).first().waitFor();
  assert.equal(badges, 2);
});

test("focus during a slow count schedules a fresh count", async t => {
  const first = delay();
  let calls = 0;
  const page = await open(t, "arrivals", key => {
    if (key === "bookings/getNeedsReviewBookings/count") return ++calls === 1
      ? first.promise : { json: { count: 8 } };
  }, false);
  await page.waitForSelector(".ag-root");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForTimeout(120);
  first.resolve({ json: { count: 1 } });
  await page.waitForSelector('[aria-label="8 รายการจองที่ต้องตรวจสอบ"]');
  assert.equal(calls, 2);
});

test("a delayed Dashboard list cannot overwrite a newer count", async t => {
  const first = delay();
  let calls = 0;
  const page = await open(t, "", key => {
    if (key === "bookings/getNeedsReviewBookings" && ++calls === 1) return first.promise;
  }, false);
  await page.click(refresh);
  await page.waitForTimeout(200);
  first.resolve({ json: { lateCheckIns: [{}], lateCheckOuts: [] } });
  await page.waitForTimeout(250);
  assert.equal(calls, 2);
  assert.equal(await page.locator('[aria-label="1 รายการจองที่ต้องตรวจสอบ"]').count(), 0);
});

test("a name edit sends only that change and the original account snapshot", async t => {
  let sent;
  const page = await open(t, "manage?section=staff", (key, req) => {
    if (key === "auth/users/other" && req.method() === "PATCH") {
      sent = req.postDataJSON();
      return { json: { user: { ...account, name: "Edited" } } };
    }
  });
  await page.click(".manage__user");
  await page.getByText("แก้ไขข้อมูลผู้ใช้", { exact: true }).click();
  await page.fill('[aria-label="ชื่อ-นามสกุล"]', "Edited");
  await page.getByText("บันทึก", { exact: true }).click();
  await page.waitForTimeout(250);
  assert.deepEqual(sent, { name: "Edited", expected: { name: account.name, admin: true, active: true } });
});

test("creation supersedes the initial staff read", async t => {
  const first = delay();
  const added = { ...account, userId: "new", name: "Synthetic New", username: "synthetic-new" };
  let lists = 0;
  const page = await open(t, "manage?section=staff", key => {
    if (key === "auth/users") return ++lists === 1
      ? first.promise : { json: { users: [added] } };
    if (key === "auth/admin/createUser") return { json: { user: added } };
  });
  await page.getByText("สร้างบัญชีผู้ใช้ใหม่", { exact: true }).click();
  await page.fill('[aria-label="Username"]', added.username);
  await page.fill('[aria-label="ชื่อ-นามสกุล"]', added.name);
  const input = crypto.randomUUID();
  for (const label of ["รหัสผ่าน", "ยืนยันรหัสผ่าน"])
    await page.fill('[aria-label="' + label + '"]', input);
  await page.getByText("สร้างผู้ใช้", { exact: true }).click();
  await page.locator(".manage__user").filter({ hasText: added.name }).waitFor();
  first.resolve({ json: { users: [] } });
  await page.waitForTimeout(150);
  assert.equal(await page.locator(".manage__user").count(), 1);
  assert.equal(lists, 2);
});

test("stalled admin finance does not delay overdue badges", async t => {
  const stalled = delay();
  const page = await open(t, "arrivals", key => {
    if (key === "finance/sidebar-counts") return stalled.promise;
    if (key.endsWith("getNeedsReviewBookings/count")) return { json: { count: 7 } };
  });
  await page.waitForSelector('[aria-label="7 รายการจองที่ต้องตรวจสอบ"]');
  stalled.resolve({ json: { finance: 9 } });
});

test("failed layout persists across navigation for one retry, successful restore never writes", async t => {
  const saves = [];
  const page = await open(t, "arrivals", (key, req) => {
    if (key === "auth/me/settings") {
      saves.push(req.postDataJSON());
      return { status: saves.length === 1 ? 500 : 200, json: {} };
    }
  });
  const headers = page.locator(".ag-header-cell:not(.ag-hidden)");
  const a = await headers.nth(0).boundingBox(), b = await headers.nth(2).boundingBox();
  await page.mouse.move(a.x + 20, a.y + 20);
  await page.mouse.down();
  await page.mouse.move(b.x + 55, b.y + 20, { steps: 18 });
  await page.mouse.up();
  await page.getByText(/บันทึกลำดับคอลัมน์ไม่สำเร็จ/).waitFor();
  for (const route of ["departures", "arrivals"]) {
    await page.locator('a[href="/' + route + '"]:visible').first().click();
    await page.waitForTimeout(350);
  }
  assert.equal(saves.length, 2);
  assert.deepEqual(saves[1], saves[0]);
});

test("returning to a previously loaded date does not reveal stale approvals", async t => {
  const pending = delay();
  let calls = 0;
  const page = await open(t, "manage?section=reviews", key => {
    if (key === "finance/review-events") return ++calls === 1
      ? { json: { transactions: [review] } } : pending.promise;
  });
  await page.waitForSelector(approve);
  const date = page.locator(".manage__datedReviewQueue .manage__dateInput").first();
  await date.click();
  const today = await page.locator('[data-date][aria-pressed="true"]').getAttribute("data-date");
  await page.locator('[data-date][aria-pressed="false"]:not(.bookingDateRangePicker__day--adjacent)').first().click();
  await date.click();
  await page.locator('[data-date="' + today + '"]').click();
  await page.waitForTimeout(150);
  assert.equal(calls, 3);
  assert.equal(await page.locator(approve + ":enabled:visible").count(), 0);
  pending.resolve({ json: { transactions: [] } });
});

test("navigation during approval does not refetch unrelated staff or suppress badge updates", async t => {
  const approval = delay();
  let lists = 0, badges = 0;
  const page = await open(t, "manage?section=reviews", key => {
    if (key.endsWith("/approve")) return approval.promise;
    if (key === "finance/sidebar-counts") badges++;
    if (key === "finance/review-events") return { json: { transactions: [review] } };
    if (key === "auth/users") {
      lists++;
      return { status: 500, json: {} };
    }
  });
  await page.click(approve);
  await tab(page, "staff");
  await page.getByText("ลองอีกครั้ง", { exact: true }).waitFor();
  approval.resolve({ json: {} });
  await page.getByText("อนุมัติรายการสำเร็จ").waitFor();
  await page.waitForTimeout(150);
  assert.equal(lists, 1);
  assert.equal(badges, 2);
});

test("only visible Management resources load and hidden tabs do not poll", async t => {
  let requests = [];
  const page = await open(t, "manage", key => {
    if (!["auth/me", "auth/staff-directory"].includes(key) && !key.startsWith("uploads/"))
      requests.push(key);
  });
  const badges = ["bookings/getNeedsReviewBookings/count", "finance/sidebar-counts"];
  await page.waitForSelector(".manage__cashAuditHero");
  await page.waitForTimeout(250);
  assert.deepEqual(requests.sort(), [...badges, "finance/cash-shift-audit"].sort());
  requests = [];
  await tab(page, "reviews");
  await page.getByText("ไม่มีรายการที่ต้องตรวจ").waitFor();
  await page.waitForTimeout(100);
  assert.deepEqual(requests.sort(), ["finance/correction-requests", "finance/review-events"]);
  requests = [];
  await tab(page, "staff");
  await page.waitForSelector(".manage__user");
  assert.deepEqual(requests.sort(), ["activities/admin/stats", "auth/users"]);
  requests = [];
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("hostelflow:review-queue-updated"));
  });
  await page.waitForTimeout(200);
  assert.deepEqual(requests, []);
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
  await page.waitForTimeout(200);
  assert.deepEqual(requests.sort(), badges);
});

async function planning(t, handle) {
  const calls = [];
  const page = await open(t, "calendar", (key, req) => {
    if (!key.startsWith("bookings/") || key.endsWith("/count")) return;
    calls.push(key);
    if (key !== "bookings/getMonthCalendar") return handle?.(key, req);
    const room = (number, bookings = []) => ({
      roomId: "Demo " + number, category: "dorm", capacity: 1, bookings,
    });
    const bar = (id, day, nights, details) => {
      const from = "2036-04-" + day;
      const to = "2036-04-" + (day + nights);
      return { bookingId: id, name: id, status: "booked", platformId: "WALK",
        peek: id === "Shared" && day === 10 ? {
          checkIn: from, checkOut: "2036-04-16", nights: 6,
          charge: 1800, outstanding: 300, guestCredit: 0,
        } : undefined,
        isUnpaid: id === "Shared",
        singleAssignment: id !== "Shared", move: { revision: 2, from, to }, from, to, details };
    };
    return { json: [
      room(1, [bar("Shared", 10, 4, { note: "Late arrival", pinned: false })]),
      room(2, [bar("Shared", 14, 2)]),
      room(3, [bar("Short", 10, 1, { note: "Early", pinned: false })]),
      room(4, [bar("Empty", 12, 3)]),
      room(5),
    ] };
  }, false, "2036-04-10T12:00:00+07:00");
  // Initial positioning scrolls to today and dismisses any pending hover.
  await page.waitForFunction(() => document.querySelector(".timeline__wrapper")?.scrollLeft > 0);
  await page.waitForSelector(".timelineNote");
  return { page, calls };
}

test("Planning notes share one draft result across bars without opening the booking or refreshing the month", async t => {
  const { page, calls } = await planning(t, (key, req) => {
    const { note, expectedNote } = req.postDataJSON();
    assert.equal(expectedNote, "Late arrival");
    return { json: { booking: { note, pinned: false } } };
  });
  const icons = page.getByRole("button", { name: "ดูโน้ต Shared" });
  await icons.first().hover();
  await page.getByText("Late arrival", { exact: true }).waitFor();
  await icons.first().click();
  const editor = page.locator(".planningNote textarea");
  await editor.fill("Updated");
  await editor.press("Control+Enter");
  await editor.waitFor({ state: "hidden" });
  await icons.last().click();
  assert.equal(await editor.inputValue(), "Updated");
  await editor.press("Escape");
  assert.deepEqual(calls, ["bookings/getMonthCalendar", "bookings/updateBookingNote/Shared"]);
});

test("Planning keeps the draft on conflict and can adopt the latest note", async t => {
  const { page, calls } = await planning(t, () => ({
    status: 409, json: { message: "Conflict", latest: { note: "Newer", pinned: true } },
  }));
  await page.locator('[data-booking-id="Empty"]').hover();
  await page.getByRole("button", { name: "เพิ่มโน้ต", exact: true }).click();
  const editor = page.locator(".planningNote textarea");
  await editor.fill("My draft");
  await editor.press("Meta+Enter");
  await page.getByText("Newer", { exact: true }).waitFor();
  assert.equal(await editor.inputValue(), "My draft");
  const save = page.getByRole("button", { name: "บันทึก", exact: true });
  assert.equal(await save.isDisabled(), true);
  await page.getByRole("button", { name: "ใช้โน้ตล่าสุด" }).click();
  assert.equal(await editor.inputValue(), "Newer");
  await editor.press("Escape");
  await editor.waitFor({ state: "hidden" });
  assert.deepEqual(calls, ["bookings/getMonthCalendar", "bookings/updateBookingNote/Empty"]);
});

test("one-night bars still drag vertically, starting on a note never moves the guest", async t => {
  const { page, calls } = await planning(t, () => ({ json: { booking: { revision: 3 } } }));
  const bar = page.locator('[data-booking-id="Short"]');
  await bar.scrollIntoViewIfNeeded();
  const drag = async locator => {
    const box = await locator.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 48, { steps: 8 });
    await page.mouse.up();
  };
  await drag(page.getByRole("button", { name: "ดูโน้ต Short" }));
  assert.equal(calls.length, 1);
  const moved = page.waitForRequest(req => req.url().includes("/manageRoomStays/"));
  await drag(bar);
  assert.deepEqual((await moved).postDataJSON().roomStays,
    [{ from: "2036-04-10", to: "2036-04-11", roomIds: ["Demo 4"] }]);
  assert.equal(await page.locator(".planningNote").count(), 0);
});

test("Planning note opens as a sheet on narrow screens", async t => {
  const { page } = await planning(t);
  await page.setViewportSize({ width: 390, height: 760 });
  await page.getByRole("button", { name: "ดูโน้ต Shared" }).first().click();
  await page.waitForSelector(".motionModal .planningNote textarea");
  assert.equal(await page.locator(".planningNotePaper").count(), 0);
});

test("Planning drop over a note requests a swap preview and never opens the editor", async t => {
  const { page, calls } = await planning(t, () => ({ status: 409, json: { message: "Synthetic conflict" } }));
  const source = page.locator('[data-booking-id="Shared"]').first();
  await source.scrollIntoViewIfNeeded();
  const bar = await source.boundingBox();
  const target = await page.getByRole("button", { name: "ดูโน้ต Short" }).boundingBox();
  const x = target.x + target.width / 2;
  await page.mouse.move(x, bar.y + bar.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, target.y + target.height / 2, { steps: 10 });
  await page.waitForSelector(".timeline[data-notes-disabled]");
  const preview = page.waitForRequest(req => req.url().includes("/room-swaps/preview"));
  await page.mouse.up();
  assert.equal((await preview).postDataJSON().swap.bookingId, "Short");
  assert.equal(await page.locator(".planningNote, .bookingPeek").count(), 0);
  assert.ok(calls.every(key => key.includes("getMonthCalendar") || key.endsWith("preview")));
});

test("Planning body click still opens the original booking", async t => {
  const { page } = await planning(t, () => ({ status: 404, json: {} }));
  const opened = page.waitForRequest(req => req.url().includes("/getBookingById/Short"));
  await page.locator('[data-booking-id="Short"]').click();
  await opened;
  assert.equal(await page.locator(".planningNote").count(), 0);
});

test("Booking Peek shows full stay and hovered assignment without extra reads", async t => {
  const { page, calls } = await planning(t);
  const bar = page.locator('[data-booking-id="Shared"]').last();
  await bar.hover();
  const peek = page.locator(".bookingPeek__card");
  await peek.waitFor();
  const text = await peek.innerText();
  for (const value of ["Shared", "Walk-In", "Demo 2", "10–16/04", "14–16/04", "1,800", "300", "Late arrival"])
    assert.ok(text.includes(value), value);
  assert.equal(await bar.getAttribute("title"), null);
  assert.equal(await peek.evaluate(node => getComputedStyle(node).transitionDuration), "0.15s, 0.15s");
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(await peek.evaluate(node => getComputedStyle(node).transitionDuration), "0s");
  assert.equal(await page.locator(".timelineNote svg").count(), 0);
  await page.keyboard.press("Escape");
  await peek.waitFor({ state: "detached" });
  await page.locator('[data-booking-id="Empty"]').hover();
  await peek.waitFor();
  assert.match(await peek.innerText(), /Empty/);
  assert.doesNotMatch(await peek.innerText(), /Late arrival/);
  await page.mouse.down();
  assert.equal(await peek.count(), 0);
  await page.mouse.move(300, 200, { steps: 6 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  assert.deepEqual(calls, ["bookings/getMonthCalendar"]);
});

for (const [id, action, note] of [
  ["Shared", "แก้ไขโน้ต", "Late arrival"],
  ["Empty", "เพิ่มโน้ต", ""],
  ["Short", "แก้ไขโน้ต", "Early"],
]) {
  test(`Booking Peek allows moving the pointer to ${action} for ${id} without opening the booking`, async t => {
    const { page, calls } = await planning(t);
    await page.locator(`[data-booking-id="${id}"]`).first().hover();
    const button = page.getByRole("button", { name: action, exact: true });
    await button.waitFor();
    await button.evaluate(node => Promise.all(node.parentElement.getAnimations().map(a => a.finished)));
    const box = await button.boundingBox();
    await page.mouse.move(box.x + box.width - 30, box.y + box.height / 2, { steps: 15 });
    await page.mouse.click(box.x + box.width - 30, box.y + box.height / 2);
    assert.equal(await page.locator(".planningNote textarea").inputValue(), note);
    assert.equal(await page.locator(".bookingPeek").count(), 0);
    assert.deepEqual(calls, ["bookings/getMonthCalendar"]);
  });
}

test("density changes survive immediate navigation from Settings and Planning", async t => {
  const writes = [];
  const page = await open(t, "settings", (key, req) => {
    if (key === "bookings/getMonthCalendar") return { json: [] };
    if (key !== "auth/me/settings") return;
    writes.push(req.postDataJSON());
    return { json: { user: { ...account, userId: "self", settings: Object.assign({}, ...writes) } } };
  });
  const changeAndLeave = async (from, to, inputs) => {
    await page.locator(inputs[0][0]).waitFor();
    await page.evaluate(({ inputs, to }) => {
      for (const [selector, value] of inputs) {
        const slider = document.querySelector(selector);
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(slider, value);
        slider.dispatchEvent(new Event("input", { bubbles: true }));
      }
      document.querySelector('a[href="/' + to + '"]').click();
    }, { inputs, to });
    await page.waitForURL("**/" + to);
    await page.locator(from).waitFor({ state: "detached" });
  };
  const settings = "#calendar-size-slider-settings";
  const planning = "#calendar-size-slider-popover";
  await changeAndLeave(settings, "calendar", [[settings, "0"], ["#table-density-slider", "2"]]);
  await page.getByLabel("ตั้งค่าการแสดงผลปฏิทิน").click();
  await page.locator(planning).waitFor();
  assert.equal(await page.locator(planning).inputValue(), "0");
  await page.waitForTimeout(350);
  assert.deepEqual(Object.assign({}, ...writes), { calendarDensity: "compact", tableDensity: "spacious" });
  await changeAndLeave(planning, "settings", [[planning, "2"]]);
  await page.locator(settings).waitFor();
  await page.waitForTimeout(350);
  assert.deepEqual(writes.at(-1), { calendarDensity: "spacious" });
  assert.equal(await page.locator("#table-density-slider").inputValue(), "2");
});

test("a failed density save rolls back only that slider to the last confirmed value", async t => {
  const first = delay();
  const writes = [];
  const page = await open(t, "settings", (key, req) => {
    if (key !== "auth/me/settings") return;
    const change = req.postDataJSON();
    writes.push(change);
    if (change.calendarDensity === "compact") return first.promise;
    if (change.calendarDensity) return { status: 500, json: { message: "Synthetic density failure" } };
    return { json: {} };
  });
  const calendar = page.locator("#calendar-size-slider-settings");
  const table = page.locator("#table-density-slider");
  const pending = page.waitForRequest(req => req.url().endsWith("auth/me/settings"));
  await calendar.press("Home");
  await pending;
  await calendar.press("End");
  await table.press("End");
  await page.getByText("บันทึกการตั้งค่าแล้ว", { exact: true }).waitFor();
  assert.deepEqual(writes, [{ calendarDensity: "compact" }, { tableDensity: "spacious" }]);
  first.resolve({ json: {} });
  await page.getByText("Synthetic density failure").waitFor();
  assert.equal(await calendar.inputValue(), "0");
  assert.equal(await table.inputValue(), "2");
});

for (const source of ["palette", "arrivals", "master"]) {
  test(`${source} save and add another refreshes the calendar`, async t => {
    let created;
    let reads = 0;
    const page = await open(t, "calendar", (key, req) => {
      if (key === "bookings/getMonthCalendar") {
        reads++;
        return { json: [{ roomId: created?.roomIds[0] ?? "Demo 1", capacity: 1, category: "dorm", bookings: created ? [{
          bookingId: created.bookingId, name: created.name, status: "booked", platformId: created.platformId,
          from: created.checkIn, to: created.checkOut, singleAssignment: true,
        }] : [] }] };
      }
      if (key === "bookings/getRoomAvailability") return { json: { occupiedRoomIds: [] } };
      if (key === "bookings/newBooking") {
        created = req.postDataJSON().booking;
        return { json: { booking: created } };
      }
    }, false, "2036-04-10T12:00:00+07:00");
    await page.locator(".timeline__roomIdItem").first().waitFor();
    if (source === "palette") {
      await page.keyboard.press("Control+k");
      await page.locator('[role="dialog"] input').first().fill("/addBooking");
      await page.locator('[role="dialog"]').getByText("เพิ่มการจองใหม่", { exact: true }).click();
    } else {
      await page.locator(`a[href="/${source}"]:visible`).first().click();
      await page.locator(".home__addBookingAction:visible").first().click();
    }
    const name = page.getByLabel("ชื่อ-สกุล", { exact: true });
    await name.fill("Synthetic Booking");
    await page.getByLabel("Check-in date").fill("10/04/2036");
    await page.getByLabel("Check-out date").fill("11/04/2036");
    await name.focus();
    const select = async (suffix, option) => {
      await page.locator('input[id$="-' + suffix + '"]').click();
      await page.getByRole("option", { name: option, exact: true }).click();
    };
    await page.locator('input[id$="-rooms"]').click();
    await page.getByRole("option").nth(1).click();
    await select("platform", "Booking.com");
    await page.locator('input[id$="-price"]').fill("100");
    await page.locator('input[id$="-booking-id"]').fill("1234567890");
    await page.getByText("บันทึกและเพิ่มต่อ", { exact: true }).click();
    await page.waitForFunction(() => document.querySelector('input[id$="-name"]')?.value === "");
    await page.keyboard.press("Escape");
    await name.waitFor({ state: "detached" });
    if (source !== "palette") await page.locator('a[href="/calendar"]:visible').first().click();
    await page.locator('[data-booking-id="1234567890"]').waitFor();
    assert.equal(reads, 2);
  });
}

for (const route of ["calendar", "settings"]) {
  test(`${route} delayed color response preserves newer density`, async t => {
    const color = delay();
    const page = await open(t, route, (key, req) => {
      if (key === "bookings/getMonthCalendar") return { json: [] };
      if (key !== "auth/me/settings") return;
      if (req.postDataJSON().calendarColorMode) return color.promise;
      return { json: { user: { ...account, userId: "self", settings: {
        calendarDensity: "compact", calendarColorMode: "status",
      } } } };
    });
    if (route === "calendar") await page.getByLabel("ตั้งค่าการแสดงผลปฏิทิน").click();
    const slider = page.getByRole("slider", { name: "ขนาดปฏิทิน" });
    await page.getByRole("button", { name: "Status", exact: true }).click();
    const saved = page.waitForResponse(r => r.url().endsWith("auth/me/settings"));
    await slider.press("Home");
    await saved;
    const delayed = page.waitForResponse(r => r.url().endsWith("auth/me/settings"));
    color.resolve(route === "calendar"
      ? { json: { user: { ...account, userId: "self", settings: { calendarColorMode: "status" } } } }
      : { status: 500, json: { message: "Synthetic color failure" } });
    await (await delayed).finished();
    if (route === "settings") await page.getByText("Synthetic color failure").waitFor();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await slider.inputValue(), "0");
    assert.equal(await page.getByRole("button", { name: "Status", exact: true }).getAttribute("aria-pressed"),
      String(route === "calendar"));
  });
}

test("a superseded color save cannot undo the latest choice", async t => {
  const first = delay();
  const writes = [];
  const page = await open(t, "settings", (key, req) => {
    if (key !== "auth/me/settings") return;
    writes.push(req.postDataJSON().calendarColorMode);
    return writes.length === 1 ? first.promise : { json: {} };
  });
  const platform = page.getByRole("button", { name: "Platform", exact: true });
  const started = page.waitForRequest(req => req.url().endsWith("auth/me/settings"));
  await page.getByRole("button", { name: "Status", exact: true }).click();
  await started;
  await platform.click();
  assert.equal(await platform.getAttribute("aria-pressed"), "true");
  assert.deepEqual(writes, ["status"]);
  first.resolve({ json: { user: { ...account, userId: "self", settings: { calendarColorMode: "status" } } } });
  await page.getByText("บันทึกการตั้งค่าแล้ว", { exact: true }).waitFor();
  assert.deepEqual(writes, ["status", "source"]);
  assert.equal(await platform.getAttribute("aria-pressed"), "true");
});

test("late avatar upload changes only the photo after a preference save", async t => {
  const upload = delay();
  const page = await open(t, "settings", key => {
    if (key === "auth/me/profile-picture") return upload.promise;
    if (key === "auth/me/settings") return { json: {} };
  });
  await page.locator(".settings__profilePicture--upload").setInputFiles({
    name: "synthetic.png", mimeType: "image/png", buffer: Buffer.from("synthetic"),
  });
  const slider = page.locator("#calendar-size-slider-settings");
  await slider.press("Home");
  await page.getByText("บันทึกการตั้งค่าแล้ว", { exact: true }).waitFor();
  upload.resolve({ json: { user: { ...account, userId: "self",
    profilePictureUrl: "/synthetic-avatar.png", settings: { calendarDensity: "comfortable" } } } });
  await page.locator('.settings__profilePicture[src$="/synthetic-avatar.png"]').waitFor();
  assert.equal(await slider.inputValue(), "0");
});

for (const outcome of ["retry", "accept", "discard", "success", "failure", "pin"]) {
  test(`ViewBooking protects a note draft during dismissal and supports ${outcome}`, async t => {
    const booking = {
      bookingId: "Short", name: "Synthetic", status: "booked", platformId: "WALK",
      revision: 1, nights: 1, staffUsername: "demo", note: "Early", pinned: false,
      checkIn: "2036-04-10", checkOut: "2036-04-11",
      roomStays: [{ from: "2036-04-10", to: "2036-04-11", roomIds: ["Demo 3"] }],
      transactions: [],
    };
    const writes = [];
    const first = delay();
    const { page, calls } = await planning(t, (key, req) => {
      if (key === "bookings/getBookingById/Short") return { json: booking };
      if (key !== "bookings/updateBookingNote/Short") return;
      writes.push(req.postDataJSON());
      if (writes.length === 1) return first.promise;
      return { json: { booking: { ...booking, note: "Merged" } } };
    });
    await page.locator('[data-booking-id="Short"]').click();
    await page.locator(".viewBooking__note").click();
    const inline = page.locator(".viewBooking__noteTextArea");
    await inline.fill("My draft");
    const started = page.waitForRequest(req => req.url().endsWith("updateBookingNote/Short"));
    if (outcome === "retry") await page.mouse.click(5, 5);
    else if (outcome === "pin") await page.getByRole("button", { name: "ปัก Booking", exact: true }).click();
    else if (outcome === "accept") await inline.blur();
    else await inline.press("Escape");
    await started;
    if (outcome === "failure") {
      first.resolve({ status: 503, json: { message: "Synthetic failure" } });
      const discard = page.getByText("ออกโดยไม่บันทึก", { exact: true });
      await discard.waitFor();
      assert.equal(await inline.inputValue(), "My draft");
      await discard.click();
      await page.locator(".viewBooking").waitFor({ state: "detached" });
      assert.equal(writes.length, 1);
      return;
    }
    if (outcome === "success") {
      first.resolve({ json: { booking: { ...booking, note: "My draft" } } });
      await page.locator(".viewBooking").waitFor({ state: "detached" });
      assert.deepEqual(writes, [{ note: "My draft", expectedNote: "Early" }]);
      return;
    }
    first.resolve({ status: 409, json: { latest: { note: "Newer", pinned: false } } });
    const editor = page.locator(".planningNote textarea");
    await page.locator(".planningNote__conflict").getByText("Newer").waitFor();
    assert.equal(await editor.inputValue(), "My draft");
    if (outcome === "retry") {
      await page.getByText("แก้ไขร่างต่อ", { exact: true }).click();
      await editor.fill("Merged");
      await editor.press("Control+Enter");
    } else if (outcome === "accept") {
      await page.getByText("ใช้โน้ตล่าสุด", { exact: true }).click();
      assert.equal(await editor.inputValue(), "Newer");
      await editor.press("Escape");
    } else {
      await editor.press("Escape");
      await page.getByText("ออกโดยไม่บันทึก", { exact: true }).click();
    }
    await editor.waitFor({ state: "detached" });
    assert.ok(!calls.includes("bookings/pinBooking/Short"));
    assert.equal(await page.locator(".viewBooking__note > p").innerText(), outcome === "retry" ? "Merged" : "Newer");
    assert.deepEqual(writes, [{ note: "My draft", expectedNote: "Early" },
      ...(outcome === "retry" ? [{ note: "Merged", expectedNote: "Newer" }] : [])]);
  });
}

for (const width of [1280, 390]) {
  test(`Master filters combine with search and can be cleared at ${width}px`, async t => {
    const page = await open(t, "master", () => {}, false, "2036-04-10T12:00:00+07:00");
    await page.setViewportSize({ width, height: 800 });
    const search = page.getByRole("searchbox");
    const nextQuery = predicate => page.waitForRequest(req => {
      const url = new URL(req.url());
      return url.pathname.endsWith("/getMasterBookings") && predicate(url.searchParams);
    });
    const searched = nextQuery(q => q.get("search") === "Demo");
    await search.fill("Demo");
    await searched;
    await page.getByRole("button", { name: "ตัวกรอง", exact: true }).click();
    await page.locator("#master-room").click();
    await page.getByRole("option", { name: "Balcony", exact: true }).click();
    await page.locator("#master-room").press("Escape");
    await page.locator("#master-channel").click();
    await page.getByRole("option", { name: "Booking.com" }).click();
    await page.locator("#master-channel").press("Escape");
    await page.locator("#master-status").click();
    const combined = nextQuery(q => q.get("room") === "Balcony" && q.get("channel") === "BOOK" && q.get("status") === "noShow" && q.get("search") === "Demo");
    await page.getByRole("option", { name: "No-Show" }).click();
    await page.locator("#master-status").press("Escape");
    await combined;
    await page.getByText("เสร็จสิ้น", { exact: true }).click();
    await page.locator("#master-status").waitFor({ state: "detached" });
    const removed = nextQuery(q => q.get("channel") === "BOOK" && !q.get("status"));
    await page.getByRole("button", { name: "ล้างสถานะ No-Show" }).click();
    await removed;
    await page.getByRole("button", { name: /^ตัวกรอง/ }).click();
    await page.getByRole("button", { name: "Check-In", exact: true }).click();
    assert.equal(await page.getByText(/สัปดาห์นี้|เดือนนี้/).count(), 0);
    await page.getByRole("textbox", { name: "ตั้งแต่วันที่" }).click();
    await page.locator('[data-date-key="2036-04-10"]').click();
    const dated = nextQuery(q => q.get("checkInFrom") === "2036-04-10" && q.get("checkInTo") === "2036-04-12" && q.get("channel") === "BOOK");
    await page.locator('[data-date-key="2036-04-12"]').click();
    await dated;
    await page.getByText("เสร็จสิ้น", { exact: true }).click();
    await page.locator("#master-status").waitFor({ state: "detached" });
    assert.equal(await page.locator(".home__filterChips button").count(), 4);
    const cleared = nextQuery(q => !q.get("room") && !q.get("channel") && !q.get("checkInFrom") && q.get("search") === "Demo");
    await page.getByText("ล้างตัวกรอง", { exact: true }).click();
    await cleared;
    assert.equal(await page.locator(".home__filterChips").count(), 0);
    assert.equal(await search.inputValue(), "Demo");
    for (const w of [1440, 1080, 820, 761, 760, 390, 320]) {
      await page.setViewportSize({ width: w, height: 800 });
      assert.ok(await page.locator(".home__masterToolbar").evaluate(el =>
        el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth), String(w));
    }
  });
}

test("Master jumps directly, then switches to exact stay dates with multiple channels and note search", async t => {
  const page = await open(t, "master", key => key === "bookings/getMasterBookings"
    ? { json: { bookings: [], pagination: { hasPrevious: true, total: 103 } } }
    : undefined, false, "2036-04-10T12:00:00+07:00");
  const nextQuery = predicate => page.waitForRequest(req => {
    const url = new URL(req.url());
    return url.pathname.endsWith("/getMasterBookings") && predicate(url.searchParams);
  });
  await page.getByRole("button", { name: "ไปยังวันที่" }).click();
  const calendar = page.getByRole("dialog", { name: "ไปยังวันที่" });
  assert.equal(await calendar.getByRole("button", { name: /เมื่อวาน|วันนี้|พรุ่งนี้/ }).count(), 0);
  await calendar.getByRole("button", { name: "Next month" }).click();
  await calendar.getByRole("button", { name: "วันนี้" }).waitFor();
  await calendar.getByRole("button", { name: "Previous month" }).click();
  const jumped = nextQuery(q => q.get("anchor") === "2036-04-12" && q.get("jump") === "1" && !q.has("checkInFrom"));
  await page.locator('[data-date="2036-04-12"]').click();
  await jumped;
  await page.locator(".spreadsheet__loadPreviousRow").waitFor();
  const queries = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.endsWith("/getMasterBookings")) queries.push(request.url());
  });
  await page.locator(".masterScope .scope__control").click();
  await page.getByRole("option", { name: "โน้ตการจอง" }).click();
  await page.getByRole("searchbox").fill("Sy");
  await page.getByText("พิมพ์อย่างน้อย 3 ตัวอักษร").waitFor();
  await page.waitForTimeout(450);
  assert.equal(queries.length, 0);
  await page.getByRole("searchbox").fill("Synthetic");
  await page.getByRole("button", { name: "ตัวกรอง" }).click();
  await page.getByRole("button", { name: "คืนที่พัก" }).click();
  await page.getByRole("textbox", { name: "ตั้งแต่วันที่" }).click();
  const singleDay = page.locator('[data-date-key="2036-04-12"]');
  await singleDay.click();
  await singleDay.click();
  await page.getByRole("dialog", { name: "เลือกช่วงวันที่" }).waitFor({ state: "hidden" });
  await page.locator("#master-channel").click();
  for (const name of ["Booking.com", "Hostelworld"]) {
    await page.getByRole("option", { name }).click();
  }
  await page.locator("#master-channel").press("Escape");
  const combined = nextQuery(q => q.getAll("channel").sort().join() === "BOOK,HOST" &&
    q.get("payment") === "unpaid" && q.get("searchScope") === "note" && q.get("search") === "Synthetic" &&
    q.get("checkInFrom") === "2036-04-12" && q.get("checkInTo") === "2036-04-12" &&
    q.get("dateMode") === "stay" && !q.has("anchor") && q.get("includeTotal") === "1");
  await page.locator(".rs__control").filter({ has: page.locator("#master-payment") }).click();
  await page.getByRole("option", { name: "Unpaid" }).click();
  await page.getByText("เสร็จสิ้น", { exact: true }).click();
  await combined;
  await page.getByText("พบ 103 รายการ").waitFor();
  const removed = nextQuery(q => q.getAll("channel").join() === "HOST");
  await page.getByRole("button", { name: "ล้างช่องทางการจอง Booking.com" }).click();
  await removed;
});

test("AddBooking still requires checkout after the selected arrival day", async t => {
  const page = await open(t, "master", key => key === "bookings/getRoomAvailability"
    ? { json: { occupiedRoomIds: [] } } : undefined, false, "2036-04-10T12:00:00+07:00");
  await page.locator(".home__addBookingAction:visible").first().click();
  await page.getByLabel("Check-in date").click();
  const arrival = page.locator('[data-date-key="2036-04-12"]');
  await arrival.click();
  await arrival.click();
  assert.equal(await page.getByLabel("Check-out date").inputValue(), "");
  await page.locator('[data-date-key="2036-04-13"]').click();
  await page.getByRole("dialog", { name: "เลือกช่วงวันเข้าพัก" }).waitFor({ state: "hidden" });
  assert.equal(await page.getByLabel("Check-out date").inputValue(), "13/04/2036");
});

test("Master keeps results visible with multiple active filters on a small phone", async t => {
  const page = await open(t, "master", () => {}, false, "2036-04-10T12:00:00+07:00");
  await page.setViewportSize({ width: 320, height: 568 });
  await page.getByRole("button", { name: "ตัวกรอง" }).click();
  await page.getByRole("button", { name: "Check-In", exact: true }).click();
  await page.getByRole("textbox", { name: "ตั้งแต่วันที่" }).click();
  await page.locator('[data-date-key="2036-04-10"]').click();
  await page.locator('[data-date-key="2036-04-12"]').click();
  for (const [field, options] of [
    ["room", ["Balcony", "Window", "Pottery 1"]],
    ["channel", ["Booking.com", "Hostelworld", "Agoda"]],
    ["status", ["ยังไม่ Check-In", "Check-In แล้ว", "Check-Out แล้ว"]],
  ]) {
    const input = page.locator("#master-" + field);
    await input.click();
    for (const name of options) await page.getByRole("option", { name, exact: true }).click();
    await input.press("Escape");
  }
  await page.locator(".rs__control").filter({ has: page.locator("#master-payment") }).click();
  await page.getByRole("option", { name: "Unpaid" }).click();
  await page.getByText("เสร็จสิ้น", { exact: true }).click();
  await page.locator("#master-payment").waitFor({ state: "detached" });
  assert.ok(await page.locator(".home__filterChips").evaluate(el =>
    el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth));
  assert.ok(await page.locator(".home__gridArea").evaluate(el => {
    const bounds = el.getBoundingClientRect();
    return Math.min(innerHeight, bounds.bottom) - bounds.top >= 180;
  }));
  await page.getByRole("button", { name: "ล้างตัวกรอง" }).click();
  await page.locator(".home__filterChips").waitFor({ state: "detached" });
});

test("Master refreshes payment results if the continuation changes", async t => {
  let stale = false;
  const page = await open(t, "master", (key, request) => {
    if (key !== "bookings/getMasterBookings") return;
    const params = new URL(request.url()).searchParams;
    if (params.has("after")) {
      stale = true;
      return { status: 409, json: { code: "MASTER_PAGE_CHANGED" } };
    }
    const more = params.get("payment") === "unpaid" && params.get("page") === "1";
    const bookings = more ? Array.from({ length: 75 }, (_, i) => ({
      bookingId: "Synthetic-" + i, name: "Synthetic " + i, status: "booked", platformId: "WALK",
      revision: 1, nights: 1, staffUsername: "demo", checkIn: "2036-04-10", checkOut: "2036-04-11",
      roomStays: [{ from: "2036-04-10", to: "2036-04-11", roomIds: ["Demo 3"] }],
      transactions: [{ type: "roomCharge", paymentMethod: "Unpaid", amount: 100 }],
    })) : [];
    if (stale && more) {
      bookings[74].bookingId = "Synthetic-75";
      return { json: { bookings, pagination: { hasMore: false, total: 75 } } };
    }
    return { json: { bookings, pagination: { hasMore: more, nextAfter: more ? "synthetic-next" : undefined } } };
  });
  await page.getByRole("button", { name: "ตัวกรอง" }).click();
  await page.locator(".rs__control").filter({ has: page.locator("#master-payment") }).click();
  await page.getByRole("option", { name: "Unpaid" }).click();
  await page.getByText("เสร็จสิ้น", { exact: true }).click();
  await page.locator('[row-id="booking-master-Synthetic-0"]').first().waitFor();
  const next = page.waitForRequest(req => new URL(req.url()).searchParams.get("page") === "2");
  await page.locator(".ag-body-viewport").evaluate(el => { el.scrollTop = el.scrollHeight; });
  const query = new URL((await next).url()).searchParams;
  assert.equal(query.get("after"), "synthetic-next");
  assert.ok(!query.has("includeTotal"));
  await page.getByText("พบ 75 รายการ").waitFor();
  await page.locator(".ag-body-viewport").evaluate(el => { el.scrollTop = el.scrollHeight; });
  await page.locator('[row-id="booking-master-Synthetic-75"]').first().waitFor();
  const cleared = page.waitForRequest(req => req.url().includes("getMasterBookings") && !req.url().includes("payment="));
  await page.getByRole("button", { name: "Unpaid" }).click();
  assert.ok(!new URL((await cleared).url()).searchParams.has("after"));
});
