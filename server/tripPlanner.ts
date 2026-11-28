import { SplitValidationError, formatRupees } from '../shared/splitEngine.ts';
import type {
  ExpenseCategory,
  TripBudgetCategory,
  TripDayPlan,
  TripPlanRequest,
  TripPlanResponse,
  TripStyle,
} from '../shared/types.ts';

interface DestinationPreset {
  name: string;
  emoji: string;
  keywords: string[];
  minDailyPerPersonRupees: number;
  comfortDailyPerPersonRupees: number;
  vibeTag: string;
  stayLabel: string;
  travelTip: string;
  foodTip: string;
  highlights: Array<{
    title: string;
    morning: [string, string];
    afternoon: [string, string];
    evening: [string, string];
  }>;
}

const DESTINATIONS: DestinationPreset[] = [
  {
    name: 'Goa',
    emoji: '🌴',
    keywords: ['goa', 'baga', 'anjuna', 'panaji', 'palolem', 'calangute'],
    minDailyPerPersonRupees: 1500,
    comfortDailyPerPersonRupees: 3800,
    vibeTag: 'Beaches, forts, scooters & beach shacks',
    stayLabel: 'North/South Goa hostels or shared beach cottages',
    travelTip: 'Rent Activa scooters (₹350-500/day) or share an Ertiga cab across 4+ friends.',
    foodTip: 'Eat at local Goan fish thali spots & sunset beach shacks instead of tourist clubs.',
    highlights: [
      {
        title: 'North Goa Shores & Fort Views',
        morning: ['Chapora & Vagator Fort walk', 'Easy sea breeze fort views & photos'],
        afternoon: ['Anjuna & Baga coastal lunch', 'Goan thali & chilled lime soda'],
        evening: ['Sunset at Arambol / Curlies', 'Acoustic beach shack dinner together'],
      },
      {
        title: 'Old Goa Heritage & River Cruise',
        morning: ['Fontainhas Latin Quarter walk', 'Colorful Portuguese streets & bakery coffee'],
        afternoon: ['Old Goa Basilica & Miramar', 'Heritage churches & shady riverside breeze'],
        evening: ['Mandovi sunset & street market', 'Souvenirs, local snacks & live music'],
      },
      {
        title: 'South Goa Calm & Waterfalls',
        morning: ['Palolem / Butterfly Beach', 'Clear calm waters & group kayak rental'],
        afternoon: ['Cabo de Rama & Coastal Cafe', 'Cliffside views & fresh seafood/veg grill'],
        evening: ['Night train / sleeper bus return', 'Pack bags & square up balances on splitsmart'],
      },
    ],
  },
  {
    name: 'Manali & Solang',
    emoji: '🏔️',
    keywords: ['manali', 'kasol', 'solang', 'himachal', 'parvati', 'sissu'],
    minDailyPerPersonRupees: 1300,
    comfortDailyPerPersonRupees: 3400,
    vibeTag: 'Snow views, river cafes & mountain trails',
    stayLabel: 'Old Manali wooden homestays or riverside hostels',
    travelTip: 'Take an overnight Volvo bus & share HRTC / local Sumo cabs between valleys.',
    foodTip: 'Share Maggi/momos stalls, Himachali dham thalis, and cozy Old Manali cafes.',
    highlights: [
      {
        title: 'Old Manali Cafes & Hadimba Trail',
        morning: ['Hadimba Temple cedar forest', 'Ancient wooden temple amidst tall deodars'],
        afternoon: ['Old Manali riverside cafes', 'Wood-fired pizza, trout & ginger lemon tea'],
        evening: ['Mall Road stroll & hot jalebis', 'Woollen shopping & warm mountain dinner'],
      },
      {
        title: 'Solang Valley & Atal Tunnel Day',
        morning: ['Solang Valley early departure', 'Ropeway views, snow play or short ridge hike'],
        afternoon: ['Atal Tunnel & Sissu Waterfall', 'Scenic Lahaul valley & lakeside dhaba lunch'],
        evening: ['Vashisht hot springs soak', 'Warm sulfur spring bath & bonfire night'],
      },
      {
        title: 'Jogini Waterfall & Naggar Art Stop',
        morning: ['Jogini Falls scenic trek', 'Moderate pine-forest trail to roaring cascades'],
        afternoon: ['Naggar Castle heritage lunch', 'Panoramic Kullu valley stone fort & gallery'],
        evening: ['Overnight Volvo return', 'Final tea stop & trip wrap-up'],
      },
    ],
  },
  {
    name: 'Jaipur',
    emoji: '🏰',
    keywords: ['jaipur', 'rajasthan', 'udaipur', 'jodhpur', 'pushkar', 'jaisalmer'],
    minDailyPerPersonRupees: 1200,
    comfortDailyPerPersonRupees: 3200,
    vibeTag: 'Palaces, bazaars, rooftop forts & Rajasthani thalis',
    stayLabel: 'Heritage haveli guesthouses or boutique city hostels',
    travelTip: 'Use a composite palace ticket (if student/group) and Jaipur Metro + shared autos.',
    foodTip: 'Start mornings with Pyaaz Kachori & lassi; split Rajasthani thalis at night.',
    highlights: [
      {
        title: 'Pink City Bazaars & Royal Palaces',
        morning: ['Hawa Mahal & City Palace', 'Iconic honeycomb facade right at morning light'],
        afternoon: ['Jantar Mantar & Johari Bazaar', 'Historic observatory & traditional thali lunch'],
        evening: ['Nahargarh Fort sunset', 'City skyline glow + rooftop chai with the group'],
      },
      {
        title: 'Amber Fort & Stepwell Exploration',
        morning: ['Amber Fort & Sheesh Mahal', 'Reach at 8 AM to beat crowds & walk ramparts'],
        afternoon: ['Panna Meena Ka Kund & Jal Mahal', 'Geometric stepwell & lakefront photos'],
        evening: ['Chokhi Dhani / Bapu Bazaar', 'Folk dance, dal baati churma & handicraft street'],
      },
      {
        title: 'Patrika Gate & Street Food Trail',
        morning: ['Patrika Gate morning portraits', 'Vibrant painted arches & garden coffee'],
        afternoon: ['Albert Hall & Masala Chowk', 'Open-air food court with regional snacks'],
        evening: ['Return journey', 'Train/bus back with receipts logged'],
      },
    ],
  },
  {
    name: 'Rishikesh',
    emoji: '🌊',
    keywords: ['rishikesh', 'haridwar', 'dehradun', 'mussoorie', 'uttarakhand', 'nainital'],
    minDailyPerPersonRupees: 1000,
    comfortDailyPerPersonRupees: 2800,
    vibeTag: 'Ganga rafting, riverside hostels & Beatles Ashram',
    stayLabel: 'Tapovan hostels or riverside camps',
    travelTip: 'Book rafting combos directly at Tapovan counters and take shared Vikram autos.',
    foodTip: 'Sattvic thalis, Ganga-view bakeries, and affordable Tapovan cafe bowls.',
    highlights: [
      {
        title: 'Tapovan & Ganga Aarti Evening',
        morning: ['Laxman Jhula area & Ganga cafes', 'Mountain-river views over morning parathas'],
        afternoon: ['Beatles Ashram heritage art walk', 'Quiet forest murals & meditation domes'],
        evening: ['Triveni / Parmarth Ganga Aarti', 'Floating diyas, bells & riverside street chaat'],
      },
      {
        title: 'White Water Rafting & Waterfalls',
        morning: ['16 km Shivpuri-to-Rishikesh rafting', 'Group rapids, cliff jump & hot Maggi break'],
        afternoon: ['Neer Garh Waterfall hike', 'Cool tiered pools along the hillside'],
        evening: ['Riverside bonfire & guitars', 'Camp dinner & group games'],
      },
      {
        title: 'Sunrise Viewpoint & Secret Beach',
        morning: ['Kunjapuri / Patna trail', 'Early Himalayan ridge sunrise above clouds'],
        afternoon: ['Ganga white-sand beach chill', 'Last riverside chai & shopping in local market'],
        evening: ['Evening train / bus home', 'Export CSV & square up group transfers'],
      },
    ],
  },
  {
    name: 'Coorg & Chikmagalur',
    emoji: '☕',
    keywords: ['coorg', 'kodagu', 'chikmagalur', 'ooty', 'munnar', 'wayanad', 'kerala', 'gokarna', 'hampi', 'varkala', 'pondicherry'],
    minDailyPerPersonRupees: 1400,
    comfortDailyPerPersonRupees: 3500,
    vibeTag: 'Coffee estates, waterfalls & misty hill roads',
    stayLabel: 'Coffee estate homestays (cheaper per head for groups)',
    travelTip: 'Split one homestay & one shared car/self-drive across 4-6 friends to cut costs 40%.',
    foodTip: 'Estate home-cooked breakfasts (akki rotti/appam) save heavily vs resort dining.',
    highlights: [
      {
        title: 'Coffee Plantations & Abbey Falls',
        morning: ['Estate spice & coffee walk', 'Fresh roasted filter coffee & pepper trails'],
        afternoon: ['Abbey Falls & Madikeri Fort', 'Lush greenery & Kodava local lunch'],
        evening: ['Raja’s Seat sunset point', 'Valley mist view + hot bajjis & tea'],
      },
      {
        title: 'Mandalpatti Hills & Elephant Camp',
        morning: ['Dubare riverside morning', 'Bathing & watching elephants across Cauvery'],
        afternoon: ['Golden Temple (Bylakuppe)', 'Tibetan monastery & steaming hot thukpa'],
        evening: ['Homestay bonfire & barbecue', 'Group dinner cooked at the estate stay'],
      },
      {
        title: 'Tadiandamol / Talakaveri & Drive Back',
        morning: ['Misty viewpoint drive', 'Early morning clouds & estate breakfast'],
        afternoon: ['Local chocolate & spice stop', 'Pick up fresh coffee powder & banana chips'],
        evening: ['Smooth highway ride home', 'Settle shared fuel & toll bills'],
      },
    ],
  },
];

function matchDestinationPreset(destination: string, budgetPerPersonPerDayRupees: number): DestinationPreset {
  const clean = destination.trim().toLowerCase();
  if (clean && clean !== 'surprise' && clean !== 'suggest' && clean !== 'anywhere' && clean !== 'any') {
    for (const preset of DESTINATIONS) {
      if (preset.keywords.some((kw) => clean.includes(kw))) {
        return preset;
      }
    }
    return {
      name: destination.trim(),
      emoji: '✈️',
      keywords: [],
      minDailyPerPersonRupees: 1400,
      comfortDailyPerPersonRupees: 3600,
      vibeTag: 'Custom group route planned around your rupee budget',
      stayLabel: 'Shared group apartments, hostels, or mid-range guesthouses',
      travelTip: 'Book overnight train/bus tickets early & split 1 shared cab instead of multiple rides.',
      foodTip: 'Mix iconic local thalis/street stalls with 1 sit-down group dinner per day.',
      highlights: [
        {
          title: `Arrival & ${destination.trim()} Old Quarter`,
          morning: [`Check-in & ${destination.trim()} welcome walk`, 'Drop bags, grab tea & orient around town'],
          afternoon: ['Signature landmark & lunch', 'Top heritage/scenic spot + popular local meal'],
          evening: ['Sunset viewpoint & night market', 'Street snacks & easy group stroll'],
        },
        {
          title: `Deep Explore around ${destination.trim()}`,
          morning: ['Early flagship excursion', 'Beat peak crowd hours & split shared entry fees'],
          afternoon: ['Hidden neighborhood cafes & rest', 'Unwind with regional specialties & chill time'],
          evening: ['Flagship group dinner night', 'Celebrate the trip at a top local eatery'],
        },
        {
          title: 'Sunrise, Souvenirs & Return',
          morning: ['Easy sunrise spot & breakfast', 'Relaxed coffee/breakfast before checkout'],
          afternoon: ['Local crafts market & buffer', 'Souvenirs & contingency wiggle room'],
          evening: ['Return journey & settle up', 'Verify payment screenshots inside splitsmart'],
        },
      ],
    };
  }

  // Pick the destination that best matches per-person-per-day budget
  const fitting = DESTINATIONS.filter((d) => budgetPerPersonPerDayRupees >= d.minDailyPerPersonRupees);
  if (fitting.length > 0) {
    // Choose highest richness that still fits comfortably
    fitting.sort((a, b) => b.minDailyPerPersonRupees - a.minDailyPerPersonRupees);
    return fitting[0];
  }
  return DESTINATIONS[3]; // Rishikesh (most budget-friendly)
}

function resolveStyleWeights(
  style: TripStyle,
  notes: string
): { stayPct: number; travelPct: number; foodPct: number; activityPct: number } {
  const lower = notes.toLowerCase();
  let stay = 34;
  let travel = 28;
  let food = 24;
  let activity = 14;

  if (style === 'budget' || /\b(cheap|cheaper|budget|hostel|save|minimal)\b/.test(lower)) {
    stay = 26;
    travel = 30;
    food = 28;
    activity = 16;
  } else if (style === 'comfort' || /\b(luxury|resort|hotel|villa|comfort|family)\b/.test(lower)) {
    stay = 42;
    travel = 24;
    food = 22;
    activity = 12;
  } else if (style === 'adventure' || /\b(trek|rafting|adventure|hike|scuba|bike)\b/.test(lower)) {
    stay = 28;
    travel = 27;
    food = 21;
    activity = 24;
  } else if (style === 'chill' || /\b(relax|chill|cafe|beach|slow)\b/.test(lower)) {
    stay = 38;
    travel = 20;
    food = 30;
    activity = 12;
  }

  if (/\b(food|foodie|cafe|veg|vegetarian|dinner)\b/.test(lower)) {
    food += 4;
    travel = Math.max(18, travel - 4);
  }

  const total = stay + travel + food + activity;
  return {
    stayPct: Math.round((stay / total) * 100),
    travelPct: Math.round((travel / total) * 100),
    foodPct: Math.round((food / total) * 100),
    activityPct: 100 - (Math.round((stay / total) * 100) + Math.round((travel / total) * 100) + Math.round((food / total) * 100)),
  };
}

function buildSmartTripPlan(req: TripPlanRequest): TripPlanResponse {
  const travellers = Math.max(1, Math.min(50, Math.round(req.travellers)));
  const days = Math.max(1, Math.min(30, Math.round(req.days)));
  const totalBudgetPaise = Math.round(req.budgetPaise);
  const perPersonPaise = Math.round(totalBudgetPaise / travellers);
  const perPersonPerDayPaise = Math.round(totalBudgetPaise / (travellers * days));
  const ppdRupees = perPersonPerDayPaise / 100;
  const style: TripStyle = req.style ?? 'balanced';
  const notes = req.notes?.trim() ?? '';

  const preset = matchDestinationPreset(req.destination, ppdRupees);
  const origin = req.originCity?.trim();

  // Shared group stays/cabs become meaningfully cheaper per person at 3+ travellers
  const groupDiscountFactor = travellers >= 6 ? 0.82 : travellers >= 4 ? 0.88 : travellers >= 2 ? 0.94 : 1.05;
  const effectiveMinDaily = Math.round(preset.minDailyPerPersonRupees * groupDiscountFactor);
  const effectiveComfortDaily = Math.round(preset.comfortDailyPerPersonRupees * groupDiscountFactor);

  let feasibility: TripPlanResponse['feasibility'] = 'balanced';
  let feasibilityNote = '';
  let recommendedTier = 'Mid-range Homestays & Shared Scooters / Cabs';

  if (ppdRupees < effectiveMinDaily * 0.85) {
    feasibility = 'tight';
    const idealTotalPaise = effectiveMinDaily * travellers * days * 100;
    feasibilityNote = `At ${formatRupees(perPersonPerDayPaise)}/person/day, ${preset.name} will feel tight (typical minimum is ~${formatRupees(idealTotalPaise)} total). Switch to hostel dorms, sleeper trains/buses, or pick a closer alternative below.`;
    recommendedTier = 'Ultra-Budget Hostels, Overnight Buses & Street Eats';
  } else if (ppdRupees >= effectiveComfortDaily) {
    feasibility = 'comfortable';
    feasibilityNote = `Great headroom! ${formatRupees(perPersonPaise)} per person comfortably covers boutique stays, private shared cabs, and buffer for ${preset.name}.`;
    recommendedTier = travellers >= 4 ? 'Private Villa / Resort & Innova Cab Share' : 'Boutique Hotels / Resorts & Cabs';
  } else {
    feasibility = 'balanced';
    feasibilityNote = `${formatRupees(perPersonPerDayPaise)}/person/day fits ${preset.name} well when splitting stays & local transport across ${travellers} ${travellers === 1 ? 'traveller' : 'travellers'}.`;
    recommendedTier = travellers >= 4 ? 'Shared Cottages / Airbnb & Group Transit' : '3★ Guesthouses & Scooters / Local Cabs';
  }

  const weights = resolveStyleWeights(style, notes);
  const stayPaise = Math.round((totalBudgetPaise * weights.stayPct) / 100);
  const travelPaise = Math.round((totalBudgetPaise * weights.travelPct) / 100);
  const foodPaise = Math.round((totalBudgetPaise * weights.foodPct) / 100);
  const activityPaise = Math.max(0, totalBudgetPaise - stayPaise - travelPaise - foodPaise);

  const roomsNeeded = Math.max(1, Math.ceil(travellers / 2));

  const budgetBreakdown: TripBudgetCategory[] = [
    {
      category: 'stay',
      label: 'Stay & Accommodation',
      totalPaise: stayPaise,
      perPersonPaise: Math.round(stayPaise / travellers),
      sharePercent: weights.stayPct,
      tip: `${preset.stayLabel} — roughly ${roomsNeeded} ${roomsNeeded === 1 ? 'room' : 'rooms'} (${Math.max(1, days - 1)} nights) at ~${formatRupees(Math.round(stayPaise / Math.max(1, days - 1)))}/night total.`,
    },
    {
      category: 'travel',
      label: origin ? `Travel from ${origin} & Local Transit` : 'Intercity & Local Transport',
      totalPaise: travelPaise,
      perPersonPaise: Math.round(travelPaise / travellers),
      sharePercent: weights.travelPct,
      tip: preset.travelTip,
    },
    {
      category: 'food',
      label: 'Food, Cafes & Drinks',
      totalPaise: foodPaise,
      perPersonPaise: Math.round(foodPaise / travellers),
      sharePercent: weights.foodPct,
      tip: `${preset.foodTip} Budgeted at ~${formatRupees(Math.round(foodPaise / (travellers * days)))}/person/day.`,
    },
    {
      category: 'other',
      label: 'Activities, Entry Fees & Buffer',
      totalPaise: activityPaise,
      perPersonPaise: Math.round(activityPaise / travellers),
      sharePercent: weights.activityPct,
      tip: 'Keep ~25% of this bucket untouched as an emergency/contingency cushion.',
    },
  ];

  // Build authentic day-by-day itinerary whose daily costs balance cleanly within totalBudgetPaise
  const itinerary: TripDayPlan[] = [];
  const baseDayCost = Math.floor(totalBudgetPaise / days);
  let remaining = totalBudgetPaise;

  for (let d = 1; d <= days; d++) {
    const dayBudget = d === days ? remaining : baseDayCost;
    remaining -= dayBudget;

    const template = preset.highlights[(d - 1) % preset.highlights.length];
    const staySlotCost = d < days || days === 1 ? Math.round(dayBudget * (weights.stayPct / 100)) : 0;
    const travelSlotCost = Math.round(dayBudget * (weights.travelPct / 100));
    const morningCost = Math.round(dayBudget * 0.25);
    const afternoonCost = Math.round(dayBudget * 0.35) + (staySlotCost > 0 ? Math.round(staySlotCost * 0.4) : 0);
    const eveningCost = Math.max(0, dayBudget - morningCost - afternoonCost);

    const dayTitle =
      d === 1
        ? `Arrival & ${template.title}`
        : d === days && days > 2
        ? `Final Explorations & Return Home`
        : d <= preset.highlights.length
        ? template.title
        : `${preset.name} Slow Explore Day ${d}`;

    const vegTag = /\b(veg|vegetarian)\b/i.test(notes) ? ' (pure-veg friendly options)' : '';

    itinerary.push({
      day: d,
      title: dayTitle,
      activities: [
        {
          time: 'Morning',
          title: template.morning[0],
          detail: `${template.morning[1]} · Includes transit share (~${formatRupees(Math.round(travelSlotCost / 2))} group).`,
          estimatedCostPaise: morningCost,
          category: d === 1 ? 'travel' : 'other',
        },
        {
          time: 'Afternoon',
          title: template.afternoon[0],
          detail: `${template.afternoon[1]}${vegTag}${staySlotCost > 0 ? ` · Check-in/stay allocation (~${formatRupees(staySlotCost)} total)` : ''}.`,
          estimatedCostPaise: afternoonCost,
          category: staySlotCost > 0 ? 'stay' : 'food',
        },
        {
          time: 'Evening',
          title: template.evening[0],
          detail: `${template.evening[1]}${vegTag}.`,
          estimatedCostPaise: eveningCost,
          category: 'food',
        },
      ],
      dayTotalPaise: dayBudget,
    });
  }

  const recommendedDestinations = DESTINATIONS.filter(
    (d) => d.name.toLowerCase() !== preset.name.toLowerCase()
  )
    .map((d) => {
      const estDaily = Math.max(
        d.minDailyPerPersonRupees,
        Math.min(ppdRupees, d.comfortDailyPerPersonRupees)
      );
      const estimatedTotal = Math.round(estDaily * groupDiscountFactor * travellers * days) * 100;
      return {
        name: d.name,
        emoji: d.emoji,
        reason: `${d.vibeTag} (~${formatRupees(Math.round(d.minDailyPerPersonRupees * groupDiscountFactor * 100))}/person/day min)`,
        estimatedTotalPaise: estimatedTotal,
      };
    })
    .sort(
      (a, b) =>
        Math.abs(a.estimatedTotalPaise - totalBudgetPaise) -
        Math.abs(b.estimatedTotalPaise - totalBudgetPaise)
    )
    .slice(0, 3);

  const moneySavingTips = [
    travellers >= 3
      ? `Book ${roomsNeeded} shared rooms or 1 villa/homestay for ${travellers} people — saves 25-40% over solo bookings.`
      : `Book central backpacker hostels or guesthouses near transit hubs to avoid daily auto surcharges.`,
    preset.travelTip,
    `Create a "${preset.name} Trip" group in splitsmart with budget ${formatRupees(totalBudgetPaise)} and upload bills with Scan Bill OCR to stay on target.`,
    ...(notes ? [`Custom preference noted: "${notes}" applied to your split & itinerary mix.`] : []),
  ];

  const summary = `${days}-day ${style} trip to ${preset.name} for ${travellers} ${travellers === 1 ? 'traveller' : 'travellers'}${origin ? ` from ${origin}` : ''} within ${formatRupees(totalBudgetPaise)} (${formatRupees(perPersonPaise)} per person).`;

  return {
    source: 'smart-engine',
    destination: preset.name,
    suggestedEmoji: preset.emoji,
    summary,
    feasibility,
    feasibilityNote,
    days,
    travellers,
    totalBudgetPaise,
    estimatedTotalPaise: totalBudgetPaise,
    perPersonPaise,
    perPersonPerDayPaise,
    recommendedTier,
    budgetBreakdown,
    itinerary,
    moneySavingTips,
    recommendedDestinations,
  };
}

function normalizeGeminiCategory(cat: unknown): ExpenseCategory {
  const s = String(cat ?? '').toLowerCase().trim();
  if (s === 'stay' || s === 'accommodation' || s === 'accomodation' || s === 'hotel' || s === 'lodging') {
    return 'stay';
  }
  if (s === 'travel' || s === 'transport' || s === 'transit' || s === 'train' || s === 'flight' || s === 'bus') {
    return 'travel';
  }
  if (s === 'food' || s === 'dining' || s === 'meals' || s === 'snacks') {
    return 'food';
  }
  if (s === 'groceries' || s === 'utilities' || s === 'other') {
    return s;
  }
  return 'other';
}

async function tryGeminiTripPlan(
  req: TripPlanRequest,
  fallback: TripPlanResponse
): Promise<TripPlanResponse | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const customModel = process.env.GEMINI_MODEL?.trim();
  const candidateModels = customModel
    ? [customModel, 'gemini-3.5-flash-lite']
    : ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest'];

  const budgetRupees = Math.round(req.budgetPaise / 100);
  const perPersonRupees = Math.round(budgetRupees / Math.max(1, req.travellers));
  const prompt = [
    `You are an expert Indian & international budget travel planner. Create a hyper-specific, real-world ${req.days}-day itinerary and budget plan to "${req.destination || 'best destination in India fitting this budget'}" for ${req.travellers} travellers`,
    req.originCity ? `departing from ${req.originCity}` : '',
    `with a total group budget of ₹${budgetRupees} INR (~₹${perPersonRupees}/person; return all monetary values as integer paise = rupees * 100).`,
    `Travel vibe: ${req.style ?? 'balanced'}.`,
    req.notes ? `Purpose / Special preferences: ${req.notes}.` : '',
    `REQUIREMENTS FOR REAL-WORLD DETAILS:`,
    `- Never use generic placeholders like "local restaurant", "budget hotel", "signature landmark", or "sunset viewpoint". Always name REAL places, neighbourhoods, landmarks, hotels/hostels (e.g. Zostel, The Hosteller, Treebo, Paharganj/Karol Bagh triple rooms, etc.), and real cafes/dhabas/canteens with approximate INR prices.`,
    `- Account for realistic transit time & cheapest practical route${req.originCity ? ` from ${req.originCity} to ${req.destination}` : ''}: compare flight vs train/shared-cab/bus if budget is tight, name actual trains/buses/highways/stations/airports, actual ticket prices in INR, and real local transit (e.g. Metro lines/NCMC cards, shared autos, scooter rentals).`,
    `- Tailor every day's activities to the user's purpose/preferences (${req.notes || req.style || 'balanced'}) — e.g. if educational, name real museums, science centres, universities, planetariums, historical monuments & student ID concessions; if leisure/adventure, name real treks, beaches, markets, cafes. Include entry fees & practical tips in "detail".`,
    `- For moneySavingTips: give 4-5 concrete, destination-specific hacks (exact train/bus choices, student/group passes, best areas to stay near transit, Tatkal/advance booking tips).`,
    `- For recommendedDestinations: suggest 3 real alternative destinations that genuinely fit ₹${budgetRupees} for ${req.travellers} people and ${req.days} days, with concrete reasons.`,
    `Return strict JSON matching keys: destination, suggestedEmoji, summary, feasibility ("comfortable"|"balanced"|"tight"), feasibilityNote, recommendedTier, estimatedTotalPaise, budgetBreakdown (array of {category: "stay"|"travel"|"food"|"other", label, totalPaise, perPersonPaise, sharePercent, tip}), itinerary (array of {day, title, dayTotalPaise, activities: [{time: "Morning"|"Afternoon"|"Evening", title, detail, estimatedCostPaise, category}]}), moneySavingTips (string[]), recommendedDestinations (array of {name, emoji, reason, estimatedTotalPaise}). Ensure budgetBreakdown sums close to ₹${budgetRupees} (${budgetRupees * 100} paise) with realistic current INR prices.`,
  ]
    .filter(Boolean)
    .join(' ');

  try {
    let raw: string | undefined;
    for (let i = 0; i < candidateModels.length; i++) {
      const model = candidateModels[i];
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const timeoutMs = i === 0 && candidateModels.length > 1 ? 7500 : 14000;
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.7,
            },
          }),
        });
        if (!res.ok) {
          const errBody = await res.text().catch(() => '');
          console.warn(`[tripPlanner] ${model} returned ${res.status}: ${errBody.slice(0, 180)}`);
          continue;
        }
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const candidateText = json.candidates?.[0]?.content?.parts?.[0]?.text;
        if (candidateText) {
          raw = candidateText;
          break;
        }
      } catch (modelErr) {
        console.warn(`[tripPlanner] ${model} failed:`, modelErr instanceof Error ? modelErr.message : modelErr);
      }
    }
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<TripPlanResponse>;
    if (!parsed.destination || !Array.isArray(parsed.itinerary) || !Array.isArray(parsed.budgetBreakdown)) {
      return null;
    }

    const totalBudgetPaise = fallback.totalBudgetPaise;
    const travellers = fallback.travellers;
    const days = fallback.days;

    const normalizedBreakdown: TripBudgetCategory[] = parsed.budgetBreakdown
      .slice(0, 6)
      .map((b) => {
        const tp = Math.max(0, Math.round(Number(b.totalPaise) || 0));
        return {
          category: normalizeGeminiCategory(b.category),
          label: String(b.label || 'Expense'),
          totalPaise: tp,
          perPersonPaise: Math.round(tp / travellers),
          sharePercent: Math.max(1, Math.min(100, Math.round(Number(b.sharePercent) || 25))),
          tip: String(b.tip || ''),
        };
      });

    const normalizedItinerary: TripDayPlan[] = parsed.itinerary.slice(0, days).map((d, idx) => {
      const acts = Array.isArray(d.activities) ? d.activities.slice(0, 4) : [];
      const mappedActs = acts.map((a, aIdx) => ({
        time: (['Morning', 'Afternoon', 'Evening'].includes(String(a.time))
          ? a.time
          : ['Morning', 'Afternoon', 'Evening'][aIdx % 3]) as 'Morning' | 'Afternoon' | 'Evening',
        title: String(a.title || `Activity ${aIdx + 1}`),
        detail: String(a.detail || ''),
        estimatedCostPaise: Math.max(0, Math.round(Number(a.estimatedCostPaise) || 0)),
        category: normalizeGeminiCategory(a.category),
      }));
      const daySum =
        Math.round(Number(d.dayTotalPaise) || 0) ||
        mappedActs.reduce((s, a) => s + a.estimatedCostPaise, 0);
      return {
        day: idx + 1,
        title: String(d.title || `Day ${idx + 1}`),
        activities: mappedActs,
        dayTotalPaise: daySum,
      };
    });

    const estimatedTotalPaise =
      Math.round(Number(parsed.estimatedTotalPaise) || 0) ||
      normalizedBreakdown.reduce((s, b) => s + b.totalPaise, 0) ||
      totalBudgetPaise;

    return {
      source: 'gemini',
      destination: String(parsed.destination || fallback.destination),
      suggestedEmoji: String(parsed.suggestedEmoji || fallback.suggestedEmoji),
      summary: String(parsed.summary || fallback.summary),
      feasibility:
        parsed.feasibility === 'comfortable' ||
        parsed.feasibility === 'balanced' ||
        parsed.feasibility === 'tight'
          ? parsed.feasibility
          : fallback.feasibility,
      feasibilityNote: String(parsed.feasibilityNote || fallback.feasibilityNote),
      days,
      travellers,
      totalBudgetPaise,
      estimatedTotalPaise,
      perPersonPaise: Math.round(estimatedTotalPaise / travellers),
      perPersonPerDayPaise: Math.round(estimatedTotalPaise / (travellers * days)),
      recommendedTier: String(parsed.recommendedTier || fallback.recommendedTier),
      budgetBreakdown: normalizedBreakdown.length > 0 ? normalizedBreakdown : fallback.budgetBreakdown,
      itinerary: normalizedItinerary.length > 0 ? normalizedItinerary : fallback.itinerary,
      moneySavingTips:
        Array.isArray(parsed.moneySavingTips) && parsed.moneySavingTips.length > 0
          ? parsed.moneySavingTips.slice(0, 6).map(String)
          : fallback.moneySavingTips,
      recommendedDestinations:
        Array.isArray(parsed.recommendedDestinations) && parsed.recommendedDestinations.length > 0
          ? parsed.recommendedDestinations.slice(0, 3).map((rd) => ({
              name: String(rd.name || ''),
              emoji: String(rd.emoji || '✈️'),
              reason: String(rd.reason || ''),
              estimatedTotalPaise: Math.max(0, Math.round(Number(rd.estimatedTotalPaise) || totalBudgetPaise)),
            }))
          : fallback.recommendedDestinations,
    };
  } catch {
    return null;
  }
}

export async function generateTripPlan(input: Partial<TripPlanRequest>): Promise<TripPlanResponse> {
  const budgetPaise = Math.round(Number(input.budgetPaise));
  const travellers = Math.round(Number(input.travellers));
  const days = Math.round(Number(input.days));

  if (!Number.isFinite(budgetPaise) || budgetPaise < 10000) {
    throw new SplitValidationError('Enter a trip budget of at least ₹100.');
  }
  if (!Number.isInteger(travellers) || travellers < 1 || travellers > 50) {
    throw new SplitValidationError('Number of travellers must be between 1 and 50.');
  }
  if (!Number.isInteger(days) || days < 1 || days > 30) {
    throw new SplitValidationError('Trip duration must be between 1 and 30 days.');
  }

  const req: TripPlanRequest = {
    destination: String(input.destination ?? '').trim(),
    budgetPaise,
    travellers,
    days,
    originCity: input.originCity ? String(input.originCity).trim() : '',
    style: input.style ?? 'balanced',
    notes: input.notes ? String(input.notes).trim() : '',
  };

  const fallback = buildSmartTripPlan(req);
  const live = await tryGeminiTripPlan(req, fallback);
  return live ?? fallback;
}
