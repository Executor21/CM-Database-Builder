// The API of the Database Builder: everything of the shared library (cm0102-core db) plus the Builder's own parts.
import { CONFIG } from "../cm0102-core/db/config";
// Builder rules: a blank database keeps the latest season of every competition; the new key names get 16 KB of room above them in the exe
CONFIG.blankKeepsLastSeason = true;
export * from "../cm0102-core/db/api";
export * from "./build";
export * from "./people";
export * from "./build2";
export * from "./build3";
export * from "./build4";
export * from "./preflight";
export * from "./loadapi";
export { useNames, namesStatus, setExePatch } from "./names";
export * from "./history";
export * from "./lists";
export * from "./bulk";
export * from "./files";
export * from "./swapapply";
export * from "./oldnationsapply";
export { sizeChoices, previewSizes, sizesApply } from "./sizesapply";
export * from "./compsapply";
export * from "./timemachine";
export { findOldDatabases } from "./realplayers";
export * from "./copygame";
export * from "./poolapi";
import { installGuard } from "./preflight";
installGuard();
export * from "./exekeys";
