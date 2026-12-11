import type { AppBridge, MailBridge, NotesBridge } from "../platform/shared/contracts";

type ChangeSummary = { hasChanges: boolean; labels: string[] };
declare global {
  interface Window {
    wizardImap: MailBridge;
    wizardApp: AppBridge;
    wizardStorage: NotesBridge;
    __wizardUnsavedChanges?: ChangeSummary;
    __wizardRequestClose?: (summary?: ChangeSummary) => Promise<string>;
    __wizardFlushStorage?: () => Promise<unknown>;
  }
}
declare module "react" {
  interface CSSProperties {
    [customProperty: `--${string}`]: string | number | undefined;
  }
}
