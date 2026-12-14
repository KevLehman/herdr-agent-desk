import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, terminals, theme, props, run, closeOverlay, shared } from "herdr";
import { pending } from "./inbox.js";

export default class Inbox extends View {
  render() {
    const t = theme(), p = props(), rows = pending(agents(), terminals(), shared("names.hidden"), shared("agent.taskNames"));
    if (p?.button) return h_flex().id("inbox").size_full().gap(4).items_center().justify_center()
      .rounded(6).cursor_pointer().hover(s=>s.bg(t.hover)).tooltip("Approvals, questions and errors")
      .on_click(()=>run("mod.open",{name:"herdr-agent-desk"}))
      .child(div().truncate().text_size(12).text_color(rows.length ? t.blocked : t.muted).child("Inbox"))
      .when(rows.length > 0,el=>el.child(div().flex_none().text_size(12).font_semibold().text_color(t.blocked).child(String(rows.length))));
    return v_flex().size_full().p(14).gap(10).bg(t.popover).text_color(t.foreground)
      .child(div().font_semibold().child("Attention inbox"))
      .when(!rows.length,el=>el.child(div().text_color(t.muted).child("No agents need you right now.")))
      .child(v_flex().id("pending").flex_1().min_h(0).overflow_y_scrollbar().gap(3)
        .children(rows.map(r=>v_flex().id(r.address).rounded(6).p(9).gap(4).flex_none()
          .bg(t.surface).hover(s=>s.bg(t.hover)).cursor_pointer()
          .on_click(()=>{closeOverlay(p.overlay); run(r.command,{terminal:r.address});})
          .child(h_flex().gap(8).items_center()
            .child(div().flex_1().truncate().font_medium().child(r.title))
            .child(div().text_size(12).text_color(t.blocked).child(r.kind)))
          .child(div().truncate().text_size(12).text_color(t.muted).tooltip(r.detail).child(r.detail)))));
  }
}
