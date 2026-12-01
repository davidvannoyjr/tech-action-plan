import { requireMember } from "@/lib/session";
import { COMING, getWidgets } from "@/lib/widgets";
import { moveWidgetAction, resetLayout, toggleWidget } from "../actions";

export default async function Settings() {
  const m = await requireMember();
  const widgets = await getWidgets(m.workspaceId);
  return (
    <main className="wrap">
      <h1>Edit dashboard</h1>
      <p className="sub">Show or hide blocks on the Today screen. Use the arrows to reorder. Changes apply right away.</p>
      <div className="card">
        {widgets.map((w, i) => (
          <div className="row mid" key={w.key}>
            <div><strong>{w.label}</strong><p className="sub">{w.about}</p></div>
            <div className="pair tight">
              <form action={moveWidgetAction}><input type="hidden" name="key" value={w.key} /><input type="hidden" name="dir" value="up" /><button className="btn ghost sq" disabled={i === 0} aria-label={`Move ${w.label} up`}>↑</button></form>
              <form action={moveWidgetAction}><input type="hidden" name="key" value={w.key} /><input type="hidden" name="dir" value="down" /><button className="btn ghost sq" disabled={i === widgets.length - 1} aria-label={`Move ${w.label} down`}>↓</button></form>
              <form action={toggleWidget}>
                <input type="hidden" name="key" value={w.key} /><input type="hidden" name="enabled" value={w.enabled ? "0" : "1"} />
                <button className={`btn sw ${w.enabled ? "" : "ghost"}`} aria-pressed={w.enabled} aria-label={`${w.label}: ${w.enabled ? "on" : "off"}`}>{w.enabled ? "On" : "Off"}</button>
              </form>
            </div>
          </div>
        ))}
      </div>
      <form action={resetLayout}><button className="btn ghost">Restore default layout</button></form>
      <div className="card">
        <h2>Coming next</h2>
        <p className="sub">These switches appear here as each one ships.</p>
        <p className="sub">{COMING.join(", ")}.</p>
      </div>
    </main>
  );
}
