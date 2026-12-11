// The languages of the translator pages (/translate/<from>-to-<to>): every language in
// src/lib/languages.ts except English (its own pages) and Tibetan.
//
// Each entry is a fact sheet, not marketing: `about` is one true sentence specific to the language,
// `script` names its writing system, and `hello` / `thanks` are everyday phrases checked against
// Wiktionary (2026-12-11). Where the usual greeting is not a plain "hello", `helloMeaning` says what
// it literally means. Change a line only with a source.

export type PairRegion = "south-asia" | "east-asia" | "southeast-asia" | "west-central-asia" | "europe" | "africa";

/** Order of the groups on /translate. */
export const PAIR_REGIONS: PairRegion[] = ["south-asia", "east-asia", "southeast-asia", "west-central-asia", "europe", "africa"];

export interface PairLanguage {
  /** The value sent to the API: a `code` from src/lib/languages.ts. */
  code: string;
  /** The URL part (/translate/tibetan-to-<slug>). Defaults to `code`. */
  slug?: string;
  name: string;
  nativeName: string;
  /** The script the language is written in, as used in a sentence ("the Devanagari script"). */
  script: string;
  /** One true sentence about this language (where it is spoken, or where it meets Tibetan). */
  about: string;
  hello: string;
  /** What `hello` literally means, when it is not simply "hello" ("Good day"). A meaning, never a description of the phrase. */
  helloMeaning?: string;
  thanks: string;
  region: PairRegion;
  rtl?: boolean;
}

const LATIN = "the Latin alphabet";
const CYRILLIC = "the Cyrillic script";
const DEVANAGARI = "the Devanagari script";

export const PAIR_LANGUAGES: PairLanguage[] = [
  // Himalaya and South Asia
  { code: "hindi", name: "Hindi", nativeName: "हिन्दी", script: DEVANAGARI, region: "south-asia", about: "Hindi is the most widely spoken language in India, home to the largest Tibetan community outside Tibet.", hello: "नमस्ते", thanks: "धन्यवाद" },
  { code: "nepali", name: "Nepali", nativeName: "नेपाली", script: DEVANAGARI, region: "south-asia", about: "Nepali is the main language of Nepal, where Tibetan communities have lived for generations, and it is widely spoken in Sikkim and Darjeeling.", hello: "नमस्ते", thanks: "धन्यवाद" },
  { code: "dzongkha", name: "Dzongkha", nativeName: "རྫོང་ཁ", script: "the Tibetan script", region: "south-asia", about: "Dzongkha is the national language of Bhutan. It is written in the Tibetan script, but it is a separate language with its own words and spelling.", hello: "སྐུ་གཟུགས་བཟང་པོ་ལགས།", thanks: "བཀའ་དྲིན་ཆེ།" },
  { code: "sanskrit", name: "Sanskrit", nativeName: "संस्कृतम्", script: DEVANAGARI, region: "south-asia", about: "Much of the Tibetan Buddhist canon was translated from Sanskrit, and the Tibetan script itself comes from an Indian script.", hello: "नमस्ते", thanks: "धन्यवादः" },
  { code: "bengali", name: "Bengali", nativeName: "বাংলা", script: "the Bengali script", region: "south-asia", about: "Bengali is the main language of West Bengal, the Indian state that includes Darjeeling and Kalimpong, where many Tibetans live.", hello: "নমস্কার", thanks: "ধন্যবাদ" },
  { code: "assamese", name: "Assamese", nativeName: "অসমীয়া", script: "the Assamese script", region: "south-asia", about: "Assamese is the main language of Assam in northeast India, a state that borders Bhutan and Arunachal Pradesh.", hello: "নমস্কাৰ", thanks: "ধন্যবাদ" },
  { code: "odia", name: "Odia", nativeName: "ଓଡ଼ିଆ", script: "the Odia script", region: "south-asia", about: "Odia is the main language of Odisha in eastern India, where the Tibetan settlement of Phuntsokling lies at Chandragiri.", hello: "ନମସ୍କାର", thanks: "ଧନ୍ୟବାଦ" },
  { code: "kannada", name: "Kannada", nativeName: "ಕನ್ನಡ", script: "the Kannada script", region: "south-asia", about: "Kannada is the main language of Karnataka in southern India, home to Bylakuppe and Mundgod, two of the largest Tibetan settlements.", hello: "ನಮಸ್ಕಾರ", thanks: "ಧನ್ಯವಾದಗಳು" },
  { code: "marathi", name: "Marathi", nativeName: "मराठी", script: DEVANAGARI, region: "south-asia", about: "Marathi is the main language of Maharashtra in western India, the state that includes Mumbai and Pune.", hello: "नमस्कार", thanks: "धन्यवाद" },
  { code: "gujarati", name: "Gujarati", nativeName: "ગુજરાતી", script: "the Gujarati script", region: "south-asia", about: "Gujarati is the main language of Gujarat in western India, and its script looks like Devanagari without the line along the top.", hello: "નમસ્તે", thanks: "આભાર" },
  { code: "punjabi", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ", script: "the Gurmukhi script", region: "south-asia", about: "Punjabi is spoken on both sides of the India–Pakistan border; in India it is written in Gurmukhi, the script of the Sikh scriptures.", hello: "ਸਤ ਸ੍ਰੀ ਅਕਾਲ", helloMeaning: "True is the Timeless One", thanks: "ਧੰਨਵਾਦ" },
  { code: "tamil", name: "Tamil", nativeName: "தமிழ்", script: "the Tamil script", region: "south-asia", about: "Tamil is one of the oldest living literary languages, spoken in Tamil Nadu, Sri Lanka and Singapore.", hello: "வணக்கம்", thanks: "நன்றி" },
  { code: "telugu", name: "Telugu", nativeName: "తెలుగు", script: "the Telugu script", region: "south-asia", about: "Telugu is the main language of Andhra Pradesh and Telangana in southern India and is spoken by more than 80 million people.", hello: "నమస్కారం", thanks: "ధన్యవాదాలు" },
  { code: "malayalam", name: "Malayalam", nativeName: "മലയാളം", script: "the Malayalam script", region: "south-asia", about: "Malayalam is the main language of Kerala on India's southwest coast and is written in a rounded script of its own.", hello: "നമസ്കാരം", thanks: "നന്ദി" },
  { code: "sinhala", name: "Sinhala", nativeName: "සිංහල", script: "the Sinhala script", region: "south-asia", about: "Sinhala is the main language of Sri Lanka, an island with one of the oldest unbroken Buddhist traditions.", hello: "ආයුබෝවන්", helloMeaning: "May you live long", thanks: "ස්තුතියි" },
  { code: "urdu", name: "Urdu", nativeName: "اردو", script: "the Urdu script, written right to left", region: "south-asia", about: "Urdu is the national language of Pakistan and is spoken across northern India; in everyday speech it is close to Hindi.", hello: "السلام علیکم", helloMeaning: "Peace be upon you", thanks: "شکریہ", rtl: true },
  { code: "sindhi", name: "Sindhi", nativeName: "سنڌي", script: "the Sindhi Arabic script, written right to left", region: "south-asia", about: "Sindhi is spoken in Sindh in Pakistan and by Sindhi families in India, where some also write it in Devanagari.", hello: "سلام", thanks: "مهرباني", rtl: true },

  // East Asia
  { code: "chinese", name: "Chinese", nativeName: "中文", script: "Chinese characters", region: "east-asia", about: "Chinese is the most common second language for Tibetan speakers in Tibet.", hello: "你好", thanks: "谢谢" },
  { code: "chinese (traditional)", slug: "chinese-traditional", name: "Chinese (Traditional)", nativeName: "繁體中文", script: "traditional Chinese characters", region: "east-asia", about: "Traditional Chinese characters are used in Taiwan, Hong Kong and Macau, where Tibetan Buddhist centres have followers.", hello: "你好", thanks: "謝謝" },
  { code: "mongolian", name: "Mongolian", nativeName: "Монгол", script: CYRILLIC, region: "east-asia", about: "Mongolia has followed Tibetan Buddhism for centuries, and Tibetan texts are still studied in Mongolian monasteries.", hello: "Сайн байна уу", thanks: "Баярлалаа" },
  { code: "japanese", name: "Japanese", nativeName: "日本語", script: "kanji and kana", region: "east-asia", about: "Japan has a long tradition of Buddhist and Tibetan studies at its universities.", hello: "こんにちは", thanks: "ありがとう" },
  { code: "korean", name: "Korean", nativeName: "한국어", script: "the Hangul alphabet", region: "east-asia", about: "Korean readers meet Tibetan mostly through Buddhist teachings, study and travel in the Himalayas.", hello: "안녕하세요", thanks: "감사합니다" },

  // Southeast Asia
  { code: "burmese", name: "Burmese", nativeName: "မြန်မာ", script: "the Burmese script", region: "southeast-asia", about: "Burmese and Tibetan are distant relatives: both belong to the Sino-Tibetan language family.", hello: "မင်္ဂလာပါ", thanks: "ကျေးဇူးတင်ပါတယ်" },
  { code: "thai", name: "Thai", nativeName: "ไทย", script: "the Thai script", region: "southeast-asia", about: "Thailand is a mostly Buddhist country, and Thai readers meet Tibetan through Buddhist texts and travel.", hello: "สวัสดี", thanks: "ขอบคุณ" },
  { code: "lao", name: "Lao", nativeName: "ລາວ", script: "the Lao script", region: "southeast-asia", about: "Lao is the national language of Laos and is so close to Thai that speakers of the two often understand each other.", hello: "ສະບາຍດີ", thanks: "ຂອບໃຈ" },
  { code: "khmer", name: "Khmer", nativeName: "ខ្មែរ", script: "the Khmer script", region: "southeast-asia", about: "Khmer is the language of Cambodia, and like Tibetan it is written in a script descended from India's ancient Brahmi.", hello: "សួស្តី", thanks: "អរគុណ" },
  { code: "vietnamese", name: "Vietnamese", nativeName: "Tiếng Việt", script: "the Latin alphabet with tone marks", region: "southeast-asia", about: "Vietnam has a large Buddhist population, and Tibetan Buddhist teachings are translated into Vietnamese.", hello: "Xin chào", thanks: "Cảm ơn" },
  { code: "malay", name: "Malay", nativeName: "Bahasa Melayu", script: LATIN, region: "southeast-asia", about: "Malay is a national language of Malaysia, Brunei and Singapore, and it is close enough to Indonesian for speakers to follow each other.", hello: "Apa khabar", helloMeaning: "What news?", thanks: "Terima kasih" },
  { code: "indonesian", name: "Indonesian", nativeName: "Bahasa Indonesia", script: LATIN, region: "southeast-asia", about: "Indonesian is the national language of Indonesia, home to Borobudur, one of the great Buddhist monuments of the world.", hello: "Halo", thanks: "Terima kasih" },
  { code: "javanese", name: "Javanese", nativeName: "Basa Jawa", script: LATIN, region: "southeast-asia", about: "Javanese is the first language of tens of millions of people on Java, and it also has a traditional script of its own.", hello: "Sugeng enjing", helloMeaning: "Good morning", thanks: "Matur nuwun" },
  { code: "filipino", name: "Filipino", nativeName: "Filipino", script: LATIN, region: "southeast-asia", about: "Filipino, based on Tagalog, is the national language of the Philippines and is used there alongside English.", hello: "Kumusta", helloMeaning: "How are you?", thanks: "Salamat" },
  { code: "cebuano", name: "Cebuano", nativeName: "Cebuano", script: LATIN, region: "southeast-asia", about: "Cebuano is spoken by millions of people in the central and southern Philippines, especially in Cebu and on Mindanao.", hello: "Maayong adlaw", helloMeaning: "Good day", thanks: "Salamat" },

  // West and Central Asia
  { code: "uyghur", name: "Uyghur", nativeName: "ئۇيغۇرچە", script: "the Uyghur Arabic script, written right to left", region: "west-central-asia", about: "Uyghur is a Turkic language spoken mainly in Xinjiang, the region that borders Tibet to the north.", hello: "ياخشىمۇسىز", helloMeaning: "How are you?", thanks: "رەھمەت", rtl: true },
  { code: "kazakh", name: "Kazakh", nativeName: "Қазақша", script: CYRILLIC, region: "west-central-asia", about: "Kazakh is the state language of Kazakhstan, which is moving its alphabet from Cyrillic to Latin letters.", hello: "Сәлеметсіз бе", thanks: "Рахмет" },
  { code: "kyrgyz", name: "Kyrgyz", nativeName: "Кыргызча", script: CYRILLIC, region: "west-central-asia", about: "Kyrgyz is a Turkic language spoken in Kyrgyzstan, a country of high mountains in the Tian Shan range.", hello: "Саламатсызбы", thanks: "Рахмат" },
  { code: "uzbek", name: "Uzbek", nativeName: "Oʻzbekcha", script: LATIN, region: "west-central-asia", about: "Uzbek is the official language of Uzbekistan, home to the old Silk Road cities of Samarkand and Bukhara.", hello: "Salom", thanks: "Rahmat" },
  { code: "turkmen", name: "Turkmen", nativeName: "Türkmençe", script: LATIN, region: "west-central-asia", about: "Turkmen is the official language of Turkmenistan and has been written in Latin letters since the 1990s.", hello: "Salam", thanks: "Sag boluň" },
  { code: "tajik", name: "Tajik", nativeName: "Тоҷикӣ", script: CYRILLIC, region: "west-central-asia", about: "Tajik, the state language of Tajikistan, is a form of Persian written in the Cyrillic script.", hello: "Салом", thanks: "Ташаккур" },
  { code: "pashto", name: "Pashto", nativeName: "پښتو", script: "the Pashto Arabic script, written right to left", region: "west-central-asia", about: "Pashto is one of the two official languages of Afghanistan, with Dari, and is widely spoken in northwest Pakistan.", hello: "سلام", thanks: "مننه", rtl: true },
  { code: "persian", name: "Persian", nativeName: "فارسی", script: "the Persian Arabic script, written right to left", region: "west-central-asia", about: "Persian is spoken in Iran, in Afghanistan as Dari and in Tajikistan as Tajik, and it has one of the great poetic traditions.", hello: "سلام", thanks: "متشکرم", rtl: true },
  { code: "kurdish", name: "Kurdish", nativeName: "Kurdî", script: LATIN, region: "west-central-asia", about: "Kurdish is spoken by millions of people across Türkiye, Iraq, Iran and Syria; its Kurmanji form is written in Latin letters.", hello: "Silav", thanks: "Spas" },
  { code: "arabic", name: "Arabic", nativeName: "العربية", script: "the Arabic script, written right to left", region: "west-central-asia", about: "Arabic is spoken by hundreds of millions of people and is written right to left, while Tibetan runs left to right.", hello: "مرحبا", thanks: "شكرا", rtl: true },
  { code: "hebrew", name: "Hebrew", nativeName: "עברית", script: "the Hebrew alphabet, written right to left", region: "west-central-asia", about: "Hebrew was revived as an everyday spoken language in the late 19th and 20th centuries and is now the main language of Israel.", hello: "שלום", thanks: "תודה", rtl: true },
  { code: "turkish", name: "Turkish", nativeName: "Türkçe", script: LATIN, region: "west-central-asia", about: "Turkish is the main language of Türkiye, spoken by more than 80 million people.", hello: "Merhaba", thanks: "Teşekkür ederim" },
  { code: "azerbaijani", name: "Azerbaijani", nativeName: "Azərbaycanca", script: LATIN, region: "west-central-asia", about: "Azerbaijani is a Turkic language spoken in Azerbaijan and by millions of people in northwest Iran.", hello: "Salam", thanks: "Təşəkkür edirəm" },
  { code: "armenian", name: "Armenian", nativeName: "Հայերեն", script: "the Armenian alphabet", region: "west-central-asia", about: "Armenian is written in its own alphabet, created in the early fifth century by Mesrop Mashtots.", hello: "Բարև", thanks: "Շնորհակալություն" },
  { code: "georgian", name: "Georgian", nativeName: "ქართული", script: "the Georgian script", region: "west-central-asia", about: "Georgian is written in Mkhedruli, an alphabet of its own that has no capital letters.", hello: "გამარჯობა", thanks: "მადლობა" },

  // Europe
  { code: "french", name: "French", nativeName: "Français", script: LATIN, region: "europe", about: "French is spoken in France, Belgium, Switzerland and Canada, which all have Tibetan communities.", hello: "Bonjour", thanks: "Merci" },
  { code: "german", name: "German", nativeName: "Deutsch", script: LATIN, region: "europe", about: "Switzerland has one of the largest Tibetan communities in Europe, mostly in its German-speaking regions.", hello: "Hallo", thanks: "Danke" },
  { code: "spanish", name: "Spanish", nativeName: "Español", script: LATIN, region: "europe", about: "Spanish is one of the most spoken languages in the world, and Tibetan Buddhist centres teach in it across Spain and Latin America.", hello: "Hola", thanks: "Gracias" },
  { code: "italian", name: "Italian", nativeName: "Italiano", script: LATIN, region: "europe", about: "Italy has long-established Tibetan Buddhist institutes that teach and publish in Italian.", hello: "Ciao", thanks: "Grazie" },
  { code: "portuguese", name: "Portuguese", nativeName: "Português", script: LATIN, region: "europe", about: "Portuguese is spoken in Brazil and Portugal, where Tibetan Buddhist centres teach in it.", hello: "Olá", thanks: "Obrigado" },
  { code: "dutch", name: "Dutch", nativeName: "Nederlands", script: LATIN, region: "europe", about: "Dutch is spoken in the Netherlands and Belgium, which both have Tibetan communities.", hello: "Hallo", thanks: "Dank je wel" },
  { code: "russian", name: "Russian", nativeName: "Русский", script: CYRILLIC, region: "europe", about: "Tibetan Buddhism is the traditional religion of Buryatia, Kalmykia and Tuva, where Russian is spoken alongside the local languages.", hello: "Здравствуйте", thanks: "Спасибо" },
  { code: "ukrainian", name: "Ukrainian", nativeName: "Українська", script: CYRILLIC, region: "europe", about: "Ukrainian is an East Slavic language and the state language of Ukraine.", hello: "Добрий день", helloMeaning: "Good day", thanks: "Дякую" },
  { code: "belarusian", name: "Belarusian", nativeName: "Беларуская", script: CYRILLIC, region: "europe", about: "Belarusian is an East Slavic language and one of the two official languages of Belarus, with Russian.", hello: "Прывітанне", thanks: "Дзякуй" },
  { code: "polish", name: "Polish", nativeName: "Polski", script: LATIN, region: "europe", about: "Polish is a West Slavic language with letters such as ą, ę and ł, spoken by about 40 million people in Poland.", hello: "Dzień dobry", helloMeaning: "Good day", thanks: "Dziękuję" },
  { code: "czech", name: "Czech", nativeName: "Čeština", script: LATIN, region: "europe", about: "Czech is the official language of the Czech Republic and marks sounds with the háček, as in č, ř and š.", hello: "Dobrý den", helloMeaning: "Good day", thanks: "Děkuji" },
  { code: "slovak", name: "Slovak", nativeName: "Slovenčina", script: LATIN, region: "europe", about: "Slovak is the official language of Slovakia and is so close to Czech that speakers of the two understand each other.", hello: "Dobrý deň", helloMeaning: "Good day", thanks: "Ďakujem" },
  { code: "slovenian", name: "Slovenian", nativeName: "Slovenščina", script: LATIN, region: "europe", about: "Slovenian is the official language of Slovenia and one of the few languages that still has a grammatical form for exactly two of something.", hello: "Dober dan", helloMeaning: "Good day", thanks: "Hvala" },
  { code: "croatian", name: "Croatian", nativeName: "Hrvatski", script: LATIN, region: "europe", about: "Croatian is the official language of Croatia and is written in Latin letters such as č, ć and đ.", hello: "Dobar dan", helloMeaning: "Good day", thanks: "Hvala" },
  { code: "bosnian", name: "Bosnian", nativeName: "Bosanski", script: LATIN, region: "europe", about: "Bosnian is one of the official languages of Bosnia and Herzegovina and is written mostly in Latin letters.", hello: "Zdravo", thanks: "Hvala" },
  { code: "serbian", name: "Serbian", nativeName: "Српски", script: "the Cyrillic script (Latin letters are also used)", region: "europe", about: "Serbian is written in both Cyrillic and Latin letters, and readers in Serbia use both every day.", hello: "Здраво", thanks: "Хвала" },
  { code: "macedonian", name: "Macedonian", nativeName: "Македонски", script: CYRILLIC, region: "europe", about: "Macedonian is the official language of North Macedonia and has its own version of the Cyrillic alphabet.", hello: "Здраво", thanks: "Благодарам" },
  { code: "bulgarian", name: "Bulgarian", nativeName: "Български", script: CYRILLIC, region: "europe", about: "Bulgarian is written in Cyrillic, the alphabet that took shape in the First Bulgarian Empire in the ninth and tenth centuries.", hello: "Здравейте", thanks: "Благодаря" },
  { code: "romanian", name: "Romanian", nativeName: "Română", script: LATIN, region: "europe", about: "Romanian is a Romance language, a descendant of Latin, spoken in Romania and Moldova.", hello: "Bună ziua", helloMeaning: "Good day", thanks: "Mulțumesc" },
  { code: "hungarian", name: "Hungarian", nativeName: "Magyar", script: LATIN, region: "europe", about: "Hungarian is a Uralic language, so unlike the languages of its neighbours it is not Indo-European.", hello: "Jó napot", helloMeaning: "Good day", thanks: "Köszönöm" },
  { code: "greek", name: "Greek", nativeName: "Ελληνικά", script: "the Greek alphabet", region: "europe", about: "Greek has been written for nearly three thousand years, and its alphabet is the ancestor of the Latin and Cyrillic ones.", hello: "Γεια σας", thanks: "Ευχαριστώ" },
  { code: "albanian", name: "Albanian", nativeName: "Shqip", script: LATIN, region: "europe", about: "Albanian is spoken in Albania and Kosovo and forms a branch of the Indo-European family all by itself.", hello: "Përshëndetje", thanks: "Faleminderit" },
  { code: "maltese", name: "Maltese", nativeName: "Malti", script: LATIN, region: "europe", about: "Maltese is the only Semitic language written in the Latin alphabet and an official language of the European Union.", hello: "Bonġu", helloMeaning: "Good morning", thanks: "Grazzi" },
  { code: "catalan", name: "Catalan", nativeName: "Català", script: LATIN, region: "europe", about: "Catalan is spoken in Catalonia, Valencia and the Balearic Islands, and it is the only official language of Andorra.", hello: "Hola", thanks: "Gràcies" },
  { code: "galician", name: "Galician", nativeName: "Galego", script: LATIN, region: "europe", about: "Galician is spoken in Galicia in northwest Spain and is closely related to Portuguese.", hello: "Ola", thanks: "Grazas" },
  { code: "basque", name: "Basque", nativeName: "Euskara", script: LATIN, region: "europe", about: "Basque is spoken on both sides of the western Pyrenees, in Spain and France, and is not related to any other living language.", hello: "Kaixo", thanks: "Eskerrik asko" },
  { code: "latin", name: "Latin", nativeName: "Latina", script: LATIN, region: "europe", about: "Latin is no longer anyone's first language, but it is still read for its literature and used in science and the Catholic Church.", hello: "Salve", thanks: "Gratias tibi ago" },
  { code: "irish", name: "Irish", nativeName: "Gaeilge", script: LATIN, region: "europe", about: "Irish is the first official language of Ireland, and it is taught in schools across the country.", hello: "Dia duit", thanks: "Go raibh maith agat" },
  { code: "welsh", name: "Welsh", nativeName: "Cymraeg", script: LATIN, region: "europe", about: "Welsh is spoken in Wales alongside English and uses letter pairs such as ll and dd for single sounds.", hello: "Shwmae", thanks: "Diolch" },
  { code: "danish", name: "Danish", nativeName: "Dansk", script: LATIN, region: "europe", about: "Danish is the national language of Denmark and is close enough to Norwegian and Swedish that readers can often follow all three.", hello: "Hej", thanks: "Tak" },
  { code: "norwegian", name: "Norwegian", nativeName: "Norsk", script: LATIN, region: "europe", about: "Norwegian has two official written standards, Bokmål and Nynorsk, and children learn both at school.", hello: "Hei", thanks: "Takk" },
  { code: "swedish", name: "Swedish", nativeName: "Svenska", script: LATIN, region: "europe", about: "Swedish is the main language of Sweden and an official language of Finland.", hello: "Hej", thanks: "Tack" },
  { code: "icelandic", name: "Icelandic", nativeName: "Íslenska", script: LATIN, region: "europe", about: "Icelandic keeps old letters such as þ and ð and has changed little since the medieval sagas were written.", hello: "Halló", thanks: "Takk" },
  { code: "finnish", name: "Finnish", nativeName: "Suomi", script: LATIN, region: "europe", about: "Finnish is a Uralic language, unrelated to Swedish and Norwegian, and known for its long compound words.", hello: "Hei", thanks: "Kiitos" },
  { code: "estonian", name: "Estonian", nativeName: "Eesti", script: LATIN, region: "europe", about: "Estonian is a Finnic language, related to Finnish rather than to its Baltic neighbours Latvian and Lithuanian.", hello: "Tere", thanks: "Aitäh" },
  { code: "latvian", name: "Latvian", nativeName: "Latviešu", script: LATIN, region: "europe", about: "Latvian is one of only two living Baltic languages; the other is Lithuanian.", hello: "Sveiki", thanks: "Paldies" },
  { code: "lithuanian", name: "Lithuanian", nativeName: "Lietuvių", script: LATIN, region: "europe", about: "Lithuanian is a Baltic language that keeps many very old features of the Indo-European family.", hello: "Laba diena", helloMeaning: "Good day", thanks: "Ačiū" },

  // Africa
  { code: "amharic", name: "Amharic", nativeName: "አማርኛ", script: "the Ge'ez (Ethiopic) script", region: "africa", about: "Amharic is the main working language of Ethiopia's federal government and is written in the Ge'ez script.", hello: "ሰላም", thanks: "አመሰግናለሁ" },
  { code: "somali", name: "Somali", nativeName: "Soomaali", script: LATIN, region: "africa", about: "Somali is spoken in Somalia, Djibouti, Ethiopia and Kenya, and it has been written in the Latin alphabet since 1972.", hello: "Iska warran", helloMeaning: "How are you?", thanks: "Mahadsanid" },
  { code: "swahili", name: "Swahili", nativeName: "Kiswahili", script: LATIN, region: "africa", about: "Swahili is spoken across East Africa, including Kenya and Tanzania, often as a shared second language.", hello: "Habari", helloMeaning: "What news?", thanks: "Asante" },
  { code: "hausa", name: "Hausa", nativeName: "Hausa", script: LATIN, region: "africa", about: "Hausa is one of the most widely spoken languages of West Africa, used across northern Nigeria and Niger.", hello: "Sannu", thanks: "Na gode" },
  { code: "yoruba", name: "Yoruba", nativeName: "Yorùbá", script: "the Latin alphabet with tone marks", region: "africa", about: "Yoruba is spoken by tens of millions of people in southwest Nigeria, Benin and Togo, and marks its tones with accents.", hello: "Ẹ pẹ̀lẹ́ o", thanks: "Ẹ ṣé" },
  { code: "igbo", name: "Igbo", nativeName: "Igbo", script: LATIN, region: "africa", about: "Igbo is spoken mainly in southeastern Nigeria, and like Tibetan in Lhasa it uses pitch to tell words apart.", hello: "Ndewo", thanks: "Daalụ" },
  { code: "zulu", name: "Zulu", nativeName: "isiZulu", script: LATIN, region: "africa", about: "isiZulu is the most widely spoken home language in South Africa.", hello: "Sawubona", thanks: "Ngiyabonga" },
  { code: "xhosa", name: "Xhosa", nativeName: "isiXhosa", script: LATIN, region: "africa", about: "isiXhosa is one of South Africa's official languages and is known for its click consonants.", hello: "Molo", thanks: "Enkosi" },
  { code: "afrikaans", name: "Afrikaans", nativeName: "Afrikaans", script: LATIN, region: "africa", about: "Afrikaans grew out of Dutch in South Africa and is spoken mainly in South Africa and Namibia.", hello: "Hallo", thanks: "Dankie" },
];
