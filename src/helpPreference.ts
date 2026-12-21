export type HelpInput = { key: string; repeat: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean; activePlay: boolean };
export type HelpPreference = { visible: boolean };
export const HELP_STORAGE_KEY = "goodcat.gameplayHelpVisible";
export function readHelpPreference(storage?: Pick<Storage, "getItem">): HelpPreference {
  try {
    const value = (storage ?? localStorage).getItem(HELP_STORAGE_KEY);
    return { visible: value === "false" ? false : true };
  } catch { return { visible: true }; }
}
export function writeHelpPreference(preference: HelpPreference, storage?: Pick<Storage, "setItem">): void {
  try { (storage ?? localStorage).setItem(HELP_STORAGE_KEY, String(preference.visible)); } catch { /* Storage can be blocked. */ }
}
export function shouldToggleHelp(input: HelpInput): boolean {
  return input.activePlay && !input.repeat && !input.ctrlKey && !input.metaKey && !input.altKey && !input.shiftKey && input.key.toLowerCase() === "h";
}
