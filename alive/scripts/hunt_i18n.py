"""Hunt copy in 5 languages, merged into viewer/alive/i18n.json. No middots, no em dashes. usage: hunt_i18n.py"""
import json, os
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent; I18N = ROOT / "viewer/alive/i18n.json"
L = ["ko", "en", "ja", "zh-Hans", "es"]
UI = {
 "huntChip":   ["숨은 비밀", "Secrets", "秘密", "秘密", "Secretos"],
 "huntTitle":  ["숨은 비밀 도감", "Secret album", "秘密の図鑑", "秘密图鉴", "Álbum de secretos"],
 "huntIntro":  ["이 그림에는 비밀 10개가 숨어 있어요. 확대해서 찾아보세요", "Ten secrets hide in this painting. Zoom in to find them",
                "この絵には秘密が10個隠れています。拡大して探してみて", "这幅画里藏着10个秘密，放大来找找看", "Hay diez secretos en este cuadro. Acércate para encontrarlos"],
 "huntFound":  ["설화 발견!", "A tale found!", "昔話を発見！", "发现传说！", "¡Leyenda encontrada!"],
 "huntHint":   ["힌트 더 보기", "More of a hint", "もう少しヒント", "再多一点提示", "Otra pista"],
 "huntWarm":   ["가까이 가면 표시가 반짝여요", "The counter glows when you are close", "近づくとカウンターが光ります", "靠近时计数会发光", "El contador brilla cuando estás cerca"],
 "huntNear":   ["그 근처로 데려가기", "Take me nearby", "近くまで連れて行く", "带我去附近", "Llévame cerca"],
 "huntGo":     ["다시 보러 가기", "Go there", "見に行く", "去看看", "Ir allí"],
 "huntHalf":   ["절반 찾았어요. 나머지는 더 깊이 숨어 있어요", "Halfway there. The rest hide deeper", "半分見つけました。残りはもっと深くに", "找到一半了，剩下的藏得更深", "Vas por la mitad. El resto se esconde mejor"],
 "huntDone":   ["비밀 10개를 모두 찾았어요", "You found all ten secrets", "秘密を10個すべて見つけました", "十个秘密全部找到了", "Encontraste los diez secretos"],
 "huntTour":   ["비밀 다시 보기", "Replay the secrets", "秘密をもう一度", "再看一遍秘密", "Volver a verlos"],
 "huntCard":   ["기념 카드 저장", "Save the card", "記念カードを保存", "保存纪念卡", "Guardar la tarjeta"],
 "huntShare":  ["서울의 하루 비밀 10/10", "A Day in Seoul secrets 10/10", "ソウルの一日 秘密 10/10", "首尔的一天 秘密 10/10", "Un día en Seúl secretos 10/10"],
 "huntClose":  ["닫기", "Close", "閉じる", "关闭", "Cerrar"],
 "huntOff":    ["설화 찾기 숨기기", "Hide the hunt", "昔話さがしを隠す", "隐藏寻找传说", "Ocultar la búsqueda"],
}
S = {}   # the per-secret texts live in hunt_stories.py
d = json.loads(I18N.read_text())
for i, l in enumerate(L):
    for k, v in UI.items(): d[l][k] = v[i]
    for sid, (h, r, n, note) in S.items():
        d[l][f"sec_{sid}_h"] = h[i]; d[l][f"sec_{sid}_r"] = r[i]; d[l][f"sec_{sid}_n"] = n[i]; d[l][f"sec_{sid}_t"] = note[i]
txt = json.dumps(d, ensure_ascii=False, indent=1)
assert "·" not in txt and "—" not in txt and "–" not in txt
tmp = I18N.with_suffix(".json.tmp"); tmp.write_text(txt + "\n"); os.replace(tmp, I18N); print("ok", len(d["ko"]))
import subprocess, sys; subprocess.run([sys.executable, str(ROOT / "scripts/hunt_stories.py")], check=True)
