"""Reference (Python) behaviour, used by the tests to cross-check the TypeScript core."""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import cm0102db_ref as R

cmd = sys.argv[1]
if cmd == "export":
    db = R.Database(sys.argv[2]); R.export(db, sys.argv[3], sys.argv[4])
elif cmd == "import":
    db = R.Database(sys.argv[2])
    ok = R.do_import(db, sys.argv[3], sys.argv[4], True, allow_create=True, log=lambda *a: None)
    print(json.dumps({"ok": ok}))
