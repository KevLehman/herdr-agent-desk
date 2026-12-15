import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, terminals, theme, props, run, closeOverlay, shared } from "herdr";
import { pending } from "./inbox.js";

export default class Inbox {
  render() {
    const t = theme(), p = props(), rows = pending(agents(), terminals(), shared("names.hidden"), shared("agent.taskNames"));
    if (p?.button) return h_flex().id("inbox").size_full().gap(5).items_center().justify_center()
      .rounded(6).cursor_pointer().hover(s=>s.bg(t.hover)).tooltip("Approvals, questions and errors")
      .child(svg("mods/workspace-chrome/archive.svg").size(13).flex_none().text_color(t.muted))
      .on_click(()=>run("mod.open",{name:"herdr-agent-desk"}))
      .child(div().truncate().text_size(12).text_color(rows.length ? t.blocked : t.muted).child("Inbox"))
      .when(rows.length > 0,el=>el.child(div().flex_none().text_size(12).font_semibold().text_color(t.blocked).child(String(rows.length))));
    return v_flex().size_full().p(14).gap(10).bg(t.popover).text_color(t.foreground)
      .child(h_flex().items_center().gap(8).flex_none()
        .child(div().text_size(16).font_semibold().child("Attention inbox"))
        .when(rows.length>0,el=>el.child(div().rounded(5).px(7).py(3).bg(t.surface).text_size(12)
          .text_color(t.blocked).child(String(rows.length))))
        .child(div().flex_1())
        .child(div().id("close").px(8).py(5).rounded(6).text_size(12).text_color(t.muted)
          .hover(s=>s.bg(t.hover)).cursor_pointer().on_click(()=>closeOverlay(p.overlay)).child("Close")))
      .when(!rows.length,el=>el.child(v_flex().flex_1().items_center().justify_center().gap(6)
        .child(div().font_medium().child("No agents need you right now."))
        .child(div().text_size(12).text_color(t.muted).child("Questions, approvals and errors appear here."))))
      .when(rows.length>0,el=>el.child(v_flex().id("pending").flex_1().min_h(0).overflow_y_scrollbar().gap(7)
        .children(rows.map(r=>v_flex().id(r.address).rounded(8).p(10).gap(5).flex_none()
          .bg(t.surface).hover(s=>s.bg(t.hover)).cursor_pointer().tooltip(r.detail)
          .on_click(()=>{closeOverlay(p.overlay);run(r.command,{terminal:r.address});})
          .child(h_flex().gap(8).items_center()
            .child(div().size(7).rounded(4).bg(r.kind==="Error"?t.ansi1:t.blocked))
            .child(div().flex_1().min_w(0).truncate().font_semibold().child(r.title))
            .child(div().text_size(12).text_color(t.blocked).child(r.kind)))
          .child(h_flex().gap(8).items_center()
            .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child(r.detail))
            .child(div().text_size(12).text_color(t.accent).child(r.command==="agent.focus"?"Focus →":"Peek →")))))));
  }
}
