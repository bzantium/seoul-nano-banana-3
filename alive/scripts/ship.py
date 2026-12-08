"""Ship the current add-on to the live viewer: stamp a version into index.html's alive.js tag and into the
manifest (images load with ?v=), after a syntax check. usage: ship.py "<step note>" """
import json, re, subprocess, sys, time
v = time.strftime("%m%d%H%M%S", time.gmtime())
subprocess.run(["node", "--check", "viewer/alive/alive.js"], check=True)
subprocess.run(["node", "--check", "viewer/alive/menu.js"], check=True)
p = "viewer/index.html"; s = open(p).read()
s2 = re.sub(r'alive/alive\.js\?v=[0-9a-z]+', f"alive/alive.js?v={v}", s)
assert s2 != s or f"v={v}" in s, "alive.js tag not found"
s3 = re.sub(r'alive/menu\.js\?v=[0-9a-z]+', f"alive/menu.js?v={v}", s2)
assert s3 != s2 or f"menu.js?v={v}" in s2, "menu.js tag not found"
s2 = s3
open(p, "w").write(s2)
m = json.load(open("viewer/alive/manifest.json")); m["v"] = v
json.dump(m, open("viewer/alive/manifest.json", "w"), indent=1)
print("shipped", v)
