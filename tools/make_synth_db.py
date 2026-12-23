"""Builds a small synthetic CM 01/02 database (v2 layout) for tests. Uses the reference core constants."""
import os, random, struct, sys
sys.path.insert(0, os.path.dirname(__file__))
import cm0102db_ref as R

def build(out, seed=1, layout="v2"):
    rnd = random.Random(seed)
    os.makedirs(out, exist_ok=True)
    nations = ["England", "Greece", "Czech Republic", "Brazil", "Spain"]
    comps = ["Premier League", "Super League", "Reserve League"]
    clubs = ["Alpha FC", "Beta United", "Gamma City", "Delta Town", "Epsilon Athletic", "Zeta Rovers"]
    firsts = ["John", "Nikos", "Pavel", "Carlos", "Luis", "Mark", "Yannis", "Tomas", "Rui", "Jan"]
    seconds = ["Smith", "Papas", "Novak", "Silva", "Garcia", "Jones", "Kostas", "Dvorak", "Costa", "Brown"]
    commons = ["", "", "", "Kiko", ""]
    def name_file(lst):
        b = bytearray()
        for s in lst:
            b += R.encode_text(s, 60)[:59] + b"\0"
        return b
    fn, sn, cn = name_file(firsts), name_file(seconds), name_file(commons)
    nb = bytearray(R.NATION_SIZE * len(nations))
    for i, n in enumerate(nations):
        nb[i*R.NATION_SIZE+R.N_NAME:i*R.NATION_SIZE+R.N_NAME+51] = R.encode_text(n, 51)
    cb = bytearray(R.CLUB_SIZE * len(clubs))
    for i, c in enumerate(clubs):
        o = i*R.CLUB_SIZE
        cb[o+R.C_NAME:o+R.C_NAME+51] = R.encode_text(c, 51)
        cb[o+R.C_SHORT:o+R.C_SHORT+26] = R.encode_text(c[:10], 26)
        struct.pack_into("<i", cb, o+R.C_NATION, i % len(nations))
        struct.pack_into("<i", cb, o+R.C_DIV, 0)
        struct.pack_into("<i", cb, o+R.C_LASTDIV, 0)
        struct.pack_into("<i", cb, o+R.C_RESDIV, 2)
        cb[o+R.C_REP:o+R.C_REP+2] = struct.pack("<h", 10)
        struct.pack_into("<i", cb, o+R.C_CASH, 1000000 * (i+1))
        for k in range(R.ROSTER_N):
            struct.pack_into("<i", cb, o+R.ROSTER0+4*k, -1)
    ncb = bytearray()
    cc = bytearray(R.COMP_SIZE * len(comps))
    for i, c in enumerate(comps):
        cc[i*R.COMP_SIZE+4:i*R.COMP_SIZE+55] = R.encode_text(c, 51)
    # staff
    SS = R.LAYOUTS[layout]["size"]
    staff, players, nonplayers, prefs = [], [], [], []
    fc, sc, cc_ = [0]*len(firsts), [0]*len(seconds), [0]*len(commons)
    N_PL, N_NP = 30, 6
    for sid in range(N_PL + N_NP):
        r = bytearray(SS)
        struct.pack_into("<i", r, 0, sid)
        f, s, c = rnd.randrange(len(firsts)), rnd.randrange(len(seconds)), (3 if rnd.random() < .1 else 0)
        c = c if c == 3 else -1
        struct.pack_into("<iii", r, 4, f, s, c)
        fc[f] += 1; sc[s] += 1
        if c >= 0: cc_[c] += 1
        import datetime as dt
        d = dt.date(rnd.randrange(1965, 1985), rnd.randrange(1, 13), rnd.randrange(1, 28))
        R.date_set(r, 16, d)
        struct.pack_into("<h", r, 24, d.year)
        struct.pack_into("<ii", r, 26, rnd.randrange(len(nations)), -2)
        struct.pack_into("<i", r, 36, -1)
        free = sid % 7 == 0
        club = -1 if free else rnd.randrange(len(clubs))
        struct.pack_into("<i", r, 57, club)
        r[61] = 11 if sid < N_PL else 8
        if not free:
            R.date_set(r, 62, dt.date(2001, 7, 1)); R.date_set(r, 70, dt.date(2004, 6, 30))
        struct.pack_into("<ii", r, 78, rnd.randrange(500, 20000), rnd.randrange(50000, 5000000))
        for i in range(8): r[86+i] = rnd.randrange(1, 20)
        struct.pack_into("<i", r, R.LAYOUTS[layout]["pl_ptr"], sid if sid < N_PL else -1)
        struct.pack_into("<i", r, R.LAYOUTS[layout]["np_ptr"], -1 if sid < N_PL else sid - N_PL)
        if layout == "v2":
            struct.pack_into("<i", r, R.LAYOUTS[layout]["pf_ptr"], sid)
            prefs.append(bytes(52))
        staff.append(bytes(r))
        if sid < N_PL:
            p = bytearray(R.PL_SIZE)
            struct.pack_into("<i", p, 0, sid)
            p[4] = rnd.randrange(1, 40)
            struct.pack_into("<hhhhh", p, 5, rnd.randrange(30, 180), 0, 0, 0, 0)
            struct.pack_into("<h", p, 5, rnd.randrange(30, 180)); struct.pack_into("<h", p, 7, rnd.randrange(100, 190))
            struct.pack_into("<h", p, 9, rnd.randrange(1, 100)); struct.pack_into("<h", p, 11, rnd.randrange(1, 100)); struct.pack_into("<h", p, 13, rnd.randrange(1, 100))
            for _, o in R.POSITIONS: p[o] = rnd.randrange(1, 20)
            for _, o in R.ATTRS: p[o] = rnd.randrange(1, 20)
            players.append(bytes(p))
        else:
            nonplayers.append(bytes(R.NP_SIZE))
    # rosters
    members = {}
    for sid, r in enumerate(staff):
        c = struct.unpack_from("<i", r, 57)[0]
        if c >= 0: members.setdefault(c, []).append((sid, r[61]))
    for cid, m in members.items():
        slots, failed = R.Database.build_roster(m)
        for k, v in enumerate(slots):
            struct.pack_into("<i", cb, cid*R.CLUB_SIZE+R.ROSTER0+4*k, v)
    ns = [0]*len(nations)
    for r in staff: ns[struct.unpack_from("<i", r, 26)[0]] += 1
    nc = [0]*len(nations)
    for i in range(len(clubs)): nc[i % len(nations)] += 1
    for i in range(len(nations)):
        struct.pack_into("<h", nb, i*R.NATION_SIZE+R.N_CLUBS, nc[i]); struct.pack_into("<i", nb, i*R.NATION_SIZE+R.N_STAFF, ns[i])
    for b, cnt in ((fn, fc), (sn, sc), (cn, cc_)):
        for i, v in enumerate(cnt): b[i*60+59] = min(v, 127)
    sbuf = b"".join(staff) + b"".join(nonplayers) + b"".join(players) + b"".join(prefs)
    np_off = len(staff)*SS; pl_off = np_off + len(nonplayers)*R.NP_SIZE; pf_off = pl_off + len(players)*R.PL_SIZE
    ents = [("staff.dat", 6, len(staff), 0), ("staff.dat", 9, len(nonplayers), np_off), ("staff.dat", 10, len(players), pl_off)]
    if layout == "v2": ents.append(("staff.dat", 22, len(prefs), pf_off))
    ents += [("club.dat", 0, len(clubs), 0), ("nat_club.dat", 1, 0, 0), ("nation.dat", 4, len(nations), 0),
             ("first_names.dat", 13, len(firsts), 0), ("second_names.dat", 14, len(seconds), 0),
             ("common_names.dat", 15, len(commons), 0), ("club_comp.dat", 11, len(comps), 0)]
    idx = bytearray(8)
    for name, tid, cnt, off in ents:
        e = bytearray(67); e[:51] = R.encode_text(name, 51)
        struct.pack_into("<iiii", e, 51, tid, cnt, off, 0)
        idx += e
    files = {"index.dat": idx, "staff.dat": sbuf, "club.dat": cb, "nat_club.dat": ncb, "nation.dat": nb,
             "first_names.dat": fn, "second_names.dat": sn, "common_names.dat": cn, "club_comp.dat": cc}
    for k, v in files.items(): open(os.path.join(out, k), "wb").write(bytes(v))
    return out

if __name__ == "__main__":
    build(sys.argv[1], layout=sys.argv[2] if len(sys.argv) > 2 else "v2")
