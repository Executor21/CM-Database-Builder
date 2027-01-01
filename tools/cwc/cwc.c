/* The European Cup Winners' Cup, and the Champions Cup and the UEFA Cup as they were before 1997, for cm0102.exe 3.9.68, seasons up to 1998-99. © 2026 Executor21, MIT licence.
 *
 * With real_entrants.old = 1 (games that start up to 1996-97) the Champions Cup and the UEFA Cup are knockout cups of up to
 * 64 clubs too, on the same class: champions and the holder; the clubs behind the champion.
 *
 * The clean exe knows the competition record and its key id, but has no code that plays it. This code makes a fifth
 * European competition on the class of the UEFA Cup, with entrants and rounds of its own. build.py compiles it to a
 * fixed place of the added part of the exe (".nick") and writes src/core/cwcdata.json with the few places of the
 * old code that lead here. Names of the game's functions: CM0102 Function Map of maxevans60 (CC BY 4.0).
 */
typedef unsigned char u8; typedef unsigned short u16; typedef unsigned int u32; typedef signed char s8; typedef short s16;
#define U32(a) (*(u32 *)(a))
#define U16(a) (*(u16 *)(a))
#define S16(a) (*(s16 *)(a))
#define U8(a)  (*(u8 *)(a))
#define TC __attribute__((thiscall))
#define KEEP __attribute__((used, noinline))

#define LAST_YEAR 1998                     /* the last season that is played begins in this year */
#define KEY_CL   U32(0x9cf6e8)
#define KEY_CWC  U32(0x9cf6ec)
#define KEY_UEFA U32(0x9cf6f0)
#define KEY_INT  U32(0x9cf6f8)
#define YEAR     S16(0xae2c92)             /* year of the date of the game */
#define CLUBS    U32(0xae23b4)
#define CLUB_COUNT (*(int *)0xae235c)
#define CLUB_SIZE 0x245
#define C_NATION 0x53
#define C_REP    0x80
#define C_EURO   0x1db                     /* the European cup of the club this season, -1 = none */
#define C_LEVEL  0x1df
#define NO_CUP   0xffffffffu

/* functions of the game, their addresses come from build.py */
extern void *g_calloc(int n, int size);                                       /* 0x945501 */
extern void *g_new(int size);                                                 /* 0x944cf1 */
extern u32 latest_placed(u32 comp, int place);                                /* 0x4afd80 */
extern int nation_row(u32 nation);                                            /* 0x669340, the answer is a byte */
extern int create_europe(u32 entry);                                          /* 0x8312e0 */
extern TC u32 uefa_ctor(u32 self, u32 year, u32 comp);                        /* 0x9022e0 */
extern TC int uefa_entrants(u32 self);                                        /* 0x902b90 */
extern TC u32 uefa_rounds(u32 self, int stage, s16 *count, s16 *name, int *league);   /* 0x9025c0 */
extern TC void assign_champions(u32 self, u32 clubs, int count);              /* 0x904210 */
extern TC u32 champions_ctor(u32 self, u32 year, u32 comp);                   /* 0x5837c0 */
extern TC void place_counts(u32 self);                                        /* 0x903cc0 */
extern TC void assign_uefa(u32 self, u32 clubs, int count);                   /* 0x904580 */
extern TC u32 league_club(u32 self, u32 clubs, int count, u32 nation, int place, int only_free, int no_human);   /* 0x9050d0 */

/* written by CM Database Builder: the real entrants of the first season (year, number, names, each with its zero); old = the Champions Cup and the UEFA Cup of the time */
extern struct { u16 year, count, old; char names[]; } real_entrants;

u32 news_ids[4]; int news_nation;          /* used by the parts in cwc_hooks.S */
u8 cwc_active;                             /* 1 while this season's places are given: the cup winners do not go to the UEFA Cup */
static u8 filled[64];

static u32 record(u32 id) { return U32(0xae23d0) + 0x6b * id; }
static int is_cwc(u32 comp) { return U32(comp + 4) == record(KEY_CWC); }
static u32 latest(u32 comp, int place) { u32 c = comp ? latest_placed(comp, place) : 0; return c && U32(c + C_NATION) ? c : 0; }
static int is_free(u32 club) { return U32(club + C_EURO) == NO_CUP; }
static int same(const char *a, const char *b) { while (*a && *a == *b) a++, b++; return *a == *b; }

/* the row of a nation in the coefficients table */
static int row_of(u32 self, u32 nation) { int n = *(s8 *)(self + 0x438); for (int r = 0; r < n; r++) if (U32(self + 0x12 * r) == U32(nation)) return r; return -1; }
static void give(u32 self, u32 club, int row, u32 key)
{
    U32(club + C_EURO) = key; U8(club + C_LEVEL) = row >= 0 && row < 13 ? 1 : 2;
    if (row >= 0) { U8(self + 0x12 * row + 0x11)++; if (row < 64) filled[row] = 1; }
}

/* the cup winner; if he is in the Champions Cup, the losing finalist; else the best club of the league without a cup */
static u32 nation_club(u32 self, int row, u32 clubs, int count)
{
    u32 e = self + 0x12 * row, nation = U32(e + 4), c = 0;
    if (nation && U8(nation + 0x11c)) {
        u32 cup = U32(0xb63d7e + 0x48 * (int)(s8)nation_row(nation));
        c = latest(cup, 0); if (!c || !is_free(c)) c = latest(cup, 1);
        if (c && U32(c + C_NATION) != nation) c = 0;
    }
    if (!c || !is_free(c)) c = league_club(self, clubs, count, U32(e), 1, 1, 0);
    return c && is_free(c) ? c : 0;
}

static int real_places(u32 self, u32 clubs, int count)
{
    const char *p = real_entrants.names; int got = 0;
    for (int i = real_entrants.count; i > 0; i--) {
        u32 c = CLUBS, end = c + CLUB_SIZE * CLUB_COUNT;
        while (c < end && !(U32(c + C_NATION) && same((char *)c + 4, p))) c += CLUB_SIZE;
        while (*p++) ;
        if (c >= end) continue;
        int row = row_of(self, U32(c + C_NATION));
        if (U32(c + C_EURO) == KEY_CL) {   /* the game sends more clubs to the Champions Cup than that time did: another one goes there */
            u32 other = league_club(self, clubs, count, U32(U32(c + C_NATION)), 1, 1, 0);
            if (!other || !is_free(other)) continue;
            U32(other + C_EURO) = KEY_CL; U8(other + C_LEVEL) = U8(c + C_LEVEL); U32(c + C_EURO) = NO_CUP;
        }
        if (is_free(c)) { give(self, c, row, KEY_CWC); got++; }
    }
    return got;
}

/* the number of clubs of each nation in the old cups: also shown by the league tables */
KEEP TC void old_counts(u32 self)
{
    place_counts(self); if (!real_entrants.old) return;
    int n = *(s8 *)(self + 0x438), more = 63 - n;
    for (int r = 0; r < n; r++) {
        u32 e = self + 0x12 * r; int v = 1;
        if (YEAR == 1997 || YEAR == 1998) v = r < 8 ? 2 : 1; else if (YEAR > 1998) v = r < 3 ? 4 : r < 6 ? 3 : r < 15 ? 2 : 1;
        U8(e + 0xc) = v; U8(e + 0xd) = 1;
    }
    static const u8 to[4] = { 8, 8, 3, 21 };             /* the best nations first: four places, three, then two */
    for (int p = 0; p < 4; p++) for (int r = p == 3 ? 8 : 0; r < to[p] && r < n && more > 0; r++, more--) U8(self + 0x12 * r + 0xd)++;
}

/* in place of the call of 0x904210 */
KEEP TC void old_champions(u32 self, u32 clubs, int count)
{
    if (!real_entrants.old) { assign_champions(self, clubs, count); return; }
    int got = 0; u32 h = latest(record(KEY_CL), 0);
    if (h && is_free(h)) { give(self, h, row_of(self, U32(h + C_NATION)), KEY_CL); got++; }
    for (int r = 0; r < *(s8 *)(self + 0x438); r++) for (int i = U8(self + 0x12 * r + 0xc); i > 0 && got < 64; i--) {
        int first = i == U8(self + 0x12 * r + 0xc);      /* a holder who is the champion too leaves no second place to his nation */
        u32 c = league_club(self, clubs, count, U32(self + 0x12 * r), 1, !first, 0);
        if (c && is_free(c)) { give(self, c, r, KEY_CL); got++; }
    }
}

/* the UEFA Cup of the time: the holder, the League Cup winners of England and France, the clubs behind the champion; the cup winner when the Cup Winners' Cup is over */
static void old_uefa(u32 self, u32 clubs, int count)
{
    int got = 0; u32 h = latest(record(KEY_UEFA), 0);
    if (h && is_free(h)) { give(self, h, row_of(self, U32(h + C_NATION)), KEY_UEFA); got++; }
    for (int r = 0; r < *(s8 *)(self + 0x438); r++) {
        u32 e = self + 0x12 * r, nation = U32(e + 4), key = nation && U8(nation + 0x11c) ? 0xb63d7e + 0x48 * (int)(s8)nation_row(nation) : 0;
        for (int i = 0; i < U8(e + 0xd) && got < 64; i++) {
            u32 c = 0;
            if (key && !i && !cwc_active) c = latest(U32(key), 0);
            if (key && i == 1 && (U32(e) == U32(0x9cf2e4) || U32(e) == U32(0x9cf300))) c = latest(U32(key + 4), 0);
            if (!c || !is_free(c) || U32(c + C_NATION) != nation) c = league_club(self, clubs, count, U32(e), 1, 1, 0);
            if (c && is_free(c)) { give(self, c, r, KEY_UEFA); got++; }
        }
    }
}

/* in place of the call of 0x904580: first the places of this cup, then those of the UEFA Cup */
KEEP TC void cwc_assign(u32 self, u32 clubs, int count)
{
    cwc_active = YEAR <= LAST_YEAR; news_nation = 0;
    if (cwc_active) {
        int rows = *(s8 *)(self + 0x438), got = 0, real = real_entrants.count && real_entrants.year == YEAR;
        for (int r = 0; r < 64; r++) filled[r] = 0;
        if (real) got = real_places(self, clubs, count);
        else { u32 h = latest(record(KEY_CWC), 0); if (h && is_free(h)) { give(self, h, row_of(self, U32(h + C_NATION)), KEY_CWC); got++; for (int r = 0; r < 64; r++) filled[r] = 0; } }
        /* the real list may be short of 32 clubs: the smallest nations without a club fill it */
        for (int i = 0; i < rows && (!real || got < 32); i++) {
            int r = real ? rows - 1 - i : i; if (r < 64 && filled[r]) continue;
            u32 c = nation_club(self, r, clubs, count); if (c) { give(self, c, r, KEY_CWC); got++; }
        }
    }
    if (real_entrants.old) old_uefa(self, clubs, count); else assign_uefa(self, clubs, count);
}

/* is this one of the cups that this code plays? Its id, or NO_CUP */
static u32 our_cup(u32 o)
{
    if (is_cwc(o)) return KEY_CWC;
    if (real_entrants.old) { if (U32(o + 4) == record(KEY_CL)) return KEY_CL; if (U32(o + 4) == record(KEY_UEFA)) return KEY_UEFA; }
    return NO_CUP;
}

/* in place of the constructor of the Champions Cup: the old one is a knockout cup like the UEFA Cup */
KEEP TC u32 old_ctor(u32 self, u32 year, u32 comp) { return real_entrants.old ? uefa_ctor(self, year, comp) : champions_ctor(self, year, comp); }

/* in place of the calls of 0x902b90: the list of the clubs, those of the preliminary round first */
KEEP TC int cwc_entrants(u32 o)
{
    u32 id = our_cup(o), v[64]; int n = 0, k = 0;
    if (id == NO_CUP) return uefa_entrants(o);
    if (id != KEY_CWC || S16(o + 0x40) <= LAST_YEAR) for (u32 c = CLUBS, i = CLUB_COUNT; i && n < 64; i--, c += CLUB_SIZE) if (U32(c + C_EURO) == id) {
        int j = n++;
        for (; j && (U8(v[j - 1] + C_LEVEL) < U8(c + C_LEVEL) || (U8(v[j - 1] + C_LEVEL) == U8(c + C_LEVEL) && S16(v[j - 1] + C_REP) > S16(c + C_REP))); j--) v[j] = v[j - 1];
        v[j] = c;
    }
    if (n < 32) n = 0;                     /* no cup this season: after 1998-99, or a game that was saved without it */
    u32 all = (u32)g_calloc(6, n + 1), seeds = (u32)g_calloc(6, n + 1);
    if (!all || !seeds) return -1;
    for (int i = 0; i < n; i++) {
        U32(all + 6 * i) = v[i]; U8(all + 6 * i + 4) = U8(v[i] + C_LEVEL);
        if (U8(v[i] + C_LEVEL) == 1) { U32(seeds + 6 * k) = v[i]; U8(seeds + 6 * k + 4) = 3; k++; }
    }
    U32(o + 0xa7) = all; U32(o + 0x14) = seeds; U16(o + 0x36) = k; U16(o + 0x38) = n; U16(o + 0x3e) = n; U8(o + 0xb2) = 0;
    return 1;
}

/* in place of 0x9025c0 in the table of functions: six rounds of the UEFA Cup's own table with other numbers of clubs */
KEEP TC u32 cwc_rounds(u32 o, int stage, s16 *count, s16 *name, int *league)
{
    u32 t = uefa_rounds(o, stage, count, name, league);
    if (!t || (s8)stage != -1 || our_cup(o) == NO_CUP) return t;
    static const u8 from[6] = { 0, 1, 2, 5, 6, 7 }, id[6] = { 220, 10, 20, 120, 130, 150 };
    int n = S16(o + 0x3e), first = n > 32 ? 0 : 1, w = 0;
    if (n) for (int i = first; i < 6; i++, w++) {
        /* w never passes from[i], so a row is read before it is written */
        u32 r = t + 0x68 * w, s = t + 0x68 * from[i]; int c = i ? 64 >> i : 2 * (n - 32);
        for (int b = 0; b < 0x68; b++) U8(r + b) = U8(s + b);
        U16(r + 7) = id[i]; U16(r + 9) = w; U16(r + 0x18) = c; U16(r + 0x1a) = c / 2;
        U16(r + 0x1c) = i == first ? c : i == 1 ? 64 - n : 0; U16(r + 0x1e) = i == 1 && !first ? 2 * (n - 32) : 0;
        if (i < 3) { U16(r + 0xb) = 4; U16(r + 0xd) = 0; }
        if (i == 5) U16(r + 3) += is_cwc(o) ? -7 : our_cup(o) == KEY_CL ? 7 : 0;   /* the finals: one week before that of the UEFA Cup, and one week after it */
    }
    *count = w; return t;
}

/* in place of 0x8312e0 in the nation table: one more object after the four of the game */
KEEP int cwc_create(u32 entry)
{
    int r = create_europe(entry);
    news_ids[0] = KEY_CL; news_ids[1] = KEY_CWC; news_ids[2] = KEY_UEFA; news_ids[3] = KEY_INT;
    if (!r || U32(entry + 0xc) != 4 || YEAR > LAST_YEAR + 1) return r;    /* in the spring of the last season the date is one year on */
    u32 list = (u32)g_calloc(4, 5), old = U32(entry + 0x10), o = (u32)g_new(0xb3);
    if (!list || !o) return r;
    for (int i = 0; i < 0xb3; i++) U8(o + i) = 0;
    for (int i = 0; i < 4; i++) U32(list + 4 * i) = U32(old + 4 * i);
    U32(list + 16) = uefa_ctor(o, YEAR, record(KEY_CWC));
    U32(entry + 0x10) = list; U32(entry + 0xc) = 5;
    return r;
}

/* in place of the second search of the Super Cup: until 1999 the holder of this cup is the other club */
KEEP u32 cwc_super(u32 comp, int place)
{
    u32 c = YEAR <= LAST_YEAR + 1 ? latest(record(KEY_CWC), 0) : 0;
    return c && c != latest_placed(record(KEY_CL), 0) ? c : latest_placed(record(KEY_UEFA), place);
}
