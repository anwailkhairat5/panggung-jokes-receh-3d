// Accurate Indonesian & International Gender + Honorific Detector
// Combines TikTok account proto fields, bio/signature clues, parent/role priority prefixes,
// stretched-letter & leetspeak normalization, and comprehensive Indonesian + Gen-Z name dictionaries.

// High-priority explicit role/title prefixes (beats child names like "Moms Ami", "Bunda Arkan", "Ayah Putri"!)
const FEMALE_STRONG_ROLES = new Set([
  "mama", "mamah", "mamanya", "mamak", "mom", "moms", "mommy", "mami", "mamii",
  "bunda", "bundanya", "bundaq", "umi", "ummi", "ummu", "ibu", "ibuk", "ibunya", "emak", "mak",
  "tante", "nyonya", "nyai", "nyimas", "mbak", "mba", "mbaknya", "neng", "neneng", "eneng",
  "teh", "teteh", "cece", "cici", "cicik", "ukhti", "ukhty", "akhwat", "cewe", "cewek", "cew",
  "wanita", "perempuan", "gadis", "miss", "mrs", "ms", "lady", "princess", "queen", "queena",
  "ratu", "hijab", "hijaber", "hijabers", "girl", "girls", "sis", "sista", "sist", "cantik",
  "geulis", "ayu", "non", "nona", "kakakcewek", "emaknya", "mbahe"
]);

const MALE_STRONG_ROLES = new Set([
  "ayah", "ayahnya", "papa", "papah", "papanya", "papi", "daddy", "dad", "abi", "abinya",
  "bapak", "pak", "bpk", "om", "oom", "abang", "bang", "bung", "mas", "masnya", "kang", "mang",
  "aa", "koko", "koh", "bro", "bray", "bre", "akhi", "akhy", "ikhwan", "cowo", "cowok", "cow",
  "pria", "laki", "lelaki", "tuan", "mr", "sir", "lord", "king", "boy", "boys", "ganteng",
  "tamvan", "tampan", "gus", "habib", "ustadz", "ustad", "haji", "pakde", "paman", "babeh", "babe"
]);

// Attached prefix checks for spaceless TikTok usernames (e.g. "mbakrhie", "momsami", "bundakenzo", "bangjago")
const FEMALE_PREFIX_PATTERNS = [
  /^(?:mbak|mba|moms|mommy|mama|mamah|bunda|tante|neng|neneng|teteh|cece|cici|ukhti|ukhty|nyimas|princess|queen|hijab|cewek|cewe|miss|mrs)[a-z]/
];
const MALE_PREFIX_PATTERNS = [
  /^(?:bang|abang|bapak|ayah|papa|papah|daddy|koko|masbro|cowok|cowo|akhi|ustadz|ustad|habib|pakde|king)[a-z]/
];

const FEMALE_EXACT = new Set([
  "siti", "putri", "putria", "ayu", "dewi", "rina", "ratna", "sari", "nisa", "anisa", "annisa",
  "aisyah", "aisya", "fitri", "fitria", "fitriani", "ani", "bunga", "cinta", "dina", "fani", "fanny",
  "gita", "hana", "hannah", "indah", "jesi", "jessica", "karina", "lina", "maya", "nadia",
  "nadya", "olivia", "pita", "rara", "salma", "tiara", "ulia", "aulia", "vina",
  "wulan", "yuni", "zahra", "azzahra", "amel", "amelia", "bella", "chika", "cika", "dinda",
  "adinda", "elsa", "febi", "feby", "grace", "helen", "intan", "keyla", "kayla", "keisha", "keisya",
  "laila", "layla", "mega", "nabila", "nabilla", "oktavia", "priska", "qori", "rahma",
  "rahmawati", "shinta", "sinta", "tania", "utami", "vera", "widya", "yulia", "zaskia",
  "silvi", "silvia", "siska", "friska", "melati", "anggun", "aurel", "aurelia", "cindy", "debi", "deby",
  "fira", "icha", "ica", "lulu", "mutiara", "novi", "novita", "puput", "rachel", "selvi",
  "selvia", "adel", "adelia", "agnes", "ajeng", "alisa", "alisha", "alya", "amanda", "amira",
  "anastasya", "andini", "angel", "angela", "angelina", "anggi", "anggita", "anita", "aprilia",
  "arini", "arum", "astri", "astrid", "asyifa", "audrey", "aura", "ayunda", "aziza", "azizah",
  "berlian", "bianca", "brigitta", "carissa", "caroline", "catherine", "cecilia", "celine",
  "chelsea", "cheryl", "clara", "clarissa", "claire", "cut", "dalila", "dea", "dhea", "debora", "delia", "della",
  "desi", "desy", "devi", "devina", "devita", "diah", "dian", "diana", "dini", "diva", "elena",
  "elisa", "elizabeth", "ella", "ellena", "elvira", "emily", "endah", "endang", "erika", "erina",
  "erlin", "erlinda", "ester", "eva", "evelyn", "fadilah", "fahira", "farah", "fatimah", "fatima", "fatma",
  "felicia", "feni", "fifi", "fina", "fiona", "gabriela", "galuh", "ghina", "giselle",
  "gloria", "gracia", "halimah", "halima", "hanifah", "hasna", "hayati", "herlina", "hesti", "esti",
  "hilda", "husna", "ida", "ifa", "ika", "ike", "ina", "ines", "inggrid", "ira", "irene", "irma",
  "isma", "istiqomah", "ita", "iva", "ivana", "jasmine", "jennifer", "jenny", "jesslyn", "jihan",
  "joanna", "jovita", "joyce", "julia", "juliana", "kartika", "kartini", "katarina", "khadijah",
  "khairunnisa", "khansa", "khalisa", "kinanti", "kirana", "kurniawati", "lala", "laras", "larasati",
  "latifah", "laura", "lela", "leni", "lestari", "lia", "liana", "lidya", "lili", "lilis", "linda",
  "lisa", "listya", "lita", "livia", "lola", "luna", "lutfiah", "maharani", "maisarah", "maria",
  "mariana", "marina", "marisa", "marni", "marsha", "marwa", "maudy", "maulida", "mawar", "mayang",
  "meida", "meilani", "mela", "melani", "melinda", "melisa", "mella", "meta", "mia", "michelle",
  "mila", "mira", "miranda", "mona", "monica", "monika", "munawaroh", "mustika", "mutia", "mutmainah",
  "nada", "nadhira", "nadine", "nafisa", "nafisah", "naila", "najwa", "nana", "nancy", "naomi",
  "natalia", "natasha", "natasya", "naura", "nayla", "nela", "nella", "nengsih", "nia", "nikita",
  "nila", "nina", "ninda", "nindi", "nindy", "ning", "ningsih", "ningrum", "nining", "nirmala",
  "nita", "nova", "nuraini", "nurhaliza", "nurjanah", "nurul", "okti", "olga", "oliv",
  "patricia", "paula", "permata", "pipit", "pratiwi", "prilly", "puspita", "puti", "qisya", "qonita",
  "rachma", "rahayu", "raisa", "rania", "rani", "ratih", "raudah", "regina", "reina", "reni",
  "renny", "resti", "retno", "reva", "ria", "riana", "rika", "rini", "riris", "risa", "riska",
  "rista", "rita", "riyani", "rizka", "rohmah", "rosa", "rosalina", "rosita", "rosmala", "ruby",
  "safira", "safina", "sahara", "sakina", "sakinah", "salsabila", "sandra", "santi", "santika",
  "saputri", "sarah", "saskia", "savira", "sekar", "sela", "selina", "sella", "septi", "shafa",
  "shafira", "shakila", "shakira", "shania", "sharon", "sheila", "shelly", "sheren", "sherly",
  "shifa", "shofi", "silvana", "silvy", "sindi", "sindy", "sintia", "sintya", "sisca", "sisil",
  "sisilia", "sofia", "sofie", "sonia", "sonya", "sri", "stefani", "stephanie", "suci", "sulastri",
  "sumi", "sumiati", "susan", "susanti", "susi", "syafa", "syafira", "syahira", "syahrini",
  "syakila", "syakira", "syifa", "talita", "tamara", "tari", "tasya", "tati", "tessa", "tia",
  "tika", "tina", "tini", "tita", "titi", "titin", "tiwi", "tria", "trisna", "tuti", "tyas",
  "ulfa", "ulfah", "uni", "uswatun", "valencia", "valerie", "vanesa", "vanessa", "vania", "veni",
  "venny", "veronica", "veronika", "via", "viana", "vica", "vida", "vika", "viona", "vira", "virna",
  "vita", "vivi", "vivian", "wanda", "wati", "weni", "wenny", "widia", "wina", "winda", "windi",
  "windy", "wini", "wita", "wiwik", "wiwin", "wulandari", "yani", "yanti", "yasmin", "yasmine",
  "yati", "yayuk", "yeni", "yenny", "yesi", "yessy", "yeti", "yola", "yolanda", "yona", "yosi",
  "yuli", "yuliana", "yulianti", "yulita", "yunita", "yusra", "yuyun", "zahira", "zalfa", "zara",
  "zelda", "zia", "ziva", "zulfa", "aca", "caca", "keke", "rere", "sasa", "yaya", "zizi",
  "aqila", "aqilah", "qila", "bilqis", "raisya", "raisha", "kaysha", "keysha", "alika", "alifa",
  "mikayla", "marsya", "calista", "clarisa", "humaira", "nadira", "alifah", "khairani", "nasywa",
  "azkia", "zoya", "chloe", "karen", "ruth", "esther", "rebecca", "abigail", "keira", "velia",
  "aurellia", "anggraini", "handayani", "cantika", "jelita", "ami", "amy", "deira", "sophia",
  "emma", "ava", "mia", "isabella", "charlotte", "amelia", "harper", "evelyn", "lily", "ella",
  "scarlett", "victoria", "madison", "luna", "chloe", "penelope", "layla", "riley", "zoey",
  "nora", "hannah", "stella", "natalie", "leah", "savannah", "brooklyn", "bella", "claire",
  "gemoy", "imoet", "imut"
]);

const MALE_EXACT = new Set([
  "budi", "agus", "andi", "rizky", "rizki", "fajar", "dimas", "bagas", "arif", "bayu",
  "candra", "chandra", "dani", "eko", "fadil", "galih", "hadi", "ilham", "joko", "kevin",
  "lukman", "muhammad", "muhamad", "mohamad", "mohammad", "moch", "mochamad", "naufal", "oka",
  "putra", "rafi", "rafa", "raffa", "satria", "taufik", "umar", "vino", "wahyu", "yusuf",
  "zaky", "zaki", "adit", "aditya", "alif", "alfian", "alfiansyah", "arya", "bima", "daffa",
  "dafa", "faisal", "faizal", "farhan", "gilang", "galang", "hendra", "hendro", "hendri", "hendrik",
  "iqbal", "ikbal", "irfan", "jamal", "kurnia", "kurniawan", "maulana", "nando", "panji", "rama",
  "ramadhan", "ramadan", "rendi", "rendy", "rendra", "reza", "ridho", "rido", "ryan", "rian",
  "riyan", "sandi", "sandy", "tegar", "toni", "tony", "yoga", "yogi", "yudha", "yuda", "yudi",
  "abdul", "achmad", "ahmad", "akbar", "agung", "aldi", "aldo", "ali", "alvin", "alvaro", "amar",
  "amir", "anwar", "ardiansyah", "arfan", "arfian", "arkan", "arsenio", "asep", "athar", "aziz",
  "azka", "badrul", "bagaskara", "bagus", "bambang", "baskara", "bastian", "benny", "beni", "berry",
  "bilal", "bobby", "bram", "brandon", "brian", "bryan", "budiman", "calvin", "cecep", "chairul",
  "christian", "dadan", "dadang", "danang", "daniel", "darma", "darmawan", "david", "davin", "dede",
  "dedi", "dedy", "deni", "denny", "derry", "dika", "dion", "dirga", "doni", "dony", "duta",
  "dzaky", "edgar", "edi", "edward", "edy", "elvano", "enjang", "eric", "erik", "erwin", "ethan",
  "fachri", "fahri", "fakhri", "fadlan", "fadli", "fahmi", "faiz", "farid", "faris", "fariz",
  "farrel", "fathur", "fauzan", "fauzi", "febrian", "febriansyah", "ferdi", "ferdy", "ferry",
  "fery", "fiki", "fiky", "fikri", "firdaus", "firman", "firmansyah", "gabriel", "gani", "gavin",
  "ghani", "gerry", "gibran", "gunawan", "hafiz", "hafizh", "haikal", "hakim", "hamdan", "hamzah",
  "hanif", "haris", "harry", "hartono", "hasan", "hasbi", "helmi", "hendrawan", "heri", "hermawan",
  "herry", "heru", "herman", "hidayat", "hilman", "husain", "husen", "ibrahim", "ikhsan", "ihsan",
  "ilyas", "iman", "indra", "irawan", "irham", "irwan", "ismail", "iwan", "izzat", "jafar",
  "jajang", "james", "jason", "jaya", "jefri", "jerry", "jonathan", "joni", "juan", "justin",
  "kamal", "keenan", "kemal", "kenneth", "kenzo", "khairul", "krisna", "kusuma", "leo", "liam",
  "lucas", "lutfi", "luthfi", "mahardika", "mahendra", "malik", "maman", "mario", "martin", "marwan",
  "matthew", "michael", "miko", "mufid", "mukhlis", "munir", "mustofa", "nabil", "nadir", "najib",
  "nanang", "narendra", "nasir", "nathan", "nazar", "nicholas", "niko", "nino", "noah", "nugroho",
  "nugraha", "nurdiansyah", "nurdin", "oki", "oky", "oliver", "omar", "oscar", "pandu", "perdana",
  "pradana", "prasetyo", "pratama", "prawira", "priyo", "radit", "raditya", "rafathar", "rafiq",
  "rafly", "rafli", "ragil", "rahmad", "rahman", "rahmat", "raihan", "raka", "rakha", "ramdan",
  "randi", "randy", "rasya", "rayhan", "rayyanza", "rehan", "reno", "revan", "revaldo", "rex",
  "rey", "reyhan", "richard", "ricky", "rico", "ridwan", "rifai", "rifki", "rifky", "rfky", "rifqi",
  "riki", "riky", "rio", "rizal", "rizqi", "rizwan", "robi", "roby", "rofiq", "rohman", "romi",
  "ronald", "roni", "ronny", "roy", "rudi", "rudy", "rusdi", "sabri", "saeful", "safii", "said",
  "salim", "salman", "samsul", "samuel", "santoso", "saputra", "sarif", "satrio", "satya",
  "septian", "setiawan", "sholeh", "sigit", "slamet", "sofyan", "soleh", "soni", "sonny", "steven",
  "subhan", "sugeng", "sugiarto", "suherman", "sulaiman", "sultan", "supratman", "supri",
  "supriyadi", "surya", "susanto", "syafiq", "syahputra", "syahrul", "syaiful", "syamsul",
  "syarif", "taqi", "tariq", "tatang", "teddy", "teguh", "thoriq", "tirta", "tomi", "tommy",
  "tono", "triyono", "ucup", "udin", "ujang", "ulil", "usman", "victor", "viky", "wahyudi",
  "wawan", "wibowo", "widodo", "wijaya", "wildan", "william", "willy", "wisnu", "yadi", "yahya",
  "yanuar", "yasir", "yayan", "yayat", "yohanes", "yonn", "yulianto", "yunus", "yusril", "zaenal",
  "zamzam", "zidan", "zidane", "zikri", "zulfikar", "fastabiqul"
]);

// Safe prefix/substring hints (5+ chars, strictly unambiguous — never collides with opposite-gender names!)
const FEMALE_SAFE_SUBSTRINGS = [
  "putri", "aisyah", "fitri", "zahra", "nabila", "salsabila", "aurel", "jessica", "nadia",
  "nadya", "salma", "tiara", "wulan", "amelia", "bella", "dinda", "intan", "keyla", "kayla",
  "keisya", "keisha", "laila", "oktavia", "shinta", "sinta", "tania", "widya", "yulia", "zaskia",
  "silvia", "siska", "melati", "anggun", "cindy", "mutiara", "novita", "puput", "rachel", "selvia",
  "amanda", "anastasya", "andini", "angelina", "anita", "aprilia", "astrid", "asyifa", "ayunda",
  "azizah", "clara", "clarissa", "devina", "devita", "diana", "elisa", "elvira", "endang", "erika",
  "fatimah", "fatima", "felicia", "friska", "gabriela", "halimah", "hanifah", "herlina", "hilda",
  "jasmine", "jennifer", "jihan", "julia", "kartika", "kartini", "khadijah", "khairunnisa", "kirana",
  "laras", "latifah", "laura", "lestari", "linda", "maharani", "maria", "marisa", "maudy", "melinda",
  "melisa", "michelle", "mikayla", "miranda", "monica", "nadine", "naila", "najwa", "natalia",
  "natasha", "natasya", "naura", "nayla", "nikita", "ningrum", "ningsih", "nirmala", "nurhaliza",
  "nurjanah", "nurul", "patricia", "pratiwi", "puspita", "rahayu", "rahmawati", "raisa", "ratih",
  "regina", "retno", "rosalina", "rosita", "safira", "safina", "sakinah", "sandra", "santi",
  "saputri", "sarah", "saskia", "savira", "sekar", "shafira", "shakila", "shakira", "shania",
  "sheila", "sherly", "sintia", "sofia", "sonia", "stefani", "stephanie", "sulastri", "susanti",
  "syafira", "syahira", "syakila", "syakira", "syifa", "tamara", "tasya", "valencia", "vanessa",
  "vania", "veronica", "viona", "winda", "wulandari", "yasmin", "yolanda", "yuliana", "yulianti",
  "yunita", "zahira", "cantika", "anggraini", "handayani", "princess", "ukhti", "cewek", "bunda",
  "hijab"
];

const MALE_SAFE_SUBSTRINGS = [
  "muhammad", "muhamad", "mohamad", "ahmad", "achmad", "rahmad", "rahman", "rahmat", "ramadhan",
  "ramadan", "rizky", "rizki", "rifky", "rifki", "rfky", "fajar", "dimas", "bagas", "bagus", "bayu",
  "candra", "chandra", "fadil", "fadli", "galih", "ilham", "kevin", "lukman", "naufal", "putra",
  "satria", "taufik", "wahyu", "yusuf", "aditya", "daffa", "faisal", "faizal", "farhan", "gilang",
  "galang", "hendra", "hendro", "hendri", "iqbal", "irfan", "jamal", "kurniawan", "maulana", "nando",
  "panji", "rendra", "ridho", "sandi", "tegar", "yudha", "abdul", "akbar", "agung", "alvin",
  "alvaro", "anwar", "ardiansyah", "arkan", "bambang", "budiman", "calvin", "danang", "daniel",
  "darmawan", "david", "davin", "dzaky", "erwin", "fachri", "fakhri", "fahri", "fadlan", "fahmi",
  "farid", "faris", "farrel", "fathur", "fauzan", "fauzi", "febrian", "ferdi", "fikri", "firdaus",
  "firman", "firmansyah", "gibran", "gunawan", "hafiz", "haikal", "hakim", "hamdan", "hamzah",
  "hanif", "haris", "hartono", "hasan", "helmi", "hendrawan", "herman", "hermawan", "hidayat",
  "hilman", "husain", "ibrahim", "ikhsan", "ilyas", "indra", "irawan", "irham", "irwan", "ismail",
  "jafar", "jefri", "jonathan", "kamal", "kemal", "kenzo", "khairul", "krisna", "lutfi", "luthfi",
  "mahardika", "mahendra", "malik", "mario", "martin", "marwan", "mukhlis", "munir", "mustofa",
  "nabil", "nasir", "nathan", "nugroho", "nugraha", "nurdin", "pandu", "pradana", "prasetyo",
  "pratama", "radit", "raditya", "rafiq", "rafly", "rafli", "raihan", "rayhan", "rehan", "reyhan",
  "randi", "randy", "revan", "richard", "ricky", "ridwan", "rizwan", "rifai", "rifqi", "rizal",
  "rizqi", "rofiq", "rohman", "ronald", "rusdi", "saeful", "salim", "salman", "samsul", "santoso",
  "saputra", "satrio", "septian", "setiawan", "sholeh", "sigit", "slamet", "sofyan", "soleh",
  "subhan", "sugeng", "sugiarto", "suherman", "sulaiman", "sultan", "supriyadi", "surya", "susanto",
  "syafiq", "syahputra", "syahrul", "syaiful", "syamsul", "syarif", "tatang", "teddy", "teguh",
  "thoriq", "tommy", "usman", "victor", "wahyudi", "wawan", "wibowo", "widodo", "wijaya", "wildan",
  "william", "willy", "wisnu", "yahya", "yanuar", "yasir", "yohanes", "yulianto", "yunus", "yusril",
  "zaenal", "zidan", "zidane", "zikri", "zulfikar", "cowok", "abang"
];

// STRICT first-person comment/bio clues ONLY (so a guy saying "halo mbak" or "ibu cantik" NEVER gets flipped to female!)
const FEMALE_SELF_COMMENT_REGEX = /\b(?:saya|aku|gue|gw|sy|aku tuh|saya kan)\s+(?:itu\s+|kan\s+|ini\s+)?(?:cewek?|perempuan|wanita|gadis|cantik|manis|hijab|ibu rumah tangga|mahasiswi|siswi|calon istri|janda|mama muda|bunda)\b|\b(?:jadi\s+calon\s+istri|jadi\s+mantu\s+cewek?|she\/her)\b/i;
const MALE_SELF_COMMENT_REGEX = /\b(?:saya|aku|gue|gw|sy|aku tuh|saya kan)\s+(?:itu\s+|kan\s+|ini\s+)?(?:cowok?|laki|laki-laki|pria|ganteng|tampan|mahasiswa|siswa|calon suami|bapak-bapak|duda|ayah)\b|\b(?:jadi\s+calon\s+suami|jadi\s+menantu\s+ganteng|he\/him)\b/i;

const FEMALE_BIO_REGEX = /\b(she\/her|cewek?|perempuan|wanita|gadis|mahasiswi|siswi|hijab|hijaber|ukhti|akhwat|ibu rumah tangga|irt|mama muda|mama|moms?|mommy|bunda|umi|wife|istri|girl|lady|princess|queen|beauty|skincare|makeup|mua|nail\s*art|hijab\s*style|fashion\s*muslimah|muslimah)\b/i;
const MALE_BIO_REGEX = /\b(he\/him|cowok?|pria|laki-laki|mahasiswa|siswa|bapak|ayah|daddy|husband|suami|boy|gentleman|bro|bang|mas|akhi|ikhwan|barbershop|bikers?)\b/i;

const FEMALE_EMOJI_REGEX = /[🧕👸💅💄🎀👩👧💃🧚🌸🌷🌺🩷💕💗💖🦋]/u;
const MALE_EMOJI_REGEX = /[🧔👨👦🤴]/u;

// Strictly unambiguous Indonesian feminine name endings (NEVER matches male names like ogura, hendra, dika, surya, dani, fakhri!)
const UNAMBIGUOUS_FEMALE_ENDING = /(wati|ningsih|putri|saputri|dewi|aisyah|fitri|zahra|nabila|salsabila|pratiwi|maharani|wulandari|rahmawati|handayani|lestari|anggraini|oktaviani|apriliani|febriani|marlina|kartini|susanti|yulianti|puspita|safira|syafira|azzahra|khairunnisa|nurhaliza|nurjanah|fatimah|aminah|halimah|salimah|karimah|sakinah|latifah|hanifah|syarifah)$/;
const UNAMBIGUOUS_MALE_ENDING = /(saputra|syahputra|pratama|pradana|nugroho|nugraha|setiawan|kurniawan|firmansyah|ardiansyah|febriansyah|alfiansyah|nurdiansyah|hermawan|darmawan|hendrawan|wibowo|santoso|susanto|hartono|gunawan|budiman|supriyadi|supratman|sugiarto|prasetyo|triyono|wahyudi)$/;

// Leading title/honorific words stripped ONLY when followed by a real name word so HRD says "Mbak Rhie" / "Mbak Ami" / "Mas Jago" instead of "Mbak mbak" or "Mbak Moms"!
const STRIP_LEADING_TITLE_WORDS = new Set([
  "mas", "mbak", "mba", "bang", "abang", "kak", "kakak", "pak", "bapak", "bu", "ibu",
  "om", "tante", "teh", "teteh", "kang", "mang", "neng", "eneng", "moms", "mom", "mommy",
  "mama", "mamah", "bunda", "umi", "ummi", "ayah", "papa", "papah", "abi", "koko", "cece",
  "cici", "mr", "mrs", "ms", "miss", "bro", "sis", "haji", "gus", "habib"
]);

function normalizeStyledText(str = "") {
  // Normalize TikTok fancy Unicode fonts (e.g. "𝓟𝓾𝓽𝓻𝓲" -> "Putri", "𝔻𝕚𝕞𝕒𝕤" -> "Dimas") and split CamelCase ("PutriCantik" -> "Putri Cantik")
  return String(str || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase();
}

function decodeLeetspeak(tok = "") {
  if (!/[0-9]/.test(tok)) return tok;
  return tok
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/7/g, "t");
}

function buildTokenCandidates(rawTok = "") {
  const out = new Set();
  const base = rawTok.replace(/[^a-z]/g, "");
  if (base) out.add(base);
  const leet = decodeLeetspeak(rawTok).replace(/[^a-z]/g, "");
  if (leet) out.add(leet);

  for (const cand of [...out]) {
    // Collapse 3+ repeated letters ("putriii" -> "putri", "dimasss" -> "dimas")
    const c3 = cand.replace(/(.)\1{2,}/g, "$1");
    if (c3) out.add(c3);
    // Also collapse trailing double letter ("nabilaa" -> "nabila", "friskaa" -> "friska", "ayuu" -> "ayu")
    const cTail = c3.replace(/([a-z])\1+$/, "$1");
    if (cTail && cTail.length >= 3) out.add(cTail);
    // Also collapse all double letters ("nabilla" -> "nabila", "azzahra" -> "azahra")
    const cAll = cand.replace(/(.)\1+/g, "$1");
    if (cAll && cAll.length >= 3) out.add(cAll);
  }
  return [...out];
}

export function cleanDisplayFirstName(nickname = "", username = "") {
  const raw = String(nickname || username || "Pelamar")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s_.-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = raw.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const firstNorm = words[0].toLowerCase().replace(/[^a-z]/g, "");
    const secondClean = words[1].replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, "");
    const secondNorm = secondClean.toLowerCase().replace(/[^a-z]/g, "");
    // Skip single-letter initial like "M. Fauzan" -> "Fauzan", "R. Putri" -> "Putri"
    if (firstNorm.length === 1 && secondClean.length >= 2) {
      return secondClean.slice(0, 16);
    }
    if (STRIP_LEADING_TITLE_WORDS.has(firstNorm) && secondClean.length >= 2) {
      // Do NOT strip parent word ("Bunda Arkan", "Ayah Putri") if the 2nd word is an opposite-gender child's name!
      const firstIsFemParent = /^(bunda|mama|mamah|moms?|mommy|umi|ummi|ibu|emak)$/.test(firstNorm);
      const firstIsMaleParent = /^(ayah|papa|papah|daddy|dad|abi|bapak)$/.test(firstNorm);
      if (firstIsFemParent && MALE_EXACT.has(secondNorm)) {
        return `${words[0]} ${secondClean}`.slice(0, 18);
      }
      if (firstIsMaleParent && FEMALE_EXACT.has(secondNorm)) {
        return `${words[0]} ${secondClean}`.slice(0, 18);
      }
      return secondClean.slice(0, 16);
    }
  }
  const firstWord = words[0] || String(username || "Pelamar").replace(/^@+/, "");
  return firstWord.slice(0, 16);
}

export function detectGender({ nickname = "", username = "", comment = "", bio = "", rawGender = "" } = {}) {
  const commentStr = String(comment || "");
  const bioStr = String(bio || "");
  const rawOriginal = `${nickname || ""} ${bioStr}`;
  const rawNick = normalizeStyledText(nickname);
  const rawUser = normalizeStyledText(username);
  const nameStr = `${rawNick} ${rawUser}`;

  let femaleScore = 0;
  let maleScore = 0;

  // 0. Explicit account gender metadata if provided by TikTok proto (1 = male, 2 = female)
  const rg = String(rawGender ?? "").trim().toLowerCase();
  if (rg === "2" || rg === "female" || rg === "f" || rg === "wanita" || rg === "perempuan") {
    femaleScore += 10;
  } else if (rg === "1" || rg === "male" || rg === "m" || rg === "pria" || rg === "laki") {
    maleScore += 10;
  }

  // 1. Explicit first-person self-description in comment or TikTok account bio/signature
  if (FEMALE_SELF_COMMENT_REGEX.test(commentStr)) femaleScore += 7;
  if (MALE_SELF_COMMENT_REGEX.test(commentStr)) maleScore += 7;
  if (bioStr) {
    const normBio = normalizeStyledText(bioStr);
    if (FEMALE_BIO_REGEX.test(normBio)) femaleScore += 6;
    if (MALE_BIO_REGEX.test(normBio)) maleScore += 6;
  }

  // 2. Tokenized matching from nickname & username (with role priority + leetspeak + stretched letter normalization!)
  const rawTokens = nameStr.split(/[^a-z0-9]+/).filter(Boolean);
  const seenFem = new Set();
  const seenMale = new Set();
  for (const rt of rawTokens) {
    const cands = buildTokenCandidates(rt);
    let hitFemRole = false;
    let hitMaleRole = false;
    let hitFemName = false;
    let hitMaleName = false;

    for (const tok of cands) {
      if (FEMALE_STRONG_ROLES.has(tok)) hitFemRole = true;
      if (MALE_STRONG_ROLES.has(tok)) hitMaleRole = true;
      if (FEMALE_EXACT.has(tok)) hitFemName = true;
      if (MALE_EXACT.has(tok)) hitMaleName = true;
    }

    if (hitFemRole && !seenFem.has(`role:${rt}`)) {
      femaleScore += 9;
      seenFem.add(`role:${rt}`);
    } else if (hitFemName && !seenFem.has(`name:${rt}`)) {
      femaleScore += 4;
      seenFem.add(`name:${rt}`);
    }

    if (hitMaleRole && !seenMale.has(`role:${rt}`)) {
      maleScore += 9;
      seenMale.add(`role:${rt}`);
    } else if (hitMaleName && !seenMale.has(`name:${rt}`)) {
      maleScore += 4;
      seenMale.add(`name:${rt}`);
    }
  }

  // 2.5 Attached role prefixes in spaceless usernames/nicknames (e.g. "mbakrhie", "momsami", "bangjago")
  if (femaleScore === maleScore) {
    const compactTokens = [rawNick.replace(/[^a-z]/g, ""), rawUser.replace(/[^a-z]/g, "")].filter(Boolean);
    for (const ct of compactTokens) {
      if (FEMALE_PREFIX_PATTERNS.some((rx) => rx.test(ct))) femaleScore += 6;
      if (MALE_PREFIX_PATTERNS.some((rx) => rx.test(ct))) maleScore += 6;
    }
  }

  // 3. Safe unambiguous substring checks for concatenated TikTok usernames (e.g. "putria", "putri_rebahan", "dimascoding", "rfkyuzii")
  if (femaleScore === maleScore) {
    const compactRaw = decodeLeetspeak(nameStr).replace(/[^a-z]/g, "");
    const compactCollapsed = compactRaw.replace(/(.)\1{2,}/g, "$1");
    for (const sub of FEMALE_SAFE_SUBSTRINGS) {
      if (compactRaw.includes(sub) || compactCollapsed.includes(sub)) {
        femaleScore += 3;
        break;
      }
    }
    for (const sub of MALE_SAFE_SUBSTRINGS) {
      if (compactRaw.includes(sub) || compactCollapsed.includes(sub)) {
        maleScore += 3;
        break;
      }
    }
  }

  // 4. Unambiguous Indonesian feminine/masculine suffix check if still tied
  if (femaleScore === maleScore) {
    for (const rt of rawTokens) {
      const cands = buildTokenCandidates(rt);
      if (cands.some((t) => t.length >= 5 && UNAMBIGUOUS_FEMALE_ENDING.test(t))) {
        femaleScore += 3;
        break;
      }
      if (cands.some((t) => t.length >= 6 && UNAMBIGUOUS_MALE_ENDING.test(t))) {
        maleScore += 3;
        break;
      }
    }
  }

  // 5. Clear gender emoji cues in nickname/bio if name tokens gave no answer
  if (femaleScore === maleScore) {
    if (FEMALE_EMOJI_REGEX.test(rawOriginal)) femaleScore += 2;
    if (MALE_EMOJI_REGEX.test(rawOriginal)) maleScore += 2;
  }

  const confident = femaleScore !== maleScore;
  const gender = femaleScore > maleScore ? "female" : "male";
  const honorific = gender === "female" ? "Mbak" : "Mas";
  return { gender, honorific, confident };
}
