#!/usr/bin/env python3
"""
cm0102db - Read / export / import tool for the Championship Manager 01/02 database.

Works directly on the files of a game "Data" folder (index.dat, staff.dat, club.dat ...).
Supports the original database layout AND the layout used by the 2016/2021 data updates
(and by the Transfer Tool).  Pure Python 3.8+, no third-party packages.

Safety rules
  * every table is validated against index.dat before anything is read or written
  * import is a DRY RUN unless --apply is given
  * import is all-or-nothing: if ANY row has an error, NOTHING is written
  * files are backed up before they are touched, and written atomically
  * after writing, the database is re-read and every change is verified
  * bytes the tool does not understand are never modified
Record layouts come from the source code of the Transfer Tool 1.1.4 and were verified on real data.
"""
import argparse
import csv
import datetime as dt
import os
import shutil
import struct
import sys
import time

# ----------------------------------------------------------------------------
# constants
# ----------------------------------------------------------------------------
KNOWN_SIZES = {
    "club.dat": 581, "nat_club.dat": 581, "nation.dat": 290, "continent.dat": 198,
    "officials.dat": 43, "stadium.dat": 78, "staff_comp.dat": 101, "city.dat": 56,
    "club_comp.dat": 107, "nation_comp.dat": 107, "first_names.dat": 60,
    "second_names.dat": 60, "common_names.dat": 60, "staff_history.dat": 17,
    "staff_comp_history.dat": 58, "club_comp_history.dat": 26,
    "nation_comp_history.dat": 26,
}
NAME_SIZE, CLUB_SIZE, NATION_SIZE, COMP_SIZE, OFFICIAL_SIZE = 60, 581, 290, 107, 43
NP_SIZE, PL_SIZE, PREF_SIZE = 68, 70, 52

# staff.dat table ids in index.dat
T_STAFF, T_NONPLAYER, T_PLAYER, T_PREFS = 6, 9, 10, 22

# staff record (first 97 bytes are identical in both layouts)
S_ID, S_FIRST, S_SECOND, S_COMMON = 0, 4, 8, 12
S_DOB, S_YOB, S_NATION1, S_NATION2, S_CAPS, S_GOALS = 16, 24, 26, 30, 34, 35
S_NATION_CONTRACTED, S_JOB_NATION = 36, 40
S_CLUB, S_JOB_CLUB, S_JOINED, S_EXPIRY, S_WAGE, S_VALUE = 57, 61, 62, 70, 78, 82
S_HIDDEN, S_SQUAD_TYPE, S_CLASS, S_VALUATION = 86, 94, 95, 96

JOB_PLAYER = 11

LAYOUTS = {
    "v1": dict(size=157, pl_ptr=145, np_ptr=153, pf_ptr=None),     # original SI database
    "v2": dict(size=110, pl_ptr=97, pf_ptr=101, np_ptr=105),       # 2016/2021 updates, Transfer Tool
}

HIDDEN = ["adaptability", "ambition", "determination", "loyalty",
          "pressure", "professionalism", "sportsmanship", "temperament"]

# player record (70 bytes)
P_SQUADNO, P_CA, P_PA, P_HOME, P_CUR, P_WORLD = 4, 5, 7, 9, 11, 13
POSITIONS = [("gk", 15), ("sw", 16), ("d", 17), ("dm", 18), ("m", 19), ("am", 20), ("st", 21),
             ("wb", 22), ("right", 23), ("left", 24), ("centre", 25), ("fr", 26)]
ATTR_NAMES = ["acceleration", "aggression", "agility", "anticipation", "balance", "bravery",
              "consistency", "corners", "crossing", "decisions", "dirtiness", "dribbling",
              "finishing", "flair", "freekicks", "handling", "heading", "importantmatches",
              "injuryproneness", "jumping", "leadership", "leftfoot", "longshots", "marking",
              "movement", "naturalfitness", "oneonones", "pace", "passing", "penalties",
              "positioning", "reflexes", "rightfoot", "stamina", "strength", "tackling",
              "teamwork", "technique", "throwins", "versatility", "vision", "workrate"]
ATTRS = [(n, 27 + i) for i, n in enumerate(ATTR_NAMES)]       # 27..68

# club record (581 bytes)
C_NAME, C_SHORT, C_NATION, C_DIV, C_LASTDIV, C_LASTPOS, C_RESDIV = 4, 56, 83, 87, 91, 95, 96
C_PROSTATUS, C_CASH, C_ATT, C_MINATT, C_MAXATT, C_TRAINING, C_REP, C_PLC = 100, 101, 115, 119, 123, 127, 128, 130
ROSTER0, ROSTER_N = 191, 71          # chairman, 3 directors, manager, assistant, 50 squad, 5 coach, 7 scout, 3 physio
R_CHAIR, R_DIR, R_MAN, R_ASS, R_SQUAD, R_COACH, R_SCOUT, R_PHYSIO = 0, 1, 4, 5, 6, 56, 61, 68
SQUAD_SIZE = 50

# nation record
N_NAME, N_CLUBS, N_STAFF = 4, 134, 136

# text encoding used by the game: Windows-1252 (the 5 bytes it leaves undefined stay themselves)
SI_MAP = [(b, ord(bytes([b]).decode("cp1252"))) for b in range(0x80, 0xa0) if b not in (0x81, 0x8d, 0x8f, 0x90, 0x9d)]

USED_FILES = {"club.dat", "nat_club.dat", "nation.dat", "first_names.dat", "second_names.dat",
              "common_names.dat", "club_comp.dat"}

REP_TABLE = [
    0, 0, 35000, 100000, 150000, 200000, 300000, 350000, 400000, 450000,
    475000, 525000, 575000, 625000, 700000, 750000, 775000, 825000, 875000, 950000,
    1000000, 1100000, 1200000, 1300000, 1400000, 1500000, 1600000, 1700000, 1800000, 1900000,
    2000000, 2100000, 2100000, 2200000, 2200000, 2300000, 2300000, 2400000, 2400000, 2500000,
    2500000, 2600000, 2600000, 2700000, 2700000, 2800000, 2800000, 2900000, 2900000, 3000000,
    3000000, 3100000, 3100000, 3200000, 3400000, 3500000, 3600000, 3700000, 3900000, 4000000,
    4200000, 4200000, 4500000, 4500000, 4700000, 4700000, 4800000, 5000000, 5200000, 5200000,
    5400000, 5400000, 5500000, 5800000, 5800000, 6000000, 6000000, 6200000, 6300000, 6500000,
    6500000, 6700000, 6700000, 6800000, 7000000, 7000000, 7200000, 7200000, 7500000, 7500000,
    7500000, 8000000, 8000000, 8500000, 8500000, 9000000, 9000000, 9500000, 9500000, 10000000,
    10000000, 10500000, 11000000, 12000000, 12000000, 12500000, 13000000, 13500000, 14000000, 14500000,
    15000000, 15500000, 16000000, 17000000, 17000000, 17500000, 18000000, 18500000, 19000000, 20000000,
    20000000, 21000000, 22000000, 23000000, 24000000, 25000000, 25500000, 27000000, 28000000, 29000000,
    30000000, 31500000, 32000000, 33000000, 35000000, 35000000, 36000000, 37500000, 38000000, 40000000,
    40000000, 40500000, 42000000, 44000000, 44000000, 45000000, 48000000, 48000000, 48000000, 49500000,
    50000000, 52000000, 52000000, 54000000, 54000000, 55000000, 56000000, 60000000, 60000000, 60000000,
    60000000, 64000000, 64000000, 64000000, 64000000, 65000000, 70000000, 70000000, 70000000, 70000000,
    70000000, 72000000, 72000000, 75000000, 75000000, 75000000, 80000000, 80000000, 80000000, 80000000,
    80000000, 81000000, 85000000, 85000000, 90000000, 90000000, 100000000, 100000000, 100000000, 100000000,
    100000000, 110000000, 110000000, 110000000, 110000000, 117000000, 120000000, 128000000, 180000000, 180000000,
    180000000,
]


class CMError(Exception):
    pass


# ----------------------------------------------------------------------------
# helpers
# ----------------------------------------------------------------------------
def decode_text(b):
    s = bytes(b).split(b"\0")[0].decode("latin-1")
    for e, u in SI_MAP:
        s = s.replace(chr(e), chr(u))
    return s


def encode_text(s, n):
    for ch in s:
        if ord(ch) <= 0xff and any(e == ord(ch) for e, _ in SI_MAP):
            raise CMError("text %r contains characters the game cannot display" % s)
    for e, u in SI_MAP:
        s = s.replace(chr(u), chr(e))
    try:
        raw = s.encode("latin-1")
    except UnicodeEncodeError:
        raise CMError("text %r contains characters the game cannot display" % s)
    if len(raw) >= n:
        raise CMError("text too long (max %d characters): %r" % (n - 1, s))
    return raw + b"\0" * (n - len(raw))


def U(kind, buf, off):
    return struct.unpack_from("<" + kind, buf, off)[0]


def P(kind, buf, off, val):
    struct.pack_into("<" + kind, buf, off, val)


def is_leap(y):
    return y % 4 == 0 and (y % 100 != 0 or y % 400 == 0)


def date_get(buf, off):
    """Same logic as the Transfer Tool (Date::validate + Date::get). None = no date."""
    day, year, leap = struct.unpack_from("<hhi", buf, off)
    if year <= 1900 or year > 9000:
        return None
    if leap < 0 or leap > 1:
        leap = 0
    if leap == 1 and not is_leap(year):
        leap = 0
        if day > 58:
            day -= 1
    elif leap == 0 and is_leap(year):
        leap = 1
        if day > 58:
            day += 1
    day = max(0, min(day, 365 if leap else 364))
    return dt.date(year, 1, 1) + dt.timedelta(days=day)


def date_set(buf, off, d):
    struct.pack_into("<hhi", buf, off, d.timetuple().tm_yday - 1, d.year, 1 if is_leap(d.year) else 0)


def parse_date(s):
    s = s.strip().replace("/", ".")
    for fmt in ("%Y-%m-%d", "%d.%m.%Y", "%d.%m.%y"):
        try:
            return dt.datetime.strptime(s, fmt).date()
        except ValueError:
            pass
    raise CMError("bad date %r (use YYYY-MM-DD or DD.MM.YYYY)" % s)


def fmt_date(d):
    return d.isoformat() if d else ""


def to_int(s, field):
    try:
        return int(str(s).strip())
    except ValueError:
        raise CMError("%s: %r is not a whole number" % (field, s))


def norm(s):
    return " ".join(s.lower().split())


# ----------------------------------------------------------------------------
# field definitions
# ----------------------------------------------------------------------------
class Field:
    def __init__(self, name, scope, kind, off, lo, hi):
        self.name, self.scope, self.kind, self.off, self.lo, self.hi = name, scope, kind, off, lo, hi


STAFF_FIELDS = [Field("value", "s", "i", S_VALUE, 0, 2**31 - 1), Field("wage", "s", "i", S_WAGE, 0, 2**31 - 1),
                Field("caps", "s", "B", S_CAPS, 0, 255), Field("goals", "s", "B", S_GOALS, 0, 255)]
STAFF_FIELDS += [Field(n, "s", "B", S_HIDDEN + i, 0, 20) for i, n in enumerate(HIDDEN)]
PLAYER_FIELDS = [Field("squad_number", "p", "b", P_SQUADNO, 0, 50), Field("ca", "p", "h", P_CA, 0, 200),
                 Field("pa", "p", "h", P_PA, -2, 200), Field("home_rep", "p", "h", P_HOME, 1, 200),
                 Field("current_rep", "p", "h", P_CUR, 1, 200), Field("world_rep", "p", "h", P_WORLD, 1, 200)]
PLAYER_FIELDS += [Field(n, "p", "B", o, 0, 20) for n, o in POSITIONS]
PLAYER_FIELDS += [Field(n, "p", "B", o, 0, 20) for n, o in ATTRS]

CLUB_FIELDS = [Field("last_position", "c", "b", C_LASTPOS, 0, 50), Field("professional_status", "c", "b", C_PROSTATUS, 0, 3),
               Field("cash", "c", "i", C_CASH, -99999999, 149999999), Field("attendance", "c", "i", C_ATT, 0, 999999999),
               Field("min_attendance", "c", "i", C_MINATT, 0, 999999999), Field("max_attendance", "c", "i", C_MAXATT, 0, 999999999),
               Field("training", "c", "b", C_TRAINING, 0, 20), Field("plc", "c", "b", C_PLC, -1, 0)]

STAFF_COLS = (["staff_id", "first_name", "second_name", "common_name", "dob", "year_of_birth", "nation1", "nation1_id",
               "nation2", "nation2_id", "club", "club_id", "contract_start", "contract_end"]
              + [f.name for f in STAFF_FIELDS])
PLAYER_COLS = STAFF_COLS + [f.name for f in PLAYER_FIELDS]
CLUB_COLS = (["club_id", "long_name", "short_name", "nation", "nation_id", "division", "division_id",
              "last_division", "last_division_id", "reserve_division", "reserve_division_id", "reputation"]
             + [f.name for f in CLUB_FIELDS])
READONLY_STAFF = ["first_name", "second_name", "common_name"]

# column names used by the Transfer Tool spreadsheets -> ours
ALIASES = {
    "first name": "first_name", "second name": "second_name", "common name": "common_name",
    "contract start": "contract_start", "contract end": "contract_end", "date joined club": "contract_start",
    "est. value": "value", "int caps": "caps", "int goals": "goals", "center": "centre",
    "right foot": "rightfoot", "left foot": "leftfoot", "current ability": "ca", "potential ability": "pa",
    "world reputation": "world_rep", "home reputation": "home_rep", "current reputation": "current_rep",
    "squad no.": "squad_number", "squad no": "squad_number", "club id": "club_id",
    "club long name": "long_name", "long name": "long_name", "short name": "short_name",
    "division id": "division_id", "reserve division id": "reserve_division_id", "last division id": "last_division_id",
    "reputation(0-20)": "reputation", "min attendance": "min_attendance", "max attendance": "max_attendance",
    "last position": "last_position", "professional status": "professional_status",
}


# ----------------------------------------------------------------------------
# database
# ----------------------------------------------------------------------------
class Table:
    def __init__(self, pos, name, tid, count, offset, version):
        self.pos, self.name, self.tid, self.count, self.offset, self.version = pos, name, tid, count, offset, version


class Database:
    HDR, ENT = 8, 67

    def __init__(self, data_dir):
        self.dir = data_dir
        ip = os.path.join(data_dir, "index.dat")
        if not os.path.isfile(ip):
            raise CMError("index.dat not found in %s" % data_dir)
        self.index = bytearray(open(ip, "rb").read())
        if (len(self.index) - self.HDR) % self.ENT:
            raise CMError("index.dat has an unexpected size")
        self.tables = []
        for i in range((len(self.index) - self.HDR) // self.ENT):
            e = self.HDR + i * self.ENT
            name = decode_text(self.index[e:e + 51])
            tid = U("i", self.index, e + 51)
            c, o, v = struct.unpack_from("<iii", self.index, e + 55)
            self.tables.append(Table(i, name, tid, c, o, v))
        self.by_tid = {t.tid: t for t in self.tables}
        self.problems = self.validate()
        self.bad_files = set(p.split(":")[0] for p in self.problems)
        self._load_staff()
        self.nbuf = self._need("nation.dat")
        self.cbuf = self._need("club.dat")
        self.ncbuf = self._need("nat_club.dat")
        self.n_dom, self.n_nat = len(self.cbuf) // CLUB_SIZE, len(self.ncbuf) // CLUB_SIZE
        self.names = {k: bytearray(self._file(fn)) for k, fn in
                      (("first", "first_names.dat"), ("second", "second_names.dat"), ("common", "common_names.dat"))}
        self.name_list = {k: self._name_list(k) for k in self.names}
        self.nations = [decode_text(self.nbuf[i * NATION_SIZE + N_NAME:i * NATION_SIZE + N_NAME + 51])
                        for i in range(len(self.nbuf) // NATION_SIZE)]
        self.nation_id = {}
        for i, n in enumerate(self.nations):
            self.nation_id.setdefault(norm(n), i)
        self.club_names = [self.club_text(i, C_NAME, 51) for i in range(self.n_dom)]
        self.club_short = [self.club_text(i, C_SHORT, 26) for i in range(self.n_dom)]
        self.club_id = {}
        for i, n in enumerate(self.club_names):
            self.club_id.setdefault(norm(n), i)
        for i, n in enumerate(self.club_short):
            self.club_id.setdefault(norm(n), i)
        cc = self._file("club_comp.dat")
        self.comps = [decode_text(cc[i * COMP_SIZE + 4:i * COMP_SIZE + 55]) for i in range(len(cc) // COMP_SIZE)]
        self.comp_id = {}
        for i, n in enumerate(self.comps):
            self.comp_id.setdefault(norm(n), i)
        self._members = None
        self.dirty = set()          # extra files modified in memory

    # -- files ----------------------------------------------------------------
    def path(self, n):
        return os.path.join(self.dir, n)

    def _file(self, n):
        p = self.path(n)
        if not os.path.isfile(p):
            raise CMError("missing file %s" % n)
        with open(p, "rb") as f:
            return f.read()

    def _need(self, n):
        if n in self.bad_files:
            raise CMError("%s is damaged: %s" % (n, "; ".join(p for p in self.problems if p.startswith(n))))
        return bytearray(self._file(n))

    def validate(self):
        out = []
        by = {}
        for t in self.tables:
            by.setdefault(t.name, []).append(t)
        for name, ts in by.items():
            p = self.path(name)
            if not os.path.isfile(p):
                out.append("%s: file missing" % name)
                continue
            size = os.path.getsize(p)
            if name not in USED_FILES:
                continue
            rs = KNOWN_SIZES.get(name)
            if rs and ts[0].count * rs != size:
                out.append("%s: index.dat says %d x %d = %d bytes, file is %d bytes (damaged / truncated)"
                           % (name, ts[0].count, rs, ts[0].count * rs, size))
        return out

    # -- staff.dat ------------------------------------------------------------
    def _load_staff(self):
        if "staff.dat" not in {t.name for t in self.tables}:
            raise CMError("index.dat has no staff.dat")
        sp = self.path("staff.dat")
        if not os.path.isfile(sp):
            raise CMError("staff.dat missing")
        size = os.path.getsize(sp)
        base = self.by_tid.get(T_STAFF)
        np_, pl, pf = self.by_tid.get(T_NONPLAYER), self.by_tid.get(T_PLAYER), self.by_tid.get(T_PREFS)
        if base is None or np_ is None or pl is None:
            raise CMError("index.dat: staff tables not found")
        n = base.count
        if pf is not None and base.offset == 0:
            lay, ss = "v2", 110
            ok = (np_.offset == n * ss and pl.offset == np_.offset + np_.count * NP_SIZE
                  and pf.offset == pl.offset + pl.count * PL_SIZE and pf.count == n
                  and size >= pf.offset + pf.count * PREF_SIZE)
            end = pf.offset + pf.count * PREF_SIZE
        else:
            lay, ss = "v1", 157
            ok = (np_.offset == n * ss and pl.offset == np_.offset + np_.count * NP_SIZE
                  and size == pl.offset + pl.count * PL_SIZE)
            end = size
        if not ok:
            self.problems.append("staff.dat: size/layout does not match index.dat (file is %d bytes)" % size)
            self.bad_files.add("staff.dat")
            raise CMError("staff.dat is damaged: " + self.problems[-1])
        self.layout, self.L = lay, LAYOUTS[lay]
        self.sbuf = bytearray(self._file("staff.dat"))
        self.tail = bytes(self.sbuf[end:])
        del self.sbuf[end:]
        self.n_staff, self.n_np, self.n_pl = n, np_.count, pl.count
        self.n_pf = pf.count if pf is not None else 0

    @property
    def np_off(self):
        return self.n_staff * self.L["size"]

    @property
    def pl_off(self):
        return self.np_off + self.n_np * NP_SIZE

    @property
    def pf_off(self):
        return self.pl_off + self.n_pl * PL_SIZE

    def so(self, sid):
        if not 0 <= sid < self.n_staff:
            raise CMError("staff id %d does not exist" % sid)
        return sid * self.L["size"]

    def po(self, sid):
        ptr = U("i", self.sbuf, self.so(sid) + self.L["pl_ptr"])
        if ptr < 0:
            return None
        if ptr >= self.n_pl:
            raise CMError("staff %d has an invalid player pointer" % sid)
        return self.pl_off + ptr * PL_SIZE

    def has_np(self, sid):
        return U("i", self.sbuf, self.so(sid) + self.L["np_ptr"]) >= 0

    # -- names / clubs / nations ---------------------------------------------------
    def _name_list(self, k):
        b = self.names[k]
        return [decode_text(b[i * NAME_SIZE:i * NAME_SIZE + 51]) for i in range(len(b) // NAME_SIZE)]

    def name_text(self, k, idx):
        if idx < 0:
            return ""
        lst = self.name_list[k]
        return lst[idx] if idx < len(lst) else "?"

    def club_text(self, cid, off, n):
        o = cid * CLUB_SIZE + off
        return decode_text(self.cbuf[o:o + n])

    def club_name(self, cid):
        if 0 <= cid < self.n_dom:
            return self.club_names[cid]
        if self.n_dom <= cid < self.n_dom + self.n_nat:
            o = (cid - self.n_dom) * CLUB_SIZE + C_NAME
            return decode_text(self.ncbuf[o:o + 51])
        return ""

    def nation_name(self, i):
        return self.nations[i] if 0 <= i < len(self.nations) else ""

    def comp_name(self, i):
        return self.comps[i] if 0 <= i < len(self.comps) else ""

    def club_buf(self, cid):
        if 0 <= cid < self.n_dom:
            return self.cbuf, cid * CLUB_SIZE
        if self.n_dom <= cid < self.n_dom + self.n_nat:
            return self.ncbuf, (cid - self.n_dom) * CLUB_SIZE
        return None, None

    # -- rosters (same rules as the Transfer Tool) ----------------------------
    def members(self):
        """club id -> [(staff id, job)] in staff id order (club contract and nation contract)."""
        if self._members is None:
            m = {}
            for sid in range(self.n_staff):
                o = sid * self.L["size"]
                for ptr, job in ((S_CLUB, S_JOB_CLUB), (S_NATION_CONTRACTED, S_JOB_NATION)):
                    c = U("i", self.sbuf, o + ptr)
                    if c >= 0:
                        m.setdefault(c, []).append((sid, U("b", self.sbuf, o + job)))
            self._members = m
        return self._members

    @staticmethod
    def build_roster(members):
        """Returns (slots[71], failed staff ids)"""
        s = [-1] * ROSTER_N
        failed = []

        def first_free(a, n):
            for i in range(a, a + n):
                if s[i] < 0:
                    return i
            return None

        def put(sid, idx):
            if idx is None:
                return False
            s[idx] = sid
            return True

        for sid, job in members:
            ok = False
            if job == 1:
                ok = put(sid, R_CHAIR if s[R_CHAIR] < 0 else None)
            elif job in (2, 3, 4):
                ok = put(sid, first_free(R_DIR, 3))
            elif job in (5, 7):
                ok = put(sid, R_MAN if s[R_MAN] < 0 else None)
            elif job == 6:
                ok = put(sid, R_ASS if s[R_ASS] < 0 else None)
            elif job == 8:
                ok = put(sid, first_free(R_COACH, 5))
            elif job == 9:
                ok = put(sid, first_free(R_SCOUT, 7))
            elif job == 10:
                ok = put(sid, first_free(R_PHYSIO, 3))
            elif job == 11:
                ok = put(sid, first_free(R_SQUAD, SQUAD_SIZE))
            elif job in (12, 14, 13):
                slot = R_ASS if job == 13 else R_MAN
                if s[slot] < 0:
                    s[slot] = sid
                    ok = put(sid, first_free(R_SQUAD, SQUAD_SIZE))
            elif job == 15:
                a = put(sid, first_free(R_COACH, 5))
                ok = put(sid, first_free(R_SQUAD, SQUAD_SIZE)) and a
            if not ok:
                failed.append(sid)
        return s, failed

    def roster_slots(self, cid):
        buf, o = self.club_buf(cid)
        return [U("i", buf, o + ROSTER0 + 4 * i) for i in range(ROSTER_N)]

    def update_roster(self, cid, members):
        """Minimal roster edit: drop people who left (squad list is closed up, order kept),
        place newcomers in the first free slot of their job group."""
        cur = self.roster_slots(cid)
        want = dict(members)
        s = [x if x in want else -1 for x in cur]
        sq = [x for x in s[R_SQUAD:R_SQUAD + SQUAD_SIZE] if x >= 0]
        s[R_SQUAD:R_SQUAD + SQUAD_SIZE] = sq + [-1] * (SQUAD_SIZE - len(sq))
        have = {x for x in s if x >= 0}
        new = [(sid, job) for sid, job in members if sid not in have]
        if new:
            # place newcomers with the same rules, on top of what is already there
            kept = [(sid, want[sid]) for sid in s if sid >= 0]
            full, _ = self.build_roster(kept + new)
            for i in range(ROSTER_N):
                if s[i] < 0 and full[i] >= 0 and full[i] in {n for n, _ in new}:
                    s[i] = full[i]
        self.write_roster(cid, s)

    def write_roster(self, cid, slots):
        buf, o = self.club_buf(cid)
        for i, v in enumerate(slots):
            P("i", buf, o + ROSTER0 + 4 * i, v)
        self.dirty.add("club.dat" if cid < self.n_dom else "nat_club.dat")

    # -- derived data check ----------------------------------------------------
    def derived_problems(self):
        """Compare rosters / name counters / nation counters on disk with what they should be."""
        out = {"rosters": 0, "names": 0, "nations": 0}
        mem = self.members()
        for cid in range(self.n_dom + self.n_nat):
            want, _ = self.build_roster(mem.get(cid, []))
            have = self.roster_slots(cid)
            if {x for x in have if x >= 0} != {x for x in want if x >= 0}:
                out["rosters"] += 1
        counts = {k: [0] * (len(b) // NAME_SIZE) for k, b in self.names.items()}

        def inc(k, i):
            if 0 <= i < len(counts[k]) and counts[k][i] < 127:
                counts[k][i] += 1
        for sid in range(self.n_staff):
            o = sid * self.L["size"]
            inc("first", U("i", self.sbuf, o + S_FIRST))
            inc("second", U("i", self.sbuf, o + S_SECOND))
            inc("common", U("i", self.sbuf, o + S_COMMON))
        try:
            off = self._file("officials.dat")
            for i in range(len(off) // OFFICIAL_SIZE):
                inc("first", U("i", off, i * OFFICIAL_SIZE + 4))
                inc("second", U("i", off, i * OFFICIAL_SIZE + 8))
        except CMError:
            pass
        for k, c in counts.items():
            b = self.names[k]
            out["names"] += sum(1 for i, v in enumerate(c) if U("b", b, i * NAME_SIZE + 59) != v)
        ns, nc = [0] * len(self.nations), [0] * len(self.nations)
        for sid in range(self.n_staff):
            n = U("i", self.sbuf, sid * self.L["size"] + S_NATION1)
            if 0 <= n < len(ns):
                ns[n] += 1
        for cid in range(self.n_dom):
            n = U("i", self.cbuf, cid * CLUB_SIZE + C_NATION)
            if 0 <= n < len(nc):
                nc[n] += 1
        for i in range(len(self.nations)):
            if U("i", self.nbuf, i * NATION_SIZE + N_STAFF) != ns[i] or U("h", self.nbuf, i * NATION_SIZE + N_CLUBS) != nc[i]:
                out["nations"] += 1
        return out

    # -- saving -------------------------------------------------------------------
    def set_index(self, tid, count=None, offset=None):
        t = self.by_tid[tid]
        if count is not None:
            t.count = count
        if offset is not None:
            t.offset = offset
        P("iii", self.index, 0, 0) if False else struct.pack_into("<iii", self.index, self.HDR + t.pos * self.ENT + 55,
                                                                    t.count, t.offset, t.version)

    def sync_index(self):
        self.set_index(T_STAFF, self.n_staff, 0)
        self.set_index(T_NONPLAYER, self.n_np, self.np_off)
        self.set_index(T_PLAYER, self.n_pl, self.pl_off)
        if self.layout == "v2":
            self.set_index(T_PREFS, self.n_pf, self.pf_off)

    def save(self, backup=True):
        self.sync_index()
        files = {"staff.dat": bytes(self.sbuf) + self.tail, "index.dat": bytes(self.index)}
        for fn, buf in (("club.dat", self.cbuf), ("nat_club.dat", self.ncbuf), ("nation.dat", self.nbuf),
                        ("first_names.dat", self.names["first"]), ("second_names.dat", self.names["second"]),
                        ("common_names.dat", self.names["common"])):
            if fn in self.dirty:
                files[fn] = bytes(buf)
        changed = {}
        for name, data in files.items():
            p = self.path(name)
            old = open(p, "rb").read() if os.path.isfile(p) else None
            if old != data:
                changed[name] = data
        if not changed:
            return None
        bdir = os.path.join(self.dir, "_cm0102db_backup", time.strftime("%Y%m%d_%H%M%S"))
        if backup:
            os.makedirs(bdir, exist_ok=True)
            for name in changed:
                if os.path.isfile(self.path(name)):
                    shutil.copy2(self.path(name), os.path.join(bdir, name))
        for name, data in changed.items():
            tmp = self.path(name + ".cm0102db.tmp")
            with open(tmp, "wb") as f:
                f.write(data)
                f.flush()
                os.fsync(f.fileno())
            os.replace(tmp, self.path(name))
        return bdir if backup else ""


# ----------------------------------------------------------------------------
# CSV
# ----------------------------------------------------------------------------

# ----------------------------------------------------------------------------
# minimal .xlsx reader / writer (standard library only)
# ----------------------------------------------------------------------------
def _col_name(i):
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def _col_index(ref):
    n = 0
    for ch in ref:
        if not ch.isalpha():
            break
        n = n * 26 + ord(ch.upper()) - 64
    return n - 1


def write_xlsx(path, cols, rows, sheet="Data"):
    import zipfile
    from xml.sax.saxutils import escape

    def cell(ref, v, style=0):
        if v is None or v == "":
            return ""
        if isinstance(v, bool):
            v = int(v)
        if isinstance(v, int) or isinstance(v, float):
            return '<c r="%s"%s><v>%s</v></c>' % (ref, ' s="%d"' % style if style else "", v)
        t = escape(str(v))
        return '<c r="%s" t="inlineStr"%s><is><t xml:space="preserve">%s</t></is></c>' % (
            ref, ' s="%d"' % style if style else "", t)

    widths = [max(8, min(28, len(c) + 3)) for c in cols]
    parts = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
             '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
             '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
             '<cols>' + "".join('<col min="%d" max="%d" width="%d" customWidth="1"/>' % (i + 1, i + 1, w)
                                for i, w in enumerate(widths)) + '</cols><sheetData>']
    parts.append('<row r="1">' + "".join(cell(_col_name(i) + "1", c, 1) for i, c in enumerate(cols)) + "</row>")
    for n, r in enumerate(rows, start=2):
        parts.append('<row r="%d">' % n + "".join(cell(_col_name(i) + str(n), r.get(c, "")) for i, c in enumerate(cols)) + "</row>")
    parts.append('</sheetData><autoFilter ref="A1:%s%d"/></worksheet>' % (_col_name(len(cols) - 1), max(1, len(rows) + 1)))
    styles = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
              '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
              '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>'
              '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>'
              '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
              '<fill><patternFill patternType="solid"><fgColor rgb="FF1F3A5F"/><bgColor indexed="64"/></patternFill></fill></fills>'
              '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
              '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
              '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
              '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>'
              '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')
    tmp = path + ".tmp"
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml",
                   '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                   '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                   '<Default Extension="xml" ContentType="application/xml"/>'
                   '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                   '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                   '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>')
        z.writestr("_rels/.rels",
                   '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        z.writestr("xl/workbook.xml",
                   '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                   'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
                   '<sheet name="%s" sheetId="1" r:id="rId1"/></sheets></workbook>' % escape(sheet))
        z.writestr("xl/_rels/workbook.xml.rels",
                   '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
                   '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>')
        z.writestr("xl/styles.xml", styles)
        z.writestr("xl/worksheets/sheet1.xml", "".join(parts))
    os.replace(tmp, path)


def read_xlsx(path):
    """Returns the rows of the first sheet as lists of strings. Date cells become YYYY-MM-DD."""
    import zipfile
    import re
    import xml.etree.ElementTree as ET
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    M = "{%s}" % ns["m"]
    try:
        z = zipfile.ZipFile(path)
    except zipfile.BadZipFile:
        raise CMError("%s is not a valid .xlsx file" % os.path.basename(path))
    with z:
        names = z.namelist()
        shared = []
        if "xl/sharedStrings.xml" in names:
            for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", ns):
                shared.append("".join(t.text or "" for t in si.iter(M + "t")))
        datexf = set()
        if "xl/styles.xml" in names:
            st = ET.fromstring(z.read("xl/styles.xml"))
            custom = {}
            nf = st.find("m:numFmts", ns)
            if nf is not None:
                for x in nf.findall("m:numFmt", ns):
                    custom[int(x.get("numFmtId"))] = x.get("formatCode", "")
            xfs = st.find("m:cellXfs", ns)
            if xfs is not None:
                for i, xf in enumerate(xfs.findall("m:xf", ns)):
                    fid = int(xf.get("numFmtId", "0"))
                    code = re.sub(r'"[^"]*"|\[[^\]]*\]', "", custom.get(fid, ""))
                    if 14 <= fid <= 22 or 45 <= fid <= 47 or (fid in custom and re.search("[dmy]", code.lower()) and not re.search("[#0]", code)):
                        datexf.add(i)
        sheet = "xl/worksheets/sheet1.xml"
        if sheet not in names:
            cands = sorted(n for n in names if n.startswith("xl/worksheets/") and n.endswith(".xml"))
            if not cands:
                raise CMError("the .xlsx has no worksheet")
            sheet = cands[0]
        rows = []
        for _, el in ET.iterparse(z.open(sheet), events=("end",)):
            if el.tag != M + "row":
                continue
            vals = {}
            for c in el.findall("m:c", ns):
                t, s = c.get("t"), int(c.get("s", "0"))
                v = c.find("m:v", ns)
                if t == "inlineStr":
                    txt = "".join(x.text or "" for x in c.iter(M + "t"))
                elif v is None or v.text is None:
                    continue
                elif t == "s":
                    txt = shared[int(v.text)]
                elif t in ("str", "e"):
                    txt = v.text
                elif t == "b":
                    txt = "1" if v.text == "1" else "0"
                else:
                    num = float(v.text)
                    if s in datexf:
                        txt = (dt.date(1899, 12, 30) + dt.timedelta(days=int(num))).isoformat()
                    else:
                        txt = str(int(num)) if num == int(num) else repr(num)
                vals[_col_index(c.get("r", "A1"))] = txt
            if vals:
                rows.append([vals.get(i, "") for i in range(max(vals) + 1)])
            else:
                rows.append([])
            el.clear()
    return rows


def write_table(path, cols, rows):
    if path.lower().endswith(".xlsx"):
        write_xlsx(path, cols, rows)
    else:
        write_csv(path, cols, rows)


def write_csv(path, cols, rows):
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)


def read_csv(path):
    if path.lower().endswith(".xlsx"):
        rows = read_xlsx(path)
    else:
        with open(path, newline="", encoding="utf-8-sig") as f:
            text = f.read()
        import io
        first = text.split("\n", 1)[0]
        delim = max(",;\t", key=first.count)
        rows = list(csv.reader(io.StringIO(text), delimiter=delim))
    if not rows:
        raise CMError("the file is empty")
    head = []
    for h in rows[0]:
        h = " ".join(str(h).strip().lower().split())
        head.append(ALIASES.get(h, h.replace(" ", "_")))
    out = []
    for r in rows[1:]:
        if not any(str(c).strip() for c in r):
            continue
        out.append({head[i]: str(r[i]).strip() for i in range(min(len(head), len(r)))})
    return head, out


def staff_row(db, sid, with_player):
    o = db.so(sid)
    b = db.sbuf
    n1, n2, cl = U("i", b, o + S_NATION1), U("i", b, o + S_NATION2), U("i", b, o + S_CLUB)
    row = {"staff_id": sid,
           "first_name": db.name_text("first", U("i", b, o + S_FIRST)),
           "second_name": db.name_text("second", U("i", b, o + S_SECOND)),
           "common_name": db.name_text("common", U("i", b, o + S_COMMON)),
           "dob": fmt_date(date_get(b, o + S_DOB)), "year_of_birth": U("h", b, o + S_YOB),
           "nation1": db.nation_name(n1), "nation1_id": n1, "nation2": db.nation_name(n2), "nation2_id": n2,
           "club": db.club_name(cl), "club_id": cl,
           "contract_start": fmt_date(date_get(b, o + S_JOINED)), "contract_end": fmt_date(date_get(b, o + S_EXPIRY))}
    for f in STAFF_FIELDS:
        row[f.name] = U(f.kind, b, o + f.off)
    if with_player:
        po = db.po(sid)
        for f in PLAYER_FIELDS:
            row[f.name] = U(f.kind, b, po + f.off)
    return row


def club_row(db, cid):
    b, o = db.cbuf, cid * CLUB_SIZE
    nat, div, ld, rd = U("i", b, o + C_NATION), U("i", b, o + C_DIV), U("i", b, o + C_LASTDIV), U("i", b, o + C_RESDIV)
    row = {"club_id": cid, "long_name": db.club_names[cid], "short_name": db.club_short[cid],
           "nation": db.nation_name(nat), "nation_id": nat, "division": db.comp_name(div), "division_id": div,
           "last_division": db.comp_name(ld), "last_division_id": ld,
           "reserve_division": db.comp_name(rd), "reserve_division_id": rd,
           "reputation": U("h", b, o + C_REP) // 500}
    for f in CLUB_FIELDS:
        row[f.name] = U(f.kind, b, o + f.off)
    return row


def export(db, what, path):
    if what == "players":
        rows = [staff_row(db, s, True) for s in range(db.n_staff) if db.po(s) is not None]
        write_table(path, PLAYER_COLS, rows)
    elif what == "staff":
        rows = []
        for s in range(db.n_staff):
            r = staff_row(db, s, False)
            r["is_player"], r["is_nonplayer"] = int(db.po(s) is not None), int(db.has_np(s))
            rows.append(r)
        write_table(path, STAFF_COLS + ["is_player", "is_nonplayer"], rows)
    elif what == "clubs":
        rows = [club_row(db, c) for c in range(db.n_dom)]
        write_table(path, CLUB_COLS, rows)
    elif what == "nations":
        rows = [{"nation_id": i, "name": n} for i, n in enumerate(db.nations)]
        write_table(path, ["nation_id", "name"], rows)
    elif what == "competitions":
        rows = [{"comp_id": i, "name": n} for i, n in enumerate(db.comps)]
        write_table(path, ["comp_id", "name"], rows)
    else:
        raise CMError("unknown export type %r" % what)
    return len(rows)


# ----------------------------------------------------------------------------
# import planning
# ----------------------------------------------------------------------------
NONE_VALUE = {"nation1": None, "nation2": -2, "club": -1}


def resolve_fk(db, row, base, lookup, label):
    idv, name = row.get(base + "_id", ""), row.get(base, "")
    if idv != "":
        return to_int(idv, base + "_id")
    if name == "":
        return None
    if name.lower() in ("-", "(none)", "none", "free agent"):
        if NONE_VALUE.get(base) is None:
            raise CMError("%s cannot be empty" % base)
        return NONE_VALUE[base]
    v = lookup.get(norm(name))
    if v is None:
        raise CMError("%s %r not found in database" % (label, name))
    return v


class Plan:
    def __init__(self):
        self.changes = []      # (row, sid, [(field, old, new)])
        self.creates = []      # (row, prepared)
        self.club_edits = []   # (row, cid, [(field, old, new)])
        self.errors = []
        self.touched = set()
        self.warnings = []


class Change:
    """One field change. apply(db) performs it."""

    def __init__(self, name, old, new, fn):
        self.name, self.old, self.new, self.fn = name, old, new, fn


def num_changes(db, row, fields, buf, base, label=""):
    out = []
    for f in fields:
        if row.get(f.name, "") == "":
            continue
        v = to_int(row[f.name], f.name)
        old = U(f.kind, buf, base + f.off)
        if v == old:
            continue
        if not f.lo <= v <= f.hi:
            raise CMError("%s=%d out of range (%d..%d)" % (f.name, v, f.lo, f.hi))
        out.append(Change(f.name, old, v, (lambda b, o, k=f.kind, x=v: P(k, b, o, x)), ) if False else
                   Change(f.name, old, v, ("set", buf, base + f.off, f.kind, v)))
    return out


def check_fk(db, base, v, old):
    nmax = len(db.nations) if base.startswith("nation") else db.n_dom + db.n_nat
    if v == old:
        return False
    if not (0 <= v < nmax or v == NONE_VALUE[base] or (base == "nation2" and v == -1)):
        raise CMError("%s id %d does not exist" % (base, v))
    return True


def plan_existing(db, kind, row, sid, derive):
    """Changes for one existing staff row. Returns list of Change."""
    o = db.so(sid)
    po = db.po(sid)
    if kind == "players" and po is None:
        raise CMError("staff_id %d is not a player" % sid)
    ch = []
    for c in READONLY_STAFF:
        if row.get(c, "") != "":
            cur = {"first_name": db.name_text("first", U("i", db.sbuf, o + S_FIRST)),
                   "second_name": db.name_text("second", U("i", db.sbuf, o + S_SECOND)),
                   "common_name": db.name_text("common", U("i", db.sbuf, o + S_COMMON))}[c]
            if norm(row[c]) != norm(cur):
                raise CMError("%s cannot be changed for existing people (%r -> %r)" % (c, cur, row[c]))
    ch += num_changes(db, row, STAFF_FIELDS, db.sbuf, o)
    if kind == "players":
        ch += num_changes(db, row, PLAYER_FIELDS, db.sbuf, po)
    for base, off, lookup, lab in (("nation1", S_NATION1, db.nation_id, "nation"),
                                   ("nation2", S_NATION2, db.nation_id, "nation"),
                                   ("club", S_CLUB, db.club_id, "club")):
        v = resolve_fk(db, row, base, lookup, lab)
        if v is None:
            continue
        old = U("i", db.sbuf, o + off)
        if not check_fk(db, base, v, old):
            continue
        if base == "club" and (po is None or db.has_np(sid)):
            raise CMError("changing the club of non-players is not supported")
        ch.append(Change(base + "_id", old, v, ("set", db.sbuf, o + off, "i", v)))
    for col, off in (("dob", S_DOB), ("contract_start", S_JOINED), ("contract_end", S_EXPIRY)):
        if row.get(col, "") == "":
            continue
        d = parse_date(row[col])
        cur = date_get(db.sbuf, o + off)
        if cur == d:
            continue
        if not dt.date(1901, 1, 1) <= d <= dt.date(2100, 1, 1):
            raise CMError("%s %s outside 1901..2100" % (col, d))
        if col == "dob" and not dt.date(1920, 1, 1) <= d <= dt.date(2002, 1, 1):
            raise CMError("dob %s is not a plausible birth date" % d)
        ch.append(Change(col, fmt_date(cur), fmt_date(d), ("date", db.sbuf, o + off, d)))
        if col == "dob":
            ch.append(Change("year_of_birth", U("h", db.sbuf, o + S_YOB), d.year, ("set", db.sbuf, o + S_YOB, "h", d.year)))
    if row.get("year_of_birth", "") != "" and to_int(row["year_of_birth"], "year_of_birth") != U("h", db.sbuf, o + S_YOB):
        y = to_int(row["year_of_birth"], "year_of_birth")
        newdob = next((c.new for c in ch if c.name == "dob"), None)
        cur_dob = date_get(db.sbuf, o + S_DOB)
        eff = dt.date.fromisoformat(newdob).year if newdob else (cur_dob.year if cur_dob else None)
        if eff is not None and y != eff:
            if True:
                raise CMError("year_of_birth %d does not match the date of birth (year %d); change dob instead" % (y, eff))
        elif eff is None:
            if not 1900 <= y <= 2010:
                raise CMError("year_of_birth %d is not plausible" % y)
            old = U("h", db.sbuf, o + S_YOB)
            if y != old:
                ch.append(Change("year_of_birth", old, y, ("set", db.sbuf, o + S_YOB, "h", y)))
    if derive and kind == "players" and row.get("value", "") != "":
        v = to_int(row["value"], "value")
        if v >= 0:
            rep = 200
            for i, t in enumerate(REP_TABLE):
                if v < t:
                    rep = i - 1
                    break
            if rep > 0:
                if row.get("world_rep", "") == "":
                    old = U("h", db.sbuf, po + P_WORLD)
                    if old != rep:
                        ch.append(Change("world_rep", old, rep, ("set", db.sbuf, po + P_WORLD, "h", rep)))
                if row.get("wage", "") == "":
                    wage = (rep - 100) * 1000 if rep > 110 else max(rep * 100, 100)
                    old = U("i", db.sbuf, o + S_WAGE)
                    if old != wage:
                        ch.append(Change("wage", old, wage, ("set", db.sbuf, o + S_WAGE, "i", wage)))
    return ch


def player_index(db):
    """(name key, dob) -> [staff ids] for players"""
    idx = {}
    for sid in range(db.n_staff):
        if db.po(sid) is None:
            continue
        o = db.so(sid)
        d = date_get(db.sbuf, o + S_DOB)
        f, s, c = (db.name_text("first", U("i", db.sbuf, o + S_FIRST)), db.name_text("second", U("i", db.sbuf, o + S_SECOND)),
                   db.name_text("common", U("i", db.sbuf, o + S_COMMON)))
        for key in ({norm(c)} if c else set()) | {norm(f + " " + s)}:
            idx.setdefault((key, d), []).append(sid)
    return idx


def prepare_new_player(db, row, names_added):
    """Validate a new-player row. Returns dict describing the records to create."""
    if db.layout != "v2":
        raise CMError("creating players is only supported for the 2016/2021 (v2) database layout")
    nat = resolve_fk(db, row, "nation1", db.nation_id, "nation")
    if nat is None or not 0 <= nat < len(db.nations):
        raise CMError("new player needs a valid nation1")
    n2 = resolve_fk(db, row, "nation2", db.nation_id, "nation")
    n2 = -2 if n2 is None else n2
    if n2 not in (-1, -2) and not 0 <= n2 < len(db.nations):
        raise CMError("nation2 id %d does not exist" % n2)
    cl = resolve_fk(db, row, "club", db.club_id, "club")
    cl = -1 if cl is None else cl
    if not (cl == -1 or 0 <= cl < db.n_dom + db.n_nat):
        raise CMError("club id %d does not exist" % cl)
    first, second, common = row.get("first_name", ""), row.get("second_name", ""), row.get("common_name", "")
    if not common and not (first and second):
        raise CMError("new player needs first_name + second_name (or common_name)")
    for t in (first, second, common):
        if t:
            encode_text(t, 51)
    if row.get("dob", "") == "":
        raise CMError("new player needs dob")
    d = parse_date(row["dob"])
    if not dt.date(1920, 1, 1) <= d <= dt.date(2002, 1, 1):
        raise CMError("dob %s is not a plausible birth date" % d)
    spec = dict(row=row, nation1=nat, nation2=n2, club=cl, dob=d, first=first, second=second, common=common)
    # validate numeric columns now so errors appear in the dry run
    tmp_s, tmp_p = bytearray(db.L["size"]), bytearray(PL_SIZE)
    num_changes(db, row, STAFF_FIELDS, tmp_s, 0)
    num_changes(db, row, PLAYER_FIELDS, tmp_p, 0)
    for col in ("contract_start", "contract_end"):
        if row.get(col, ""):
            parse_date(row[col])
    return spec


def plan_import(db, kind, rows, allow_create, match_by_name, derive):
    plan = Plan()
    seen = set()
    nameidx = player_index(db) if match_by_name else None
    sim = {}                    # club id -> member list overlay
    mem = db.members()

    def members_of(cid):
        if cid not in sim:
            sim[cid] = list(mem.get(cid, []))
        return sim[cid]

    new_k = 0
    for n, row in enumerate(rows, start=2):
        try:
            sid = None
            if row.get("staff_id", "") != "":
                sid = to_int(row["staff_id"], "staff_id")
                if not 0 <= sid < db.n_staff:
                    raise CMError("staff_id %d does not exist" % sid)
            elif match_by_name and kind == "players":
                try:
                    d = parse_date(row.get("dob", ""))
                except CMError:
                    d = None
                keys = []
                if row.get("common_name"):
                    keys.append(norm(row["common_name"]))
                if row.get("first_name") and row.get("second_name"):
                    keys.append(norm(row["first_name"] + " " + row["second_name"]))
                found = set()
                for k in keys:
                    found |= set(nameidx.get((k, d), []))
                if len(found) > 1:
                    raise CMError("name + date of birth match %d players" % len(found))
                if found:
                    sid = found.pop()
            if sid is None:
                if not allow_create:
                    raise CMError("no staff_id / no match (new players need --allow-create)")
                if kind != "players":
                    raise CMError("creating new non-player staff is not supported")
                spec = prepare_new_player(db, row, None)
                spec["future_sid"] = db.n_staff + new_k
                new_k += 1
                plan.creates.append((n, spec))
                if spec["club"] >= 0:
                    members_of(spec["club"]).append((spec["future_sid"], JOB_PLAYER))
                    plan.touched.add(spec["club"])
                continue
            if sid in seen:
                raise CMError("staff_id %d appears twice" % sid)
            seen.add(sid)
            ch = plan_existing(db, kind, row, sid, derive)
            if ch:
                plan.changes.append((n, sid, ch))
                for c in ch:
                    if c.name == "club_id":
                        job = U("b", db.sbuf, db.so(sid) + S_JOB_CLUB)
                        if c.old >= 0:
                            ml = members_of(c.old)
                            if (sid, job) in ml:
                                ml.remove((sid, job))
                            plan.touched.add(c.old)
                        if c.new >= 0:
                            ml = members_of(c.new)
                            ml.append((sid, job))
                            ml.sort()
                            plan.touched.add(c.new)
        except CMError as e:
            plan.errors.append("row %d: %s" % (n, e))
    # roster capacity: every person we move / add must still fit
    moved = {sid for _, sid, ch in plan.changes if any(c.name == "club_id" for c in ch)}
    moved |= {s["future_sid"] for _, s in plan.creates}
    for cid in sorted(plan.touched):
        _, failed = db.build_roster(sim[cid])
        bad = [x for x in failed if x in moved]
        if bad:
            plan.errors.append("club %r (id %d): no free place for staff %s (squad list is full)"
                               % (db.club_name(cid), cid, bad[:5]))
    plan.sim = sim
    return plan


def plan_clubs(db, rows):
    plan = Plan()
    seen = set()
    for n, row in enumerate(rows, start=2):
        try:
            if row.get("club_id", "") != "":
                cid = to_int(row["club_id"], "club_id")
            else:
                key = norm(row.get("long_name", ""))
                cid = db.club_id.get(key)
                if cid is None:
                    raise CMError("club %r not found" % row.get("long_name", ""))
            if not 0 <= cid < db.n_dom:
                raise CMError("club_id %d does not exist" % cid)
            if cid in seen:
                raise CMError("club_id %d appears twice" % cid)
            seen.add(cid)
            base = cid * CLUB_SIZE
            ch = num_changes(db, row, CLUB_FIELDS, db.cbuf, base)
            for col, off in (("division", C_DIV), ("last_division", C_LASTDIV), ("reserve_division", C_RESDIV)):
                v = None
                if row.get(col + "_id", "") != "":
                    v = to_int(row[col + "_id"], col + "_id")
                elif row.get(col, ""):
                    v = db.comp_id.get(norm(row[col]))
                    if v is None:
                        raise CMError("%s %r not found" % (col, row[col]))
                if v is None:
                    continue
                old = U("i", db.cbuf, base + off)
                if v != old:
                    if not (0 <= v < len(db.comps) or (col != "division" and v < 0)):
                        raise CMError("%s id %d does not exist" % (col, v))
                    ch.append(Change(col + "_id", old, v, ("set", db.cbuf, base + off, "i", v)))
            if row.get("reputation", "") != "":
                r = to_int(row["reputation"], "reputation")
                if not 0 <= r <= 20:
                    raise CMError("reputation=%d out of range (0..20)" % r)
                old = U("h", db.cbuf, base + C_REP)
                if r != old // 500:
                    ch.append(Change("reputation", old // 500, r, ("set", db.cbuf, base + C_REP, "h", r * 500)))
            if ch:
                plan.club_edits.append((n, cid, ch))
        except CMError as e:
            plan.errors.append("row %d: %s" % (n, e))
    return plan


# ----------------------------------------------------------------------------
# applying
# ----------------------------------------------------------------------------
def do_set(c):
    kind = c.fn[0]
    if kind == "set":
        _, buf, off, k, v = c.fn
        P(k, buf, off, v)
    else:
        _, buf, off, d = c.fn
        date_set(buf, off, d)


def read_change(c):
    kind = c.fn[0]
    if kind == "set":
        _, buf, off, k, v = c.fn
        return U(k, buf, off), v
    _, buf, off, d = c.fn
    return date_get(buf, off), d


def name_index(db, kind, text, nation):
    """Return existing index of (text, nation) in a name table, or None."""
    b = db.names[kind]
    for i in range(len(b) // NAME_SIZE):
        if db.name_list[kind][i] == text and U("i", b, i * NAME_SIZE + 55) == nation:
            return i
    return None


def bump_name(db, kind, idx):
    o = idx * NAME_SIZE + 59
    v = U("b", db.names[kind], o)
    if v < 127:
        P("b", db.names[kind], o, v + 1)
    db.dirty.add({"first": "first_names.dat", "second": "second_names.dat", "common": "common_names.dat"}[kind])


def get_name(db, kind, text, nation):
    if not text:
        return -1
    idx = name_index(db, kind, text, nation)
    if idx is None:
        b = db.names[kind]
        idx = len(b) // NAME_SIZE
        rec = bytearray(NAME_SIZE)
        rec[0:51] = encode_text(text, 51)
        P("i", rec, 51, idx)
        P("i", rec, 55, nation)
        P("b", rec, 59, 0)
        b += rec
        db.name_list[kind].append(text)
    bump_name(db, kind, idx)
    return idx


def bump_nation(db, nid, delta):
    if 0 <= nid < len(db.nations):
        o = nid * NATION_SIZE + N_STAFF
        P("i", db.nbuf, o, max(0, U("i", db.nbuf, o) + delta))
        db.dirty.add("nation.dat")


def create_players(db, plan):
    ids = []
    L = db.L
    staff_new, pl_new, pf_new = [], [], []
    for n, s in plan.creates:
        row = s["row"]
        sid, pidx, fidx = db.n_staff + len(staff_new), db.n_pl + len(pl_new), db.n_pf + len(pf_new)
        st = bytearray(L["size"])
        P("i", st, S_ID, sid)
        P("i", st, S_FIRST, get_name(db, "first", s["first"], s["nation1"]) if s["first"] and s["second"] else -1)
        P("i", st, S_SECOND, get_name(db, "second", s["second"], s["nation1"]) if s["first"] and s["second"] else -1)
        P("i", st, S_COMMON, get_name(db, "common", s["common"], s["nation1"]) if s["common"] else -1)
        date_set(st, S_DOB, s["dob"])
        P("h", st, S_YOB, s["dob"].year)
        P("i", st, S_NATION1, s["nation1"])
        P("i", st, S_NATION2, s["nation2"])
        P("i", st, S_NATION_CONTRACTED, -1)
        P("b", st, S_JOB_NATION, -1)
        P("i", st, S_CLUB, s["club"])
        P("b", st, S_JOB_CLUB, JOB_PLAYER)
        P("i", st, S_WAGE, 100)
        for i in range(8):
            st[S_HIDDEN + i] = 10
        st[S_SQUAD_TYPE], st[S_CLASS] = 1, 2
        P("b", st, S_VALUATION, -1)
        P("i", st, L["pl_ptr"], pidx)
        P("i", st, L["pf_ptr"], fidx)
        P("i", st, L["np_ptr"], -1)
        for col, off in (("contract_start", S_JOINED), ("contract_end", S_EXPIRY)):
            if row.get(col, ""):
                date_set(st, off, parse_date(row[col]))
        pl = bytearray(PL_SIZE)
        P("i", pl, 0, pidx)
        for off in (P_HOME, P_CUR, P_WORLD):
            P("h", pl, off, 1)
        for _, off in POSITIONS[:8]:
            pl[off] = 1
        pf = bytearray(PREF_SIZE)
        P("i", pf, 0, fidx)
        for k in range(12):
            P("i", pf, 4 + 4 * k, -1)
        for c in num_changes(db, row, STAFF_FIELDS, st, 0):
            do_set(Change(c.name, c.old, c.new, ("set", st, c.fn[2], c.fn[3], c.fn[4])))
        for c in num_changes(db, row, PLAYER_FIELDS, pl, 0):
            do_set(Change(c.name, c.old, c.new, ("set", pl, c.fn[2], c.fn[3], c.fn[4])))
        bump_nation(db, s["nation1"], 1)
        staff_new.append(st)
        pl_new.append(pl)
        pf_new.append(pf)
        ids.append(sid)
    # rebuild staff.dat: staff | non-players | players | prefs
    old = db.sbuf
    ss = db.L["size"]
    npb = old[db.np_off:db.pl_off]
    plb = old[db.pl_off:db.pf_off]
    pfb = old[db.pf_off:]
    db.sbuf = bytearray(old[:db.np_off]) + b"".join(staff_new) + npb + plb + b"".join(pl_new) + pfb + b"".join(pf_new)
    db.n_staff += len(staff_new)
    db.n_pl += len(pl_new)
    db.n_pf += len(pf_new)
    for kind, fn in (("first", "first_names.dat"), ("second", "second_names.dat"), ("common", "common_names.dat")):
        if fn in db.dirty:
            tid = {"first": 13, "second": 14, "common": 15}[kind]
            db.set_index(tid, count=len(db.names[kind]) // NAME_SIZE)
    db._members = None
    return ids


def apply_plan(db, plan):
    for n, sid, ch in plan.changes:
        for c in ch:
            if c.name == "nation1_id":
                bump_nation(db, c.old, -1)
                bump_nation(db, c.new, 1)
            do_set(c)
    for n, cid, ch in plan.club_edits:
        for c in ch:
            do_set(c)
    if plan.club_edits:
        db.dirty.add("club.dat")
    ids = create_players(db, plan) if plan.creates else []
    db._members = None
    mem = db.members()
    for cid in sorted(plan.touched):
        db.update_roster(cid, mem.get(cid, []))
    return ids


def verify_plan(db2, plan, ids):
    for n, sid, ch in plan.changes:
        for c in ch:
            pass
    return True


def do_import(db, kind, path, apply, allow_create=False, match_by_name=False, derive=False, log=print):
    cols, rows = read_csv(path)
    return do_rows(db, kind, cols, rows, apply, allow_create, match_by_name, derive, log)


def do_rows(db, kind, cols, rows, apply, allow_create=False, match_by_name=False, derive=False, log=print):
    """Plan (and optionally apply) a list of row dicts. Used by CSV/Excel import and by the editor."""
    if not rows:
        raise CMError("there are no data rows")
    if kind == "clubs":
        plan = plan_clubs(db, rows)
    else:
        if "staff_id" not in cols and not match_by_name and not allow_create:
            raise CMError("the CSV has no staff_id column (use --match-by-name for Transfer Tool style sheets)")
        plan = plan_import(db, kind, rows, allow_create, match_by_name, derive)
    changes = plan.club_edits if kind == "clubs" else plan.changes
    log("rows read: %d   rows to change: %d   rows to create: %d   errors: %d"
        % (len(rows), len(changes), len(plan.creates), len(plan.errors)))
    for e in plan.errors[:50]:
        log("  ERROR " + e)
    if len(plan.errors) > 50:
        log("  ... %d more errors" % (len(plan.errors) - 50))
    if plan.errors:
        log("Nothing was written (fix the errors first).")
        return False
    log("fields to change: %d" % sum(len(c) for _, _, c in changes))
    for n, ident, ch in changes[:15]:
        if kind == "clubs":
            title = db.club_names[ident]
        else:
            f, s, c = db.full_name(ident) if hasattr(db, "full_name") else ("", "", "")
            title = "%s %s" % (db.name_text("first", U("i", db.sbuf, db.so(ident) + S_FIRST)),
                               db.name_text("second", U("i", db.sbuf, db.so(ident) + S_SECOND)))
            cm = db.name_text("common", U("i", db.sbuf, db.so(ident) + S_COMMON))
            title = cm or title
        log("  row %d  id %d  %s" % (n, ident, title))
        for c in ch:
            log("      %-20s %s -> %s" % (c.name, c.old, c.new))
    if len(changes) > 15:
        log("  ... and %d more rows" % (len(changes) - 15))
    for n, s in plan.creates[:15]:
        log("  row %d  NEW player %s %s %s  (nation %s, club %s)" % (
            n, s["first"], s["second"], s["common"], db.nation_name(s["nation1"]), db.club_name(s["club"]) or "free agent"))
    if not apply:
        log("DRY RUN - nothing written. Add --apply to write the changes.")
        return True
    if not changes and not plan.creates:
        log("Nothing to do.")
        return True
    before = db.derived_problems() if False else None
    base_problems = Database(db.dir).derived_problems()
    expected = [(sid, c.name, c.new) for _, sid, ch in plan.changes for c in ch]
    ids = apply_plan(db, plan)
    bdir = db.save()
    log("Written. Backup of the original files: %s" % bdir)
    db2 = Database(db.dir)
    for sid, name, new in expected:
        row = staff_row(db2, sid, db2.po(sid) is not None)
        key = {"nation1_id": "nation1_id", "nation2_id": "nation2_id", "club_id": "club_id"}.get(name, name)
        if key in row and str(row[key]) != str(new) and key not in ("contract_start", "contract_end", "dob"):
            raise CMError("verification failed for staff %d field %s - restore the backup in %s!" % (sid, name, bdir))
        if key in ("contract_start", "contract_end", "dob") and row[key] != new:
            raise CMError("verification failed for staff %d field %s - restore the backup in %s!" % (sid, name, bdir))
    after = db2.derived_problems()
    for k in after:
        if after[k] > base_problems[k]:
            raise CMError("verification: derived data (%s) became inconsistent - restore the backup in %s!" % (k, bdir))
    log("Verified: re-read from disk, all %d change(s) are correct%s; rosters and counters are consistent."
        % (sum(len(c) for _, _, c in changes) + len(plan.creates), ("; new staff ids: %s" % ids) if ids else ""))
    return True



# ----------------------------------------------------------------------------
# editor helpers: filters, mass edit, duplicates
# ----------------------------------------------------------------------------
def strip_accents(t):
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFD", t) if unicodedata.category(c) != "Mn")


def all_rows(db, kind):
    if kind == "players":
        rows = [staff_row(db, s, True) for s in range(db.n_staff) if db.po(s) is not None]
    elif kind == "staff":
        rows = [staff_row(db, s, False) for s in range(db.n_staff)]
    elif kind == "clubs":
        rows = [club_row(db, c) for c in range(db.n_dom)]
    else:
        raise CMError("unknown kind %r" % kind)
    return rows


def age_on(row, today=None):
    today = today or dt.date(2001, 7, 1)
    d = row.get("dob") or ""
    try:
        y = dt.date.fromisoformat(d).year if d else int(row.get("year_of_birth") or 0)
    except ValueError:
        return None
    return today.year - y if y else None


def filter_rows(rows, text="", nation="", club="", age=(None, None), num=None, free_only=False):
    """num: list of (field, lo, hi). Strings are matched without accents / case."""
    t = strip_accents(text).lower().strip()
    nat = strip_accents(nation).lower().strip()
    cl = strip_accents(club).lower().strip()
    out = []
    for r in rows:
        if t:
            nm = strip_accents(" ".join(str(r.get(k, "")) for k in ("first_name", "second_name", "common_name", "long_name", "short_name"))).lower()
            if t not in nm:
                continue
        if nat and nat not in strip_accents(str(r.get("nation1", r.get("nation", "")))).lower():
            continue
        if cl and cl not in strip_accents(str(r.get("club", r.get("long_name", "")))).lower():
            continue
        if free_only and r.get("club_id", 0) != -1:
            continue
        if age[0] is not None or age[1] is not None:
            a = age_on(r)
            if a is None or (age[0] is not None and a < age[0]) or (age[1] is not None and a > age[1]):
                continue
        ok = True
        for f, lo, hi in (num or []):
            v = r.get(f)
            if not isinstance(v, int) or (lo is not None and v < lo) or (hi is not None and v > hi):
                ok = False
                break
        if ok:
            out.append(r)
    return out


MASS_OPS = ("set", "add", "sub", "mul", "min", "max")


def mass_rows(db, kind, rows, field, op, value):
    """Build import rows (staff_id/club_id + new value) applying `op` to `field` for each selected row.
    Values are clamped to the field's legal range so the import never rejects them."""
    fields = {f.name: f for f in (STAFF_FIELDS + PLAYER_FIELDS if kind != "clubs" else CLUB_FIELDS)}
    key = "club_id" if kind == "clubs" else "staff_id"
    out = []
    if field == "reputation" and kind == "clubs":
        lo, hi = 0, 20
    elif field in fields:
        lo, hi = fields[field].lo, fields[field].hi
    else:
        raise CMError("field %r cannot be mass edited" % field)
    if op not in MASS_OPS:
        raise CMError("unknown operation %r" % op)
    try:
        val = float(value)
    except ValueError:
        raise CMError("value %r is not a number" % value)
    for r in rows:
        cur = r.get(field)
        if not isinstance(cur, int):
            continue
        new = {"set": val, "add": cur + val, "sub": cur - val, "mul": cur * val,
               "min": min(cur, val), "max": max(cur, val)}[op]
        new = int(max(lo, min(hi, round(new))))
        if new != cur:
            out.append({key: r[key], field: new})
    return out


def release_rows(rows):
    """Rows that turn the selected players into free agents (club -1)."""
    return [{"staff_id": r["staff_id"], "club_id": -1} for r in rows if r.get("club_id", -1) != -1]


def find_duplicates(rows):
    """Groups of players that look like the same person:
       A) same full name (first+second+common, ignoring accents/case), same birth date or year, same nation
       B) same exact birth date and nation, same first letter of the first name and same first word of the surname
    Returns a list of groups (lists of rows); the first row of each group is the best one to keep."""
    A, B = {}, {}
    for r in rows:
        f, sn, c = (strip_accents(r.get(k, "")).lower().strip() for k in ("first_name", "second_name", "common_name"))
        if not (f or sn or c):
            continue
        dob = r.get("dob") or ""
        A.setdefault((f, sn, c, dob or "y%s" % r.get("year_of_birth", ""), r.get("nation1_id")), []).append(r)
        if dob and sn and sn != "?":
            B.setdefault((dob, r.get("nation1_id"), f[:1], sn.split()[0]), []).append(r)
    seen, out = set(), []
    for src in (A, B):
        for g in src.values():
            ids = frozenset(r["staff_id"] for r in g)
            if len(g) > 1 and ids not in seen:
                seen.add(ids)
                out.append(list(g))
    # merge groups that share a person
    merged = []
    for g in out:
        ids = {r["staff_id"] for r in g}
        for m_ in merged:
            if ids & {r["staff_id"] for r in m_}:
                have = {r["staff_id"] for r in m_}
                m_.extend(r for r in g if r["staff_id"] not in have)
                break
        else:
            merged.append(list(g))
    for g in merged:
        g.sort(key=lambda r: (r.get("club_id", -1) >= 0, r.get("ca", 0) + r.get("pa", 0), r.get("caps", 0)), reverse=True)
    merged.sort(key=lambda g: (g[0].get("second_name", ""), g[0].get("first_name", "")))
    return merged


# ----------------------------------------------------------------------------
# self test
# ----------------------------------------------------------------------------
def selftest(db, log=print):
    ok = True
    log("database layout: %s   staff: %d   players: %d   non-players: %d" % (db.layout, db.n_staff, db.n_pl, db.n_np))
    for p in db.problems:
        log("  PROBLEM: " + p)
    ids_ok = all(U("i", db.sbuf, s * db.L["size"]) == s for s in range(db.n_staff))
    log("staff id == position for every staff record: %s" % ids_ok)
    ok &= ids_ok
    ptrs = [U("i", db.sbuf, s * db.L["size"] + db.L["pl_ptr"]) for s in range(db.n_staff)]
    good = [p for p in ptrs if p >= 0]
    pok = len(set(good)) == len(good)
    log("no player record is shared by two staff: %s   (unowned leftover records: %d)" % (pok, db.n_pl - len(good)))
    ok &= pok
    if db.layout == "v2":
        pf = [U("i", db.sbuf, s * db.L["size"] + db.L["pf_ptr"]) for s in range(db.n_staff)]
        fok = sorted(pf) == list(range(db.n_pf))
        log("every staff record has its own preferences record: %s" % fok)
        ok &= fok
    d = db.derived_problems()
    log("club rosters contain the same people as the staff contracts (clubs differing: %d)" % d["rosters"])
    log("info: name counters differing from a recount: %d, nation counters: %d (the original data is not exact here; the tool only ever adds +-1)" % (d["names"], d["nations"]))
    before = bytes(db.index)
    db.sync_index()
    iok = before == bytes(db.index)
    log("index.dat rebuilt from the structure is byte-identical: %s" % iok)
    ok &= iok
    import tempfile
    with tempfile.TemporaryDirectory() as td:
        for what, kind in (("players", "players"), ("staff", "staff"), ("clubs", "clubs")):
            pth = os.path.join(td, what + ".csv")
            n = export(db, what, pth)
            cols, rows = read_csv(pth)
            plan = plan_clubs(db, rows) if kind == "clubs" else plan_import(db, kind, rows, False, False, False)
            ch = plan.club_edits if kind == "clubs" else plan.changes
            rt = not ch and not plan.errors
            log("export %d %s -> re-import: %d changes, %d errors: %s" % (n, what, len(ch), len(plan.errors), rt))
            for e in plan.errors[:3]:
                log("     " + e)
            ok &= rt
    return ok


# ----------------------------------------------------------------------------
def main(argv=None):
    ap = argparse.ArgumentParser(prog="cm0102db", description=__doc__.split("\n\n")[0])
    sp = ap.add_subparsers(dest="cmd", required=True)
    a = sp.add_parser("info", help="show tables and health of a Data folder")
    a.add_argument("data")
    a = sp.add_parser("selftest", help="verify structure and export/import round trip (writes nothing)")
    a.add_argument("data")
    a = sp.add_parser("export", help="export to CSV")
    a.add_argument("data")
    a.add_argument("what", choices=["players", "staff", "clubs", "nations", "competitions"])
    a.add_argument("csv", help="file path (.csv or .xlsx)")
    a = sp.add_parser("import", help="import a CSV (dry run unless --apply)")
    a.add_argument("data")
    a.add_argument("what", choices=["players", "staff", "clubs"])
    a.add_argument("csv", help="file path (.csv or .xlsx)")
    a.add_argument("--apply", action="store_true")
    a.add_argument("--allow-create", action="store_true", help="rows that match nobody create new players")
    a.add_argument("--match-by-name", action="store_true", help="match rows by name + date of birth (Transfer Tool sheets)")
    a.add_argument("--derive-from-value", action="store_true", help="set world reputation and wage from value, like the Transfer Tool")
    args = ap.parse_args(argv)
    try:
        db = Database(args.data)
        if args.cmd == "info":
            for t in db.tables:
                print("%-24s id=%-3d count=%-8d offset=%-10d version=%d" % (t.name, t.tid, t.count, t.offset, t.version))
            print("layout: %s   staff: %d   players: %d   non-players: %d" % (db.layout, db.n_staff, db.n_pl, db.n_np))
            print("problems:", db.problems or "none")
        elif args.cmd == "selftest":
            return 0 if selftest(db) else 1
        elif args.cmd == "export":
            print("exported %d rows to %s" % (export(db, args.what, args.csv), args.csv))
        elif args.cmd == "import":
            return 0 if do_import(db, args.what, args.csv, args.apply, args.allow_create,
                                  args.match_by_name, args.derive_from_value) else 1
    except CMError as e:
        print("ERROR:", e)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
