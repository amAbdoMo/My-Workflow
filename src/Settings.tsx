import ThemeToggle from "./ThemeToggle";
import { WorkspaceHeading, WorkspaceIcon } from "./WorkspaceNavigation";
import { MintSky } from "./MintStarfield";

export default function Settings({ handleBackup, handleRestore, theme, setTheme, sendTestNotification }: { handleBackup(): void; handleRestore(): void; theme: string; setTheme: React.Dispatch<React.SetStateAction<string>>; sendTestNotification(): void }) {
  return (
    <section className="settings-view" aria-label="Settings">
      <WorkspaceHeading title="Settings" description="Manage app data and appearance." />
      <div className="settings-sections">
        <h3>App data</h3>
        <article className="bento-card settings-row">
          <span className="settings-icon"><WorkspaceIcon name="download" /></span>
          <div><h4>Back up app data</h4><p className="muted">Save projects, payments, products, versions, tasks, contacts, notes, snippets and preferences as JSON. License records stay on the server.</p></div>
          <button className="primary-action" type="button" onClick={handleBackup}>Download backup</button>
        </article>
        <article className="bento-card settings-row">
          <span className="settings-icon settings-warning"><WorkspaceIcon name="warning" /></span>
          <div><h4>Restore app data</h4><p className="muted">Restoring a backup replaces your current app data and reloads the workspace.</p></div>
          <button className="secondary-action" type="button" onClick={handleRestore}>Choose backup file</button>
        </article>
        <h3>Appearance</h3>
        <article className="bento-card settings-row mint-feature">
          <MintSky layer="feature" scene="settings" />
          <span className="settings-icon"><WorkspaceIcon name={theme === "dark" ? "moon" : "sun"} /></span>
          <div><h4>Color theme</h4><p className="muted">Switch between dark and light appearance.</p></div>
          <ThemeToggle theme={theme} onToggle={() => setTheme((value) => value === "dark" ? "light" : "dark")} />
        </article>
        <h3>Notifications</h3>
        <article className="bento-card settings-row">
          <span className="settings-icon"><WorkspaceIcon name="bell" /></span>
          <div><h4>Test notification</h4><p className="muted">Send a test alert to check reminder delivery.</p></div>
          <button className="secondary-action" type="button" onClick={sendTestNotification}>Test alert</button>
        </article>
      </div>
    </section>
  );
}
