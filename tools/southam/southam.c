/* The South American club cups of the time, for cm0102.exe 3.9.68, games that start up to 1999. © 2026 Executor21, MIT licence.
 *
 * The Copa Mercosur and the Copa Merconorte wait until 1998, their first real year: the clean exe plays them from the first season of every game.
 * Two more cups are played, both knockout with two legs in every round. The clean exe knows their competition records and key ids, but has no code for them:
 *   Supercopa, 1988 to 1997: all clubs that ever won the Copa Libertadores.
 *   Copa CONMEBOL, 1992 to 1999: 16 clubs with places for each nation; in the first season of a game the clubs that really played.
 * They are plain cups of the game with entrants, rounds and dates of their own. build.py compiles this file to a fixed place of the added part of the
 * exe (".nick") and writes src/core/southamdata.json with the few places of the old code that lead here.
 * Names of the game's functions: CM0102 Function Map of maxevans60 (CC BY 4.0).
 */
typedef unsigned char u8; typedef unsigned short u16; typedef unsigned int u32; typedef signed char s8; typedef short s16;
#define U32(a) (*(u32 *)(a))
#define U16(a) (*(u16 *)(a))
#define S16(a) (*(s16 *)(a))
#define U8(a)  (*(u8 *)(a))
#define TC __attribute__((thiscall))
#define KEEP __attribute__((used, noinline))

#define MERC_YEAR  1998                    /* Mercosur and Merconorte */
#define KEY_LIB    U32(0x9cf63c)
#define KEY_SUPER  U32(0x9cf640)
#define KEY_CON    U32(0x9cf644)
#define OBJECTS    U32(0xadadfc)           /* the competitions that play, by the id of their record */
#define CLUBS      U32(0xae23b4)
#define CLUB_COUNT (*(int *)0xae235c)
#define CLUB_SIZE  0x245
#define DAY        S16(0xae2c90)
#define YEAR       S16(0xae2c92)           /* year of the date of the game */
#define ROWS       U32(0xae23d4)           /* history of the club competitions: 26 bytes, competition +4, year +8, winner +10 */
#define ROW_COUNT  (*(int *)0xae237c)
#define C_NATION 0x53
#define C_DIV    0x57
#define C_LASTDIV 0x5b
#define C_LASTPOS 0x5f
#define C_REP    0x80
#define ROUND    0x68
#define MOST     32

/* functions of the game, their addresses come from build.py */
extern void *g_calloc(int n, int size);                                       /* 0x945501 */
extern void *g_new(int size);                                                 /* 0x944cf1 */
extern void g_free(u32 p);                                                    /* 0x9452ca */
extern int create_south_america(u32 entry);                                   /* 0x8318f0 */
extern TC u32 mercosur_ctor(u32 self, u32 year, u32 comp);                    /* 0x4c46c0 */
extern TC u32 merconorte_ctor(u32 self, u32 year, u32 comp);                  /* 0x4c16f0 */
extern TC u32 cup_ctor(u32 self);                                             /* 0x518640 */
extern TC int cup_load(u32 self, int how);                                    /* 0x51fc00 */
extern TC int cup_map(u32 self);                                              /* 0x518790 */
extern TC int cup_day(u32 self, u32 date, int after);                         /* 0x51f890 */
extern TC void cup_rank(u32 self);                                            /* 0x5223a0 */
extern TC u32 stats_ctor(u32 self, u32 cup);                                  /* 0x49ee70 */
extern TC void stats_archive(u32 self, int how);                              /* 0x4a1c50 */
extern void draw_date(u32 rounds, int round, int day, int month, int year_on, int weekday, int year);                              /* 0x521e60 */
extern void match_date(u32 rounds, int round, int day, int month, int year_on, int weekday, int time, int year, int venue);        /* 0x521eb0 */
extern int is_national_team(u32 club);                                        /* 0x53b900: the national teams stand among the clubs too */
extern __attribute__((stdcall)) int is_mercosur_club(u32 club);                /* 0x4c6890 */
extern const u32 super_table[];            /* southam_table.S */

/* written by CM Database Builder: the real clubs of the Copa CONMEBOL of the first season (year, number, names, each with its zero) */
extern struct { u16 year, count; char names[]; } real_clubs;

/* what is different in the two cups */
struct cup { u16 first, last; int fund, final; u8 day[5][5]; };    /* a round: day and month of the draw and of the first leg, days between the legs. January = 0 */
static const struct cup cups[2] = {
    { 1988, 1997, 1500000, 1000000, { { 15, 7, 20, 7, 14 }, { 5, 8, 17, 8, 14 }, { 3, 9, 15, 9, 14 }, { 31, 9, 12, 10, 7 }, { 21, 10, 26, 10, 7 } } },
    { 1992, 1999, 1000000,  600000, { { 1, 7, 6, 7, 7 },    { 1, 7, 6, 7, 7 },   { 15, 7, 27, 7, 14 }, { 12, 8, 24, 8, 14 }, { 10, 9, 22, 9, 14 } } } };

static u32 record(u32 id) { return U32(0xae23d0) + 0x6b * id; }

static int is_con(u32 o) { return U32(o + 4) == record(KEY_CON); }
static int same(const char *a, const char *b) { while (*a && *a == *b) a++, b++; return *a == *b; }
static int has(const u32 *v, int n, u32 c) { while (n) if (v[--n] == c) return 1; return 0; }

/* was the cup of this year won already, before the game began? */
static int is_over(u32 comp, int year)
{
    u32 r = ROWS;
    for (int i = ROW_COUNT; i > 0; i--, r += 26) if (U32(r + 4) == comp && S16(r + 8) == year && U32(r + 10)) return 1;
    return 0;
}

/* Supercopa: every winner of the Libertadores once; the weaker ones first, they play the first round, and the holder last */
static int super_clubs(u32 *v)
{
    int n = 0, best = 0; u32 lib = record(KEY_LIB), own = record(KEY_SUPER), holder = 0, r = ROWS;
    for (int i = ROW_COUNT; i > 0; i--, r += 26) {
        u32 c = U32(r + 10); if (!c || !U32(c + C_NATION)) continue;
        if (U32(r + 4) == own && S16(r + 8) > best) { best = S16(r + 8); holder = c; }
        if (U32(r + 4) == lib && n < MOST && !has(v, n, c)) v[n++] = c;
    }
    for (int i = 1; i < n; i++) { u32 c = v[i]; int j = i; for (; j && (v[j - 1] == holder || (c != holder && S16(v[j - 1] + C_REP) > S16(c + C_REP))); j--) v[j] = v[j - 1]; v[j] = c; }
    return n;
}

/* does the club play in the big cup of the same autumn? */
static int is_busy(u32 club, int year)
{
    if (year >= MERC_YEAR) return is_mercosur_club(club);
    u32 o = U32(OBJECTS + 4 * KEY_SUPER); if (!o || S16(o + 0x40) != year) return 0;
    for (int i = 0; i < S16(o + 0x3e); i++) if (U32(U32(o + 0xa7) + 6 * i) == club) return 1;
    return 0;
}

/* clubs of a nation for the Copa CONMEBOL: by the last table of its first division, then by reputation. The first ones went to the Libertadores and are passed over */
static int nation_clubs(u32 nation, u32 *v, int n, int more, int year, int pass)
{
    u32 end = CLUBS + CLUB_SIZE * CLUB_COUNT, top = 0, last = 0; int rep = -1, limit = 0x7fffffff;
    for (u32 c = CLUBS; c < end; c += CLUB_SIZE) if (U32(c + C_NATION) == nation && S16(c + C_REP) > rep && U32(c + C_DIV) && !is_national_team(c)) { rep = S16(c + C_REP); top = U32(c + C_DIV); }
    while (more > 0 && n < 16) {
        int best = -1; u32 b = 0;
        for (u32 c = CLUBS; c < end; c += CLUB_SIZE) {
            if (U32(c + C_NATION) != nation || is_national_team(c)) continue;               /* a nation without a league in the game has clubs without a division */
            int pos = *(s8 *)(c + C_LASTPOS), score = U32(c + C_LASTDIV) == top && pos > 0 ? 100000 - pos : S16(c + C_REP);
            if (score > best && (score < limit || (score == limit && c > last))) { best = score; b = c; }
        }
        if (!b) break;
        limit = best; last = b;
        if (--pass >= 0 || has(v, n, b) || is_busy(b, year)) continue;
        v[n++] = b; more--;
    }
    return n;
}

/* Copa CONMEBOL: the real clubs of the first season; then the holder, and the places of each nation from the third of its table on */
static int con_clubs(u32 *v, int year)
{
    static const u16 key[10] = { 0xf260, 0xf218, 0xf4f4, 0xf29c, 0xf294, 0xf420, 0xf2d4, 0xf428, 0xf254, 0xf504 };    /* key ids 0x9c....: Brazil, Argentina, Uruguay, Colombia, Chile, Paraguay, Ecuador, Peru, Bolivia, Venezuela */
    static const u8 places[2][10] = { { 4, 3, 2, 1, 1, 1, 1, 1, 1, 1 }, { 4, 2, 2, 2, 1, 1, 1, 1, 1, 1 } };
    u32 end = CLUBS + CLUB_SIZE * CLUB_COUNT; int n = 0;
    if (real_clubs.year == year) {
        const char *p = real_clubs.names;
        for (int i = real_clubs.count; i > 0; i--) {
            u32 c = CLUBS; while (c < end && !(U32(c + C_NATION) && same((char *)c + 4, p))) c += CLUB_SIZE;
            while (*p++) ;
            if (c < end && n < 16 && !has(v, n, c)) v[n++] = c;
        }
    }
    else for (u32 i = 0, r = ROWS, best = 0; i < (u32)ROW_COUNT; i++, r += 26) if (U32(r + 4) == record(KEY_CON) && S16(r + 8) > (int)best && U32(r + 10) && U32(U32(r + 10) + C_NATION)) { best = S16(r + 8); v[0] = U32(r + 10); n = 1; }
    for (int k = 0; k < 10; k++) {
        u32 id = U32(0x9c0000 + key[k]), nation = 0; int more = places[year >= 1995][k];
        if (id == 0xffffffff) continue;
        for (u32 c = CLUBS; c < end && !nation; c += CLUB_SIZE) if (U32(c + C_NATION) && U32(U32(c + C_NATION)) == id) nation = U32(c + C_NATION);
        if (!nation) continue;
        for (int i = 0; i < n; i++) if (U32(v[i] + C_NATION) == nation) more--;
        n = nation_clubs(nation, v, n, more, year, k < 2 ? 2 : 2 + year % 3);    /* the tables of the smaller nations do not change in a game: every year another club */
    }
    return n;
}

static void entrants(u32 o, int play)
{
    u32 v[MOST]; int n = !play ? 0 : is_con(o) ? con_clubs(v, S16(o + 0x40)) : super_clubs(v);
    if (n < 8) n = 0;
    u32 all = (u32)g_calloc(6, n + 1);
    for (int i = 0; i < n; i++) { U32(all + 6 * i) = v[i]; U8(all + 6 * i + 4) = 1; }
    U32(o + 0xa7) = all; U16(o + 0x36) = 0; U16(o + 0x38) = n; U16(o + 0x3e) = n;
}

/* slot 15 of the table of functions: the rounds. Two legs each, on Wednesdays; the weeks of the two cups are never the same */
KEEP TC u32 super_rounds(u32 o, int stage, s16 *count, s16 *name, int *league)
{
    const struct cup *cup = &cups[is_con(o)];
    static const u8 id[5] = { 10, 20, 0x78, 0x82, 0x96 };
    if ((s8)stage != -1) return 0;
    if (league) *league = 0;
    int n = S16(o + 0x3e), w = 0, year = S16(o + 0x40); u32 t = (u32)g_calloc(ROUND, 5);
    *name = 0;
    for (int i = n > 16 ? 0 : n > 8 ? 1 : 2; n && i < 5; i++, w++) {
        int full = 32 >> i, c = w ? full : n <= 8 ? 8 : 2 * (n - full / 2);
        int fresh = w == 0 ? c : w == 1 ? n - S16(t + 0x18) : 0;
        u32 r = t + ROUND * w; const u8 *d = cup->day[i];
        draw_date(t, w, d[0], d[1], 0, 4, year); match_date(t, w, d[2], d[3], 0, 2, 2, year, 0);
        U16(r + 7) = n > 16 || i > 1 ? id[i] : 10; U16(r + 9) = w; U16(r + 0xd) = 4; U16(r + 0xf) = 1; U8(r + 0x17) = i < 2 ? 7 : 8;
        U16(r + 0x18) = c; U16(r + 0x1a) = c / 2; U16(r + 0x1c) = fresh; U16(r + 0x1e) = w == 1 ? S16(t + 0x18) : 0;
        U8(r + 0x21) = 2; U8(r + 0x22) = d[4]; U32(r + 0x60) = i == 4 ? cup->final : 0xffffffff;
    }
    *count = w; return t;
}

/* slot 35: the prize money and the rounds */
KEEP TC int super_setup(u32 o) { U32(o + 0x28) = cups[is_con(o)].fund; U32(o + 0xa3) = super_rounds(o, -1, (s16 *)(o + 0x3c), (s16 *)(o + 0x3a), 0); return 1; }

static void drop(u32 at) { if (U32(at)) { g_free(U32(at)); U32(at) = 0; } }

static void season(u32 o, int year, int play)
{
    U32(o + 0x4c) = 0; drop(o + 0xa7); drop(o + 0x14); drop(o + 0xa3);
    if (U32(o + 0xad)) { for (int i = 0; i < S16(o + 0x3c); i++) drop(U32(o + 0xad) + 4 * i); drop(o + 0xad); }
    if (U32(o + 8) && S16(o + 0x3e)) stats_archive(U32(o + 8), 1);
    U16(o + 0x40) = year; U8(o + 0xab) = 0; U8(o + 0xb1) = 0;
    entrants(o, play); super_setup(o); cup_map(o);
}

/* slot 5: every day of the game. In the middle of July, after the final of the Libertadores, the cups of the year begin */
KEEP TC int super_day(u32 o, u32 date, int after)
{
    int day = S16(date), year = S16(date + 2);
    if (!after && day >= 195 && day <= 208 && year >= cups[is_con(o)].first && year <= cups[is_con(o)].last && S16(o + 0x40) < year) { season(o, year, !is_over(U32(o + 4), year)); cup_rank(o); }
    return cup_day(o, date, after);
}

static u32 super_ctor(u32 comp, int year)
{
    u32 o = (u32)g_new(0xb3); if (!o) return 0;
    for (int i = 0; i < 0xb3; i++) U8(o + i) = 0;
    cup_ctor(o); U16(o + 0x40) = year; U32(o + 4) = comp; U32(o) = (u32)super_table;
    U8(o + 0xab) = 0; U8(o + 0x44) = 0xff; U32(o + 0x30) = 0xffffffff; U32(o + 0x2c) = 0; U8(o + 0x42) = 2; U8(o + 0x52) = 3; U8(o + 0x49) = 7; U8(o + 0x4a) = 3; U8(o + 0x50) = 2; U8(o + 0xb1) = 0;
    if (cup_load(o, 1)) return o;
    season(o, year, 0);                    /* it waits for its first July without clubs */
    u32 s = (u32)g_new(0x5ce); U32(o + 8) = s ? stats_ctor(s, o) : 0; cup_rank(o);
    return o;
}

/* in place of 0x8318f0 in the nation table: one or two more objects after the two of the game. In the spring after its last season a cup is still there, for a saved game */
KEEP int southam_create(u32 entry)
{
    int r = create_south_america(entry), n = 2;
    if (!r || U32(entry + 0xc) != 2) return r;
    u32 list = (u32)g_calloc(4, 4), old = U32(entry + 0x10); if (!list) return r;
    U32(list) = U32(old); U32(list + 4) = U32(old + 4);
    for (int i = 0; i < 2; i++) {
        u32 key = i ? KEY_CON : KEY_SUPER, o; if (key == 0xffffffff || YEAR > cups[i].last + (DAY < 150)) continue;
        if ((o = super_ctor(record(key), YEAR - 1))) U32(list + 4 * n++) = o;
    }
    if (n > 2) { U32(entry + 0x10) = list; U32(entry + 0xc) = n; }
    return r;
}

/* in place of the calls of the two constructors */
KEEP TC u32 mercosur_wait(u32 self, u32 year, u32 comp) { return mercosur_ctor(self, (s16)year < MERC_YEAR ? MERC_YEAR : year, comp); }
KEEP TC u32 merconorte_wait(u32 self, u32 year, u32 comp) { return merconorte_ctor(self, (s16)year < MERC_YEAR ? MERC_YEAR : year, comp); }
