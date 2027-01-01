"""Makes src/core/emptyrowsdata.json from emptyrows.c: python3 tools/emptyrows/build.py <clean cm0102.exe 3.9.68> [listing]. Needs gcc with -m32 and binutils (Linux)."""
import hashlib, json, os, struct, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "..", "..", "src", "core", "emptyrowsdata.json")
exe = open(sys.argv[1], "rb").read()
assert hashlib.sha256(exe).hexdigest() == "0c78e7da6d0bcb4603fa179449bbe6d1b6b5e1c627a22c445d14d489bd9bff86", "not the clean exe"
VA, END, NICK = 0xfb1000, 0xfb1200, 0xde7000 - 0x6dc000       # code (after that of tools/cupnames), its end; memory minus file in the added part
GAME = dict(add_history_record=0x4afce0, sort_rows=0x945333)
with tempfile.TemporaryDirectory() as t:
    run = lambda *a: subprocess.run(a, check=True, cwd=t, stdout=subprocess.PIPE, text=True).stdout
    run("gcc", "-m32", "-Os", "-march=i486", "-mno-sse", "-mno-mmx", "-fno-pic", "-fno-stack-protector", "-fno-asynchronous-unwind-tables", "-fomit-frame-pointer", "-ffreestanding", "-fno-builtin", "-fno-jump-tables",
        "-fcf-protection=none", "-fno-tree-loop-distribute-patterns", "-mpreferred-stack-boundary=2", "-fno-ident", "-Wall", "-Wno-int-to-pointer-cast", "-Wno-array-bounds", "-c", HERE + "/emptyrows.c", "-o", "c.o")
    open(t + "/l.ld", "w").write("SECTIONS { . = 0x%x; .all : { *(.text*) . = ALIGN(16); *(.rodata*) *(.data*) *(.bss*) *(COMMON) . = ALIGN(4); } /DISCARD/ : { *(.note*) *(.comment*) *(.eh_frame*) } }" % VA)
    run("ld", "-m", "elf_i386", "-T", "l.ld", "-o", "a.elf", *[f"--defsym={k}={v:#x}" for k, v in GAME.items()], "c.o")
    run("objcopy", "-O", "binary", "-j", ".all", "--set-section-flags", ".all=alloc,load,contents", "a.elf", "a.bin")
    code = open(t + "/a.bin", "rb").read(); sym = {l.split()[2]: int(l.split()[0], 16) for l in run("nm", "a.elf").splitlines()}; dis = run("objdump", "-d", "-M", "intel", "a.elf")
assert VA + len(code) <= END
bytes_ = []
def put(va, old, new, why):
    at = va - 0x400000; o = bytes.fromhex(old); assert exe[at:at + len(o)] == o and len(new) == len(o), (hex(va), exe[at:at + len(o)].hex())
    bytes_.append({"at": at, "old": old, "new": new.hex(), "why": why})
def call(va, was, to, why): put(va, (b"\xe8" + struct.pack("<i", was - va - 5)).hex(), b"\xe8" + struct.pack("<i", to - va - 5), why)
call(0x519c40, 0x4afce0, sym["add_winner"], "the winner of a cup goes into the history")
call(0x684771, 0x4afce0, sym["add_winner"], "the winner of a league, or of a cup with groups, goes into the history")
call(0x499269, 0x945333, sym["sort_winners"], "the page with the winners of a competition")
bytes_.append({"at": VA - NICK, "old": "00" * len(code), "new": code.hex(), "why": "the new code"})
json.dump({"bytes": bytes_}, open(OUT, "w"), indent=1)
if len(sys.argv) > 2: open(sys.argv[2], "w").write(dis)
print(len(code), "bytes of new code;", " ".join(f"{k}={v:x}" for k, v in sorted(sym.items()) if VA <= v < END))
