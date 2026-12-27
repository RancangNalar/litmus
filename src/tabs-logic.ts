// Resolves the vault file path shown by a workspace tab. Pure: no `obsidian` import.
import { isObject } from "./data.ts";

export function tabFilePath(viewFilePath: string | null | undefined, viewState: unknown): string | null {
  if (typeof viewFilePath === "string" && viewFilePath.length > 0) return viewFilePath;
  if (isObject(viewState) && typeof viewState.file === "string" && viewState.file.length > 0) {
    return viewState.file;
  }
  return null;
}
