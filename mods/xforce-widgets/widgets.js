import { div } from "gpui-kit";
import { h_flex, v_flex, Popup } from "gpui-base";
import { shared, setShared, exec } from "herdr";
import { ordered } from "./order.js";

const hiddenKey = "xfPublic.stripHidden.v1";
const optional = ["agy", "claude", "codex", "cursor"];
export const titles = {
  bots: "에이전트", mac: "이 맥 부하", agy: "agy", claude: "Claude Code",
  codex: "Codex", cursor: "Cursor", disk: "저장 용량", battery: "배터리",
  tickets: "작업 공간", network: "네트워크",
};
export function hidden() {
  const value = shared(hiddenKey);
  return Array.isArray(value) ? value : optional;
}
export function visible(keys) {
  const off = hidden();
  return ordered(keys).filter(k => !off.includes(k));
}
export function editor(view, t, keys) {
  const ids = ordered(keys), off = hidden();
  const btn = (id, label, text, fn, active = false) => div().id("xf-edit-"+id)
    .flex_none().h(26).px(7).rounded(6).flex().items_center().justify_center()
    .text_size(12).text_color(active ? t.accent : t.foreground).bg(active ? t.selected : t.raised)
    .role("button").accessibility_label(label).tooltip(label).cursor_pointer()
    .hover(e => e.bg(t.hover)).on_click((_e, cx) => {
      cx.stop_propagation(); fn(); cx.notify();
    }).child(text);
  const open = btn("open","위젯 편집","⚙",() => {
    if (Date.now() - (view.editorClosed || 0) > 220) view.editing = !view.editing;
  },view.editing);
  const popup = Popup.new("xf-edit",open).anchor("top_right");
  if (!view.editing) return popup;
  let box = v_flex().id("xf-settings").w(292).mt(6).gap(6).p(12).rounded(10)
    .border(1).border_color(t.border).shadow_md().bg(t.popover || t.chrome).text_color(t.foreground)
    .on_mouse_down_out((_e,cx)=>{ view.editing=false; view.editorClosed=Date.now();cx.notify(); })
    .child(h_flex().items_center().justify_between().child(div().text_size(15).font_semibold().child("위젯 편집"))
      .child(btn("close","편집 닫기","완료",()=>{view.editing=false;})));
  ids.forEach((id,i)=>{
    const title=titles[id], show=!off.includes(id);
    const move = step => {
      const j=i+step;
      if(j<0 || j>=ids.length)return;
      const next=ids.slice();
      [next[i],next[j]]=[next[j],next[i]];
      setShared("xfPublic.stripOrder",next);
    };
    box=box.child(h_flex().items_center().gap(5)
      .child(div().flex_1().text_size(13).text_color(show?t.foreground:t.muted).child(title))
      .child(btn(id+"-up",title+" 앞으로","↑",()=>move(-1)).opacity(i?1:0.35))
      .child(btn(id+"-down",title+" 뒤로","↓",()=>move(1)).opacity(i+1<ids.length?1:0.35))
      .child(btn(id,title+(show?" 숨기기":" 표시"),show?"표시":"숨김",()=>{
        setShared(hiddenKey,show?[...off,id]:off.filter(k=>k!==id));
      },show)));
  });
  return popup.content(box.child(div().text_size(11).text_color(t.muted).child("Cursor는 표시하면 CodexBar로 조회합니다."))
    .child(btn("reset","순서와 표시 설정 초기화","기본값 복원",()=>{
      setShared("xfPublic.stripOrder",keys);setShared(hiddenKey,optional);
    })));
}

export async function cursorUsage() {
  try {
    const result = await exec("/bin/sh", ["-c",'PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH" exec codexbar usage --provider cursor --format json'],{timeout:20000});
    if(result.code!==0)return null;
    const data=JSON.parse(result.stdout);
    const entry=Array.isArray(data)?data.find(v=>v.provider==="cursor") || data[0]:data;
    const usage=entry?.usage;
    if (!Number.isFinite(usage?.primary?.usedPercent)) return null;
    return {percent:usage.primary.usedPercent, reset:usage.primary.resetsAt, at:Date.now()};
  } catch { return null; }
}
export function providerRows(id,cursor) {
  if(id==="cursor")return [["플랜",cursor?.percent,cursor?.reset ? Date.parse(cursor.reset) : null]];
  const report=shared("usage-limits.state")?.[id]?.report;
  const list=report?.status==="ok" && Array.isArray(report.windows)?report.windows:[];
  return [[18000,"5시간"],[604800,"주간"]].map(([duration,label])=>{
    const w=list.find(x=>x.durationSec===duration && !String(x.id).startsWith("weekly_scoped"));
    return [label,w?.percent,w?.resetsAt ? w.resetsAt*1000 : null];
  });
}
export function usageCard(id,cursor,t,section,bar,note) {
  const rows=providerRows(id,cursor);
  const ready=rows.some(([,v])=>Number.isFinite(v));
  let body=v_flex().h(74).justify_evenly();
  if(!ready)body=body.child(note(id==="cursor"?"CodexBar 연결 확인":"Herdr 사용량 연결 확인"));
  else for(const [name,value,reset] of rows){
    const valid=Number.isFinite(value), color=value>=90?t.blocked:t.accent;
    body=body.child(h_flex().w_full().gap(8).items_center()
      .tooltip(reset ? "초기화 "+new Date(reset).toLocaleString() : "초기화 시간 미제공")
      .child(note(name).w(48)).child(bar(valid?value/100:0,color))
      .child(note(valid?Math.round(value)+"%":"—",t.foreground).w(48).text_right()));
  }
  return section(titles[id],note(ready?"사용량":"데이터 없음"),body);
}
