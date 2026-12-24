/*
 * Switches that an app sets once at its start, for the few places where the apps behave differently on purpose
 * (every default is the behaviour of CM Database Tool; CM Database Builder sets them in its main process).
 */
export const CONFIG = {
  /** blank database: keep the latest season of every competition's history (not an empty file) and recompute wrong counters (Database Builder) */
  blankKeepsLastSeason: false,
};
