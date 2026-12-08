"""치즈의 하루: the 13 steps (5 chapters, 8 story stops) told through Cheese's day, in 5 languages.
Each step keeps its hidden story's own content; the link to Cheese is light (she passes, looks, shelters).
Writes the "day" block into viewer/alive/i18n.json. usage: cheese_day_text.py

Step 10 (proposal): the rooftop cat is a calico."""
import json, os
from pathlib import Path

L = ["ko", "en", "ja", "zh-Hans", "es"]
# (id, kind, scene or story, title per language, text per language)
DAY = [
 ("s1", "chapter", "lostcat",
  ["새벽, 빵집 앞", "Dawn at the bakery", "夜明けのパン屋", "清晨的面包店", "Amanece en la panadería"],
  ["빵집 앞 '고양이를 찾습니다' 전단지에서 치즈가 폴짝 뛰어나와요. 빵 상자 위를 사뿐사뿐 건너, 새벽 안개 속으로 들어가요.",
   "Cheese hops out of the 'Lost Cat' poster on the bakery wall, tiptoes across the bread crates and slips into the dawn mist.",
   "パン屋の「猫を探しています」の貼り紙から、チーズがぴょんと出てきます。パンの箱の上をそっと渡って、夜明けの霧の中へ入っていきます。",
   "芝士从面包店的寻猫启事里轻轻跳了出来，踮着脚走过面包箱，钻进清晨的雾里。",
   "Queso salta del cartel de 'Se busca gato' de la panadería, cruza de puntillas las cajas de pan y se pierde en la niebla del amanecer."]),
 ("balloon", "stop", "balloon",
  ["놓친 노란 풍선", "The yellow balloon", "手放した黄色い風船", "飞走的黄气球", "El globo amarillo"],
  ["버스 정류장을 지나는데, 아이가 놓친 노란 풍선이 하늘로 날아가요. 치즈는 풍선이 작아질 때까지 올려다봐요.",
   "As Cheese passes the bus stop, a child's yellow balloon slips away into the sky. She watches it until it is a tiny dot.",
   "バス停を通りかかると、子どもの黄色い風船が空へ飛んでいきます。チーズは小さくなるまで見上げています。",
   "路过公交站时，孩子的黄气球飞上了天。芝士一直抬头望着，直到它变成一个小点。",
   "Al pasar por la parada, el globo amarillo de un niño se escapa al cielo. Queso lo mira hasta que es solo un puntito."]),
 ("s2", "chapter", None,
  ["청계천의 늦은 아침", "Late morning by the stream", "清渓川の遅い朝", "清溪川的上午", "Media mañana junto al arroyo"],
  ["구름 사이로 나온 치즈가 청계천 길을 따라 올라가요. 물가에 앉아 반짝이는 물결을 한참 구경해요.",
   "Stepping out of the clouds, Cheese strolls up the path along Cheonggyecheon and sits by the water to watch it sparkle.",
   "雲の間から出てきたチーズは、清渓川の道をのぼっていきます。水辺に座って、きらきらの水面をながめます。",
   "芝士从云里钻出来，沿着清溪川的小路往上走，坐在水边看波光闪闪。",
   "Al salir de las nubes, Queso sube por el camino del Cheonggyecheon y se sienta a ver brillar el agua."]),
 ("heron", "stop", "heron",
  ["김밥 도둑 왜가리", "The gimbap thief", "キンパ泥棒のアオサギ", "偷紫菜包饭的苍鹭", "La garza ladrona de gimbap"],
  ["치즈가 물가를 떠난 뒤, 징검다리 위에선 왜가리가 회사원의 김밥을 낚아채요. 회사원이 깜짝 놀랐어요.",
   "After Cheese leaves the water's edge, a heron on the stepping stones snatches an office worker's gimbap. What a surprise!",
   "チーズが水辺を離れたあと、飛び石の上のアオサギが会社員のキンパをさっと奪います。会社員はびっくり。",
   "芝士离开水边后，踏石上的苍鹭叼走了上班族的紫菜包饭。上班族吓了一跳！",
   "Cuando Queso ya se ha ido del agua, una garza en las piedras le roba el gimbap a un oficinista. ¡Qué susto se lleva!"]),
 ("rider", "stop", "rider",
  ["비보다 빨리", "Faster than the rain", "雨より速く", "比雨更快", "Más rápido que la lluvia"],
  ["치즈가 지나가는 길에 먹구름이 몰려와요. 배달 라이더가 빨간 스쿠터로 달려요.",
   "As Cheese trots along, dark clouds roll in, and a delivery rider races off on a red scooter.",
   "チーズが通りかかると、黒い雲が近づいてきて、配達ライダーが赤いスクーターで走り出します。",
   "芝士路过时，乌云压了过来，外卖骑手骑着红色小摩托飞奔而去。",
   "Mientras Queso pasa, llegan nubes negras y un repartidor sale a toda prisa en un scooter rojo."]),
 ("s3", "chapter", "hotteok",
  ["비 오는 날의 호떡", "Hotteok in the rain", "雨の日のホットク", "雨天的糖饼", "Hotteok bajo la lluvia"],
  ["소나기에 치즈도 처마 밑으로 쏙 들어가요. 아주머니는 과일에 비닐을 덮고, 옆에선 아이 둘이 호떡 하나를 나눠 먹어요.",
   "A sudden shower sends Cheese under the awning. A stallholder covers her fruit, and beside Cheese two kids share one hotteok.",
   "にわか雨に、チーズも軒下へ。おばさんは果物にビニールをかけ、となりでは子ども二人がホットクを分け合います。",
   "一阵骤雨，芝士也躲到屋檐下。阿姨给水果盖上塑料布，旁边两个孩子分吃一个糖饼。",
   "Un chaparrón lleva a Queso bajo el toldo. La frutera tapa su fruta y, junto a Queso, dos niños comparten un hotteok."]),
 ("chicken", "stop", "chicken",
  ["치킨 도둑", "The chicken thief", "チキン泥棒", "偷鸡腿的小狗", "El ladrón de pollo"],
  ["치즈가 향하는 한강 잔디밭에선, 소풍 온 가족의 강아지가 닭다리를 물고 달아나요. 가족들은 그 모습을 보며 웃어요.",
   "On the grass by the Han, where Cheese is heading, a picnicking family's puppy runs off with a drumstick. The family can't stop laughing.",
   "チーズが向かう漢江の芝生では、ピクニック中の家族の子犬が鶏の脚をくわえて逃げていきます。家族は大笑い。",
   "在芝士要去的汉江草地上，野餐一家的小狗叼着鸡腿跑了。一家人看着直笑。",
   "En el césped del río Han, adonde va Queso, el perrito de una familia escapa con un muslo de pollo. La familia no para de reír."]),
 ("s4", "chapter", None,
  ["한강의 오후", "Afternoon on the Han", "漢江の午後", "汉江的午后", "Tarde en el río Han"],
  ["한강에 도착한 치즈가 하늘 높이 뜬 연들을 올려다봐요. 실컷 구경하고 나서 구름 속으로 총총 걸어가요.",
   "At the Han River, Cheese gazes up at the kites high in the sky. When she has seen enough, she pads off into the clouds.",
   "漢江に着いたチーズは、空高く上がった凧を見上げます。たっぷり見たら、雲の中へとことこ歩いていきます。",
   "芝士来到汉江，抬头看高高飞起的风筝。看够了，就迈着小步走进云里。",
   "En el río Han, Queso mira las cometas en lo alto. Cuando se cansa de mirar, se adentra en las nubes."]),
 ("towerballoon", "stop", "towerballoon",
  ["풍선의 행방", "Where the balloon went", "風船のゆくえ", "气球去哪儿了", "Dónde acabó el globo"],
  ["멀리 남산타워가 보여요. 아침에 치즈가 지켜본 노란 풍선이 노을 무렵 안테나에 걸려 있어요.",
   "Far off stands Namsan Tower. The yellow balloon Cheese watched this morning is caught on its antenna at sunset.",
   "遠くに南山タワーが見えます。朝チーズが見送った黄色い風船が、夕暮れのアンテナに引っかかっています。",
   "远处是南山塔。早上芝士目送的黄气球，傍晚挂在了天线上。",
   "A lo lejos se ve la Torre Namsan. El globo amarillo que Queso vio escapar esta mañana cuelga de su antena al atardecer."]),
 ("proposal", "stop", "proposal",
  ["옥탑방 프러포즈", "A rooftop proposal", "屋上のプロポーズ", "屋顶求婚", "Una pedida en la azotea"],
  ["치즈가 지나간 뒤, 노을 지는 옥상에서 청년이 꼬마전구 아래 반지를 내밀어요. 옆 지붕의 삼색 고양이가 가만히 지켜봐요.",
   "After Cheese has passed, a young man on a sunset rooftop holds out a ring under fairy lights. A calico cat on the next roof quietly watches.",
   "チーズが通り過ぎたあと、夕焼けの屋上で青年が指輪を差し出します。となりの屋根の三毛猫がじっと見ています。",
   "芝士走过之后，晚霞中的屋顶上，青年在小灯下递出戒指。邻家屋顶的三花猫静静看着。",
   "Queso ya ha pasado. En una azotea al atardecer, un joven ofrece un anillo bajo lucecitas y una gata tricolor mira desde el tejado vecino."]),
 ("tteokbokki", "stop", "tteokbokki",
  ["할머니 떡볶이", "Grandma's tteokbokki", "おばあさんのトッポッキ", "奶奶的炒年糕", "El tteokbokki de la abuela"],
  ["문 닫을 시간, 치즈가 떡볶이 포장마차 앞을 지나가요. 할머니가 마지막 떡볶이 한 그릇을 지친 학생에게 건네요.",
   "At closing time, Cheese passes the tteokbokki stall. Grandma hands her last bowl to a tired student.",
   "店じまいの時間、チーズがトッポッキの屋台の前を通ります。おばあさんが最後の一皿を疲れた学生に渡します。",
   "快打烊了，芝士路过炒年糕小摊。奶奶把最后一碗递给疲惫的学生。",
   "A la hora de cerrar, Queso pasa junto al puesto de tteokbokki. La abuela le da su último plato a un estudiante cansado."]),
 ("s5", "ending", "catfound",
  ["치즈를 찾았다", "Cheese is found", "チーズが見つかった", "找到芝士了", "¡Queso ha vuelto!"],
  ["가로등 아래, 소녀가 새벽에 잃어버린 치즈를 드디어 품에 안아요. 기둥엔 아직 그 전단지가 붙어 있어요.",
   "Under a street lamp, the girl finally hugs Cheese, the cat she lost at dawn. The poster is still on the pole.",
   "街灯の下、女の子が夜明けにいなくなったチーズをやっと抱きしめます。柱にはまだあの貼り紙が。",
   "路灯下，女孩终于抱住了清晨走失的芝士。电线杆上还贴着那张启事。",
   "Bajo una farola, la niña por fin abraza a Queso, el gato que perdió al amanecer. El cartel sigue en el poste."]),
]
UI = {
 "dayTitle": ["치즈의 하루", "Cheese's Day", "チーズの一日", "芝士的一天", "El día de Queso"],
 "dayExit": ["둘러보기로", "Back to exploring", "自由に見る", "自由浏览", "Volver a explorar"],
 "dayNext": ["다음", "Next", "次へ", "下一个", "Siguiente"],
 "dayPrev": ["이전", "Previous", "前へ", "上一个", "Anterior"],
 "dayAuto": ["자동으로 넘기기", "Play automatically", "自動で進む", "自动播放", "Avance automático"],
 "dayPause": ["멈추기", "Pause", "一時停止", "暂停", "Pausa"],
 "dayLoading": ["치즈를 부르는 중이에요", "Calling Cheese", "チーズを呼んでいます", "正在呼唤芝士", "Llamando a Queso"],
 "dayFollow": ["치즈 따라가기", "Follow Cheese", "チーズを追う", "跟上芝士", "Sigue a Queso"],
 "dayResume": ["치즈의 하루 이어 보기", "Continue Cheese's Day", "チーズの一日の続き", "继续芝士的一天", "Seguir el día de Queso"],
 # start panel. No duration or scene count on the tour entry.
 "panelIntro": ["새벽부터 밤까지, 한 장의 두루마리에 담은 서울이에요.", "Seoul from dawn to night, on a single scroll.", "夜明けから夜まで、一枚の絵巻に描いたソウルです。", "从清晨到深夜，一幅长卷里的首尔。", "Seúl del amanecer a la noche, en un solo rollo."],
 "entryDay": ["치즈의 하루 따라가기", "Follow Cheese's day", "チーズの一日をたどる", "跟着芝士过一天", "Sigue el día de Queso"],
 "entryDaySub": ["고양이 치즈와 함께 서울의 하루를 걸어요", "Walk through a day in Seoul with Cheese the cat", "猫のチーズと一緒にソウルの一日を歩きます", "和小猫芝士一起走过首尔的一天", "Recorre un día en Seúl con el gato Queso"],
 "entryHunt": ["숨은 설화 찾기", "Find the hidden folk tales", "隠れた昔話を探す", "寻找隐藏的传说", "Busca las leyendas escondidas"],
 "entryHuntSub": ["도깨비, 구미호, 산신령이 어딘가 숨어 있어요", "A dokkaebi, a nine-tailed fox and a mountain spirit are hiding somewhere", "トッケビ、九尾の狐、山の神がどこかに隠れています", "鬼怪、九尾狐和山神正藏在某处", "Un dokkaebi, una zorra de nueve colas y un espíritu de la montaña se esconden por aquí"],
 "huntHow": ["장면을 크게 확대하면 모습을 드러내요", "Zoom in close on a scene and they'll show themselves", "場面を大きく拡大すると姿を現します", "把画面放大，它们就会现身", "Acércate mucho a una escena y aparecerán"],
 "panelDismiss": ["그냥 둘러볼게요", "I'll just look around", "自由に見てみる", "我先随便看看", "Solo quiero mirar"],
 "menuIntro": ["이 그림 소개", "About this painting", "この絵について", "关于这幅画", "Sobre este cuadro"],
 "huntChip": ["숨은 설화", "Folk tales", "隠れた昔話", "隐藏的传说", "Leyendas"],
 "huntTeach": ["확대하면 숨은 옛이야기가 나타나요", "Zoom in and the old tales appear", "拡大すると昔話が現れます", "放大，古老的传说就会出现", "Acércate y aparecerán las viejas historias"],
 "pinchCoach": ["두 손가락으로 벌려 확대해요", "Spread two fingers to zoom in", "2本の指で広げて拡大します", "双指张开即可放大", "Separa dos dedos para acercar"],
 "resetProgress": ["진행 기록 지우기", "Reset progress", "進行状況をリセット", "清除进度", "Borrar el progreso"],
 "resetConfirmDay": ["치즈의 하루 기록을 지울까요?", "Clear your Cheese's Day progress?", "チーズの一日の記録を消しますか？", "要清除芝士的一天的进度吗？", "¿Borrar tu progreso del día de Queso?"],
 "resetConfirm": ["치즈의 하루와 숨은 설화 기록을 지울까요?", "Clear your Cheese's Day and folk tale progress?", "チーズの一日と昔話の記録を消しますか？", "要清除芝士的一天和传说的进度吗？", "¿Borrar tu progreso del día de Queso y de las leyendas?"],
}

STORY_FIX_LASTSHIFT = ["야간 근무", "The Night Shift", "夜のシフト", "夜班", "El turno de noche"]

def build():
    for i, row in enumerate(DAY):
        for col in (3, 4): assert len(row[col]) == 5, row[0]
    # length guard: the card height is measured from the longest caption; stay near the existing stories
    CAP = {"ko": 70, "en": 140, "ja": 72, "zh-Hans": 48, "es": 140}
    for row in DAY:
        for k, l in enumerate(L):
            assert len(row[4][k]) <= CAP[l], (row[0], l, len(row[4][k]))
            for bad in ("·", "—", "–"): assert bad not in row[4][k] + row[3][k], (row[0], l, bad)
    for key, v in UI.items():
        assert len(v) == 5, key
        for x in v: assert not any(c in x for c in "·—–"), (key, x)
    p = Path(__file__).resolve().parent.parent / "viewer/alive/i18n.json"; d = json.loads(p.read_text())
    for k, l in enumerate(L):
        d.setdefault(l, {})["day"] = [{"id": r[0], "kind": r[1], "story": r[2], "title": r[3][k], "text": r[4][k]} for r in DAY]
        for key, v in UI.items(): d[l][key] = v[k]
        # free-exploration hidden-story titles: the night shift is at night, not dawn (base says 새벽/夜明け/凌晨)
        d[l]["storyFix"] = {"lastshift": {"title": STORY_FIX_LASTSHIFT[k]}}
    tmp = p.with_suffix(".json.tmp"); tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n"); os.replace(tmp, p)   # atomic
    print("day steps", len(DAY), "languages", len(L))

if __name__ == "__main__":
    build()

# retired from the day on 12/09: the convenience-store stop; kept here for history, its story still opens as a plain card
RETIRED = """
 ("lastshift", "stop", "lastshift",
  ["야간 근무", "The night shift", "夜のシフト", "夜班", "El turno de noche"],
  ["치즈가 달빛편의점 앞을 지나가요. 야간 알바생은 책 위에 엎드려 잠들었고, 밖에선 라이더가 길가에 앉아 컵라면을 먹어요.",
   "Cheese passes the Moonlight convenience store. The night clerk has dozed off over a book, and outside a rider eats cup ramen on the curb.",
   "月明かりコンビニの前を通るチーズ。夜勤のバイトは本の上で眠り、外ではライダーが道ばたでカップ麺を食べています。",
   "芝士路过月光便利店。夜班店员趴在书上睡着了，门外的骑手坐在路边吃杯面。",
   "Queso pasa ante la tienda Luz de Luna. Quien trabaja de noche se ha dormido sobre un libro y, fuera, un repartidor come ramen en la acera."]),
"""
