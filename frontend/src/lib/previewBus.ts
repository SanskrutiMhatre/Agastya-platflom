// A line between the editor and its pop-out preview windows (same browser, same project).
//
// Quick preview and Generate can each be opened in a window of their own. The editor stays the
// one place that knows the text being edited, so a pop-out only asks the editor to run
// ("run") and shows whatever it is sent ("result"). Messages carry the project id in the channel
// name, so two projects never hear each other.

export type Mode = 'quick' | 'build';

export type ToEditor =
  | { t: 'hello'; mode: Mode }          // a pop-out opened (or reloaded)
  | { t: 'bye'; mode: Mode }            // it was closed
  | { t: 'run'; mode: Mode };           // its button was pressed

export type ToPopout =
  | { t: 'editor-here' }                                                                  // answers 'hello': an editor is open and will serve requests
  | { t: 'busy'; mode: Mode; on: boolean }
  | { t: 'result'; mode: Mode; src: string | Blob; label: string; note: string }
  | { t: 'problem'; mode: Mode; message: string; hint?: string };

export const channelFor = (projectId: string): BroadcastChannel => new BroadcastChannel(`agastya.preview.${projectId}`);

/** Which engine's PDF the window shows: S1000D (the default), a JSS document or a JSG document. */
export type PopoutKind = 'jss' | 'jsg';

export const popoutUrl = (projectId: string, mode: Mode, kind?: PopoutKind): string => `/preview/${projectId}/${mode}${kind ? `?kind=${kind}` : ''}`;

/** Open (or focus) the pop-out window for one mode. Returns null when the browser blocked it. */
export function openPopout(projectId: string, mode: Mode, kind?: PopoutKind): Window | null {
  const w = window.open(popoutUrl(projectId, mode, kind), `agastya-${mode}-${projectId}`, 'popup=yes,width=900,height=1000');
  w?.focus();
  return w;
}
