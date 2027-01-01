"""Makes src/core/cwcdata.json from cwc.c and cwc_hooks.S: python3 tools/cwc/build.py <clean cm0102.exe 3.9.68>. Needs gcc with -m32 and binutils (Linux)."""
import hashlib, json, os, re, struct, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "..", "..", "src", "core", "cwcdata.json")
exe = open(sys.argv[1], "rb").read()
assert hashlib.sha256(exe).hexdigest() == "0c78e7da6d0bcb4603fa179449bbe6d1b6b5e1c627a22c445d14d489bd9bff86", "not the clean exe"
VA, REAL, NICK = 0xfab000, 0xfad000, 0xde7000 - 0x6dc000      # code, real entrants; memory minus file in the added part
GAME = dict(g_calloc=0x945501, g_new=0x944cf1, latest_placed=0x4afd80, nation_row=0x669340, create_europe=0x8312e0, uefa_ctor=0x9022e0, uefa_entrants=0x902b90, uefa_rounds=0x9025c0,
            assign_champions=0x904210, champions_ctor=0x5837c0, place_counts=0x903cc0, assign_uefa=0x904580, league_club=0x9050d0, news_set=0x785790, real_entrants=REAL,
            game_633c1b=0x633c1b, game_633d59=0x633d59, game_633e80=0x633e80, game_633afc=0x633afc, game_633bda=0x633bda, game_904ad8=0x904ad8, game_904b28=0x904b28, game_9047ea=0x9047ea, game_9060a2=0x9060a2, game_9060b5=0x9060b5)
with tempfile.TemporaryDirectory() as t:
    run = lambda *a: subprocess.run(a, check=True, cwd=t, stdout=subprocess.PIPE, text=True).stdout
    run("gcc", "-m32", "-Os", "-march=i486", "-mno-sse", "-mno-mmx", "-fno-pic", "-fno-stack-protector", "-fno-asynchronous-unwind-tables", "-fomit-frame-pointer", "-ffreestanding", "-fno-builtin", "-fno-jump-tables",
        "-fcf-protection=none", "-fno-tree-loop-distribute-patterns", "-mpreferred-stack-boundary=2", "-fno-ident", "-Wall", "-Wno-int-to-pointer-cast", "-Wno-array-bounds", "-c", HERE + "/cwc.c", "-o", "c.o")
    run("gcc", "-m32", "-c", HERE + "/cwc_hooks.S", "-o", "h.o")
    open(t + "/l.ld", "w").write("SECTIONS { . = 0x%x; .all : { *(.text*) . = ALIGN(16); *(.rodata*) *(.data*) *(.bss*) *(COMMON) . = ALIGN(4); all_end = .; } /DISCARD/ : { *(.note*) *(.comment*) *(.eh_frame*) } }" % VA)
    run("ld", "-m", "elf_i386", "-T", "l.ld", "-o", "a.elf", *[f"--defsym={k}={v:#x}" for k, v in GAME.items()], "c.o", "h.o")
    run("objcopy", "-O", "binary", "-j", ".all", "--set-section-flags", ".all=alloc,load,contents", "a.elf", "a.bin")
    code = open(t + "/a.bin", "rb").read(); sym = {l.split()[2]: int(l.split()[0], 16) for l in run("nm", "a.elf").splitlines()}; dis = run("objdump", "-d", "-M", "intel", "a.elf")
assert VA + len(code) <= REAL
bytes_ = []
def put(va, old, new, why):
    at = va - 0x400000; o = bytes.fromhex(old); assert exe[at:at + len(o)] == o, (hex(va), exe[at:at + len(o)].hex()); assert len(new) <= len(o), why
    bytes_.append({"at": at, "old": old.replace(" ", ""), "new": (new + b"\x90" * (len(o) - len(new))).hex(), "why": why})
def rel(op, va, to): return bytes([op]) + struct.pack("<i", to - va - 5)
def call(va, old, to, why): put(va, old, rel(0xE8, va, to), why)
def raw(va, n): return exe[va - 0x400000:va - 0x400000 + n].hex()
p32 = lambda v: struct.pack("<I", v)
put(0x66740a, "e0128300", p32(sym["cwc_create"]), "the competitions of Europe")
put(0x9707cc, "c0259000", p32(sym["cwc_rounds"]), "rounds")
for va in (0x90237e, 0x902fb3): call(va, raw(va, 5), sym["cwc_entrants"], "entrants")
call(0x90376a, raw(0x90376a, 5), sym["cwc_assign"], "places")
put(0x9047e2, "84c00f85ee020000", rel(0xE9, 0x9047e2, sym["hook_uefa_place"]), "no UEFA Cup place for the cup winner")
call(0x9036d9, raw(0x9036d9, 5), sym["old_counts"], "number of places")
call(0x90375d, raw(0x90375d, 5), sym["old_champions"], "Champions Cup places")
put(0x831468, "68b2000000", b"\x68\xb3\x00\x00\x00", "room for the Champions Cup")
call(0x8314b1, raw(0x8314b1, 5), sym["old_ctor"], "Champions Cup")
call(0x57a619, raw(0x57a619, 5), sym["cwc_super"], "Super Cup")
# squads: four cups, their keys from a table: mov ebx,[eax*4+table]; mov ebx,[ebx]; jmp 0x85aa2e
put(0x85aa0a, "03000000", p32(4), "squads")
put(0x85aa0e, raw(0x85aa0e, 11), b"\x8b\x1c\x85" + p32(sym["squad_keys"]) + b"\x8b\x1b" + b"\xeb\x15", "squads")
call(0x51997c, "8b15f0f69c00", sym["hook_cup_winner"], "mark of the cup winner")
# news of the qualifiers: four lists; mov eax,first; mov [esp+14],eax; mov [esp+10],ids; push 4; pop [esp+18]
put(0x90609a, "3b05f8f69c007513", rel(0xE9, 0x90609a, sym["hook_news_club"]), "news")
put(0x9061d8, raw(0x9061d8, 24), b"\xb8" + p32(sym["news_first"]) + b"\x89\x44\x24\x14" + b"\xc7\x44\x24\x10" + p32(sym["news_ids"]) + b"\x6a\x04\x8f\x44\x24\x18", "news")
# the Inter-Toto Cup
put(0x633c16, "3c01578bf1", rel(0xE9, 0x633c16, sym["hook_toto_fate"]), "Inter-Toto Cup")
put(0x633d4d, "39afb20000000f8527010000", rel(0xE9, 0x633d4d, sym["hook_toto_list"]), "Inter-Toto Cup")
put(0x633af0, "8b4424083c010f85de000000", rel(0xE9, 0x633af0, sym["hook_toto_news"]), "Inter-Toto Cup")
# national cups that ask for the UEFA Cup
call(0x63b1d8, "8b87db010000", sym["hook_euro_eax_edi"], "Irish super cup")
call(0x5f4be7, "8b88db010000", sym["hook_euro_ecx_eax"], "Dutch cup")
for va in (0x7f04d7, 0x7f0555, 0x7f05df, 0x7f068b): call(va, "8b91db010000", sym["hook_euro_edx_ecx"], "Scottish League Cup")
call(0x7f0739, "8b8adb010000", sym["hook_euro_ecx_edx"], "Scottish League Cup")
bytes_.append({"at": VA - NICK, "old": "00" * len(code), "new": code.hex(), "why": "the new code"})
json.dump({"bytes": bytes_, "realAt": REAL - NICK, "realRoom": 0x1000}, open(OUT, "w"), indent=1)
open(sys.argv[2], "w").write(dis) if len(sys.argv) > 2 else None
print(len(code), "bytes of new code,", len(bytes_) - 1, "places in the old code;", " ".join(f"{k}={v:x}" for k, v in sorted(sym.items()) if k.startswith(("cwc_", "hook_", "old_"))))
