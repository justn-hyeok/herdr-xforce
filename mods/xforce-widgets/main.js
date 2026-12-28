import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, spaces, checking, run, theme, window, layout, settings } from "herdr";
import { macStats, agyUsage, diskStats, batteryStats, networkStats } from "./stats.js";
import { visible, hidden, editor, cursorUsage, usageCard, providerRows, titles } from "./widgets.js";
import { draggable, trackDrag } from "./order.js";
const BIG = { name: 16, sub: 14 };
const findNode = (n, id) => { if (!n) return null; if (n.id === id) return n; for (const c of n.children ?? []) { const r = findNode(c, id); if (r) return r; } return null; };

const cardWidth = { bots: 260, mac: 286, agy: 306, claude: 260, codex: 260, cursor: 260, disk: 286, battery: 260, tickets: 300, network: 260 };
const cardGap = 10;
const cardHeight = 126;

// Minimize row count, then balance occupied widths without changing drag order.
function stripRows(ids, available) {
  const plans = [{ rows: [], cost: 0 }];
  for (let end = 1; end <= ids.length; end++) {
    let width = -cardGap;
    for (let start = end - 1; start >= 0; start--) {
      width += cardWidth[ids[start]] + cardGap;
      if (width > available) break;
      const prev = plans[start], best = plans[end];
      const cost = prev.cost + (available - width) ** 2;
      if (!best || prev.rows.length + 1 < best.rows.length ||
          (prev.rows.length + 1 === best.rows.length && cost < best.cost)) {
        plans[end] = { rows: [...prev.rows, { ids: ids.slice(start, end), width }], cost };
      }
    }
  }
  return plans[ids.length].rows;
}

function koreanTime(epoch) {
  if (!Number.isFinite(epoch)) return "확인 불가";
  const date = new Date(epoch + 9 * 3600000);
  const pad = n => String(n).padStart(2, "0");
  return `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일 ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} KST`;
}

function machine(title, stats) {
  const { load, cores, free, used, total } = stats ?? {};
  const gauges = [
    ["1분 부하", Number.isFinite(load) && cores > 0 ? load.toFixed(2) : null, load / cores, load > cores],
    ["메모리 여유", Number.isFinite(free) ? `${free}%` : null, free / 100, Number.isFinite(free) && free < 20],
    ["스왑 사용", Number.isFinite(used) ? `${used.toFixed(1)} GB` : null, total > 0 ? used / total : null],
  ];
  const warnings = gauges.filter(g => g[3]).map(([name, value]) => `${title} · ${name} ${value}`);
  const detail = cores ? `${cores}코어${warnings.length ? " · 주의" : ""}` : stats === undefined ? "확인 중" : "연결 확인";
  return { title, gauges, warnings, detail, total };
}

export default class Widgets extends View {
  init(_props, cx) {
    if (checking()) return;
    this.polls = [
      { key:"mac", read:macStats, interval:30000 },
      { key:"disk", read:diskStats, interval:30000 },
      { key:"battery", read:batteryStats, interval:30000 },
      { key:"network", read:networkStats, interval:60000 },
      { key:"agy", read:agyUsage, interval:300000 },
      { key:"cursor", read:cursorUsage, interval:300000 }
    ];
    this.timer=cx.timer.every(30000, inner=>this.refreshStrip(inner));
  }
  close() { this.timer?.cancel(); }
  render(cx) {
    this.refreshStrip(cx);
    return this.stripLine(theme());
  }

  refreshStrip(cx) {
    if (!this.polls) return;
    if (window()?.visible === false) {
      this.stripHidden = true;
      return;
    }
    const resumed = this.stripHidden;
    this.stripHidden = false;
    const now = Date.now();
    const off = hidden();
    for (const poll of this.polls) {
      if (off.includes(poll.key)) { poll.next=0; continue; }
      if (poll.busy || (!resumed && poll.next && now < poll.next)) continue;
      poll.next = now + poll.interval;
      poll.busy = true;
      cx.spawn(async cx => {
        try { this[poll.key] = await poll.read(); }
        catch { this[poll.key] = null; }
        if (poll.key === "disk") this.diskAt = Date.now();
        poll.busy = false;
        cx.notify();
      });
    }
  }

  stripLine(t) {
    const look = settings();
    const zoom = Number(look.zoom) || 1;
    const width = this.stripWidth ? Math.floor(this.stripWidth / zoom) : 2860;
    const compact = width < 1460;
    const keys = Object.keys(cardWidth);
    const ids = visible(keys);
    const rows = compact ? [] : stripRows(ids, width - 88);
    const px = !ids.length ? 48 : compact ? (this.stripExpanded ? 248 : 144) : rows.length * (cardHeight + cardGap) + 6;
    const root = trackDrag(this, v_flex().id("xf-strip").size_full().px(compact ? 12 : 24).justify_center()
      .text_size(BIG.name).text_color(t.foreground).whitespace_nowrap()
      .on_size_change((size, cx) => {
        if (size.width <= 0 || size.width === this.stripWidth) return;
        this.stripWidth = size.width;
        cx.notify();
      }));
    if (this.stripWidth && !checking()) {
      this.fitted ??= findNode(layout(), "xf-strip")?.size?.px;
      if (this.fitted !== px) {
        this.fitted = px;
        run("layout.resize", { id: "xf-strip", px });
      }
    }

    root.relative().pr(compact ? 12 : 56);
    const edit = editor(this,t,keys);
    if(!ids.length)return root.child(h_flex().items_center().justify_between()
      .child(div().text_size(13).text_color(t.muted).child("위젯이 숨겨져 있습니다")).child(edit));
    if(!compact)root.child(div().absolute().right(12).top(10).child(edit));

    const frame = t.border;
    const surface = t.surface;
    const alert = t.blocked;

    const note = (text, color = t.muted) => div().text_size(BIG.sub).text_color(color).child(text);
    const grip = () => div().text_size(12).text_color(t.muted).opacity(0.85).child("⠿");
    const heading = (title, detail) => h_flex().w_full().h(26).flex_none().items_center().justify_between()
      .child(h_flex().gap(7).items_center().child(grip()).child(div().font_semibold().child(title)))
      .child(detail);
    const bar = (ratio, color = t.accent) => div().flex_1().min_w(0).h(4).rounded(2).bg(t.input)
      .when(ratio > 0, el => el.child(div().w(`${100 * Math.min(1, ratio)}%`).h_full().rounded(2).bg(color)));
    const action = (el, label, click) => el.role("button").accessibility_label(label).cursor_pointer()
      .hover(s => s.bg(t.hover)).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(click);

    const live = agents();
    const active = live.filter(a=>a.status==="working").length;
    const waiting = live.filter(a=>a.status==="blocked").length;
    const done = live.filter(a=>a.status==="done").length;
    const bots = {working:active,blocked:waiting,done,idle:live.length-active-waiting-done};
    const botTitle = "에이전트 "+live.length;
    const counts = ["확인 필요 "+waiting,"완료 "+done,"대기 "+bots.idle];
    const flag = note(waiting ? "확인 필요 "+waiting : "작업 중 "+active, waiting?alert:t.muted);
    const mac = machine("이 맥 부하", this.mac);
    const disk = (() => {
      const { total, used, free } = this.disk ?? {};
      const valid = [total, used, free].every(Number.isFinite) && total > 0;
      const clock = this.diskAt ? new Date(this.diskAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }) : "확인 중";
      const usedPercent = valid ? (used / total) * 100 : null;
      return { title: "저장 용량", free: valid ? free : null, detail: valid ? `${usedPercent.toFixed(1)}% 사용됨 · 갱신 ${clock}` : `갱신 ${clock}`, total,
        gauges: [["사용량", valid ? `${used.toFixed(1)} / ${total.toFixed(1)} GB` : null, valid ? used / total : null, valid && free < 20]],
        warnings: valid && free < 20 ? ["디스크 여유 공간 부족"] : [] };
    })();
    const battery = (() => {
      const b = this.battery;
      const valid = Number.isFinite(b?.percent);
      const state = !valid ? "확인 불가" : b.charging ? "충전 중" : b.external ? "충전 완료" : "배터리 사용";
      const adapter = Number.isFinite(b?.adapterWatts) ? `어댑터 ${b.adapterWatts}W` : "전원 확인 중";
      return { title: "배터리", detail: valid ? `${b.percent}% · ${state} · ${adapter}` : state,
        gauges: [["잔량", valid ? `${b.percent}%` : null, valid ? b.percent / 100 : null, valid && b.percent < 20],
          ["충전 속도", b?.charging && Number.isFinite(b.inputWatts) ? `${b.inputWatts.toFixed(1)}W` : state, b?.charging && Number.isFinite(b.inputWatts) ? Math.min(1, b.inputWatts / Math.max(1, b.adapterWatts || 65)) : null, false]],
        warnings: valid && b.percent < 20 ? ["배터리 잔량 부족"] : [] };
    })();
    const workspaces = spaces();
    const tabs = workspaces.flatMap(s=>s.tabs);
    const ticket = { title:"탭 "+tabs.length+"개",detail:workspaces.length+"개",
      text:"패널 "+tabs.reduce((n,tab)=>n+tab.panes,0)+"개" };
    const network = this.network;
    const networkTitle = network?.iface ? `${network.iface} 연결` : "연결 확인 중";
    const networkDetail = network?.iface ? "기본 경로 사용 중" : "확인 불가";
    const quotaRows = [["Gemini", this.agy?.gemini], ["Claude·GPT", this.agy?.other]];
    const windows = [["5시간", "short"], ["주간", "week"]];
    const usedPercent = bucket => Number.isFinite(bucket?.used) ? Math.round(bucket.used * 100) : null;
    const quotaText = bucket => {
      const percent = usedPercent(bucket);
      return percent == null ? "?" : `${percent}%`;
    };
    const quotaTip = (name, period, bucket) =>
      `${name} · ${period} 사용량 ${quotaText(bucket)}\n초기화 ${koreanTime(bucket?.reset)}\n갱신 ${koreanTime(this.agy?.at)}`;
    const quotaWarnings = quotaRows.flatMap(([name, group]) => windows
      .filter(([, key]) => usedPercent(group?.[key]) >= 90)
      .map(([period, key]) => `agy ${name} · ${period} ${quotaText(group[key])}`));
    const warnings = [...(ids.includes("mac")?mac.warnings:[]), ...(ids.includes("agy")?quotaWarnings:[])];

    if (compact) {

      const expanded = this.stripExpanded;
      const toggle = expanded ? "접기 ▴" : "전체 ▾";
      const toggleAll = (_e, cx) => {
        this.stripExpanded = !expanded;
        cx.notify();
      };
      const more = action(h_flex().id("strip-more").flex_none().h(30).px(8).items_center().rounded(6)
        .text_size(BIG.sub).font_semibold().child(toggle), toggle, toggleAll);
      const top = h_flex().w_full().h(32).flex_none().items_center().justify_between()
        .when(ids.includes("bots"), e => e.child(flag))
        .when(warnings.length, el => el.child(note(`주의 ${warnings.length}`, alert)
          .id("strip-warnings").flex_none().tooltip(warnings.join("\n"))))
        .child(more).child(edit);
      const briefMac = info => note(`${info.title} · ${info.gauges[0][1] ?? "?"}`, info.warnings.length ? alert : t.muted)
        .tooltip(info.gauges.map(([name, value]) => `${name} ${value ?? "?"}`).join("\n"));
      const hints = {
        bots: note(`${botTitle} · 작업 중 ${bots?.working ?? "?"}`).tooltip(counts.join("\n")),
        mac: briefMac(mac), disk: briefMac(disk), battery: briefMac(battery),
        tickets: note(`작업 공간 ${ticket.detail}`).tooltip(ticket.title),
        network: note(networkTitle).tooltip(networkDetail),
        agy: note(`agy 사용량 · ${quotaWarnings.length ? "주의" : this.agy ? "5시간 / 주간" : "확인 불가"}`,
          quotaWarnings.length ? alert : t.muted),
      };
      for(const id of ["claude","codex","cursor"]){
        const values=providerRows(id,this.cursor).map(([label,v])=>label+" "+(Number.isFinite(v)?Math.round(v)+"%":"—"));
        hints[id]=note(titles[id]+" · "+values.join(" / ")).tooltip(values.join(" · "));
      }
      // Keep two fixed rows outside the scrolling details, even after reordering.
      const split = Math.ceil(ids.length / 2);
      const summary = v_flex().id("strip-summary").w_full().h(52).flex_none()
        .children([ids.slice(0, split), ids.slice(split)].map(row =>
          h_flex().w_full().h(26).flex_none().gap(6).children(row.map(id => draggable(this,
            h_flex().flex_1().min_w(0).h(26).px(5).gap(5).items_center()
              .child(grip().flex_none()).child(hints[id].min_w(0).truncate()), id, ids, t)))));

      root.py(6).gap(5).border_b(1).border_color(frame).bg(surface).child(top);
      const content = v_flex().id(expanded ? "strip-all" : "strip-alerts").w_full().flex_1().min_h(0)
        .overflow_y_scrollbar().gap(6).pr(8)
        .when(ids.includes("agy"), el=>el.child(h_flex().w_full().flex_none().flex_wrap().gap(8).children(
          quotaRows.flatMap(([name, group]) => windows.map(([period, key]) => {
            const bucket = group?.[key];
            return note(`agy ${name} ${period} ${quotaText(bucket)}`, usedPercent(bucket) >= 90 ? alert : t.muted)
              .flex_none().id(`quota-${name}-${key}`).tooltip(quotaTip(name, period, bucket));
          })))))
        .when(ids.includes("mac") || ids.includes("disk"), el => el.children([mac, disk].filter(info=>ids.includes(info===mac?"mac":"disk")).map(info =>
          h_flex().w_full().flex_none().flex_wrap().gap(8)
            .child(note(info.title, t.foreground).font_semibold())
            .children(info.gauges.map(([name, value, , warn]) =>
              note(`${name} ${value ?? "?"}`, warn ? alert : t.muted).flex_none())))));
      return root.child(content).child(summary);
    }

    const panel = (header, body) => v_flex().h(cardHeight).px(13).py(9).gap(6)
      .rounded(10).bg(surface).border(1).border_color(frame).child(header).child(body);
    const section = (title, detail, body) => panel(heading(title, detail), body);
    const bigNumber = value => div().text_size(25).font_semibold().child(String(value ?? "?"));
    const botRows = v_flex().h(74).justify_evenly()
      .child(h_flex().items_center().gap(8)
        .child(bigNumber(bots?.working))
        .child(note("작업 중", t.foreground))
        .child(div().flex_1())
        .when(Boolean(waiting), el => el.child(note(counts[0], alert))))
      .child(h_flex().id("strip-bot-counts").items_center().justify_between().tooltip(counts.join("\n"))
        .children(counts.slice(1).map(label => note(label))));
    const macCard = info => section(info.title, note(info.detail, info.warnings.length ? alert : t.muted),
      v_flex().h(74).justify_between().children(info.gauges.map(([name, value, ratio, warning], i) => {
        const detail = i === 2 && info.total > 0 ? `${value} / ${info.total.toFixed(1)} GB` : value ?? "확인 불가";
        return h_flex().id(`metric-${info.title}-${i}`).items_center().gap(10).text_size(BIG.sub)
          .tooltip(`${info.title} · ${name} ${detail}`)
          .child(note(name, warning ? alert : t.muted).w(72).flex_none())
          .child(bar(ratio, warning ? alert : t.accent))
          .child(div().w(70).flex_none().text_right().font_medium().text_color(warning ? alert : t.foreground).child(value ?? "?"));
      })));
    const diskCard = () => {
      const [, value, ratio, warning] = disk.gauges[0];
      const color = warning ? alert : t.accent;
      const updated = this.diskAt ? new Date(this.diskAt) : null;
      const time = updated ? [updated.getHours(), updated.getMinutes()].map(n => String(n).padStart(2, "0")).join(":") : null;
      const percent = ratio == null ? "확인 중" : (ratio * 100).toFixed(1) + "% 사용";
      return section(disk.title, note(percent, warning ? alert : t.muted),
        v_flex().id("strip-storage").h(74).w_full().justify_evenly().tooltip(disk.detail)
          .child(h_flex().w_full().items_center().justify_between()
            .child(note("사용량").flex_none())
            .child(note(value ?? "확인 불가", t.foreground).font_semibold().flex_none()))
          .child(h_flex().w_full().child(bar(ratio, color)))
          .child(h_flex().w_full().items_center().justify_between()
            .child(note(disk.free == null ? "여유 공간 —" : "여유 " + disk.free.toFixed(1) + " GB", warning ? alert : t.muted))
            .child(note(time ? time + " 갱신" : "확인 중"))));
    };
    const quotaCell = (name, period, key, bucket) => {
      const warning = usedPercent(bucket) >= 90;
      return v_flex().id(`quota-${name}-${key}`).flex_1().min_w(0).gap(2).tooltip(quotaTip(name, period, bucket))
        .child(div().text_size(15).text_color(warning ? alert : bucket ? t.foreground : t.muted)
          .text_center().font_semibold().child(quotaText(bucket)))
        .child(h_flex().w_full().child(bar(bucket?.used, warning ? alert : t.accent)));
    };
    const quotaLine = (label, cells) => h_flex().w_full().items_center().gap(14)
      .child(label.w(102).flex_none()).children(cells);
    const quotaHeader = quotaLine(
      h_flex().gap(7).items_center().child(grip()).child(div().font_semibold()
        .text_color(quotaWarnings.length ? alert : t.foreground).child("agy 사용량")),
      windows.map(([period]) => note(period).flex_1().min_w(0).text_center())
    ).h(26).flex_none();
    const quotaGrid = v_flex().h(74).text_size(BIG.sub).justify_evenly().children(
      quotaRows.map(([name, group]) => quotaLine(div().font_medium().child(name),
        windows.map(([period, key]) => quotaCell(name, period, key, group?.[key]))).h(32)));
    const cards = {
      bots: section(botTitle, note("Herdr"), botRows),
      mac: macCard(mac),
      agy: panel(quotaHeader, quotaGrid),
      disk: diskCard(),
      battery: macCard(battery),
      tickets: section("작업 공간", note(ticket.detail), v_flex().h(74).justify_evenly()
        .child(div().truncate().tooltip(ticket.title).text_color(t.foreground).child(ticket.title))
        .child(note(ticket.text || "반영 내용 없음", t.muted).truncate())),
      network: section("네트워크", note(networkTitle), v_flex().h(74).justify_evenly()
        .child(div().text_color(t.foreground).child(networkDetail))
        .child(note("기본 연결 상태", t.muted))),
    };
    for(const id of ["claude","codex","cursor"])if(ids.includes(id))cards[id]=usageCard(id,this.cursor,t,section,bar,note);
    return root.gap(cardGap).children(rows.map(row => {
      const fill = row.ids.filter(id => id !== "mac" || row.ids.length===1);
      const extra = Math.floor((width - 88 - row.width) / Math.max(1, fill.length));
      return h_flex().w_full().h(cardHeight).flex_none().gap(cardGap).items_center().children(row.ids.map(id => {
        const size = cardWidth[id] + (fill.includes(id) ? extra : 0);
        return draggable(this, cards[id].flex_none().w(size), id, ids, t);
      }));
    }));
  }

}
