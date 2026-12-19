// Linked views: any view can open a command in the next panel (so the panel you clicked keeps
// its view) and highlight one holding across every panel.

import { createContext, useContext } from "react";
import type { PanelCommand } from "./commands";

export interface WorkspaceLinks {
  /** Run `cmd` in the panel after the active one (wrapping round). */
  openInNext: (cmd: PanelCommand) => void;
  /** The holding highlighted across panels (hover or focus on a ticker), or null. */
  highlight: string | null;
  setHighlight: (ticker: string | null) => void;
}

const noop: WorkspaceLinks = { openInNext: () => {}, highlight: null, setHighlight: () => {} };

export const WorkspaceContext = createContext<WorkspaceLinks>(noop);

export const useWorkspace = (): WorkspaceLinks => useContext(WorkspaceContext);
