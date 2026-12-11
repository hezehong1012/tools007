#!/usr/bin/env python3
"""Generate first-batch locale files for independent SEO pages.

Source of truth:
  - public/translations.json : existing 132 client-side strings per language
  - PATCHES below             : 24 newly required glossary/privacy strings

Only src/locales/*.json are written. public/translations.json stays untouched:
these languages become CORE languages and navigate by URL instead of applying
remote strings at runtime.
"""
import copy
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LOCALES = ROOT / "src" / "locales"
TRANSLATIONS = ROOT / "public" / "translations.json"

SOURCE_OVERRIDE = {"pt-br": "pt"}

PATCHES = {
    "hi": {
        "home.gloss_fy": "फिशर–येट्स",
        "home.gloss_fy_d": "एक शफ़ल एल्गोरिद्म जो बिना प्रतिस्थापन के नमूना लेता है, जिससे हर क्रम-चयन की प्रायिकता समान रहती है।",
        "home.gloss_prng": "PRNG (स्यूडो-रैंडम नंबर जनरेटर)",
        "home.gloss_prng_d": "एक सूत्र-आधारित जनरेटर जो सांख्यिकीय रूप से समान रूप से वितरित होता है; गेम और सिम्युलेशन में उपयोग होता है।",
        "home.gloss_rng": "RNG (रैंडम नंबर जनरेटर)",
        "home.gloss_rng_d": "संख्याओं का एक अनिश्चित क्रम बनाने वाला तंत्र। यह पूरी तरह आपके ब्राउज़र में चलता है।",
        "home.gloss_seed": "सीड",
        "home.gloss_seed_d": "एक रैंडम क्रम की शुरुआती अवस्था। वही सीड हमेशा वही क्रम दोहराती है।",
        "home.gloss_title": "छोटी शब्दावली",
        "privacy.back": "ऊपर वापस",
        "privacy.h1": "गोपनीयता नीति",
        "privacy.meta_desc": "RansuGen सभी रैंडम जनरेशन आपके ब्राउज़र के अंदर संसाधित करता है और आपका इनपुट कभी अपलोड या संग्रहीत नहीं करता।",
        "privacy.meta_title": "गोपनीयता नीति | RansuGen",
        "privacy.s1_body": "सभी रैंडम संख्या और पासवर्ड जनरेशन आपके ब्राउज़र के अंदर चलता है; इनपुट और परिणाम कभी अपलोड या संग्रहीत नहीं किए जाते।",
        "privacy.s1_title": "1. आपका इनपुट सर्वर पर नहीं भेजा जाता",
        "privacy.s2_body": "इतिहास केवल आपके डिवाइस पर ब्राउज़र के localStorage में संग्रहीत होता है और इसे किसी भी समय Clear से हटाया जा सकता है।",
        "privacy.s2_title": "2. इतिहास (localStorage)",
        "privacy.s3_body": "केवल LLM टैब में दिया गया प्राकृतिक भाषा इनपुट संसाधन के लिए सर्वर पर भेजा जाता है। इसका उपयोग केवल जनरेशन के लिए होता है और इसे संग्रहीत नहीं किया जाता।",
        "privacy.s3_title": "3. AI जनरेशन",
        "privacy.s4_body": "वर्तमान में तीसरे पक्ष के ट्रैकिंग एनालिटिक्स या विज्ञापन कुकीज़ का उपयोग नहीं किया जाता। यदि इन्हें जोड़ा जाए तो यह नीति अपडेट की जाएगी।",
        "privacy.s4_title": "4. एनालिटिक्स और विज्ञापन",
        "privacy.s5_body": "इस नीति को आवश्यकतानुसार संशोधित किया जा सकता है; महत्वपूर्ण बदलावों की घोषणा साइट पर की जाएगी।",
        "privacy.s5_title": "5. नीति में बदलाव",
        "privacy.updated": "अंतिम अद्यतन: 7 दिसंबर, 2026",
    },
    "id": {
        "home.gloss_fy": "Fisher–Yates",
        "home.gloss_fy_d": "Algoritma pengacakan yang mengambil sampel tanpa penggantian, sehingga setiap permutasi memiliki probabilitas yang sama.",
        "home.gloss_prng": "PRNG (Generator Angka Acak Semu)",
        "home.gloss_prng_d": "Generator berbasis rumus dengan distribusi statistik yang seragam; digunakan untuk permainan dan simulasi.",
        "home.gloss_rng": "RNG (Generator Angka Acak)",
        "home.gloss_rng_d": "Mekanisme yang menghasilkan urutan angka yang tidak dapat diprediksi. Semuanya berjalan di browser Anda.",
        "home.gloss_seed": "Seed",
        "home.gloss_seed_d": "Nilai awal dari sebuah urutan acak. Seed yang sama selalu menghasilkan urutan yang sama.",
        "home.gloss_title": "Mini Glosarium",
        "privacy.back": "Kembali ke atas",
        "privacy.h1": "Kebijakan Privasi",
        "privacy.meta_desc": "RansuGen memproses seluruh pembuatan angka acak di browser Anda dan tidak pernah mengunggah atau menyimpan input Anda.",
        "privacy.meta_title": "Kebijakan Privasi | RansuGen",
        "privacy.s1_body": "Seluruh pembuatan angka acak dan kata sandi berjalan di browser Anda; input dan hasil tidak pernah diunggah atau disimpan.",
        "privacy.s1_title": "1. Input Anda tidak dikirim ke server",
        "privacy.s2_body": "Riwayat hanya disimpan di perangkat Anda menggunakan localStorage browser dan dapat dihapus kapan saja melalui Clear.",
        "privacy.s2_title": "2. Riwayat (localStorage)",
        "privacy.s3_body": "Hanya input bahasa alami di tab LLM yang dikirim ke server untuk diproses. Input ini hanya digunakan untuk pembuatan dan tidak disimpan.",
        "privacy.s3_title": "3. Pembuatan dengan AI",
        "privacy.s4_body": "Saat ini tidak ada analitik pelacakan pihak ketiga atau cookie iklan yang digunakan. Kebijakan ini akan diperbarui jika fitur tersebut ditambahkan.",
        "privacy.s4_title": "4. Analitik dan iklan",
        "privacy.s5_body": "Kebijakan ini dapat direvisi sesuai kebutuhan; perubahan penting akan diumumkan di situs.",
        "privacy.s5_title": "5. Perubahan kebijakan",
        "privacy.updated": "Terakhir diperbarui: 7 Desember 2026",
    },
    "pt-br": {
        "home.gloss_fy": "Fisher–Yates",
        "home.gloss_fy_d": "Um algoritmo de embaralhamento que amostra sem reposição, dando a cada permutação a mesma probabilidade.",
        "home.gloss_prng": "PRNG (Gerador de Números Pseudoaleatórios)",
        "home.gloss_prng_d": "Um gerador baseado em fórmula com distribuição estatisticamente uniforme; usado em jogos e simulações.",
        "home.gloss_rng": "RNG (Gerador de Números Aleatórios)",
        "home.gloss_rng_d": "Um mecanismo que produz uma sequência imprevisível de números. Ele funciona inteiramente no seu navegador.",
        "home.gloss_seed": "Semente",
        "home.gloss_seed_d": "O valor inicial de uma sequência aleatória. A mesma semente sempre reproduz a mesma sequência.",
        "home.gloss_title": "Miniglossário",
        "privacy.back": "Voltar ao topo",
        "privacy.h1": "Política de Privacidade",
        "privacy.meta_desc": "O RansuGen processa toda a geração aleatória no seu navegador e nunca envia ou armazena suas entradas.",
        "privacy.meta_title": "Política de Privacidade | RansuGen",
        "privacy.s1_body": "Toda a geração de números aleatórios e senhas acontece no seu navegador; entradas e resultados nunca são enviados ou armazenados.",
        "privacy.s1_title": "1. Seus dados não são enviados a um servidor",
        "privacy.s2_body": "O histórico é armazenado apenas no seu dispositivo usando o localStorage do navegador e pode ser removido a qualquer momento com Clear.",
        "privacy.s2_title": "2. Histórico (localStorage)",
        "privacy.s3_body": "Apenas a entrada em linguagem natural na aba LLM é enviada a um servidor para processamento. Ela é usada somente para geração e não é armazenada.",
        "privacy.s3_title": "3. Geração por IA",
        "privacy.s4_body": "Atualmente, não são usados analytics de rastreamento de terceiros nem cookies de publicidade. Esta política será atualizada se esses recursos forem introduzidos.",
        "privacy.s4_title": "4. Analytics e publicidade",
        "privacy.s5_body": "Esta política pode ser revisada conforme necessário; mudanças significativas serão anunciadas no site.",
        "privacy.s5_title": "5. Alterações na política",
        "privacy.updated": "Última atualização: 7 de dezembro de 2026",
    },
    "es": {
        "home.gloss_fy": "Fisher–Yates",
        "home.gloss_fy_d": "Un algoritmo de mezcla que toma muestras sin reemplazo, dando a cada permutación la misma probabilidad.",
        "home.gloss_prng": "PRNG (Generador de Números Pseudoaleatorios)",
        "home.gloss_prng_d": "Un generador basado en fórmulas con distribución estadísticamente uniforme; se usa en juegos y simulaciones.",
        "home.gloss_rng": "RNG (Generador de Números Aleatorios)",
        "home.gloss_rng_d": "Un mecanismo que produce una secuencia impredecible de números. Funciona completamente en tu navegador.",
        "home.gloss_seed": "Semilla",
        "home.gloss_seed_d": "El valor inicial de una secuencia aleatoria. La misma semilla siempre reproduce la misma secuencia.",
        "home.gloss_title": "Miniglosario",
        "privacy.back": "Volver arriba",
        "privacy.h1": "Política de Privacidad",
        "privacy.meta_desc": "RansuGen procesa toda la generación aleatoria en tu navegador y nunca sube ni almacena tus datos.",
        "privacy.meta_title": "Política de Privacidad | RansuGen",
        "privacy.s1_body": "Toda la generación de números aleatorios y contraseñas se ejecuta en tu navegador; los datos y resultados nunca se suben ni se almacenan.",
        "privacy.s1_title": "1. Tus datos no se envían a un servidor",
        "privacy.s2_body": "El historial se guarda solo en tu dispositivo mediante el localStorage del navegador y puede borrarse en cualquier momento con Clear.",
        "privacy.s2_title": "2. Historial (localStorage)",
        "privacy.s3_body": "Solo la entrada en lenguaje natural de la pestaña LLM se envía a un servidor para procesarla. Se usa únicamente para la generación y no se almacena.",
        "privacy.s3_title": "3. Generación con IA",
        "privacy.s4_body": "Actualmente no se usan analíticas de seguimiento de terceros ni cookies de publicidad. Esta política se actualizará si se incorporan.",
        "privacy.s4_title": "4. Analíticas y publicidad",
        "privacy.s5_body": "Esta política puede revisarse según sea necesario; los cambios importantes se anunciarán en el sitio.",
        "privacy.s5_title": "5. Cambios en la política",
        "privacy.updated": "Última actualización: 7 de diciembre de 2026",
    },
    "ar": {
        "home.gloss_fy": "فيشر–ييتس",
        "home.gloss_fy_d": "خوارزمية خلط تأخذ عينات دون إبدال، مما يمنح كل تبديل احتمالًا متساويًا.",
        "home.gloss_prng": "مولد الأرقام العشوائية الزائفة (PRNG)",
        "home.gloss_prng_d": "مولد قائم على صيغة رياضية بتوزيع إحصائي منتظم؛ يُستخدم في الألعاب والمحاكاة.",
        "home.gloss_rng": "مولد الأرقام العشوائية (RNG)",
        "home.gloss_rng_d": "آلية تُنتج تسلسلًا غير متوقع من الأرقام. تعمل بالكامل داخل متصفحك.",
        "home.gloss_seed": "البذرة",
        "home.gloss_seed_d": "القيمة الابتدائية لتسلسل عشوائي. البذرة نفسها تعيد إنتاج التسلسل نفسه دائمًا.",
        "home.gloss_title": "مسرد مصغر",
        "privacy.back": "العودة إلى الأعلى",
        "privacy.h1": "سياسة الخصوصية",
        "privacy.meta_desc": "يعالج RansuGen جميع عمليات التوليد العشوائي داخل متصفحك، ولا يرفع أو يخزن مدخلاتك أبدًا.",
        "privacy.meta_title": "سياسة الخصوصية | RansuGen",
        "privacy.s1_body": "تعمل جميع عمليات توليد الأرقام العشوائية وكلمات المرور داخل متصفحك؛ لا يتم رفع المدخلات أو النتائج أو تخزينها أبدًا.",
        "privacy.s1_title": "1. لا يتم إرسال مدخلاتك إلى خادم",
        "privacy.s2_body": "يُخزن السجل على جهازك فقط باستخدام localStorage في المتصفح، ويمكن حذفه في أي وقت عبر Clear.",
        "privacy.s2_title": "2. السجل (localStorage)",
        "privacy.s3_body": "يتم إرسال المدخل باللغة الطبيعية في علامة تبويب LLM فقط إلى خادم للمعالجة. يُستخدم للتوليد فقط ولا يُخزن.",
        "privacy.s3_title": "3. التوليد بالذكاء الاصطناعي",
        "privacy.s4_body": "لا تُستخدم حاليًا أدوات تحليلات التتبع التابعة لجهات خارجية أو ملفات تعريف ارتباط إعلانية. سيتم تحديث هذه السياسة إذا أُضيفت.",
        "privacy.s4_title": "4. التحليلات والإعلانات",
        "privacy.s5_body": "يمكن مراجعة هذه السياسة حسب الحاجة؛ ستُعلن التغييرات المهمة على الموقع.",
        "privacy.s5_title": "5. تغييرات السياسة",
        "privacy.updated": "آخر تحديث: 7 ديسمبر 2026",
    },
    "vi": {
        "home.gloss_fy": "Fisher–Yates",
        "home.gloss_fy_d": "Thuật toán xáo trộn lấy mẫu không hoàn lại, cho mỗi hoán vị xác suất như nhau.",
        "home.gloss_prng": "PRNG (Bộ tạo số ngẫu nhiên giả)",
        "home.gloss_prng_d": "Bộ tạo dựa trên công thức có phân phối thống kê đồng đều; dùng cho trò chơi và mô phỏng.",
        "home.gloss_rng": "RNG (Bộ tạo số ngẫu nhiên)",
        "home.gloss_rng_d": "Cơ chế tạo ra một dãy số không thể đoán trước. Nó chạy hoàn toàn trong trình duyệt của bạn.",
        "home.gloss_seed": "Hạt giống",
        "home.gloss_seed_d": "Giá trị khởi đầu của một dãy ngẫu nhiên. Cùng hạt giống sẽ luôn tạo ra cùng dãy.",
        "home.gloss_title": "Thuật ngữ tắt",
        "privacy.back": "Về đầu trang",
        "privacy.h1": "Chính sách bảo mật",
        "privacy.meta_desc": "RansuGen xử lý mọi hoạt động tạo số ngẫu nhiên trong trình duyệt của bạn và không bao giờ tải lên hoặc lưu trữ dữ liệu đầu vào.",
        "privacy.meta_title": "Chính sách bảo mật | RansuGen",
        "privacy.s1_body": "Mọi hoạt động tạo số ngẫu nhiên và mật khẩu đều chạy trong trình duyệt của bạn; dữ liệu đầu vào và kết quả không bao giờ được tải lên hoặc lưu trữ.",
        "privacy.s1_title": "1. Dữ liệu đầu vào không được gửi đến máy chủ",
        "privacy.s2_body": "Lịch sử chỉ được lưu trên thiết bị của bạn bằng localStorage của trình duyệt và có thể bị xóa bất cứ lúc nào bằng Clear.",
        "privacy.s2_title": "2. Lịch sử (localStorage)",
        "privacy.s3_body": "Chỉ dữ liệu đầu vào bằng ngôn ngữ tự nhiên trong thẻ LLM được gửi đến máy chủ để xử lý. Dữ liệu này chỉ dùng để tạo nội dung và không được lưu trữ.",
        "privacy.s3_title": "3. Tạo nội dung bằng AI",
        "privacy.s4_body": "Hiện không sử dụng công cụ phân tích theo dõi của bên thứ ba hoặc cookie quảng cáo. Chính sách này sẽ được cập nhật nếu chúng được thêm vào.",
        "privacy.s4_title": "4. Phân tích và quảng cáo",
        "privacy.s5_body": "Chính sách này có thể được điều chỉnh khi cần; những thay đổi quan trọng sẽ được thông báo trên trang web.",
        "privacy.s5_title": "5. Thay đổi chính sách",
        "privacy.updated": "Cập nhật lần cuối: 7 tháng 12, 2026",
    },
    "de": {
        "home.gloss_fy": "Fisher–Yates",
        "home.gloss_fy_d": "Ein Mischalgorithmus, der ohne Zurücklegen zieht und jeder Permutation die gleiche Wahrscheinlichkeit gibt.",
        "home.gloss_prng": "PRNG (Pseudozufallszahlengenerator)",
        "home.gloss_prng_d": "Ein formelbasierter Generator mit statistisch gleichmäßiger Verteilung; wird für Spiele und Simulationen verwendet.",
        "home.gloss_rng": "RNG (Zufallszahlengenerator)",
        "home.gloss_rng_d": "Ein Mechanismus, der eine unvorhersehbare Zahlenfolge erzeugt. Er läuft vollständig in Ihrem Browser.",
        "home.gloss_seed": "Seed",
        "home.gloss_seed_d": "Der Startwert einer Zufallsfolge. Derselbe Seed erzeugt immer dieselbe Folge.",
        "home.gloss_title": "Mini-Glossar",
        "privacy.back": "Nach oben",
        "privacy.h1": "Datenschutzerklärung",
        "privacy.meta_desc": "RansuGen verarbeitet alle Zufallsgenerierungen in Ihrem Browser und lädt Ihre Eingaben niemals hoch oder speichert sie.",
        "privacy.meta_title": "Datenschutzerklärung | RansuGen",
        "privacy.s1_body": "Alle Zufallszahlen- und Passwortgenerierungen laufen in Ihrem Browser; Eingaben und Ergebnisse werden niemals hochgeladen oder gespeichert.",
        "privacy.s1_title": "1. Ihre Eingaben werden nicht an einen Server gesendet",
        "privacy.s2_body": "Der Verlauf wird nur auf Ihrem Gerät über den localStorage des Browsers gespeichert und kann jederzeit mit Clear gelöscht werden.",
        "privacy.s2_title": "2. Verlauf (localStorage)",
        "privacy.s3_body": "Nur die natürlichsprachliche Eingabe im LLM-Tab wird zur Verarbeitung an einen Server gesendet. Sie wird ausschließlich zur Generierung verwendet und nicht gespeichert.",
        "privacy.s3_title": "3. KI-Generierung",
        "privacy.s4_body": "Derzeit werden keine Tracking-Analysen von Drittanbietern oder Werbe-Cookies verwendet. Diese Erklärung wird aktualisiert, falls solche eingeführt werden.",
        "privacy.s4_title": "4. Analysen und Werbung",
        "privacy.s5_body": "Diese Erklärung kann bei Bedarf überarbeitet werden; wesentliche Änderungen werden auf der Website bekannt gegeben.",
        "privacy.s5_title": "5. Änderungen der Erklärung",
        "privacy.updated": "Zuletzt aktualisiert: 7. Dezember 2026",
    },
    "fr": {
        "home.gloss_fy": "Fisher–Yates",
        "home.gloss_fy_d": "Un algorithme de mélange qui échantillonne sans remise, donnant à chaque permutation la même probabilité.",
        "home.gloss_prng": "PRNG (Générateur de nombres pseudo-aléatoires)",
        "home.gloss_prng_d": "Un générateur basé sur une formule, à distribution statistiquement uniforme ; utilisé pour les jeux et les simulations.",
        "home.gloss_rng": "RNG (Générateur de nombres aléatoires)",
        "home.gloss_rng_d": "Un mécanisme qui produit une séquence imprévisible de nombres. Il fonctionne entièrement dans votre navigateur.",
        "home.gloss_seed": "Graine",
        "home.gloss_seed_d": "La valeur initiale d’une séquence aléatoire. La même graine reproduit toujours la même séquence.",
        "home.gloss_title": "Mini-glossaire",
        "privacy.back": "Retour en haut",
        "privacy.h1": "Politique de confidentialité",
        "privacy.meta_desc": "RansuGen traite toute la génération aléatoire dans votre navigateur et ne téléverse ni ne stocke jamais vos saisies.",
        "privacy.meta_title": "Politique de confidentialité | RansuGen",
        "privacy.s1_body": "Toute la génération de nombres aléatoires et de mots de passe s’exécute dans votre navigateur ; les saisies et les résultats ne sont jamais téléversés ni stockés.",
        "privacy.s1_title": "1. Vos saisies ne sont pas envoyées à un serveur",
        "privacy.s2_body": "L’historique est conservé uniquement sur votre appareil via le localStorage du navigateur et peut être supprimé à tout moment avec Clear.",
        "privacy.s2_title": "2. Historique (localStorage)",
        "privacy.s3_body": "Seule la saisie en langage naturel de l’onglet LLM est envoyée à un serveur pour traitement. Elle sert uniquement à la génération et n’est pas stockée.",
        "privacy.s3_title": "3. Génération par IA",
        "privacy.s4_body": "Aucun outil d’analyse de suivi tiers ni cookie publicitaire n’est actuellement utilisé. Cette politique sera mise à jour s’ils sont introduits.",
        "privacy.s4_title": "4. Analyses et publicité",
        "privacy.s5_body": "Cette politique peut être révisée si nécessaire ; les changements importants seront annoncés sur le site.",
        "privacy.s5_title": "5. Modifications de la politique",
        "privacy.updated": "Dernière mise à jour : 7 décembre 2026",
    },
}


def set_path(obj, dotted, value):
    parts = dotted.split(".")
    cur = obj
    for part in parts[:-1]:
        cur = cur.setdefault(part, {})
    cur[parts[-1]] = value


def main():
    en = json.loads((LOCALES / "en.json").read_text(encoding="utf-8"))
    data = json.loads(TRANSLATIONS.read_text(encoding="utf-8"))
    by_code = {entry["code"]: entry for entry in data}

    # Keys actually referenced by the random-number templates.
    required = set()
    for tpl in ("home.html", "privacy.html"):
        text = (ROOT / "src" / "templates" / tpl).read_text(encoding="utf-8")
        required.update(re.findall(r"\{\{t\.([a-zA-Z0-9_.]+)\}\}", text))

    for code, patch in PATCHES.items():
        source = SOURCE_OVERRIDE.get(code, code)
        if source not in by_code:
            raise SystemExit(f"missing source language: {source}")
        strings = dict(by_code[source]["strings"])
        strings.update(patch)

        missing = sorted(required - set(strings))
        if missing:
            raise SystemExit(f"{code}: template keys still missing: {missing}")

        locale = copy.deepcopy(en)
        for key, value in strings.items():
            set_path(locale, key, value)

        out = LOCALES / f"{code}.json"
        out.write_text(
            json.dumps(locale, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        print(f"{code:6} <- {source:6}  strings={len(strings):3}  required={len(required):3}  -> {out.name}")


if __name__ == "__main__":
    main()
