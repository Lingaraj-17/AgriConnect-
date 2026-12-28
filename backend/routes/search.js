const express = require('express');
const router = express.Router();
const Product = require('../models/Product');
const WorkerService = require('../models/WorkerService');
const { formatResponse } = require('../utils/helpers');

// Safe optional loader for Google GenAI if available and configured
let aiClient = null;
if (process.env.GEMINI_API_KEY) {
  try {
    const { GoogleGenAI } = require('@google/genai');
    aiClient = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  } catch {
    aiClient = null;
  }
}

function detectLanguage(text, requestedLang) {
  if (requestedLang === 'kn' || requestedLang === 'hi') return requestedLang;
  if (/[\u0C80-\u0CFF]/.test(text || '')) return 'kn';
  if (/[\u0900-\u097F]/.test(text || '')) return 'hi';
  return 'en';
}

// Built-in Intelligent Agricultural Intent Parser (English, Kannada, Hindi)
function parseAgriIntent(query, lang = 'en') {
  const q = query.toLowerCase().trim();
  const intent = {
    searchType: 'both',
    keywords: [],
    category: null,
    serviceType: null,
    city: null,
    maxPrice: null,
    isOrganic: null,
    suggestions: [],
    searchTerms: [],
  };

  // Detect Category (English + Kannada + Hindi)
  if (
    q.includes('wheat') || q.includes('rice') || q.includes('maize') || q.includes('corn') ||
    q.includes('bajra') || q.includes('millet') || q.includes('dal') || q.includes('crop') || q.includes('grain') ||
    q.includes('ಗೋಧಿ') || q.includes('ಅಕ್ಕಿ') || q.includes('ಬೆಳೆ') || q.includes('ಧಾನ್ಯ') || q.includes('ಜೋಳ') || q.includes('ಸಜ್ಜೆ') ||
    q.includes('गेहूं') || q.includes('गेहूँ') || q.includes('चावल') || q.includes('धान') || q.includes('फसल') || q.includes('अनाज') || q.includes('बाजरा') || q.includes('मक्का')
  ) {
    intent.category = 'crops';
    if (q.includes('ಗೋಧಿ') || q.includes('गेहूं') || q.includes('गेहूँ')) intent.searchTerms.push('wheat');
    if (q.includes('ಅಕ್ಕಿ') || q.includes('चावल') || q.includes('धान')) intent.searchTerms.push('rice');
  } else if (
    q.includes('mango') || q.includes('banana') || q.includes('grape') || q.includes('papaya') || q.includes('pomegranate') || q.includes('fruit') ||
    q.includes('ಮಾವು') || q.includes('ಬಾಳೆ') || q.includes('ದ್ರಾಕ್ಷಿ') || q.includes('ಪಪ್ಪಾಯಿ') || q.includes('ಹಣ್ಣು') ||
    q.includes('आम') || q.includes('केला') || q.includes('अंगूर') || q.includes('पपीता') || q.includes('फल') || q.includes('अनार')
  ) {
    intent.category = 'fruits';
    if (q.includes('ಮಾವು') || q.includes('आम')) intent.searchTerms.push('mango');
    if (q.includes('ಬಾಳೆ') || q.includes('केला')) intent.searchTerms.push('banana');
    if (q.includes('ದ್ರಾಕ್ಷಿ') || q.includes('अंगूर')) intent.searchTerms.push('grape');
  } else if (
    q.includes('tomato') || q.includes('onion') || q.includes('potato') || q.includes('spinach') || q.includes('palak') || q.includes('cauliflower') || q.includes('vegetable') ||
    q.includes('ಟೊಮೆಟೊ') || q.includes('ಈರುಳ್ಳಿ') || q.includes('ಆಲೂಗಡ್ಡೆ') || q.includes('ಪಾಲಕ್') || q.includes('ತರಕಾರಿ') ||
    q.includes('टमाटर') || q.includes('प्याज') || q.includes('प्याज़') || q.includes('आलू') || q.includes('पालक') || q.includes('सब्जी') || q.includes('सब्ज़ी')
  ) {
    intent.category = 'vegetables';
    if (q.includes('ಟೊಮೆಟೊ') || q.includes('टमाटर')) intent.searchTerms.push('tomato');
    if (q.includes('ಈರುಳ್ಳಿ') || q.includes('प्याज') || q.includes('प्याज़')) intent.searchTerms.push('onion');
    if (q.includes('ಆಲೂಗಡ್ಡೆ') || q.includes('आलू')) intent.searchTerms.push('potato');
  } else if (
    q.includes('nut') || q.includes('cashew') || q.includes('peanut') || q.includes('groundnut') || q.includes('almond') || q.includes('walnut') ||
    q.includes('ಗೋಡಂಬಿ') || q.includes('ಕಡಲೆಕಾಯಿ') || q.includes('ಬಾದಾಮಿ') || q.includes('ವಾಲ್ನಟ್') || q.includes('ಒಣ ಹಣ್ಣು') ||
    q.includes('काजू') || q.includes('मूंगफली') || q.includes('मूँगफली') || q.includes('बादाम') || q.includes('अखरोट') || q.includes('मेवे')
  ) {
    intent.category = 'nuts';
    if (q.includes('ಗೋಡಂಬಿ') || q.includes('काजू')) intent.searchTerms.push('cashew');
    if (q.includes('ಬಾದಾಮಿ') || q.includes('बादाम')) intent.searchTerms.push('almond');
  }

  // Detect Worker Services (English + Kannada + Hindi)
  if (
    q.includes('worker') || q.includes('labour') || q.includes('labor') || q.includes('hire') ||
    q.includes('cutting') || q.includes('harvest') || q.includes('spray') || q.includes('plant') ||
    q.includes('ಕಾರ್ಮಿಕ') || q.includes('ಕತ್ತರಿಸ') || q.includes('ಕೊಯ್ಲು') || q.includes('ಸಿಂಪರಣ') || q.includes('ನೇಮಿಸಿ') || q.includes('ಕೆಲಸಗಾರ') ||
    q.includes('श्रमिक') || q.includes('मजदूर') || q.includes('मज़दूर') || q.includes('कटाई') || q.includes('छिड़काव') || q.includes('बुवाई')
  ) {
    if (q.includes('cut') || q.includes('tomato cut') || q.includes('ಕತ್ತರಿಸ') || (q.includes('टमाटर') && q.includes('कटाई'))) {
      intent.serviceType = 'cutting';
    }
    if (q.includes('harvest') || q.includes('wheat harvest') || q.includes('combine') || q.includes('ಕೊಯ್ಲು') || q.includes('कटाई')) {
      intent.serviceType = 'harvesting';
    }
    if (q.includes('spray') || q.includes('pesticide') || q.includes('ಸಿಂಪರಣ') || q.includes('छिड़काव')) {
      intent.serviceType = 'spraying';
    }
    if (!q.includes('buy') && !q.includes('price') && !q.includes('ಖರೀದಿ') && !q.includes('ದರ') && !q.includes('खरीद') && !q.includes('भाव')) {
      intent.searchType = 'workers';
    }
  }

  // Detect City / Location (English + Kannada + Hindi)
  const cityAliases = {
    pune: 'pune', 'ಪುಣೆ': 'pune', 'पुणे': 'pune',
    nashik: 'nashik', 'ನಾಸಿಕ್': 'nashik', 'ನಾಶಿಕ್': 'nashik', 'नाशिक': 'nashik', 'नासिक': 'nashik',
    ludhiana: 'ludhiana', 'ಲುಧಿಯಾನ': 'ludhiana', 'लुधियाना': 'ludhiana',
    mandya: 'mandya', 'ಮಂಡ್ಯ': 'mandya', 'मंड्या': 'mandya',
    bengaluru: 'bengaluru', 'ಬೆಂಗಳೂರು': 'bengaluru', 'बेंगलुरु': 'bengaluru',
    chikkamagaluru: 'chikkamagaluru', 'ಚಿಕ್ಕಮಗಳೂರು': 'chikkamagaluru', 'चिक्कमगलुरु': 'chikkamagaluru',
    mysuru: 'mysuru', 'ಮೈಸೂರು': 'mysuru', 'मैसूरु': 'mysuru', 'मैसूर': 'mysuru',
    hubballi: 'hubballi', 'ಹುಬ್ಬಳ್ಳಿ': 'hubballi', 'हुबली': 'hubballi',
    belagavi: 'belagavi', 'ಬೆಳಗಾವಿ': 'belagavi', 'बेलगावी': 'belagavi',
    mumbai: 'mumbai', 'ಮುಂಬೈ': 'mumbai', 'मुंबई': 'mumbai',
    ahmedabad: 'ahmedabad', 'ಅಹಮದಾಬಾದ್': 'ahmedabad', 'अहमदाबाद': 'ahmedabad',
    indore: 'indore', 'ಇಂದೋರ್': 'indore', 'इंदौर': 'indore',
    karnataka: 'karnataka', 'ಕರ್ನಾಟಕ': 'karnataka', 'कर्नाटक': 'karnataka',
    punjab: 'punjab', 'ಪಂಜಾಬ್': 'punjab', 'पंजाब': 'punjab',
    maharashtra: 'maharashtra', 'ಮಹಾರಾಷ್ಟ್ರ': 'maharashtra', 'महाराष्ट्र': 'maharashtra',
  };
  for (const [alias, canonical] of Object.entries(cityAliases)) {
    if (q.includes(alias)) {
      intent.city = canonical;
      break;
    }
  }

  // Detect Price
  const priceMatch = q.match(/(?:under|below|less than|max)\s*₹?\s*(\d+)/i);
  if (priceMatch) {
    intent.maxPrice = Number(priceMatch[1]);
  } else if (q.includes('cheap') || q.includes('budget') || q.includes('ಅಗ್ಗ') || q.includes('ಕಡಿಮೆ ಬೆಲೆ') || q.includes('सस्ता') || q.includes('सस्ते')) {
    intent.maxPrice = 500;
  }

  // Detect Organic
  if (q.includes('organic') || q.includes('desi') || q.includes('natural') || q.includes('ಸಾವಯವ') || q.includes('जैविक') || q.includes('देसी')) {
    intent.isOrganic = true;
  }

  // Generate dynamic contextual suggestions by language
  const l = lang === 'kn' || lang === 'hi' ? lang : 'en';
  const sugMap = {
    tomato: {
      en: ['Farm Fresh Tomatoes ₹30/kg', 'Tomato Cutting Worker ₹450/day', 'Vine Ripened Nashik Tomatoes'],
      kn: ['ತಾಜಾ ಟೊಮೆಟೊ ₹30/ಕೆ.ಜಿ.', 'ಟೊಮೆಟೊ ಕತ್ತರಿಸುವ ಕಾರ್ಮಿಕ ₹450/ದಿನ', 'ನಾಸಿಕ್ ಟೊಮೆಟೊ'],
      hi: ['ताज़े टमाटर ₹30/किग्रा', 'टमाटर कटाई श्रमिक ₹450/दिन', 'नाशिक के टमाटर'],
    },
    wheat: {
      en: ['Sharbati Golden Wheat ₹2400/quintal', 'Wheat Harvesting Operator ₹800/day', 'Traditional Basmati Rice'],
      kn: ['ಶರ್ಬತಿ ಗೋಧಿ ₹2400/ಕ್ವಿಂಟಾಲ್', 'ಗೋಧಿ ಕೊಯ್ಲು ನಿರ್ವಾಹಕ ₹800/ದಿನ', 'ಸಾಂಪ್ರದಾಯಿಕ ಬಾಸ್ಮತಿ ಅಕ್ಕಿ'],
      hi: ['शरबती गेहूँ ₹2400/क्विंटल', 'गेहूँ कटाई ऑपरेटर ₹800/दिन', 'पारंपरिक बासमती चावल'],
    },
    nuts: {
      en: ['Raw Cashew Nuts W-240 ₹750/kg', 'Groundnuts Shell-on ₹95/kg', 'Kashmiri Almonds ₹850/kg'],
      kn: ['ಹಸಿ ಗೋಡಂಬಿ W-240 ₹750/ಕೆ.ಜಿ.', 'ಕಡಲೆಕಾಯಿ ₹95/ಕೆ.ಜಿ.', 'ಕಾಶ್ಮೀರಿ ಬಾದಾಮಿ ₹850/ಕೆ.ಜಿ.'],
      hi: ['कच्चा काजू W-240 ₹750/किग्रा', 'मूँगफली ₹95/किग्रा', 'कश्मीरी बादाम ₹850/किग्रा'],
    },
    worker: {
      en: ['Wheat Harvesting & Combine Operator', 'Tomato Cutting & Sorting Specialists', 'Crop Spraying Experts'],
      kn: ['ಗೋಧಿ ಕೊಯ್ಲು ಮತ್ತು ಕಂಬೈನ್ ನಿರ್ವಾಹಕ', 'ಟೊಮೆಟೊ ಕತ್ತರಿಸುವ ಮತ್ತು ವಿಂಗಡಣೆ ತಜ್ಞರು', 'ಬೆಳೆ ಸಿಂಪರಣೆ ತಜ್ಞರು'],
      hi: ['गेहूँ कटाई व कंबाइन ऑपरेटर', 'टमाटर कटाई और छँटाई विशेषज्ञ', 'फसल छिड़काव विशेषज्ञ'],
    },
    default: {
      en: ['Fresh Farm Tomatoes', 'Wheat Harvesting Worker', 'Raw Cashew Nuts', 'Nashik Red Onions'],
      kn: ['ತಾಜಾ ಟೊಮೆಟೊ', 'ಗೋಧಿ ಕೊಯ್ಲು ಕಾರ್ಮಿಕ', 'ಹಸಿ ಗೋಡಂಬಿ', 'ನಾಸಿಕ್ ಕೆಂಪು ಈರುಳ್ಳಿ'],
      hi: ['ताज़े टमाटर', 'गेहूँ कटाई श्रमिक', 'कच्चा काजू', 'नाशिक लाल प्याज़'],
    },
  };

  if (q.includes('tomato') || q.includes('ಟೊಮೆಟೊ') || q.includes('टमाटर')) {
    intent.suggestions = sugMap.tomato[l];
  } else if (q.includes('wheat') || q.includes('ಗೋಧಿ') || q.includes('गेहूं') || q.includes('गेहूँ')) {
    intent.suggestions = sugMap.wheat[l];
  } else if (q.includes('cashew') || q.includes('nut') || q.includes('ಗೋಡಂಬಿ') || q.includes('काजू')) {
    intent.suggestions = sugMap.nuts[l];
  } else if (intent.searchType === 'workers') {
    intent.suggestions = sugMap.worker[l];
  } else {
    intent.suggestions = sugMap.default[l];
  }

  return intent;
}

// POST /api/search/ai-search
router.post('/ai-search', async (req, res) => {
  try {
    const { query = '', userRole = 'consumer', limit = 20, lang: reqLang } = req.body;
    if (!query || query.trim().length < 1) {
      return formatResponse(res, 400, false, 'Please enter a search query');
    }

    const lang = detectLanguage(query, reqLang);
    const intent = parseAgriIntent(query, lang);
    const cleanWord = query.replace(/[^\w\s]/gi, '').trim();
    const tokens = [
      ...cleanWord.split(/\s+/).filter(w => w.length > 2),
      ...intent.searchTerms,
    ];
    const pattern = tokens.length > 0 ? tokens.join('|') : (intent.category || intent.serviceType || cleanWord || '.*');
    const regex = new RegExp(pattern, 'i');

    let products = [];
    let workers = [];

    // Query Products
    if (intent.searchType === 'products' || intent.searchType === 'both') {
      const pQuery = { isAvailable: true };
      if (intent.category) pQuery.category = intent.category;
      if (intent.maxPrice) pQuery.price = { $lte: intent.maxPrice };
      if (intent.isOrganic !== null) pQuery.isOrganic = intent.isOrganic;
      pQuery.$or = [
        { title: regex },
        { description: regex },
        { category: regex },
      ];
      if (intent.city) {
        pQuery.$or.push({ 'location.city': new RegExp(intent.city, 'i') });
      }

      products = await Product.find(pQuery)
        .populate('farmer', 'name phone address location')
        .sort({ rating: -1 })
        .limit(limit);
    }

    // Query Workers
    if (intent.searchType === 'workers' || intent.searchType === 'both') {
      const wQuery = { isActive: true };
      if (intent.serviceType) wQuery.serviceType = intent.serviceType;
      if (intent.maxPrice) wQuery.dailyRate = { $lte: intent.maxPrice };
      wQuery.$or = [
        { title: regex },
        { description: regex },
        { skills: regex },
        { serviceType: regex },
      ];
      if (intent.city) {
        wQuery.$or.push({ 'location.city': new RegExp(intent.city, 'i') });
      }

      workers = await WorkerService.find(wQuery)
        .populate('worker', 'name phone address location')
        .sort({ rating: -1 })
        .limit(limit);
    }

    // If both returned 0, do a broad fallback so user always sees relevant matches
    if (products.length === 0 && workers.length === 0) {
      products = await Product.find({ isAvailable: true }).limit(6);
      workers = await WorkerService.find({ isActive: true }).limit(4);
    }

    const totalCount = products.length + workers.length;

    // Build localized intelligent AI summary
    const cityCap = intent.city ? intent.city.charAt(0).toUpperCase() + intent.city.slice(1) : '';
    let aiSummary;
    if (lang === 'kn') {
      aiSummary = `AI ಹುಡುಕಾಟ ಉದ್ದೇಶ: "${query}". ${products.length} ಕೃಷಿ ಉತ್ಪನ್ನಗಳು ಮತ್ತು ${workers.length} ಕೃಷಿ ಕಾರ್ಮಿಕರು ಕಂಡುಬಂದಿದ್ದಾರೆ`;
      if (cityCap) aiSummary += ` (${cityCap} ಹತ್ತಿರ)`;
      aiSummary += '.';
    } else if (lang === 'hi') {
      aiSummary = `AI खोज परिणाम: "${query}"। ${products.length} कृषि उत्पाद और ${workers.length} कृषि श्रमिक मिले`;
      if (cityCap) aiSummary += ` (${cityCap} के पास)`;
      aiSummary += '।';
    } else {
      aiSummary = `AI identified intent: "${query}". Found ${products.length} farm product(s) and ${workers.length} agricultural worker(s)`;
      if (cityCap) aiSummary += ` near ${cityCap}`;
      if (intent.category) aiSummary += ` in ${intent.category}`;
      if (intent.serviceType) aiSummary += ` offering ${intent.serviceType} services`;
      aiSummary += '.';
    }

    formatResponse(res, 200, true, 'AI Search results retrieved', {
      products,
      workers,
      totalCount,
      aiSummary,
      aiSuggestions: intent.suggestions,
      parsedIntent: intent,
    });
  } catch (err) {
    console.error('Search error:', err);
    res.status(500).json({ success: false, message: 'Search processing error' });
  }
});

// GET /api/search/suggestions?q=
router.get('/suggestions', async (req, res) => {
  try {
    const { q = '' } = req.query;
    if (q.trim().length < 2) return res.json({ success: true, data: [] });

    const regex = new RegExp(q.trim(), 'i');
    const [prods, wrks] = await Promise.all([
      Product.find({ isAvailable: true, title: regex }).limit(5),
      WorkerService.find({ isActive: true, $or: [{ title: regex }, { skills: regex }] }).limit(5),
    ]);

    const suggestions = [
      ...prods.map(p => ({ label: p.title, type: 'product', category: p.category, id: p._id })),
      ...wrks.map(w => ({ label: w.title, type: 'worker', category: w.serviceType, id: w._id })),
    ];

    res.json({ success: true, data: suggestions });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Suggestion lookup failed' });
  }
});

// POST /api/search/ai-chat - Advanced Agricultural AI Assistant (en / kn / hi)
router.post('/ai-chat', async (req, res) => {
  try {
    const { message = '', userRole = 'visitor', lang: reqLang } = req.body;
    const msg = message.toLowerCase().trim();
    const lang = detectLanguage(message, reqLang);

    const langInstruction =
      lang === 'kn'
        ? 'Reply entirely in clear, natural Kannada (ಕನ್ನಡ).'
        : lang === 'hi'
        ? 'Reply entirely in clear, natural Hindi (हिन्दी).'
        : 'Reply in clear, warm English.';

    const defaultActions = {
      en: [
        { label: '🌾 Browse Produce', url: 'products.html' },
        { label: '👨‍🌾 Find Workers', url: 'workers.html' },
        { label: '🗺️ Live Map', url: 'map.html' },
      ],
      kn: [
        { label: '🌾 ಉತ್ಪನ್ನಗಳನ್ನು ನೋಡಿ', url: 'products.html' },
        { label: '👨‍🌾 ಕಾರ್ಮಿಕರನ್ನು ಹುಡುಕಿ', url: 'workers.html' },
        { label: '🗺️ ಲೈವ್ ನಕ್ಷೆ', url: 'map.html' },
      ],
      hi: [
        { label: '🌾 उपज देखें', url: 'products.html' },
        { label: '👨‍🌾 श्रमिक खोजें', url: 'workers.html' },
        { label: '🗺️ लाइव नक्शा', url: 'map.html' },
      ],
    };

    // If Gemini client is active, try calling Gemini with agricultural context
    if (aiClient) {
      try {
        const response = await aiClient.interactions.create({
          model: 'gemini-4-hydrogen',
          system_instruction: `You are AgriBot, the advanced, warm agricultural AI assistant for AgriConnect India.
Help farmers list crops and understand farm advisories.
Help workers get hired for harvesting, tomato cutting, spraying, and tractor operations.
Help consumers and producers procure produce directly at fair farm-gate prices.
Current user role: ${userRole}. ${langInstruction} Keep answers helpful, agricultural, actionable, and formatted with bullet points. Include emojis.`,
          input: message,
          store: false,
        });
        if (response?.output_text) {
          return res.json({
            success: true,
            data: {
              reply: response.output_text,
              actions: defaultActions[lang],
            },
          });
        }
      } catch (geminiErr) {
        console.warn('Gemini API call failed, falling back to local AgriBot engine:', geminiErr.message);
      }
    }

    // ── Built-in Intelligent AgriBot Knowledge Engine (en / kn / hi) ──
    let reply = '';
    let actions = [];

    const [allProducts, allWorkers] = await Promise.all([
      Product.find({ isAvailable: true }).limit(10),
      WorkerService.find({ isActive: true }).limit(8),
    ]);

    // 1. Tomato queries
    if (msg.includes('tomato') || msg.includes('tamatar') || msg.includes('tomaato') || msg.includes('ಟೊಮೆಟೊ') || msg.includes('टमाटर')) {
      const tomatoProds = allProducts.filter(p => p.title.toLowerCase().includes('tomato'));
      const tomatoWorkers = allWorkers.filter(w => (w.title + (w.skills || []).join(' ')).toLowerCase().includes('tomato') || w.serviceType === 'cutting');
      const unitLabel = lang === 'kn' ? 'ಕೆ.ಜಿ.' : lang === 'hi' ? 'किग्रा' : 'kg';
      const dayLabel = lang === 'kn' ? 'ದಿನ' : lang === 'hi' ? 'दिन' : 'day';

      let prodText = tomatoProds.length > 0
        ? tomatoProds.map(p => `• **${p.title}**: ₹${p.price}/${p.unit} (${p.city || 'Nashik'})`).join('\n')
        : `• **Fresh Hybrid Tomatoes**: ₹30/${unitLabel} (Nashik Farm Belt)`;

      let workerText = tomatoWorkers.length > 0
        ? tomatoWorkers.map(w => `• **${w.worker?.name || w.title}**: ₹${w.dailyRate}/${dayLabel} (${w.skills?.[0] || 'Tomato Vine Cutting'})`).join('\n')
        : `• **Sunita Devi**: ₹450/${dayLabel}`;

      if (lang === 'kn') {
        reply = `🍅 **ಟೊಮೆಟೊ ಕೃಷಿ ಮತ್ತು ಕಾರ್ಮಿಕ ಸಲಹೆ**\n\n**ಲೈವ್ ಮಾರುಕಟ್ಟೆ ದರ:**\n${prodText}\n\n**ಲಭ್ಯವಿರುವ ಟೊಮೆಟೊ ಕಾರ್ಮಿಕರು:**\n${workerText}\n\n💡 *ಸಲಹೆ: ಹಣ್ಣಿಗೆ ಹಾನಿಯಾಗದಂತೆ ಕತ್ತರಿಸಲು ಕತ್ತರಿ ಅನುಭವವಿರುವ ಕಾರ್ಮಿಕರನ್ನು ನೇಮಿಸಿ.*`;
        actions = [
          { label: '🛒 ಟೊಮೆಟೊ ಖರೀದಿಸಿ', url: 'products.html?category=vegetables' },
          { label: '👨‍🌾 ಟೊಮೆಟೊ ಕಾರ್ಮಿಕರನ್ನು ನೇಮಿಸಿ', url: 'workers.html?serviceType=cutting' },
          { label: '💬 ರೈತರೊಂದಿಗೆ ಚಾಟ್', url: 'chat.html' },
        ];
      } else if (lang === 'hi') {
        reply = `🍅 **टमाटर कृषि और श्रमिक सलाह**\n\n**ताज़ा बाज़ार भाव:**\n${prodText}\n\n**उपलब्ध टमाटर कटाई श्रमिक:**\n${workerText}\n\n💡 *सुझाव: फल खराब न हों और अधिक समय तक ताज़े रहें, इसके लिए कैंची कटाई में अनुभवी श्रमिकों को नियुक्त करें।*`;
        actions = [
          { label: '🛒 टमाटर खरीदें', url: 'products.html?category=vegetables' },
          { label: '👨‍🌾 टमाटर श्रमिक नियुक्त करें', url: 'workers.html?serviceType=cutting' },
          { label: '💬 किसानों से चैट', url: 'chat.html' },
        ];
      } else {
        reply = `🍅 **Tomato Agriculture & Labor Advisory**\n\n**Live Market Rate:**\n${prodText}\n\n**Skilled Tomato Labor Available:**\n${workerText}\n\n💡 *Tip: For tomato vine harvesting, hire workers with pruning scissor experience to avoid fruit bruising and maximize shelf life.*`;
        actions = [
          { label: '🛒 Buy Tomatoes', url: 'products.html?category=vegetables' },
          { label: '👨‍🌾 Hire Tomato Labor', url: 'workers.html?serviceType=cutting' },
          { label: '💬 Chat with Farmers', url: 'chat.html' },
        ];
      }

    // 2. Wheat queries
    } else if (msg.includes('wheat') || msg.includes('gehu') || msg.includes('gehun') || msg.includes('grain') || msg.includes('ಗೋಧಿ') || msg.includes('ಧಾನ್ಯ') || msg.includes('गेहूं') || msg.includes('गेहूँ') || msg.includes('अनाज')) {
      const wheatWorkers = allWorkers.filter(w => (w.title + (w.skills || []).join(' ')).toLowerCase().includes('wheat') || w.serviceType === 'harvesting');
      const dayLabel = lang === 'kn' ? 'ದಿನ' : lang === 'hi' ? 'दिन' : 'day';
      let workerList = wheatWorkers.length > 0
        ? wheatWorkers.map(w => `• **${w.worker?.name || w.title}**: ₹${w.dailyRate}/${dayLabel} (${w.experience || '8+ yrs'})`).join('\n')
        : `• **Gurpreet Singh**: ₹800/${dayLabel} (Ludhiana)`;

      if (lang === 'kn') {
        reply = `🌾 **ಗೋಧಿ ಬೆಳೆ ಮತ್ತು ಕೊಯ್ಲು ಸಲಹೆ**\n\n• **ಪ್ರಸ್ತುತ MSP (2025-26):** ₹2,425 / ಕ್ವಿಂಟಾಲ್\n• **ಶರ್ಬತಿ / ಪ್ರೀಮಿಯಂ ಗೋಧಿ:** ₹2,400 – ₹2,800 / ಕ್ವಿಂಟಾಲ್\n\n**ಲಭ್ಯವಿರುವ ಕೊಯ್ಲು ನಿರ್ವಾಹಕರು:**\n${workerList}\n\n🚜 *ಅಕಾಲಿಕ ಮಳೆಯ ಮುನ್ನ ಕೊಯ್ಲು ಮುಗಿಸಲು AgriConnect ಮೂಲಕ ಕಂಬೈನ್ ಹಾರ್ವೆಸ್ಟರ್ ನಿರ್ವಾಹಕರನ್ನು ಬುಕ್ ಮಾಡಿ!*`;
        actions = [
          { label: '🌾 ಗೋಧಿ ಪಟ್ಟಿಗಳನ್ನು ನೋಡಿ', url: 'products.html?category=crops' },
          { label: '🚜 ಹಾರ್ವೆಸ್ಟರ್ ನಿರ್ವಾಹಕರನ್ನು ನೇಮಿಸಿ', url: 'workers.html?serviceType=harvesting' },
        ];
      } else if (lang === 'hi') {
        reply = `🌾 **गेहूँ फसल और कटाई सलाह**\n\n• **वर्तमान MSP (2025-26):** ₹2,425 / क्विंटल\n• **शरबती / प्रीमियम गेहूँ:** ₹2,400 – ₹2,800 / क्विंटल\n\n**उपलब्ध कटाई ऑपरेटर:**\n${workerList}\n\n🚜 *बेमौसम बारिश से पहले कटाई पूरी करने के लिए AgriConnect पर सीधे कंबाइन हार्वेस्टर ऑपरेटर बुक करें!*`;
        actions = [
          { label: '🌾 गेहूँ लिस्टिंग देखें', url: 'products.html?category=crops' },
          { label: '🚜 हार्वेस्टर ऑपरेटर नियुक्त करें', url: 'workers.html?serviceType=harvesting' },
        ];
      } else {
        reply = `🌾 **Wheat (Gehu) Crop & Harvesting Advisory**\n\n• **Current MSP (2025-26):** ₹2,425 / quintal\n• **Sharbati / Premium Wheat:** ₹2,400 – ₹2,800 / quintal\n\n**Available Harvesting Operators:**\n${workerList}\n\n🚜 *You can book tractor reaper and combine harvester operators directly through AgriConnect to complete harvesting before untimely rains!*`;
        actions = [
          { label: '🌾 Browse Wheat Listings', url: 'products.html?category=crops' },
          { label: '🚜 Hire Harvester Operator', url: 'workers.html?serviceType=harvesting' },
        ];
      }

    // 3. Worker hiring queries
    } else if (msg.includes('worker') || msg.includes('labor') || msg.includes('labour') || msg.includes('mazdoor') || msg.includes('hire') || msg.includes('kelsa') || msg.includes('ಕಾರ್ಮಿಕ') || msg.includes('ಕೆಲಸ') || msg.includes('ನೇಮಿಸ') || msg.includes('श्रमिक') || msg.includes('मजदूर') || msg.includes('मज़दूर') || msg.includes('नियुक्त')) {
      if (lang === 'kn') {
        reply = `👨‍🌾 **ಕೃಷಿ ಕಾರ್ಮಿಕರ ಡೈರೆಕ್ಟರಿ**\n\nAgriConnect ನಿಮ್ಮನ್ನು ಪರಿಶೀಲಿಸಿದ ಸ್ಥಳೀಯ ಕೃಷಿ ತಜ್ಞರೊಂದಿಗೆ ಸಂಪರ್ಕಿಸುತ್ತದೆ:\n• **ಟೊಮೆಟೊ ಕತ್ತರಿಸುವವರು ಮತ್ತು ತರಕಾರಿ ಕೀಳುವವರು:** ₹420 – ₹480 / ದಿನ\n• **ಕಂಬೈನ್ ಹಾರ್ವೆಸ್ಟರ್ / ಟ್ರ್ಯಾಕ್ಟರ್ ನಿರ್ವಾಹಕರು:** ₹750 – ₹850 / ದಿನ\n• **ಕೀಟನಾಶಕ ಮತ್ತು ಗೊಬ್ಬರ ಸಿಂಪರಣೆ:** ₹500 – ₹550 / ದಿನ\n• **ಭತ್ತ ನಾಟಿ ಮತ್ತು ಬಿತ್ತನೆ ಕಾರ್ಮಿಕರು:** ₹450 – ₹500 / ದಿನ`;
        actions = [
          { label: '👨‍🌾 ಎಲ್ಲಾ ಕಾರ್ಮಿಕರನ್ನು ನೋಡಿ', url: 'workers.html' },
          { label: '🗺️ ನಕ್ಷೆಯಲ್ಲಿ ಕಾರ್ಮಿಕರನ್ನು ಹುಡುಕಿ', url: 'map.html' },
          { label: '💬 ಕಾರ್ಮಿಕರೊಂದಿಗೆ ಚಾಟ್', url: 'chat.html' },
        ];
      } else if (lang === 'hi') {
        reply = `👨‍🌾 **कृषि श्रमिक निर्देशिका**\n\nAgriConnect आपको सत्यापित स्थानीय कृषि विशेषज्ञों से जोड़ता है:\n• **टमाटर व सब्ज़ी कटाई श्रमिक:** ₹420 – ₹480 / दिन\n• **कंबाइन हार्वेस्टर / ट्रैक्टर ऑपरेटर:** ₹750 – ₹850 / दिन\n• **कीटनाशक और उर्वरक छिड़काव:** ₹500 – ₹550 / दिन\n• **धान रोपाई व बुवाई श्रमिक:** ₹450 – ₹500 / दिन`;
        actions = [
          { label: '👨‍🌾 सभी श्रमिक देखें', url: 'workers.html' },
          { label: '🗺️ नक्शे पर श्रमिक खोजें', url: 'map.html' },
          { label: '💬 श्रमिकों से चैट करें', url: 'chat.html' },
        ];
      } else {
        reply = `👨‍🌾 **Agricultural Workers & Laborers Directory**\n\nAgriConnect connects you with verified local farm specialists:\n• **Tomato Cutters & Vegetable Pickers:** ₹420 – ₹480 / day\n• **Combine Harvester / Tractor Operators:** ₹750 – ₹850 / day\n• **Pesticide & Fertilizer Sprayers:** ₹500 – ₹550 / day\n• **Paddy Transplanters & Sowing Labor:** ₹450 – ₹500 / day\n\nClick below to review verified profiles, ratings, and daily wages.`;
        actions = [
          { label: '👨‍🌾 Browse All Workers', url: 'workers.html' },
          { label: '🗺️ Find Workers on Map', url: 'map.html' },
          { label: '💬 Chat Directly with Workers', url: 'chat.html' },
        ];
      }

    // 4. Live Map queries
    } else if (msg.includes('map') || msg.includes('location') || msg.includes('nearby') || msg.includes('pin') || msg.includes('kahan') || msg.includes('gps') || msg.includes('ನಕ್ಷೆ') || msg.includes('ಹತ್ತಿರ') || msg.includes('ಸ್ಥಳ') || msg.includes('नक्शा') || msg.includes('नक्शे') || msg.includes('पास') || msg.includes('स्थान')) {
      if (lang === 'kn') {
        reply = `🗺️ **ಲೈವ್ ಕೃಷಿ ಗೂಗಲ್ ನಕ್ಷೆ**\n\n• 🌾 **ಹಸಿರು ಪಿನ್‌ಗಳು:** ರೈತರು ಮತ್ತು ಅವರ ಬೆಳೆಗಳು\n• 👨‍🌾 **ಹಳದಿ ಪಿನ್‌ಗಳು:** ನೇಮಕಾತಿಗೆ ಲಭ್ಯವಿರುವ ಕೃಷಿ ಕಾರ್ಮಿಕರು\n• 🛒 **ನೀಲಿ ಪಿನ್‌ಗಳು:** ನೇರ ಗ್ರಾಹಕರು\n• 🏭 **ನೇರಳೆ ಪಿನ್‌ಗಳು:** ಆಹಾರ ಸಂಸ್ಕರಣಾ ಕಂಪನಿಗಳು\n\nವಿವರಗಳನ್ನು ನೋಡಲು ಅಥವಾ **"💬 ಈಗ ಚಾಟ್ ಮಾಡಿ"** ಕ್ಲಿಕ್ ಮಾಡಲು ಯಾವುದೇ ಪಿನ್ ಆಯ್ಕೆಮಾಡಿ!`;
        actions = [
          { label: '🗺️ ಲೈವ್ ನಕ್ಷೆ ತೆರೆಯಿರಿ', url: 'map.html' },
        ];
      } else if (lang === 'hi') {
        reply = `🗺️ **लाइव कृषि गूगल नक्शा**\n\n• 🌾 **हरे पिन:** किसान और उनकी फसलें\n• 👨‍🌾 **पीले पिन:** नियुक्ति के लिए उपलब्ध कृषि श्रमिक\n• 🛒 **नीले पिन:** सीधे उपभोक्ता\n• 🏭 **बैंगनी पिन:** खाद्य प्रसंस्करण कंपनियाँ\n\nविवरण देखने या **"💬 अभी चैट करें"** के लिए किसी भी पिन पर क्लिक करें!`;
        actions = [
          { label: '🗺️ लाइव नक्शा खोलें', url: 'map.html' },
        ];
      } else {
        reply = `🗺️ **Live Agricultural Google Map**\n\nOur interactive map tracks live registered users and farms across India:\n• 🌾 **Green Pins:** Farmers with farm size & harvested crops\n• 👨‍🌾 **Amber Pins:** Agricultural workers ready for hire\n• 🛒 **Blue Pins:** Direct consumers\n• 🏭 **Purple Pins:** Food processing & agro companies\n\nClick any pin to inspect farm details or click **"💬 Chat Now"** to message them directly!`;
        actions = [
          { label: '🗺️ Open Live Google Map', url: 'map.html' },
          { label: '📍 Zoom: Pune Belt', url: 'map.html' },
        ];
      }

    // 5. Chat & messaging queries
    } else if (msg.includes('chat') || msg.includes('message') || msg.includes('talk') || msg.includes('contact') || msg.includes('call') || msg.includes('baat') || msg.includes('ಚಾಟ್') || msg.includes('ಸಂದೇಶ') || msg.includes('ಮಾತನಾಡ') || msg.includes('चैट') || msg.includes('संदेश') || msg.includes('बात')) {
      if (lang === 'kn') {
        reply = `💬 **AgriChat — ರೈತ ಮತ್ತು ಕಾರ್ಮಿಕ ನೇರ ಸಂದೇಶ**\n\n1. ಮೇಲಿನ ಮೆನುವಿನಿಂದ **AgriChat** ತೆರೆಯಿರಿ\n2. **"ಎಲ್ಲಾ ಬಳಕೆದಾರರು"** ನಲ್ಲಿ ಯಾವುದೇ ರೈತ ಅಥವಾ ಕಾರ್ಮಿಕರನ್ನು ಹುಡುಕಿ\n3. ಅಥವಾ **ಲೈವ್ ನಕ್ಷೆ**ಯಲ್ಲಿ ಯಾವುದೇ ಪಿನ್ ಮೇಲೆ **"💬 ಈಗ ಚಾಟ್ ಮಾಡಿ"** ಕ್ಲಿಕ್ ಮಾಡಿ\n4. ದರ ಮತ್ತು ಲಭ್ಯತೆಯನ್ನು ತಕ್ಷಣ ಮಾತನಾಡಿ ನಿರ್ಧರಿಸಿ!`;
        actions = [
          { label: '💬 AgriChat ತೆರೆಯಿರಿ', url: 'chat.html' },
          { label: '🗺️ ನಕ್ಷೆಯಿಂದ ಚಾಟ್ ಮಾಡಿ', url: 'map.html' },
        ];
      } else if (lang === 'hi') {
        reply = `💬 **AgriChat — किसान और श्रमिक सीधा संदेश**\n\n1. ऊपर मेनू से **AgriChat** खोलें\n2. **"सभी उपयोगकर्ता"** में किसी किसान या श्रमिक को खोजें\n3. या **लाइव नक्शे** के किसी पिन पर **"💬 अभी चैट करें"** क्लिक करें\n4. तुरंत भाव और उपलब्धता पर चर्चा करें!`;
        actions = [
          { label: '💬 AgriChat खोलें', url: 'chat.html' },
          { label: '🗺️ नक्शे से चैट करें', url: 'map.html' },
        ];
      } else {
        reply = `💬 **AgriChat — Direct Farmer & Worker Messaging**\n\nYou can communicate in real time with anyone on AgriConnect without sharing personal numbers:\n1. Open **AgriChat** via the top navbar or sidebar\n2. Search for any farmer or worker in **"All Users"**\n3. Or click **"💬 Chat Now"** directly on any pin on the **Live Map**\n4. Negotiate rates, confirm produce availability, and finalize hiring deals instantly!`;
        actions = [
          { label: '💬 Open AgriChat Messenger', url: 'chat.html' },
          { label: '🗺️ Chat via Live Map', url: 'map.html' },
        ];
      }

    // 6. Weather & Monsoon queries
    } else if (msg.includes('weather') || msg.includes('rain') || msg.includes('mausam') || msg.includes('forecast') || msg.includes('temp') || msg.includes('baaris') || msg.includes('ಹವಾಮಾನ') || msg.includes('ಮಳೆ') || msg.includes('मौसम') || msg.includes('बारिश')) {
      if (lang === 'kn') {
        reply = `🌦️ **ನೈಜ-ಸಮಯದ ಕೃಷಿ ಹವಾಮಾನ ಮಾಹಿತಿ**\n\n• **ಚಿಕ್ಕಮಗಳೂರು:** ~23°C, ತಂಪಾದ ಗಾಳಿ ಮತ್ತು ಭಾಗಶಃ ಮೋಡ. ಕಾಫಿ, ಅಡಿಕೆ ಮತ್ತು ರಾಗಿಗೆ ಉತ್ತಮ.\n• **ಮೈಸೂರು ಮತ್ತು ಮಂಡ್ಯ:** ~27–30°C, ಆಹ್ಲಾದಕರ. ಭತ್ತ, ಬಾಳೆ ಮತ್ತು ತರಕಾರಿ ಕೊಯ್ಲಿಗೆ ಸೂಕ್ತ.\n• **ಹುಬ್ಬಳ್ಳಿ ಮತ್ತು ಬೆಳಗಾವಿ:** ~28–29°C, ಶುಭ್ರ ವಾತಾವರಣ. ಧಾನ್ಯ ಒಣಗಿಸುವಿಕೆ ಮತ್ತು ಸಿಂಪರಣೆಗೆ ಉತ್ತಮ.\n\n⚠️ *ಸಲಹೆ: ತೇವಾಂಶ 75% ಕ್ಕಿಂತ ಹೆಚ್ಚಾದಾಗ ಸಿಂಪರಣೆಯನ್ನು ಮುಂದೂಡಿ.*`;
        actions = [
          { label: '🌦️ ಹವಾಮಾನ ವಿಜೆಟ್ ನೋಡಿ', url: 'index.html#weather' },
          { label: '🌾 ರೈತ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್', url: 'farmer-dashboard.html' },
        ];
      } else if (lang === 'hi') {
        reply = `🌦️ **रियल-टाइम कृषि मौसम जानकारी**\n\n• **चिक्कमगलुरु:** ~23°C, ठंडी हवा और आंशिक बादल। कॉफी, सुपारी व रागी के लिए अच्छा।\n• **मैसूरु और मंड्या:** ~27–30°C, सुहावना मौसम। धान, केला व सब्ज़ी कटाई के लिए अनुकूल।\n• **हुबली और बेलगावी:** ~28–29°C, साफ़ मौसम। अनाज सुखाने व छिड़काव के लिए उपयुक्त।\n\n⚠️ *सलाह: नमी 75% से ऊपर हो तो पत्तियों पर छिड़काव टाल दें।*`;
        actions = [
          { label: '🌦️ मौसम विजेट देखें', url: 'index.html#weather' },
          { label: '🌾 किसान डैशबोर्ड', url: 'farmer-dashboard.html' },
        ];
      } else {
        reply = `🌦️ **Real-Time Farm Weather Intelligence**\n\n• **Chikkamagaluru:** ~23°C, Cool hill breeze & partly cloudy. Good for coffee, arecanut & ragi.\n• **Mysuru & Mandya:** ~27–30°C, Pleasant conditions. Ideal for paddy, banana & vegetable harvesting.\n• **Hubballi & Belagavi:** ~28–29°C, Clear to mild breeze. Suitable for grain drying, spraying & sowing.\n\n⚠️ *Advisory: When humidity rises above 75%, delay foliar spraying and inspect tomato vines for fungal spots.*`;
        actions = [
          { label: '🌦️ View Full Weather Widget', url: 'index.html#weather' },
          { label: '🌾 Farmer Dashboard Advisory', url: 'farmer-dashboard.html' },
        ];
      }

    // 7. Selling produce
    } else if (msg.includes('sell') || msg.includes('list') || msg.includes('bechna') || msg.includes('how to sell') || msg.includes('add product') || msg.includes('ಮಾರಾಟ') || msg.includes('ಮಾರ') || msg.includes('बेच') || msg.includes('उत्पाद जोड़')) {
      if (lang === 'kn') {
        reply = `🌾 **AgriConnect ನಲ್ಲಿ ರೈತರು ಬೆಳೆಗಳನ್ನು ನೇರವಾಗಿ ಮಾರಾಟ ಮಾಡುವುದು ಹೇಗೆ**\n\n1. ರೈತರಾಗಿ ಉಚಿತವಾಗಿ **ನೋಂದಾಯಿಸಿ**\n2. **ರೈತ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ → + ಉತ್ಪನ್ನ ಸೇರಿಸಿ** ಗೆ ಹೋಗಿ\n3. ಬೆಳೆಯ ಹೆಸರು, ವರ್ಗ, ಪ್ರಮಾಣ ಮತ್ತು ದರವನ್ನು ನಮೂದಿಸಿ\n4. ನಿಮ್ಮ ಪಟ್ಟಿ ತಕ್ಷಣ **ಮಾರುಕಟ್ಟೆ** ಮತ್ತು **ಲೈವ್ ನಕ್ಷೆ**ಯಲ್ಲಿ ಕಾಣಿಸುತ್ತದೆ!\n5. ಗ್ರಾಹಕರು ಮತ್ತು ಉತ್ಪಾದಕರು ನೇರವಾಗಿ ಆರ್ಡರ್ ಮಾಡಬಹುದು ಅಥವಾ ಚಾಟ್ ಮಾಡಬಹುದು.`;
        actions = [
          { label: '🌾 ರೈತ ಪೋರ್ಟಲ್‌ಗೆ ಹೋಗಿ', url: 'farmer-dashboard.html' },
        ];
      } else if (lang === 'hi') {
        reply = `🌾 **AgriConnect पर किसान सीधे फसल कैसे बेचें**\n\n1. किसान के रूप में मुफ़्त **पंजीकरण** करें\n2. **किसान डैशबोर्ड → + उत्पाद जोड़ें** पर जाएँ\n3. फसल का नाम, श्रेणी, मात्रा और कीमत दर्ज करें\n4. आपकी लिस्टिंग तुरंत **बाज़ार** और **लाइव नक्शे** पर दिखाई देगी!\n5. उपभोक्ता और उत्पादक सीधे ऑर्डर दे सकते हैं या चैट कर सकते हैं।`;
        actions = [
          { label: '🌾 किसान पोर्टल खोलें', url: 'farmer-dashboard.html' },
        ];
      } else {
        reply = `🌾 **How Farmers Can Sell Directly on AgriConnect**\n\n1. **Register** as a Farmer (takes 30 seconds, free)\n2. Go to **Farmer Dashboard → + Add Product**\n3. Enter crop title (e.g. *Organic Sharbati Wheat*), category, quantity, and price\n4. Your listing goes live instantly on the **Products Marketplace** and appears on the **Live Google Map** with a green pin!\n5. Consumers and producers can place orders or chat with you directly.`;
        actions = [
          { label: '🌾 Go to Farmer Portal', url: 'farmer-dashboard.html' },
          { label: '➕ Add New Produce Listing', url: 'farmer-dashboard.html' },
        ];
      }

    // 8. Prices, MSP, Mandi rates
    } else if (msg.includes('price') || msg.includes('rate') || msg.includes('bhav') || msg.includes('msp') || msg.includes('mandi') || msg.includes('cost') || msg.includes('ದರ') || msg.includes('ಬೆಲೆ') || msg.includes('ಮಂಡಿ') || msg.includes('भाव') || msg.includes('मंडी') || msg.includes('कीमत')) {
      if (lang === 'kn') {
        reply = `💰 **ಪ್ರಸ್ತುತ ಮಂಡಿ ಮತ್ತು ವೇದಿಕೆ ದರಗಳು (INR)**\n\n• **ಶರ್ಬತಿ ಗೋಧಿ:** ₹2,400 – ₹2,600 / ಕ್ವಿಂಟಾಲ್\n• **ಬಾಸ್ಮತಿ ಅಕ್ಕಿ:** ₹4,800 – ₹5,400 / ಕ್ವಿಂಟಾಲ್\n• **ತಾಜಾ ಟೊಮೆಟೊ:** ₹25 – ₹35 / ಕೆ.ಜಿ.\n• **ನಾಸಿಕ್ ಕೆಂಪು ಈರುಳ್ಳಿ:** ₹22 – ₹28 / ಕೆ.ಜಿ.\n• **ಹಸಿ ಗೋಡಂಬಿ:** ₹750 – ₹820 / ಕೆ.ಜಿ.\n• **ಅಲ್ಫೋನ್ಸೋ ಮಾವು:** ₹600 – ₹850 / ಡಜನ್\n• **ಕಾರ್ಮಿಕರ ದಿನಗೂಲಿ:** ₹420 – ₹800 / ದಿನ`;
        actions = [
          { label: '🛒 ಎಲ್ಲಾ ಬೆಳೆಗಳನ್ನು ನೋಡಿ', url: 'products.html' },
          { label: '👨‍🌾 ಕಾರ್ಮಿಕ ದರ ಹೋಲಿಸಿ', url: 'workers.html' },
        ];
      } else if (lang === 'hi') {
        reply = `💰 **वर्तमान मंडी व अनुमानित दरें (INR)**\n\n• **शरबती गेहूँ:** ₹2,400 – ₹2,600 / क्विंटल\n• **बासमती चावल:** ₹4,800 – ₹5,400 / क्विंटल\n• **ताज़े टमाटर:** ₹25 – ₹35 / किग्रा\n• **नाशिक लाल प्याज़:** ₹22 – ₹28 / किग्रा\n• **कच्चा काजू:** ₹750 – ₹820 / किग्रा\n• **अल्फांसो आम:** ₹600 – ₹850 / दर्जन\n• **श्रमिक दैनिक मजदूरी:** ₹420 – ₹800 / दिन`;
        actions = [
          { label: '🛒 सभी फसल लिस्टिंग देखें', url: 'products.html' },
          { label: '👨‍🌾 श्रमिक दरें देखें', url: 'workers.html' },
        ];
      } else {
        reply = `💰 **Current Mandi & Indicative Platform Rates (INR)**\n\n• **Sharbati Wheat:** ₹2,400 – ₹2,600 / quintal\n• **Basmati Rice:** ₹4,800 – ₹5,400 / quintal\n• **Fresh Tomatoes (Grade A):** ₹25 – ₹35 / kg\n• **Nashik Red Onions:** ₹22 – ₹28 / kg\n• **Raw Cashew Nuts:** ₹750 – ₹820 / kg\n• **Alphonso Mango:** ₹600 – ₹850 / dozen\n• **Worker Daily Wages:** ₹420 – ₹800 / day depending on skill`;
        actions = [
          { label: '🛒 Browse All Crop Listings', url: 'products.html' },
          { label: '👨‍🌾 Compare Worker Rates', url: 'workers.html' },
        ];
      }

    // 9. Pest control, organic farming
    } else if (msg.includes('pest') || msg.includes('disease') || msg.includes('organic') || msg.includes('fertilizer') || msg.includes('neem') || msg.includes('keeda') || msg.includes('ಕೀಟ') || msg.includes('ರೋಗ') || msg.includes('ಸಾವಯವ') || msg.includes('कीट') || msg.includes('रोग') || msg.includes('जैविक') || msg.includes('झुलसा')) {
      if (lang === 'kn') {
        reply = `🌱 **ಸಾವಯವ ಬೆಳೆ ಸಂರಕ್ಷಣಾ ಮಾರ್ಗದರ್ಶಿ**\n\n• **ಗಿಡಹೇನು ಮತ್ತು ಬಿಳಿನೊಣ (ಟೊಮೆಟೊ/ಮೆಣಸಿನಕಾಯಿ):** ಬೆಳಿಗ್ಗೆ ಬೇಗನೆ ಬೇವಿನ ಎಣ್ಣೆ (ಲೀಟರ್ ನೀರಿಗೆ 5 ಮಿಲಿ) ಸಿಂಪಡಿಸಿ.\n• **ಶಿಲೀಂಧ್ರ / ಎಲೆ ಚುಕ್ಕೆ ರೋಗ:** ಟ್ರೈಕೋಡರ್ಮಾ ವಿರಿಡೆ ಜೈವಿಕ ಶಿಲೀಂಧ್ರನಾಶಕ ಬಳಸಿ; ಮೇಲಿಂದ ನೀರು ಹಾಯಿಸುವುದನ್ನು ತಪ್ಪಿಸಿ.\n• **ಮಣ್ಣಿನ ಫಲವತ್ತತೆ:** ಪ್ರತಿ ಎಕರೆಗೆ 2–3 ಟನ್ ಎರೆಹುಳು ಗೊಬ್ಬರ ಬಳಸಿ.\n• **ಕಳೆ ನಿಯಂತ್ರಣ:** ರಾಸಾಯನಿಕಗಳಿಲ್ಲದೆ ಕಳೆ ತೆಗೆಯಲು AgriConnect ಮೂಲಕ ಕಾರ್ಮಿಕರನ್ನು ಬುಕ್ ಮಾಡಿ.`;
        actions = [
          { label: '👨‍🌾 ಸಿಂಪರಣೆ ಕಾರ್ಮಿಕರನ್ನು ನೇಮಿಸಿ', url: 'workers.html?serviceType=spraying' },
          { label: '🌦️ ಹವಾಮಾನ ಪರಿಶೀಲಿಸಿ', url: 'index.html#weather' },
        ];
      } else if (lang === 'hi') {
        reply = `🌱 **जैविक फसल सुरक्षा मार्गदर्शिका**\n\n• **माहू और सफ़ेद मक्खी (टमाटर/मिर्च):** सुबह जल्दी नीम का तेल (5 मि.ली./लीटर पानी) छिड़कें।\n• **फफूंद झुलसा / पत्ती धब्बा:** ट्राइकोडर्मा विरिडी जैव-फफूंदनाशक का उपयोग करें; ऊपर से सिंचाई से बचें।\n• **मिट्टी की उर्वरता:** नमी बनाए रखने के लिए प्रति एकड़ 2–3 टन वर्मीकंपोस्ट डालें।\n• **खरपतवार नियंत्रण:** बिना रसायन निराई के लिए AgriConnect से श्रमिक बुक करें।`;
        actions = [
          { label: '👨‍🌾 छिड़काव श्रमिक नियुक्त करें', url: 'workers.html?serviceType=spraying' },
          { label: '🌦️ मौसम जाँचें', url: 'index.html#weather' },
        ];
      } else {
        reply = `🌱 **Agronomy & Organic Crop Protection Guide**\n\n• **Aphids & Whiteflies (Tomatoes/Chili):** Spray Neem Oil (5ml/liter of water) with a few drops of liquid soap early morning.\n• **Fungal Blight / Leaf Spot:** Use Trichoderma viride bio-fungicide or copper oxychloride; avoid overhead irrigation.\n• **Soil Fertility:** Apply 2-3 tons of Vermicompost per acre during field preparation for higher moisture retention.\n• **Weed Control:** Book certified weeding workers through AgriConnect for manual weeding without chemical residue.`;
        actions = [
          { label: '👨‍🌾 Hire Crop Spraying Labor', url: 'workers.html?serviceType=spraying' },
          { label: '🌦️ Check Weather Before Spraying', url: 'index.html#weather' },
        ];
      }

    // 10. Default welcome
    } else {
      if (lang === 'kn') {
        reply = `ನಮಸ್ಕಾರ! 🙏 ನಾನು **AgriBot**, AgriConnect ನಲ್ಲಿ ನಿಮ್ಮ ಸ್ಮಾರ್ಟ್ ಕೃಷಿ ಸಹಾಯಕ.\n\nನಾನು ನಿಮಗೆ ಇವುಗಳಲ್ಲಿ ಸಹಾಯ ಮಾಡಬಲ್ಲೆ:\n• 🍅 **ಟೊಮೆಟೊ ದರಗಳು ಮತ್ತು ಕತ್ತರಿಸುವ ಕಾರ್ಮಿಕರು**\n• 🌾 **ಗೋಧಿ ಕೊಯ್ಲು ಮತ್ತು ಕಂಬೈನ್ ನಿರ್ವಾಹಕರು**\n• 🌦️ **ಕೃಷಿ ಹವಾಮಾನ ಸಲಹೆಗಳು**\n• 💰 **ಮಂಡಿ ದರಗಳು ಮತ್ತು MSP ಮಾಹಿತಿ**\n• 🗺️ **ಲೈವ್ ನಕ್ಷೆಯಲ್ಲಿ ರೈತರು ಮತ್ತು ಕಾರ್ಮಿಕರು**\n• 💬 **ನೇರ ಚಾಟ್ ಸೌಲಭ್ಯ**\n\nಇಂದು ನೀವು ಏನು ತಿಳಿಯಲು ಬಯಸುತ್ತೀರಿ?`;
        actions = [
          { label: '🍅 ಟೊಮೆಟೊ ದರಗಳು', url: 'products.html?category=vegetables' },
          { label: '👨‍🌾 ಕಾರ್ಮಿಕರನ್ನು ನೇಮಿಸಿ', url: 'workers.html' },
          { label: '🗺️ ಲೈವ್ ನಕ್ಷೆ', url: 'map.html' },
          { label: '💬 AgriChat', url: 'chat.html' },
        ];
      } else if (lang === 'hi') {
        reply = `नमस्ते! 🙏 मैं **AgriBot** हूँ, AgriConnect पर आपका स्मार्ट कृषि सहायक।\n\nमैं आपकी इनमें मदद कर सकता हूँ:\n• 🍅 **टमाटर भाव और कटाई श्रमिक**\n• 🌾 **गेहूँ कटाई और कंबाइन ऑपरेटर**\n• 🌦️ **कृषि मौसम सलाह**\n• 💰 **मंडी भाव और MSP जानकारी**\n• 🗺️ **लाइव नक्शे पर किसान और श्रमिक**\n• 💬 **सीधी चैट सुविधा**\n\nआज आप क्या जानना चाहेंगे?`;
        actions = [
          { label: '🍅 टमाटर भाव', url: 'products.html?category=vegetables' },
          { label: '👨‍🌾 श्रमिक नियुक्त करें', url: 'workers.html' },
          { label: '🗺️ लाइव नक्शा', url: 'map.html' },
          { label: '💬 AgriChat', url: 'chat.html' },
        ];
      } else {
        reply = `Namaste! 🙏 I'm **AgriBot**, your smart agricultural assistant on AgriConnect.\n\nI can help you with:\n• 🍅 **Tomato Prices & Vine Cutters**\n• 🌾 **Wheat Harvesting & Combine Operators**\n• 🌦️ **Weather Advisories across Indian farm belts**\n• 💰 **Mandi rates & 2026 MSP guidance**\n• 🗺️ **Finding farmers and workers on the Live Map**\n• 💬 **Direct chat between farmers, workers, consumers & producers**\n\nWhat would you like to explore today?`;
        actions = [
          { label: '🍅 Tomato Prices', url: 'products.html?category=vegetables' },
          { label: '👨‍🌾 Hire Workers', url: 'workers.html' },
          { label: '🗺️ Live Map', url: 'map.html' },
          { label: '💬 AgriChat', url: 'chat.html' },
        ];
      }
    }

    res.json({
      success: true,
      data: { reply, actions },
    });
  } catch (err) {
    console.error('AgriBot AI chat error:', err);
    res.status(500).json({ success: false, message: 'AI Chat service unavailable' });
  }
});

module.exports = router;
