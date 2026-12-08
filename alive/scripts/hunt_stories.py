"""Folk-tale cards for the ten secrets: title, a short story in the captions' voice (the tale in plain words, then
woven into this spot of the painting), and a cross-link line where tales connect. 5 languages; merged into
viewer/alive/i18n.json as sec_<id>_n (title), sec_<id>_t (story), sec_<id>_l (link), sec_<id>_h/_r (hints).
Sources for each tale: docs/hunt_ux.md, section Folk tales. usage: hunt_stories.py"""
import json, os
from pathlib import Path
I18N = Path(__file__).resolve().parent.parent / "viewer/alive/i18n.json"
L = ["ko", "en", "ja", "zh-Hans", "es"]
S = {
"magpie": dict(
 n=["새벽의 까치", "Magpies at dawn", "夜明けのカササギ", "黎明的喜鹊", "Urracas al alba"],
 t=["까치가 울면 반가운 손님이 온다는 옛말이 있어요. 새벽 기와지붕에 까치 두 마리가 내려앉아 깍깍 울어요. 오늘 이 동네엔 누가 찾아올까요?",
    "An old Korean saying goes: when a magpie calls, a welcome guest is coming. Two magpies land on a tiled roof at dawn and call out. Who will visit this street today?",
    "カササギが鳴くとうれしいお客さんが来る、という韓国の言い伝えがあります。夜明けの瓦屋根に二羽が降りて鳴いています。今日この町には誰が来るのでしょう。",
    "韩国老话说，喜鹊叫，贵客到。黎明时分，两只喜鹊落在瓦屋顶上喳喳叫。今天会有谁来这条街呢？",
    "Un viejo dicho coreano cuenta que si canta una urraca, llega una visita bienvenida. Al alba, dos urracas se posan en un tejado y cantan. ¿Quién vendrá hoy a esta calle?"],
 l=None,
 h=["새벽에 찾아온 손님", "Visitors at dawn", "夜明けのお客さん", "黎明的访客", "Visitas al amanecer"],
 r=["그림의 맨 처음, 새벽 지붕 위", "The very start of the scroll, on a dawn roof", "絵巻のいちばん最初、夜明けの屋根の上", "画卷的最开头，黎明的屋顶上", "Al principio del rollo, en un tejado al alba"]),
"sansin": dict(
 n=["산신령과 호랑이", "The mountain spirit and his tiger", "山神と虎", "山神与老虎", "El espíritu de la montaña y su tigre"],
 t=["산마다 그 산을 지키는 산신령이 있고, 그 곁엔 늘 호랑이가 함께한대요. 새벽안개가 성곽을 덮자 흰 수염 산신령이 호랑이와 함께 잠깐 모습을 드러내요.",
    "In Korean belief every mountain has a guardian spirit, an old man who is never without his tiger. As the dawn mist covers the fortress wall, the white-bearded spirit and his tiger appear for a moment.",
    "韓国では山ごとに山を守る山神がいて、そばにはいつも虎がいるといいます。夜明けの霧が城郭をおおうと、白いひげの山神が虎と一緒にしばし姿を見せます。",
    "韩国人相信每座山都有守山的山神，身边总跟着一只老虎。黎明的雾漫过城墙，白胡子山神带着老虎露了一会儿面。",
    "En Corea se dice que cada montaña tiene un espíritu guardián, un anciano siempre acompañado de su tigre. Cuando la niebla del alba cubre la muralla, el espíritu de barba blanca y su tigre asoman un momento."],
 l=["이 그림엔 전혀 다른 성격의 호랑이도 숨어 있어요.", "Another tiger, a very different one, hides in this painting too.", "この絵には、まったく性格のちがう虎もかくれています。", "这幅画里还藏着一只性格完全不同的老虎。", "En este cuadro se esconde otro tigre, muy distinto."],
 h=["성곽 끝, 구름이 머무는 곳", "Where the fortress wall meets the clouds", "城郭の果て、雲がとどまる所", "城墙尽头，云雾停留的地方", "Donde la muralla toca las nubes"],
 r=["새벽 산봉우리의 성곽 위", "On the fortress wall of the dawn peak", "夜明けの山頂の城郭の上", "黎明山峰的城墙上", "Sobre la muralla del pico al alba"]),
"turtle": dict(
 n=["별주부 자라", "The turtle from the rabbit's tale", "鼈主簿のスッポン", "鳖主簿", "La tortuga del cuento del conejo"],
 t=["별주부전의 자라는 용왕님 병을 고칠 토끼 간을 구하러 뭍으로 나왔어요. 오늘은 청계천 물 위로 고개를 쏙 내밀고 두리번거려요. 토끼가 어디 있나 찾는 중이래요.",
    "In the old Tale of Byeoljubu, the turtle comes up on land to find a rabbit, whose liver could cure the sick Dragon King of the sea. Today it pokes its head out of Cheonggyecheon stream and looks around for a rabbit.",
    "昔話『鼈主簿伝』のスッポンは、竜王の病を治すうさぎの肝を探しに陸へ上がりました。今日は清渓川の水面からひょっこり顔を出して、うさぎはどこかとキョロキョロしています。",
    "韩国古典故事《鳖主簿传》里，鳖为了给生病的龙王找兔子的肝，爬上了岸。今天它从清溪川里探出头来东张西望，在找兔子呢。",
    "En el cuento Byeoljubu, una tortuga sale a tierra a buscar un conejo, cuyo hígado curaría al Rey Dragón del mar. Hoy asoma la cabeza en el arroyo Cheonggyecheon y mira a todos lados buscando al conejo."],
 l=["혹시 달에서 방아 찧는 토끼를 봤나요? 자라에겐 비밀이에요.", "Seen a rabbit pounding rice cakes on the moon? Keep it a secret from the turtle.", "月で餅をつくうさぎを見ましたか？スッポンにはないしょです。", "你在月亮上看到捣年糕的兔子了吗？可别告诉鳖。", "¿Has visto un conejo en la luna? No se lo digas a la tortuga."],
 h=["맑은 물길 아래", "Beneath the clear stream", "澄んだ流れの下", "清澈溪水之下", "Bajo el arroyo claro"],
 r=["낮의 청계천, 징검다리 근처", "Cheonggyecheon by day, near the stepping stones", "昼の清渓川、飛び石のあたり", "白天的清溪川，踏脚石附近", "El Cheonggyecheon de día, junto a las piedras"]),
"dragon": dict(
 n=["승천하는 용", "The rising dragon", "昇天する竜", "升天的龙", "El dragón que asciende"],
 t=["이무기는 오랜 세월을 기다려 여의주를 얻으면 용이 되어 하늘로 오른대요. 소나기 쏟아지는 오후, 빌딩 위 먹구름 속으로 용 한 마리가 꿈틀꿈틀 올라가요.",
    "An imugi, a great serpent, is said to wait a thousand years for a magic pearl, then becomes a dragon and rises to the sky. On this rainy afternoon a dragon coils up through the dark clouds above the tower.",
    "イムギ（大蛇）は長い年月を待って如意宝珠を得ると、竜になって天に昇るといいます。夕立の午後、ビルの上の黒雲の中へ一匹の竜がうねりながら昇っていきます。",
    "传说螭龙（大蛇）苦等千年，得到如意珠就能化成龙飞上天。阵雨的午后，一条龙在大楼上方的乌云里盘旋着往上升。",
    "Dicen que un imugi, una gran serpiente, espera mil años una perla mágica; entonces se vuelve dragón y sube al cielo. En esta tarde de lluvia, un dragón se enrosca entre las nubes oscuras sobre la torre."],
 l=["아직 때를 기다리는 이무기도 어딘가 숨어 있어요.", "Another imugi, still waiting, hides somewhere too.", "まだその時を待っているイムギも、どこかにかくれています。", "还有一条仍在等待时机的螭龙，也藏在某处。", "Otro imugi, que aún espera, también se esconde por ahí."],
 h=["비 오는 날, 가장 높은 곳", "On a rainy day, the highest point", "雨の日、いちばん高い所", "下雨天，最高的地方", "Un día de lluvia, en lo más alto"],
 r=["소나기 내리는 거리, 빌딩 위 먹구름", "The dark clouds over the tower on the rainy street", "にわか雨の街、ビルの上の黒雲", "阵雨街道上，大楼上方的乌云", "Las nubes oscuras sobre la torre de la calle lluviosa"]),
"imugi": dict(
 n=["강 속의 이무기", "The imugi in the river", "川の中のイムギ", "江里的螭龙", "El imugi del río"],
 t=["이무기는 용이 되기를 기다리며 물속에 사는 큰 뱀이에요. 노을 진 한강 철교 아래로 긴 그림자가 스르르 지나가요. 비구름 타고 하늘로 오를 날을 손꼽아 기다리는 중이래요.",
    "An imugi is a great serpent that lives in deep water, waiting to become a dragon. Under the railway bridge on the sunset Han, a long shadow glides by. It is waiting for a rainy day to rise.",
    "イムギは竜になる日を待って水の中に住む大蛇です。夕焼けの漢江、鉄橋の下を長い影がすうっと通り過ぎます。いつか雨の日に天へ昇る日を待っているのです。",
    "螭龙是住在水里、等着化成龙的大蛇。晚霞中的汉江，铁桥下有一道长长的影子悄悄游过。它在等一个下雨天飞上天去。",
    "El imugi es una gran serpiente que vive en aguas profundas esperando volverse dragón. Bajo el puente del tren, en el río Han al atardecer, pasa una larga sombra. Espera un día de lluvia para subir."],
 l=["먼저 용이 된 친구도 이 그림 어딘가에 있어요.", "One that already made it is somewhere in this painting too.", "先に竜になった仲間も、この絵のどこかにいます。", "已经化成龙的那位，也在这幅画的某处。", "El que ya lo logró también está en algún lugar del cuadro."],
 h=["강물이 출렁이는 이유", "Why the river ripples", "川が波打つわけ", "江水为何起波澜", "Por qué se agita el río"],
 r=["노을 진 한강, 철교 아래", "The Han at sunset, below the railway bridge", "夕焼けの漢江、鉄橋の下", "晚霞中的汉江，铁桥下", "El río Han al atardecer, bajo el puente del tren"]),
"robe": dict(
 n=["선녀의 날개옷", "The fairy's feathered robe", "天女の羽衣", "仙女的羽衣", "El manto del hada"],
 t=["나무꾼과 선녀 이야기에서 선녀는 물가에 내려와 멱을 감으며 날개옷을 나뭇가지에 걸어 두었어요. 나무꾼이 그 옷을 감추는 바람에 하늘로 돌아가지 못했지요. 오늘은 한강 공원 버드나무에 날개옷이 걸려 있네요. 이번엔 아무도 감추지 말아요.",
    "In the tale of the woodcutter and the fairy, the fairy came down to bathe and hung her feathered robe on a branch. The woodcutter hid it, so she could not fly home. Today the robe hangs on a willow in the Han River park. Let nobody hide it this time.",
    "『きこりと天女』の話で、天女は水浴びに降りてきて、羽衣を木の枝にかけておきました。きこりがそれを隠したので、天へ帰れなくなったのです。今日は漢江公園の柳に羽衣がかかっています。今度はだれも隠さないでね。",
    "在《樵夫与仙女》的故事里，仙女下凡到水边沐浴，把羽衣挂在树枝上。樵夫把它藏了起来，她就回不了天上。今天，汉江公园的柳树上挂着那件羽衣。这次谁也别把它藏起来哦。",
    "En el cuento del leñador y el hada, ella bajó a bañarse y colgó su manto de plumas en una rama. El leñador lo escondió y ella no pudo volver al cielo. Hoy el manto cuelga de un sauce en el parque del río Han. Que esta vez nadie lo esconda."],
 l=None,
 h=["강가 버드나무에 걸린 것", "Something hanging on a riverside willow", "川辺の柳にかかったもの", "江边柳树上挂着的东西", "Algo colgado de un sauce junto al río"],
 r=["한강 공원의 버드나무", "The willows in the Han River park", "漢江公園の柳", "汉江公园的柳树", "Los sauces del parque del río Han"]),
"dokk": dict(
 n=["포장마차의 도깨비", "A dokkaebi at the food tent", "屋台のトッケビ", "大排档的鬼怪", "Un dokkaebi en el puesto"],
 t=["도깨비는 장난과 씨름, 메밀묵을 좋아하는 옛이야기 속 장난꾸러기예요. 오늘 밤엔 포장마차 빈 의자에서 떡볶이 냄새를 맡아요. 도깨비감투를 쓰면 아무도 못 본다는데, 확대한 당신에겐 들켰네요. 찡긋!",
    "A dokkaebi is a playful goblin of Korean folk tales who loves pranks, wrestling and buckwheat jelly. Tonight it sits on the empty stool, sniffing the tteokbokki. Its magic hat should make it invisible, but you zoomed in. Wink!",
    "トッケビはいたずらとシルム（韓国相撲）とメミルムク（そばのムク）が大好きな、韓国の昔話のいたずらっ子です。今夜は屋台の空いた椅子でトッポッキのにおいをかいでいます。かぶると姿が消える帽子をかぶっているのに、拡大したあなたには見つかりました。パチッ！",
    "鬼怪是韩国民间故事里爱恶作剧、爱摔跤、爱吃荞麦凉粉的小淘气。今晚它坐在大排档的空凳子上，闻着炒年糕的香味。戴上鬼怪帽本该谁也看不见，却被放大画面的你发现了。眨眼！",
    "Un dokkaebi es un duende travieso de los cuentos coreanos que adora las bromas, la lucha y la gelatina de alforfón. Esta noche olfatea el tteokbokki desde el taburete libre. Su gorro mágico lo hace invisible, pero tú te acercaste. ¡Guiño!"],
 l=None,
 h=["포장마차의 이상한 손님", "A strange guest at the food tent", "屋台の不思議なお客", "大排档的奇怪客人", "Un cliente raro en el puesto"],
 r=["밤 골목의 떡볶이 포장마차", "The tteokbokki tent in the night alley", "夜の路地のトッポッキ屋台", "夜巷里的炒年糕摊", "El puesto de tteokbokki en el callejón"]),
"moon": dict(
 n=["달 속의 옥토끼", "The jade rabbit in the moon", "月のうさぎ", "月中玉兔", "El conejo de la luna"],
 t=["옛사람들은 보름달의 어두운 무늬를 보고 토끼가 방아를 찧는다고 했어요. 오늘 밤 서울 하늘의 보름달에서도 옥토끼가 쿵덕쿵덕 방아를 찧어요.",
    "Long ago, people in Korea looked at the dark marks on the full moon and saw a rabbit pounding a mortar. Tonight, in the full moon over Seoul, the jade rabbit is pounding away.",
    "昔の人は満月の暗い模様を見て、うさぎが臼をついていると言いました。今夜のソウルの満月でも、玉うさぎがぺったんぺったん臼をついています。",
    "古人看满月上的暗影，说那是兔子在捣臼。今晚首尔上空的满月里，玉兔也在咚咚地捣着。",
    "Antiguamente, en Corea, las manchas de la luna llena se veían como un conejo machacando en un mortero. Esta noche, en la luna sobre Seúl, el conejo de jade sigue machacando."],
 l=["토끼를 찾아 두리번거리는 자라가 있대요.", "They say a turtle is out looking for a rabbit.", "うさぎをさがしているスッポンがいるそうです。", "听说有只鳖正四处找兔子。", "Dicen que una tortuga anda buscando un conejo."],
 h=["밤하늘을 올려다보세요", "Look up at the night sky", "夜空を見上げて", "抬头看看夜空", "Mira el cielo nocturno"],
 r=["밤 부분의 보름달", "The full moon in the night part", "夜の部分の満月", "夜晚部分的满月", "La luna llena de la noche"]),
"paw": dict(
 n=["해님달님의 호랑이", "The tiger from the sun and moon tale", "お日さまお月さまの虎", "日月兄妹里的老虎", "El tigre del cuento del sol y la luna"],
 t=["해님달님 이야기의 호랑이는 떡 하나 주면 안 잡아먹겠다며 오누이네 집까지 밤길을 따라왔어요. 늦은 밤 도로 가에 커다란 발자국이 이어지고, 가드레일 옆 풀숲에 호랑이가 납작 엎드려 노란 눈을 반짝여요. 줄무늬 앞발 하나가 벌써 길 위로 쓱 나왔네요. 오늘은 누구를 따라가려는 걸까요?",
    "In the tale of the sun and the moon, the tiger followed the night road all the way to the children's house, asking for rice cakes. Late at night, big tracks run along the roadside, and in the bush by the guardrail a tiger lies low, its yellow eyes glowing. One striped paw has already stepped out onto the road. Who is it waiting to follow tonight?",
    "『お日さまとお月さま』の虎は「おもちをくれたら食べないぞ」と言いながら、夜道を兄妹の家までついてきました。夜ふけの道ばたに大きな足あとが続き、ガードレールのそばの草むらには虎が身をひそめて、黄色い目を光らせています。しま模様の前足が一本、もう道に出てきました。今夜はだれについていくつもりかな。",
    "在《日月兄妹》的故事里，老虎一路说着“给我一块年糕，就不吃你”，沿着夜路跟到了兄妹家。深夜的路边留下一串大脚印，护栏旁的草丛里，一只老虎正趴着藏身，黄眼睛闪闪发亮。一只带条纹的前爪已经踏上了路面。今晚它又想跟着谁呢？",
    "En el cuento del sol y la luna, el tigre siguió el camino nocturno hasta la casa de los niños pidiendo pasteles de arroz. De noche, unas huellas grandes recorren la orilla de la carretera y, en los arbustos junto a la valla, un tigre se esconde agachado con los ojos amarillos brillando. Una pata rayada ya ha salido a la calzada. ¿A quién querrá seguir esta noche?"],
 l=["산신령 곁의 점잖은 호랑이와는 영 딴판이죠?", "Quite unlike the calm tiger at the mountain spirit's side.", "山神のそばの落ち着いた虎とは大ちがいですね。", "和山神身边那只稳重的老虎完全不一样吧？", "Muy distinto del tigre tranquilo del espíritu de la montaña."],
 h=["늦은 밤, 길 위의 발자국", "Tracks on the road, late at night", "夜ふけ、道の上の足あと", "深夜路上的脚印", "Huellas en la carretera, de noche"],
 r=["가로등 아래 가드레일 옆 풀숲", "The bush by the guardrail under a streetlight", "街灯の下、ガードレールのそばの草むら", "路灯下护栏旁的草丛", "Los arbustos junto a la valla, bajo una farola"]),
"gumiho": dict(
 n=["지하철의 구미호", "A gumiho on the subway", "地下鉄のクミホ", "地铁上的九尾狐", "Una gumiho en el metro"],
 t=["천 년을 산 여우는 꼬리가 아홉 개가 되고 사람으로 둔갑한대요. 퇴근길 지하철 창가에 앉은 아가씨 뒤로 하얀 꼬리 아홉 개가 살짝 보여요. 눈이 마주치자 슬쩍 웃어요.",
    "In Korean tales, a fox that lives a thousand years grows nine tails and can take human form: a gumiho. In a lit subway window on the ride home, nine white tails peek out behind a young woman. She meets your eye and smiles.",
    "千年生きた狐は尾が九本になり、人に化けるといいます。帰りの地下鉄の窓辺に座る娘さんの後ろに、白い尾が九本ちらりと見えます。目が合うと、そっと笑います。",
    "传说活了千年的狐狸会长出九条尾巴，还能变成人。下班路上的地铁里，窗边坐着一位姑娘，身后隐约露出九条白尾巴。和你对上眼，她悄悄一笑。",
    "En los cuentos coreanos, un zorro que vive mil años tiene nueve colas y puede tomar forma humana: una gumiho. En una ventana del metro, nueve colas blancas asoman tras una joven. Te mira y sonríe."],
 l=None,
 h=["지나가는 창문 안", "Inside a passing window", "通り過ぎる窓の中", "驶过的车窗里", "Dentro de una ventana que pasa"],
 r=["밤 다리 위의 지하철", "The subway on the night bridge", "夜の橋の上の地下鉄", "夜晚桥上的地铁", "El metro sobre el puente de noche"]),
}
UI = {"huntChip": ["숨은 설화", "Folk tales", "隠れた昔話", "隐藏的传说", "Leyendas"],      # owner 12/09: one name with the panel and menu
      "huntTour": ["설화 다시 보기", "Replay the tales", "昔話をもう一度", "再看一遍传说", "Volver a verlas"],
      "huntTitle": ["한국 설화 도감", "Korean folk tale album", "韓国の昔話図鑑", "韩国民间故事图鉴", "Álbum de cuentos coreanos"],
      "huntIntro": ["이 그림에는 한국 설화 10개가 숨어 있어요. 확대해서 찾아보세요", "Ten Korean folk tales hide in this painting. Zoom in to find them",
                    "この絵には韓国の昔話が10個かくれています。拡大して探してみて", "这幅画里藏着10个韩国民间故事，放大来找找看", "Hay diez cuentos coreanos escondidos en este cuadro. Acércate para encontrarlos"],
      "huntDone": ["한국 설화 10개를 모두 찾았어요", "You found all ten folk tales", "昔話を10個すべて見つけました", "十个民间故事全部找到了", "Encontraste los diez cuentos"],
      "huntShare": ["서울의 하루 설화 10/10", "A Day in Seoul folk tales 10/10", "ソウルの一日 昔話 10/10", "首尔的一天 民间故事 10/10", "Un día en Seúl cuentos 10/10"]}
if __name__ == "__main__":
    d = json.loads(I18N.read_text())
    for l in d:
        for k in [k for k in d[l] if k.startswith("sec_")]: del d[l][k]
    for i, l in enumerate(L):
        for k, v in UI.items(): d[l][k] = v[i]
        for sid, e in S.items():
            for f in "nthr": d[l][f"sec_{sid}_{f}"] = e[f][i]
            if e["l"]: d[l][f"sec_{sid}_l"] = e["l"][i]
    txt = json.dumps(d, ensure_ascii=False, indent=1)
    assert "·" not in txt and "—" not in txt and "–" not in txt
    tmp = I18N.with_suffix(".json.tmp"); tmp.write_text(txt + "\n"); os.replace(tmp, I18N)   # atomic
    for sid, e in S.items(): print(sid, len(e["t"][0].replace(" ", "")), len(e["t"][0]))
