import { View } from "gpui-kit";
import { props } from "herdr";
import Agents from "./agents/main.js";
import Details from "./details/main.js";
import Inbox from "./inbox/main.js";
import Usage from "./usage/main.js";
import Toast from "./toast/main.js";

const parts = { agents: Agents, details: Details, bar: Details, inbox: Inbox, usage: Usage, toast: Toast };

export default class Desk extends View {
  init(_, cx) {
    const p = props() || {};
    // A custom toast receives the notification itself as props.
    const part = p.part || (p.title != null ? "toast" :
      p.overlay && !p.menu && !p.sortMenu ? "inbox" : "agents");
    // Only the root extends View. Herdr would also initialize nested Views on construction.
    this.view = new parts[part]();
    this.view.init?.(p, cx);
  }

  render(cx) { return this.view.render(cx); }
}
