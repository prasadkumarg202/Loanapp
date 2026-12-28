/**
 * Interface strings in English, Hindi and Telugu.
 * Hindi and Telugu were drafted for this MVP and need review by native
 * speakers before launch. Long-form guides and legal pages are English-only
 * for now; the layout says so to Hindi/Telugu readers.
 */
export const LOCALES = ["en", "hi", "te"] as const;
export type Locale = (typeof LOCALES)[number];
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", hi: "हिन्दी", te: "తెలుగు" };

const en = {
  nav: {
    homeLoans: "Home loans",
    loans: "Loans",
    compare: "Compare",
    calculators: "Calculators",
    guides: "Guides",
    support: "Support",
    signIn: "Sign in",
    myAccount: "My applications",
    signOut: "Sign out",
    apply: "Start application",
  },
  home: {
    title: "Find the right home loan for your future",
    lead: "See what you can afford, compare lenders on the same assumptions, and apply once — then follow every step until the lender decides.",
    checkEligibility: "Check eligibility",
    compareOffers: "Compare loan offers",
    sheetTitle: "Your repayment, worked out",
    productsTitle: "What are you borrowing for?",
    alsoOffer: "Also plot, farm land, personal and MSME business loans.",
    lowScoreTitle: "Low credit score or no credit history?",
    lowScoreBody: "You can still apply. Tell us where you stand and we'll point you to lenders that consider it, plus ways to fix mistakes in your report.",
    lowScoreCta: "Options with a low score",
    stepsTitle: "How it works",
    steps: [
      ["Check your indicative eligibility", "Two minutes, no documents, no credit check."],
      ["Compare available offers", "Every lender priced on your amount and tenure, fees included."],
      ["Submit your application", "One guided form that saves as you go."],
      ["Complete document verification", "Upload from your phone; we tell you exactly what's missing."],
      ["Track lender processing and decision", "Each step shows who is acting and what happens next."],
    ],
  },
  calc: {
    propertyValue: "Property value",
    downPayment: "Down payment",
    loanAmount: "Loan amount",
    interestRate: "Interest rate (% a year)",
    tenure: "Tenure",
    years: "years",
    monthlyEmi: "Monthly EMI",
    totalInterest: "Total interest",
    totalRepayment: "Total repayment",
    principal: "Principal",
    interest: "Interest",
    estimateNote: "An estimate for planning. Your lender's schedule can differ with rate changes, fees and disbursement dates.",
  },
  account: {
    overview: "Overview",
    applications: "Applications",
    documents: "Documents",
    support: "Support",
    settings: "Settings",
    privacy: "Privacy and consent",
  },
  common: {
    continue: "Save and continue",
    back: "Back",
    englishOnly: "",
  },
};

type Dict = typeof en;

const hi: Dict = {
  nav: {
    homeLoans: "होम लोन",
    loans: "लोन",
    compare: "तुलना करें",
    calculators: "कैलकुलेटर",
    guides: "गाइड",
    support: "सहायता",
    signIn: "साइन इन",
    myAccount: "मेरे आवेदन",
    signOut: "साइन आउट",
    apply: "आवेदन शुरू करें",
  },
  home: {
    title: "अपने भविष्य के लिए सही होम लोन चुनें",
    lead: "जानें आप कितना लोन ले सकते हैं, एक जैसी शर्तों पर लेंडर्स की तुलना करें, और एक बार आवेदन करें — फिर लेंडर के फ़ैसले तक हर कदम देखें।",
    checkEligibility: "पात्रता जाँचें",
    compareOffers: "लोन ऑफ़र की तुलना करें",
    sheetTitle: "आपकी किस्त का हिसाब",
    productsTitle: "आप किस लिए लोन ले रहे हैं?",
    alsoOffer: "प्लॉट, खेती की ज़मीन, पर्सनल और MSME बिज़नेस लोन भी।",
    lowScoreTitle: "क्रेडिट स्कोर कम है या कोई क्रेडिट हिस्ट्री नहीं?",
    lowScoreBody: "आप फिर भी आवेदन कर सकते हैं। अपनी स्थिति बताइए, हम ऐसे लेंडर्स दिखाएँगे जो इस पर विचार करते हैं, और रिपोर्ट की गलतियाँ ठीक कराने के तरीके भी।",
    lowScoreCta: "कम स्कोर पर विकल्प",
    stepsTitle: "यह कैसे काम करता है",
    steps: [
      ["अपनी अनुमानित पात्रता जाँचें", "दो मिनट, कोई दस्तावेज़ नहीं, कोई क्रेडिट जाँच नहीं।"],
      ["उपलब्ध ऑफ़र की तुलना करें", "हर लेंडर की लागत आपकी राशि और अवधि पर, शुल्क सहित।"],
      ["अपना आवेदन जमा करें", "एक आसान फ़ॉर्म जो साथ-साथ सेव होता है।"],
      ["दस्तावेज़ सत्यापन पूरा करें", "फ़ोन से अपलोड करें; हम बताते हैं क्या बाकी है।"],
      ["लेंडर की प्रक्रिया और फ़ैसला देखें", "हर कदम पर दिखता है कौन काम कर रहा है और आगे क्या होगा।"],
    ],
  },
  calc: {
    propertyValue: "प्रॉपर्टी की कीमत",
    downPayment: "डाउन पेमेंट",
    loanAmount: "लोन राशि",
    interestRate: "ब्याज दर (% प्रति वर्ष)",
    tenure: "अवधि",
    years: "वर्ष",
    monthlyEmi: "मासिक EMI",
    totalInterest: "कुल ब्याज",
    totalRepayment: "कुल भुगतान",
    principal: "मूलधन",
    interest: "ब्याज",
    estimateNote: "यह योजना के लिए अनुमान है। दर में बदलाव, शुल्क और वितरण तिथियों से लेंडर का शेड्यूल अलग हो सकता है।",
  },
  account: {
    overview: "सारांश",
    applications: "आवेदन",
    documents: "दस्तावेज़",
    support: "सहायता",
    settings: "सेटिंग्स",
    privacy: "गोपनीयता और सहमति",
  },
  common: {
    continue: "सेव करें और आगे बढ़ें",
    back: "पीछे",
    englishOnly: "यह पेज अभी केवल अंग्रेज़ी में उपलब्ध है।",
  },
};

const te: Dict = {
  nav: {
    homeLoans: "హోమ్ లోన్లు",
    loans: "లోన్లు",
    compare: "పోల్చండి",
    calculators: "కాలిక్యులేటర్లు",
    guides: "గైడ్‌లు",
    support: "సహాయం",
    signIn: "సైన్ ఇన్",
    myAccount: "నా దరఖాస్తులు",
    signOut: "సైన్ అవుట్",
    apply: "దరఖాస్తు ప్రారంభించండి",
  },
  home: {
    title: "మీ భవిష్యత్తుకు సరైన హోమ్ లోన్‌ను కనుగొనండి",
    lead: "మీరు ఎంత భరించగలరో చూడండి, ఒకే అంచనాలపై లెండర్లను పోల్చండి, ఒకసారి దరఖాస్తు చేయండి — లెండర్ నిర్ణయం వరకు ప్రతి అడుగును అనుసరించండి.",
    checkEligibility: "అర్హతను తనిఖీ చేయండి",
    compareOffers: "లోన్ ఆఫర్లను పోల్చండి",
    sheetTitle: "మీ వాయిదా లెక్క",
    productsTitle: "మీరు దేనికోసం రుణం తీసుకుంటున్నారు?",
    alsoOffer: "ప్లాట్, వ్యవసాయ భూమి, పర్సనల్ మరియు MSME బిజినెస్ లోన్లు కూడా.",
    lowScoreTitle: "క్రెడిట్ స్కోర్ తక్కువగా ఉందా లేదా క్రెడిట్ చరిత్ర లేదా?",
    lowScoreBody: "మీరు ఇప్పటికీ దరఖాస్తు చేయవచ్చు. మీ పరిస్థితి చెప్పండి — దాన్ని పరిగణించే లెండర్లను, మీ రిపోర్ట్‌లోని తప్పులను సరిచేసే మార్గాలను మేము చూపిస్తాము.",
    lowScoreCta: "తక్కువ స్కోర్‌తో ఎంపికలు",
    stepsTitle: "ఇది ఎలా పనిచేస్తుంది",
    steps: [
      ["మీ సూచనాత్మక అర్హతను తనిఖీ చేయండి", "రెండు నిమిషాలు, పత్రాలు లేవు, క్రెడిట్ తనిఖీ లేదు."],
      ["అందుబాటులో ఉన్న ఆఫర్లను పోల్చండి", "ప్రతి లెండర్ ఖర్చు మీ మొత్తం, కాలవ్యవధిపై, ఫీజులతో సహా."],
      ["మీ దరఖాస్తును సమర్పించండి", "మీరు నింపుతుండగానే సేవ్ అయ్యే ఒకే ఫారం."],
      ["పత్రాల ధృవీకరణ పూర్తి చేయండి", "ఫోన్ నుండి అప్‌లోడ్ చేయండి; ఏమి మిగిలి ఉందో మేము చెబుతాము."],
      ["లెండర్ ప్రాసెసింగ్ మరియు నిర్ణయాన్ని ట్రాక్ చేయండి", "ప్రతి దశలో ఎవరు పని చేస్తున్నారో, తర్వాత ఏమిటో కనిపిస్తుంది."],
    ],
  },
  calc: {
    propertyValue: "ఆస్తి విలువ",
    downPayment: "డౌన్ పేమెంట్",
    loanAmount: "లోన్ మొత్తం",
    interestRate: "వడ్డీ రేటు (% సంవత్సరానికి)",
    tenure: "కాలవ్యవధి",
    years: "సంవత్సరాలు",
    monthlyEmi: "నెలవారీ EMI",
    totalInterest: "మొత్తం వడ్డీ",
    totalRepayment: "మొత్తం చెల్లింపు",
    principal: "అసలు",
    interest: "వడ్డీ",
    estimateNote: "ఇది ప్రణాళిక కోసం అంచనా. రేటు మార్పులు, ఫీజులు, పంపిణీ తేదీల వల్ల లెండర్ షెడ్యూల్ మారవచ్చు.",
  },
  account: {
    overview: "సారాంశం",
    applications: "దరఖాస్తులు",
    documents: "పత్రాలు",
    support: "సహాయం",
    settings: "సెట్టింగ్‌లు",
    privacy: "గోప్యత మరియు సమ్మతి",
  },
  common: {
    continue: "సేవ్ చేసి కొనసాగించండి",
    back: "వెనుకకు",
    englishOnly: "ఈ పేజీ ప్రస్తుతం ఆంగ్లంలో మాత్రమే అందుబాటులో ఉంది.",
  },
};

export const dictionaries: Record<Locale, Dict> = { en, hi, te };
export type Dictionary = Dict;
export const isLocale = (v: unknown): v is Locale => LOCALES.includes(v as Locale);
