"""Makes src/core/southamdata.json from southam.c: python3 tools/southam/build.py <clean cm0102.exe 3.9.68> [listing]. Needs gcc with -m32 and binutils (Linux)."""
import hashlib, json, os, struct, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "..", "..", "src", "core", "southamdata.json")
exe = open(sys.argv[1], "rb").read()
assert hashlib.sha256(exe).hexdigest() == "0c78e7da6d0bcb4603fa179449bbe6d1b6b5e1c627a22c445d14d489bd9bff86", "not the clean exe"
VA, REAL, NICK = 0xfae000, 0xfaf000, 0xde7000 - 0x6dc000       # code (after that of tools/cwc), real clubs of the first season; memory minus file in the added part
GAME = dict(g_calloc=0x945501, g_new=0x944cf1, g_free=0x9452ca, create_south_america=0x8318f0, mercosur_ctor=0x4c46c0, merconorte_ctor=0x4c16f0, cup_ctor=0x518640, cup_load=0x51fc00, cup_map=0x518790,
            cup_day=0x51f890, cup_rank=0x5223a0, stats_ctor=0x49ee70, stats_archive=0x4a1c50, draw_date=0x521e60, match_date=0x521eb0, is_national_team=0x53b900, is_mercosur_club=0x4c6890, real_clubs=REAL)
# the table of functions: that of the plain cup of the game with four of ours
slots = [f"{v:#x}" for v in struct.unpack_from("<40I", exe, 0x9693c8 - 0x400000)]
for i, f in {0: "0x9024d0", 5: "super_day", 15: "super_rounds", 35: "super_setup"}.items(): slots[i] = f
with tempfile.TemporaryDirectory() as t:
    run = lambda *a: subprocess.run(a, check=True, cwd=t, stdout=subprocess.PIPE, text=True).stdout
    run("gcc", "-m32", "-Os", "-march=i486", "-mno-sse", "-mno-mmx", "-fno-pic", "-fno-stack-protector", "-fno-asynchronous-unwind-tables", "-fomit-frame-pointer", "-ffreestanding", "-fno-builtin", "-fno-jump-tables",
        "-fcf-protection=none", "-fno-tree-loop-distribute-patterns", "-mpreferred-stack-boundary=2", "-fno-ident", "-Wall", "-Wno-int-to-pointer-cast", "-Wno-array-bounds", "-c", HERE + "/southam.c", "-o", "c.o")
    open(t + "/t.S", "w").write(".data\n.balign 4\n.globl super_table\nsuper_table: .long " + ", ".join(slots) + "\n"); run("gcc", "-m32", "-c", "t.S", "-o", "t.o")
    open(t + "/l.ld", "w").write("SECTIONS { . = 0x%x; .all : { *(.text*) . = ALIGN(16); *(.rodata*) *(.data*) *(.bss*) *(COMMON) . = ALIGN(4); } /DISCARD/ : { *(.note*) *(.comment*) *(.eh_frame*) } }" % VA)
    run("ld", "-m", "elf_i386", "-T", "l.ld", "-o", "a.elf", *[f"--defsym={k}={v:#x}" for k, v in GAME.items()], "c.o", "t.o")
    run("objcopy", "-O", "binary", "-j", ".all", "--set-section-flags", ".all=alloc,load,contents", "a.elf", "a.bin")
    code = open(t + "/a.bin", "rb").read(); sym = {l.split()[2]: int(l.split()[0], 16) for l in run("nm", "a.elf").splitlines()}; dis = run("objdump", "-d", "-M", "intel", "a.elf")
assert VA + len(code) <= REAL
bytes_ = []
def put(va, old, new, why):
    at = va - 0x400000; o = bytes.fromhex(old); assert exe[at:at + len(o)] == o and len(new) == len(o), (hex(va), exe[at:at + len(o)].hex())
    bytes_.append({"at": at, "old": old, "new": new.hex(), "why": why})
def call(va, was, to, why): put(va, (b"\xe8" + struct.pack("<i", was - va - 5)).hex(), b"\xe8" + struct.pack("<i", to - va - 5), why)
put(0x6675bd, "f0188300", struct.pack("<I", sym["southam_create"]), "the competitions of South America")
call(0x831b24, 0x4c46c0, sym["mercosur_wait"], "Copa Mercosur from 1998")
call(0x831875, 0x4c16f0, sym["merconorte_wait"], "Copa Merconorte from 1998")
put(0x4c5cde, "74", b"\x7d", "no season of the Copa Mercosur before its year")
bytes_.append({"at": VA - NICK, "old": "00" * len(code), "new": code.hex(), "why": "the new code"})
json.dump({"bytes": bytes_, "realAt": REAL - NICK, "realRoom": 0x400}, open(OUT, "w"), indent=1)
if len(sys.argv) > 2: open(sys.argv[2], "w").write(dis)
print(len(code), "bytes of new code;", " ".join(f"{k}={v:x}" for k, v in sorted(sym.items()) if VA <= v < REAL))
