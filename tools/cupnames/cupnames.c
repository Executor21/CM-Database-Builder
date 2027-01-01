/* The names of the international competitions change with the years inside a game, for cm0102.exe 3.9.68. © 2026 Executor21, MIT licence.
 *
 * CM Database Builder writes a table of names: for each competition the name of the start year (which the exe looks for) and the later ones, each with the
 * year in which it begins. On 1 July of that year the record in memory gets the new name. When a saved game is loaded the exe finds its competitions by
 * name, so they have the names of the start year for that moment. build.py compiles this file to a fixed place of the added part of the exe (".nick")
 * and writes src/core/cupnamesdata.json. Names of the game's functions: CM0102 Function Map of maxevans60 (CC BY 4.0).
 */
typedef unsigned char u8; typedef unsigned short u16; typedef unsigned int u32; typedef short s16;
#define TC __attribute__((thiscall))
#define KEEP __attribute__((used, noinline))
#define COMPS (*(u8 **)0xae23d0)           /* club and national competitions, 107 bytes each: name +4 (51), short name +56 (26) */
#define COUNT (*(int *)0xae2378)
#define SIZE  0x6b
#define JULY  181                          /* 1 July is day 181, or 182 in a leap year */

extern int remove_file(const char *name);                                     /* 0x94643a */
extern TC void awards_day(u32 self, u32 date);                                /* 0x413540 */

/* written by CM Database Builder, the rows of a competition together, the name of the start year first; group 0 = the end */
struct row { u8 group, zero; u16 year; char name[51], brief[26]; } __attribute__((packed));
extern const struct row names[];

static int same(const char *a, const char *b) { while (*a && *a == *b) a++, b++; return *a == *b; }
static void copy(u8 *to, const char *from, int n) { while (n--) *to++ = *from++; }
static void give(u8 *comp, const struct row *r) { copy(comp + 4, r->name, 51); copy(comp + 56, r->brief, 26); }

/* the record that has one of the names of this group; which = the row of that name */
static u8 *find(const struct row *first, const struct row **which)
{
    u8 *c = COMPS; if (!c) return 0;
    for (int i = COUNT; i > 0; i--, c += SIZE) for (const struct row *r = first; r->group == first->group; r++) if (same((char *)c + 4, r->name)) { *which = r; return c; }
    return 0;
}
static const struct row *next(const struct row *r) { u8 g = r->group; while (r->group == g) r++; return r; }

/* in place of the calls of 0x413540, every day */
KEEP TC void names_day(u32 self, u32 date)
{
    int day = *(s16 *)date, year = *(s16 *)(date + 2);
    for (const struct row *f = names; f->group; f = next(f)) {
        const struct row *now = f, *is; u8 *c = find(f, &is); if (!c) continue;
        for (const struct row *r = f + 1; r->group == f->group; r++) if (year > r->year || (year == r->year && day >= JULY)) now = r;
        if (now != is) give(c, now);
    }
    awards_day(self, date);
}

/* around the call that finds the key ids (0x52d8fa in load_database; other changes of the exe lead that call elsewhere, so it is not touched) */
static u8 *comp[32]; static const struct row *was[32];
/* in place of the call at 0x52d205, which takes duff.out away before the tables are checked */
KEEP int names_before(const char *file)
{
    int n = 0;
    for (const struct row *f = names; f->group && n < 32; f = next(f), n++) { comp[n] = find(f, &was[n]); if (comp[n] && was[n] != f) give(comp[n], f); }
    return remove_file(file);
}
KEEP int names_after(void)
{
    int n = 0;
    for (const struct row *f = names; f->group && n < 32; f = next(f), n++) { if (comp[n] && was[n] != f) give(comp[n], was[n]); comp[n] = 0; }
    return 1;                                                                 /* the mov eax, 1 that stood at this place */
}
