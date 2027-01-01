/* No row without a winner in the history of the cups that wait for their first year, for cm0102.exe 3.9.68. © 2026 Executor21, MIT licence.
 *
 * A cup that has no clubs yet counts as finished, and the game writes its year into the history with nobody as the winner. Here such a row of the cups of
 * tools/cwc and tools/southam is not written, and those of a game that was saved before are taken out when the history of a competition is opened or a
 * new winner comes in. build.py compiles this file to a fixed place of the added part of the exe (".nick") and writes src/core/emptyrowsdata.json.
 * Names of the game's functions: CM0102 Function Map of maxevans60 (CC BY 4.0).
 */
typedef unsigned char u8; typedef unsigned int u32;
#define U32(a) (*(u32 *)(a))
#define KEEP __attribute__((used, noinline))
#define ROWS      U32(0xae23d4)            /* history of the competitions: 26 bytes, competition +4, year +8, winner +10, second +14 */
#define ROW_COUNT (*(int *)0xae237c)

extern void add_history_record(u32 comp, u32 winner, u32 second, u32 third, u32 extra);              /* 0x4afce0 */
extern void sort_rows(u32 rows, int count, int size, void *compare);                                 /* 0x945333 */

/* Supercopa, CONMEBOL, Mercosur, Merconorte, Cup Winners' Cup; record = the competition's record */
static int is_ours(u32 record)
{
    u32 id = record ? U32(record) : 0xffffffff;
    return id != 0xffffffff && (id == U32(0x9cf640) || id == U32(0x9cf644) || id == U32(0x9cf698) || id == U32(0x9cf68c) || id == U32(0x9cf6ec));
}
static void clean(void)
{
    u32 r = ROWS;
    for (int i = ROW_COUNT; i > 0; i--, r += 26) if (!U32(r + 10) && !U32(r + 14) && is_ours(U32(r + 4))) for (int k = 0; k < 26; k++) ((u8 *)r)[k] = 0;    /* a free row, as the game makes them itself */
}

/* in place of the calls of 0x4afce0 in the honours of a cup and of a league */
KEEP void add_winner(u32 comp, u32 winner, u32 second, u32 third, u32 extra)
{
    clean();
    if (winner || second || !is_ours(U32(comp + 4))) add_history_record(comp, winner, second, third, extra);
}
/* in place of the sort before the winners are shown */
KEEP void sort_winners(u32 rows, int count, int size, void *compare) { clean(); sort_rows(rows, count, size, compare); }
