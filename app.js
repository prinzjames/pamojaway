window.pamojawayResolveGlobalLocation = async function () {
  const getGps = () => new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        source: "gps"
      }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  });

  const getIpLocation = async () => {
    try {
      const res = await fetch("https://ipwho.is/", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data && data.success !== false && typeof data.latitude === "number" && typeof data.longitude === "number") {
          const area = [data.city, data.region, data.country].filter(Boolean).join(", ");
          return {
            latitude: data.latitude,
            longitude: data.longitude,
            label: area || "Current Area",
            source: "ip"
          };
        }
      }
    } catch {}
    return null;
  };

  const gps = await getGps();
  if (gps) {
    let label = `${gps.latitude.toFixed(2)}, ${gps.longitude.toFixed(2)}`;
    try {
      const geoRes = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(gps.latitude)}&lon=${encodeURIComponent(gps.longitude)}`,
        { headers: { "Accept": "application/json" } }
      );
      if (geoRes.ok) {
        const g = await geoRes.json();
        const a = g.address || {};
        const townOrSuburb = a.suburb || a.neighbourhood || a.town || a.city || a.county || "";
        const stateOrCountry = a.state || a.county || a.country || "";
        label = townOrSuburb && stateOrCountry && townOrSuburb !== stateOrCountry
          ? `${townOrSuburb}, ${stateOrCountry}`
          : (townOrSuburb || stateOrCountry || label);
      }
    } catch {}
    return { ...gps, label };
  }

  const ipLoc = await getIpLocation();
  if (ipLoc) return ipLoc;

  return { latitude: null, longitude: null, label: "Enable location", source: "none" };
};

window.pamojawayGetUserLocation = function (onSuccess) {
  const fallback = { latitude: -1.2297, longitude: 36.9125, source: "fallback-nairobi" };
  if (!navigator.geolocation) {
    if (typeof onSuccess === "function") onSuccess(fallback);
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      if (typeof onSuccess === "function") {
        onSuccess({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          source: "gps"
        });
      }
    },
    () => {
      if (typeof onSuccess === "function") onSuccess(fallback);
    },
    { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
  );
};

const root = document.documentElement;

const PW_ICONS = {
  "search": '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  "map-pin": '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  "store": '<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/>',
  "shopping-basket": '<path d="m15 11-1 9"/><path d="m19 11-4-7"/><path d="M2 11h20"/><path d="m3.5 11 1.6 7.4a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6l1.7-7.4"/><path d="M4.5 15.5h15"/><path d="m5 11 4-7"/><path d="m9 11 1 9"/>',
  "wrench": '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  "sparkles": '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
  "stethoscope": '<path d="M11 2v2"/><path d="M5 2v2"/><path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"/><path d="M8 15a6 6 0 0 0 12 0v-3"/><circle cx="20" cy="10" r="2"/>',
  "wheat": '<path d="M2 22 16 8"/><path d="M3.47 12.53 5 11l1.53 1.53a3.5 3.5 0 0 1 0 4.94L5 19l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z"/><path d="M7.47 8.53 9 7l1.53 1.53a3.5 3.5 0 0 1 0 4.94L9 15l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z"/><path d="M11.47 4.53 13 3l1.53 1.53a3.5 3.5 0 0 1 0 4.94L13 11l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z"/>',
  "church": '<path d="M10 9h4"/><path d="M12 7v5"/><path d="M14 22v-4a2 2 0 0 0-4 0v4"/><path d="M18 22V5.618a1 1 0 0 0-.553-.894l-4.553-2.277a2 2 0 0 0-1.788 0L6.553 4.724A1 1 0 0 0 6 5.618V22"/><path d="m18 7 3.447 1.724a1 1 0 0 1 .553.894V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9.618a1 1 0 0 1 .553-.894L6 7"/>',
  "landmark": '<line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/>',
  "building-2": '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>',
  "pill": '<path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/>',
  "briefcase": '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>',
  "star": '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
  "user-circle": '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="10" r="3"/><path d="M7 20.662V19a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1.662"/>',
  "languages": '<path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/>',
  "help-circle": '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  "home": '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  "user": '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  "bookmark": '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>'
};
function iconSvg(name) {
  const inner = PW_ICONS[name] || PW_ICONS["map-pin"];
  return `<svg class="lucide" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}
function refreshIcons() {
  document.querySelectorAll("i[data-lucide]").forEach((el) => {
    const name = el.getAttribute("data-lucide");
    el.outerHTML = iconSvg(name);
  });
}

const swahili = {
  "Area not set": "Eneo halijawekwa",
  "Example listing · Kilimani": "Orodha ya mfano · Kilimani",
  "Example listing · Open today": "Orodha ya mfano · Wazi leo",
  "Example listing": "Orodha ya mfano",
  "Example listings · Tap Use my location for live search": "Mifano ya maeneo · Bonyeza Tumia eneo langu kwa utafutaji wa moja kwa moja",
  "Local services,": "Huduma za karibu,",
  "closer to you.": "karibu nawe.",
  "Categories": "Aina za huduma",
  "Browse services": "Vinjari huduma",
  "Local jobs": "Kazi za karibu",
  "Need help?": "Unahitaji msaada?",
  "Guides for search, jobs, and reviews.": "Mwongozo wa utafutaji, kazi na maoni.",
  "Create a free account or sign in to search openings and post a job.": "Fungua akaunti ya bure au ingia ili kutafuta nafasi na kutangaza kazi.",
  "Create an account or sign in to browse local openings or post a job.": "Fungua akaunti au ingia ili kuona kazi za karibu au kutangaza kazi.",

  "Together, we share a path": "Pamoja, tunashiriki njia",
  "What do you need": "Unahitaji nini",
  "today?": "leo?",
  "Find helpful answers, trusted local places, services and opportunities in your community.": "Pata majibu yenye manufaa, maeneo na huduma za kuaminika, pamoja na fursa katika jamii yako.",
  "Search for a place, service or help": "Tafuta mahali, huduma au msaada",
  "Search for a place, service or help…": "Tafuta mahali, huduma au msaada…",
  "Search": "Tafuta",
  "Nearby": "Karibu",
  "Map ↗": "Ramani ↗",
  "Loading nearby places…": "Inapakia maeneo yaliyo karibu…",
  "Searching near your location": "Inatafuta karibu na eneo lako",
  "Add a town or area for closer results": "Ongeza mji au eneo ili kupata matokeo yaliyo karibu zaidi",
  "Google Places found no matches for that search.": "Google Places haikupata matokeo yanayolingana na utafutaji huo.",
  "No nearby matches found.": "Hakuna matokeo yanayolingana yaliyo karibu.",
  "Try another word or a broader search, like church, cereal shop, or government office.": "Jaribu neno jingine au utafutaji mpana zaidi, kama kanisa, duka la nafaka au ofisi ya serikali.",
  "live Google Places": "matokeo ya Google Places ya moja kwa moja",
  "result": "tokeo",
  "results": "matokeo",
  "Allow location to search around you": "Ruhusu matumizi ya eneo ili kutafuta karibu nawe",
  "Tap “Use my location” to find places near you.": "Bonyeza “Tumia eneo langu” ili kutafuta maeneo yaliyo karibu nawe.",
  "You can also type a town or area in your search.": "Unaweza pia kuandika jina la mji au eneo kwenye utafutaji.",
  "No sample places match those filters": "Hakuna maeneo ya mfano yanayolingana na vichujio hivyo",
  "The local list does not have that place yet.": "Orodha ya eneo hili bado haina mahali hapo.",
  "Example places from the local database · Live map search is not connected yet": "Maeneo ya mfano kutoka kwenye hifadhidata · Utafutaji wa ramani wa moja kwa moja bado haujaunganishwa",
  "No matches in the sample list yet.": "Bado hakuna yanayolingana kwenye orodha ya mfano.",
  "Live nearby place search is not connected yet.": "Utafutaji wa maeneo ya karibu wa moja kwa moja bado haujaunganishwa.",
  "sample": "ya mfano",
  "Searching local job listings…": "Inatafuta matangazo ya kazi ya eneo hili…",
  "job listing": "tangazo la kazi",
  "job listings": "matangazo ya kazi",
  "in your area": "katika eneo lako",
  "employer": "mwajiri",
  "post": "tangazo",
  "posts": "matangazo",
  "examples are marked": "matangazo ya mfano yametiwa alama",
  "How to apply ↗": "Jinsi ya kutuma ombi ↗",
  "Location permission was not allowed. You can search by town or area instead.": "Ruhusa ya kutumia eneo haikutolewa. Unaweza kutafuta kwa kutumia jina la mji au eneo.",
  "Your device could not find its location. Try again or search by town.": "Kifaa chako hakikuweza kupata eneo lake. Jaribu tena au tafuta kwa jina la mji.",
  "Location took too long. Try again or search by town.": "Kutafuta eneo kumechukua muda mrefu. Jaribu tena au tafuta kwa jina la mji.",
  "Location is unavailable. Search by town or area instead.": "Eneo halipatikani. Tafuta kwa kutumia jina la mji au eneo.",
  "This browser cannot share its location. Search by town or area instead.": "Kivinjari hiki hakiwezi kushiriki eneo lako. Tafuta kwa kutumia jina la mji au eneo.",
  "Your location is ready for nearby search": "Eneo lako liko tayari kwa utafutaji wa karibu",
  "Try location again": "Jaribu kutafuta eneo tena",
  "Finding you…": "Inatafuta eneo lako…",
  "No jobs match those filters yet.": "Bado hakuna kazi zinazolingana na vichujio hivyo.",
  "Try a different search or invite a local employer to post an opening.": "Jaribu utafutaji mwingine au mwalike mwajiri wa eneo hili atangaze nafasi.",
  "The local job board is unavailable.": "Ubao wa kazi wa eneo hili haupatikani.",
  "Could not load job listings.": "Haikuwezekana kupakia matangazo ya kazi.",
  "Check that node server.js is running in the VS Code terminal.": "Hakikisha node server.js inaendelea kwenye terminali ya VS Code.",
  "Saving this opening…": "Inahifadhi tangazo hili…",
  "Job opening submitted.": "Tangazo la kazi limewasilishwa.",
  "The local places service is not available.": "Huduma ya kutafuta maeneo ya karibu haipatikani.",
  "The place search could not finish.": "Utafutaji wa maeneo haukukamilika.",
  "The service could not be reached right now.": "Huduma haikuweza kufikiwa kwa sasa.",
  "Check that the VS Code terminal is running node server.js.": "Hakikisha terminali ya VS Code inaendesha node server.js.",
  "Search nearby places": "Tafuta maeneo yaliyo karibu",
  "Local market · Produce and groceries": "Soko la eneo hili · Mazao na vyakula",
  "Mechanic · Vehicle service": "Fundi magari · Huduma za magari",
  "Supermarket · Groceries": "Duka kuu · Bidhaa za vyakula",
  "Clinic · Health services": "Kliniki · Huduma za afya",
  "House cleaner · Home services": "Msafishaji wa nyumba · Huduma za nyumbani",
  "Open today": "Wazi leo",
  "km away": "km kutoka hapa",
  "Mobile navigation": "Menyu ya simu",
  "The local reviews service is not available.": "Huduma ya maoni ya eneo hili haipatikani.",
  "Choose a star rating first.": "Chagua ukadiriaji wa nyota kwanza.",
  "Thanks. Your review has been posted.": "Asante. Maoni yako yametumwa.",
  "Posting your review…": "Inatuma maoni yako…",
  "Google sign-in could not load. Check your internet connection.": "Haikuwezekana kupakia huduma ya kuingia kwa Google. Angalia muunganisho wako wa intaneti.",
  "Checking your Google account…": "Inathibitisha akaunti yako ya Google…",
  "Google sign-in setup is not available right now.": "Mipangilio ya kuingia kwa Google haipatikani kwa sasa.",
  "Your review": "Maoni yako",
  "Shared by ": "Imetolewa na ",
  "Member review, not independently verified": "Maoni ya mwanachama, hayajathibitishwa kwa njia huru",
  "Use a strong, unique password for your PamojaWay account rather than reusing your Google password.": "Tumia nenosiri imara na la kipekee kwa akaunti yako ya PamojaWay badala ya kutumia nenosiri la Google.",
  "Continue securely with your Google account.": "Endelea kwa usalama ukitumia akaunti yako ya Google.",
  "The service could not be reached. Please try again.": "Huduma haikuweza kufikiwa. Tafadhali jaribu tena.",
  "Choose a PNG, JPG, or WEBP picture smaller than 1.5 MB.": "Chagua picha ya PNG, JPG au WEBP yenye ukubwa chini ya MB 1.5.",
  "Profile updated.": "Wasifu umesasishwa.",
  "Saving your profile…": "Inahifadhi wasifu wako…",
  "Creating your account…": "Inafungua akaunti yako…",
  "Signing in…": "Inaingia…",
  "Sign in to edit your profile.": "Ingia ili kuhariri wasifu wako.",
  "That email and password did not match an account.": "Barua pepe na nenosiri hilo havilingani na akaunti yoyote.",
  "An account already uses that email. Sign in instead.": "Akaunti nyingine tayari inatumia barua pepe hiyo. Ingia badala yake.",
  "Enter your name, a valid email, and a password with at least 7 characters.": "Weka jina lako, barua pepe sahihi na nenosiri lenye herufi 7 au zaidi.",
  "Add the worker or business, work type, a one-to-five star rating, and a short review.": "Weka jina la mfanyakazi au biashara, aina ya kazi, ukadiriaji wa nyota moja hadi tano, na maoni mafupi.",
  "Your display name must be between 1 and 80 characters.": "Jina lako la kuonyesha lazima liwe na herufi 1 hadi 80.",
  "Sign in to post a review.": "Ingia ili kutoa maoni.",
  "Sign in to add a rating.": "Ingia ili kutoa ukadiriaji.",
  "Share an honest review about work you received. Member reviews are not independently verified.": "Toa maoni ya kweli kuhusu kazi uliyofanyiwa. Maoni ya wanachama hayajathibitishwa kwa njia huru.",
  "Reviews are member-submitted and not independently verified. Sign in to add a rating.": "Maoni hutolewa na wanachama na hayajathibitishwa kwa njia huru. Ingia ili kutoa ukadiriaji.",
  "Sign in to review": "Ingia ili kutoa maoni",
  "Google sign-in needs a Google web client ID. Use email sign-in for now.": "Kuingia kwa Google kunahitaji kitambulisho cha tovuti cha Google. Kwa sasa, ingia kwa barua pepe.",
  "Google could not provide a sign-in credential.": "Google haikuweza kutoa uthibitisho wa kuingia.",
  "Google sign-in could not be verified. Please try again.": "Haikuwezekana kuthibitisha kuingia kwa Google. Tafadhali jaribu tena.",
  "Google could not confirm this account. Please try again.": "Google haikuweza kuthibitisha akaunti hii. Tafadhali jaribu tena.",
  "The submitted information is too large.": "Taarifa ulizotuma ni kubwa mno.",
  "Enter the worker or business, service type, a one-to-five star rating, and a short review.": "Weka jina la mfanyakazi au biashara, aina ya huduma, ukadiriaji wa nyota moja hadi tano, na maoni mafupi.",
  "The job details are too long.": "Maelezo ya kazi ni marefu mno.",
  "Fill in the required fields and choose a valid work type.": "Jaza sehemu zinazohitajika na uchague aina sahihi ya kazi.",
  "The job details could not be read.": "Haikuwezekana kusoma maelezo ya kazi.",
  "That request could not be completed.": "Haikuwezekana kukamilisha ombi hilo.",
  "Sign in to edit your profile.": "Ingia ili kuhariri wasifu wako.",
  "Choose a PNG, JPG, or WEBP picture smaller than 1.5 MB.": "Chagua picha ya PNG, JPG au WEBP yenye ukubwa chini ya MB 1.5.",
  "Your display name must be between 1 and 80 characters.": "Jina lako la kuonyesha lazima liwe na herufi 1 hadi 80.",
  "Add the worker or business, work type, a one-to-five star rating, and a short review.": "Weka jina la mfanyakazi au biashara, aina ya kazi, ukadiriaji wa nyota moja hadi tano, na maoni mafupi.",
  "Sign in to post a review.": "Ingia ili kutoa maoni.",
  "A review must include a rating and a short comment.": "Maoni lazima yawe na ukadiriaji na ujumbe mfupi.",
  "Sample area: Kilimani, Nairobi": "Eneo la mfano: Kilimani, Nairobi",
  "Use my location": "Tumia eneo langu",
  "A path through a quiet, rolling landscape": "Njia inayopitia mandhari tulivu yenye vilima",
  "A good next step": "Hatua nzuri inayofuata",
  "starts close to home.": "huanzia karibu na nyumbani.",
  "Explore": "Gundua",
  "Local services": "Huduma za karibu",
  "Find work": "Tafuta kazi",
  "Reviews": "Maoni",
  "Help": "Msaada",
  "Language": "Lugha",
  "Main navigation": "Menyu kuu",
  "Appearance mode": "Mwonekano",
  "Auto": "Otomatiki",
  "Light": "Mwangaza",
  "Dark": "Giza",
  "Sign in": "Ingia",
  "Profile": "Wasifu",
  "Your profile": "Wasifu wako",
  "Your PamojaWay account": "Akaunti yako ya PamojaWay",
  "Sign in or join": "Ingia au jiunge",
  "Create account": "Fungua akaunti",
  "Email address": "Anwani ya barua pepe",
  "Password": "Nenosiri",
  "Choose your own password": "Chagua nenosiri lako",
  "7 characters or more": "Herufi 7 au zaidi",
  "Enter your password": "Weka nenosiri lako",
  "Show password": "Onyesha nenosiri",
  "Hide password": "Ficha nenosiri",
  "Your PamojaWay session stays active while signed in.": "Kipindi chako cha PamojaWay hubaki wazi ukiwa umeingia.",
  "Use 7 or more characters. Spaces are allowed.": "Tumia herufi 7 au zaidi. Nafasi zinaruhusiwa.",
  "Enter an email in a format like name@example.com.": "Weka barua pepe katika muundo kama jina@example.com.",
  "Confirm password": "Thibitisha nenosiri",
  "The passwords do not match.": "Manenosiri hayalingani.",
  "Email ownership checks need an email service, which is not connected yet.": "Uthibitishaji wa umiliki wa barua pepe unahitaji huduma ya barua pepe ambayo bado haijaunganishwa.",
  "Email verification is required before you can sign in.": "Lazima uthibitishe barua pepe kabla ya kuingia.",
  "Resend is not set up yet, so email sign-up is paused. Use Google sign-in if it is available.": "Resend bado haijawekwa, kwa hiyo usajili wa barua pepe umesitishwa. Tumia Google ikiwa inapatikana.",
  "We'll email you a confirmation link. You can sign in after you confirm your inbox.": "Tutakutumia kiungo cha uthibitishaji. Utaweza kuingia baada ya kuthibitisha kikasha chako.",
  "Check your inbox and confirm your email before signing in.": "Angalia kikasha chako na uthibitishe barua pepe kabla ya kuingia.",
  "This email still needs verification. Request a new verification link.": "Barua pepe hii bado inahitaji uthibitisho. Omba kiungo kipya cha uthibitishaji.",
  "Send a fresh verification link": "Tuma kiungo kipya cha uthibitishaji",
  "Sending a verification link…": "Inatuma kiungo cha uthibitishaji…",
  "If an unverified account uses that email, a fresh link has been sent.": "Ikiwa akaunti ambayo haijathibitishwa inatumia barua pepe hiyo, kiungo kipya kimetumwa.",
  "Email verification is not ready yet. PamojaWay will only create email accounts after its Resend sender is configured.": "Uthibitishaji wa barua pepe haujawekwa. PamojaWay itafungua akaunti baada ya kusanidi mtumaji wa Resend.",
  "Too many verification requests. Wait 15 minutes, then try again.": "Maombi ya uthibitishaji ni mengi sana. Subiri dakika 15 kisha ujaribu tena.",
  "PamojaWay could not send the verification email. Check your Resend sender setup and try again.": "PamojaWay haikuweza kutuma barua pepe ya uthibitishaji. Kagua mipangilio ya mtumaji wa Resend kisha ujaribu tena.",
  "New to PamojaWay?": "Mgeni kwa PamojaWay?",
  "Sign in to email us": "Ingia ili ututumie barua pepe",
  "Enter your name, a valid email, and a password with at least 7 characters.": "Weka jina lako, barua pepe sahihi na nenosiri lenye herufi 7 au zaidi.",
  "Your name": "Jina lako",
  "At least 10 characters": "Herufi 7 au zaidi",
  "Display name": "Jina la kuonyesha",
  "Profile picture": "Picha ya wasifu",
  "Join to find or post work": "Jiunge ili kutafuta au kutangaza kazi",
  "Create a free account or sign in to search openings and post a job. Email alerts for matching jobs are planned for a later version.": "Fungua akaunti ya bure au ingia ili kutafuta nafasi na kutangaza kazi. Arifa za barua pepe kuhusu kazi zinazokufaa zimepangwa kwa toleo lijalo.",
  "Sign in or create a free account to find or post work.": "Ingia au fungua akaunti ya bure ili kutafuta au kutangaza kazi.",
  "Search openings or share a job. An account is required. Email alerts for suitable matches are planned for a later version.": "Tafuta nafasi za kazi au tangaza kazi. Akaunti inahitajika. Arifa za barua pepe kuhusu kazi zinazokufaa zimepangwa kwa toleo lijalo.",
  "Join the PamojaWay community": "Jiunge na jumuiya ya PamojaWay",
  "Create a profile with your name and picture": "Tengeneza wasifu wenye jina na picha yako",
  "Rate and review services you have used": "Toa alama na tathmini huduma ulizotumia",
  "Help neighbors make more informed choices": "Saidia majirani kufanya maamuzi yenye taarifa zaidi",
  "Free to join and share helpful feedback with your community.": "Kujiunga ni bure na kushiriki maoni yenye manufaa na jamii yako.",
  "Save profile": "Hifadhi wasifu",
  "Sign out": "Toka",
  "Close ×": "Funga ×",
  "Close profile": "Funga wasifu",
  "Sign in or join": "Ingia au jiunge",
  "Sign in": "Ingia",
  "Create account": "Fungua akaunti",
  "Google sign-in becomes available after the Google web sign-in ID is configured.": "Kuingia kwa Google kutapatikana baada ya kuweka kitambulisho cha kuingia cha Google kwa tovuti.",
  "Use a strong, unique password for your PamojaWay account rather than reusing your Google password.": "Tumia nenosiri imara na la kipekee kwa akaunti yako ya PamojaWay badala ya kutumia nenosiri la Google.",
  "Explore your area": "Gundua eneo lako",
  "What are you looking for?": "Unatafuta nini?",
  "Browse all": "Tazama yote",
  "Filter places by category": "Chuja maeneo kulingana na aina",
  "Market": "Soko",
  "Supermarket": "Duka kuu",
  "Mechanic": "Fundi magari",
  "House cleaner": "Msafishaji wa nyumba",
  "Clinic": "Kliniki",
  "Cereal shop": "Duka la nafaka",
  "Church": "Kanisa",
  "Mosque": "Msikiti",
  "Government office": "Ofisi ya serikali",
  "Pharmacy": "Duka la dawa",
  "Around Kilimani": "Karibu na Kilimani",
  "Places near you": "Maeneo yaliyo karibu nawe",
  "View map": "Tazama ramani",
  "Sample places only · Live map results are not connected yet": "Maeneo ya mfano pekee · Matokeo ya ramani ya moja kwa moja bado hayajaunganishwa",
  "No matches in the sample list yet.": "Bado hakuna yanayolingana kwenye orodha ya mfano.",
  "Live nearby place search is not connected yet.": "Utafutaji wa maeneo ya karibu wa moja kwa moja bado haujaunganishwa.",
  "Opportunity in your community": "Fursa katika jamii yako",
  "Post a job": "Tangaza kazi",
  "Local job board · listings are examples until employers post real openings": "Ubao wa kazi wa eneo hili · matangazo ni mifano hadi waajiri waweke nafasi halisi",
  "Job title or keyword, e.g. mechanic": "Jina la kazi au neno muhimu, mfano fundi magari",
  "Town or area, e.g. Nairobi": "Mji au eneo, mfano Nairobi",
  "Work type": "Aina ya kazi",
  "All work types": "Aina zote za kazi",
  "Full-time": "Muda wote",
  "Part-time": "Muda wa sehemu",
  "Casual": "Kibarua",
  "Contract": "Mkataba",
  "Apprenticeship": "Mafunzo ya ufundi",
  "Search jobs": "Tafuta kazi",
  "No jobs match those filters yet.": "Bado hakuna kazi zinazolingana na vichujio hivyo.",
  "Try a different search or invite a local employer to post an opening.": "Jaribu utafutaji mwingine au mwalike mwajiri wa eneo hili atangaze nafasi.",
  "For local employers": "Kwa waajiri wa eneo hili",
  "Share a job opening": "Tangaza nafasi ya kazi",
  "Close job form": "Funga fomu ya kazi",
  "Add accurate details and a way for applicants to contact you. Do not include private applicant information.": "Weka maelezo sahihi na njia ambayo waombaji wanaweza kukufikia. Usiweke taarifa binafsi za waombaji.",
  "Job title": "Jina la kazi",
  "e.g. Shop assistant": "mfano msaidizi wa duka",
  "Business or employer": "Biashara au mwajiri",
  "Business name": "Jina la biashara",
  "Choose one": "Chagua aina",
  "Pay (optional)": "Malipo (si lazima)",
  "e.g. KSh 18,000 per month": "mfano KSh 18,000 kwa mwezi",
  "How to apply": "Jinsi ya kutuma ombi",
  "Email address or phone number": "Barua pepe au nambari ya simu",
  "Job details": "Maelezo ya kazi",
  "Responsibilities, requirements, and how to apply": "Majukumu, mahitaji na jinsi ya kutuma ombi",
  "Check job details carefully before posting so community members have clear, accurate information.": "Kagua maelezo ya kazi kwa makini kabla ya kutangaza ili wanajamii wapate taarifa zilizo wazi na sahihi.",
  "Save job opening": "Hifadhi tangazo la kazi",
  "Real experiences help everyone": "Uzoefu halisi huwasaidia wote",
  "Community reviews": "Maoni ya jamii",
  "Sign in to share a rating for work you received.": "Ingia ili kutoa ukadiriaji wa kazi uliyofanyiwa.",
  "How did the work go?": "Kazi iliendaje?",
  "Who did the work?": "Nani aliyefanya kazi?",
  "Worker or business name": "Jina la mfanyakazi au biashara",
  "What kind of work?": "Kazi ya aina gani?",
  "e.g. Plumbing, cleaning": "mfano mabomba, usafi",
  "Your rating": "Ukadiriaji wako",
  "Choose a rating from one to five stars": "Chagua ukadiriaji wa nyota moja hadi tano",
  "1 star": "Nyota 1",
  "2 stars": "Nyota 2",
  "3 stars": "Nyota 3",
  "4 stars": "Nyota 4",
  "5 stars": "Nyota 5",
  "Your review": "Maoni yako",
  "Share a fair, helpful description of your experience": "Eleza uzoefu wako kwa haki na kwa manufaa",
  "Post review": "Tuma maoni",
  "No reviews yet.": "Bado hakuna maoni.",
  "When signed-in members share a review, it will appear here.": "Mwanachama anapoingia na kutoa maoni, yataonekana hapa.",
  "Example listing · contact is placeholder": "Tangazo la mfano · mawasiliano si halisi",
  "Recently posted": "Imetangazwa hivi karibuni",
  "Shared by ": "Limetolewa na ",
  "Member review, not independently verified": "Maoni ya mwanachama, hayajathibitishwa kwa njia huru",
  "A clear next step": "Hatua inayofuata iliyo wazi",
  "Need a hand with something?": "Unahitaji msaada kuhusu jambo fulani?",
  "Choose a topic to see how PamojaWay can help you get started.": "Chagua mada uone jinsi PamojaWay inaweza kukusaidia kuanza.",
  "Find a nearby place or service": "Tafuta eneo au huduma iliyo karibu",
  "Markets, mechanics, clinics and more": "Masoko, mafundi magari, kliniki na mengine",
  "Search for what you need, then share your location for closer results. You can open a result in Google Maps for directions.": "Tafuta unachohitaji, kisha ruhusu eneo lako ili kupata matokeo yaliyo karibu zaidi. Fungua matokeo kwenye Google Maps ili kupata maelekezo.",
  "Find a mechanic": "Tafuta fundi magari",
  "Find a supermarket": "Tafuta duka kuu",
  "Find a clinic": "Tafuta kliniki",
  "Find a market": "Tafuta soko",
  "Look for work or workers": "Tafuta kazi au wafanyakazi",
  "Search openings or share a job": "Tafuta nafasi au tangaza kazi",
  "Search local example jobs by role, area, and work type. Employers can add an opening using the job form.": "Tafuta kazi za mfano kulingana na jukumu, eneo na aina ya kazi. Waajiri wanaweza kuongeza nafasi kwa kutumia fomu ya kazi.",
  "Browse jobs": "Tazama kazi",
  "Look for mechanic work": "Tafuta kazi ya ufundi magari",
  "Find a government office or bursary help": "Tafuta ofisi ya serikali au msaada wa ufadhili wa masomo",
  "Start with a nearby official office": "Anza na ofisi rasmi iliyo karibu",
  "Search for a government office or bursary office near your area. Bursary rules and deadlines depend on your country and local authority, so confirm requirements through the official office or government website.": "Tafuta ofisi ya serikali au ya ufadhili wa masomo karibu nawe. Sheria na tarehe za mwisho hutegemea nchi na mamlaka ya eneo lako; thibitisha mahitaji kupitia ofisi rasmi au tovuti ya serikali.",
  "Find a government office": "Tafuta ofisi ya serikali",
  "Find a bursary office": "Tafuta ofisi ya ufadhili wa masomo",
  "PamojaWay does not yet connect to official bursary applications or eligibility records.": "PamojaWay bado haijaunganishwa na maombi rasmi ya ufadhili wa masomo au rekodi za ustahiki.",
  "Review work you received": "Toa maoni kuhusu kazi uliyofanyiwa",
  "Share a rating with the community": "Shiriki ukadiriaji na jamii",
  "Sign in, choose one to five stars, and describe your experience respectfully. Reviews are member-submitted and are not independently verified.": "Ingia, chagua nyota moja hadi tano, na ueleze uzoefu wako kwa heshima. Maoni hutolewa na wanachama na hayajathibitishwa kwa njia huru.",
  "Go to community reviews": "Nenda kwenye maoni ya jamii",
  "Set up your profile": "Weka wasifu wako",
  "Create an account and add a picture": "Fungua akaunti na uongeze picha",
  "Your profile lets you sign in and post reviews. Add a display name and a profile picture in your account panel.": "Wasifu wako hukuwezesha kuingia na kutoa maoni. Ongeza jina la kuonyesha na picha kwenye sehemu ya akaunti yako.",
  "Open my profile": "Fungua wasifu wangu",
  "Language and urgent help": "Lugha na msaada wa dharura",
  "Know what is connected today": "Jua huduma zilizounganishwa kwa sasa",
  "Choose English or Kiswahili from the language menu. For an emergency, contact the emergency services available in your country. PamojaWay does not yet have a verified country-by-country emergency directory.": "Chagua Kiingereza au Kiswahili kwenye menyu ya lugha. Katika dharura, wasiliana na huduma za dharura za nchi yako. PamojaWay bado haina orodha ya dharura iliyothibitishwa kwa kila nchi.",
  "Simple, useful guidance for your next step.": "Mwongozo rahisi na wenye manufaa kwa hatua yako inayofuata.",
  "Looking for work?": "Unatafuta kazi?",
  "Discover local jobs and ways to earn.": "Gundua kazi za karibu na njia za kujipatia kipato.",
  "PamojaWay": "PamojaWay",
  "Together, we share a path.": "Pamoja, tunashiriki njia.",
  "Founded by Prince James": "Ilianzishwa na Prince James",
  "A community platform for finding local services, work opportunities, and practical help.": "Jukwaa la jamii la kutafuta huduma za karibu, fursa za kazi na msaada wa vitendo.",
  "Work opportunities": "Fursa za kazi",
  "Get support": "Pata msaada",
  "Help center": "Kituo cha msaada",
  "For employers": "Kwa waajiri",
  "Local services · Work · Community support": "Huduma za karibu · Kazi · Msaada wa jamii",
  "Complaints & feature ideas": "Malalamiko na mawazo ya vipengele vipya",
  "Help shape what we build next. Share a complaint, suggestion, or new idea.": "Tusaidie kuamua tutakachojenga baadaye. Tuma malalamiko, pendekezo au wazo jipya.",
  "Email us ↗": "Tutumie barua pepe ↗",
  "Email PamojaWay complaints and feature ideas": "Tuma barua pepe kwa PamojaWay kuhusu malalamiko na mawazo ya vipengele vipya",
  "Home": "Nyumbani",
  "Work": "Kazi",
  "Job title or keyword": "Jina la kazi au neno muhimu",
  "Town or area": "Mji au eneo",
  "Post a job": "Tangaza kazi",
  "Need a hand with something?": "Unahitaji msaada kuhusu jambo fulani?",
  "No nearby matches found.": "Hakuna matokeo yanayolingana yaliyo karibu.",
  "Try another word or a broader search, like church, cereal shop, or government office.": "Jaribu neno jingine au utafutaji mpana zaidi, kama kanisa, duka la nafaka au ofisi ya serikali.",
  "The local list does not have that place yet.": "Orodha ya eneo hili bado haina mahali hapo.",
  "Add your Maps Demo Key to .env for live Google Places search.": "Weka Maps Demo Key kwenye .env ili kutumia utafutaji wa Google Places wa moja kwa moja.",
  "Tap “Use my location” to find places near you.": "Bonyeza “Tumia eneo langu” ili kutafuta maeneo yaliyo karibu nawe.",
  "You can also type a town or area in your search.": "Unaweza pia kuandika jina la mji au eneo kwenye utafutaji.",
  "The local places service is not available.": "Huduma ya kutafuta maeneo ya karibu haipatikani.",
  "The service could not be reached right now.": "Huduma haikuweza kufikiwa kwa sasa.",
  "Check that the VS Code terminal is running node server.js.": "Hakikisha terminali ya VS Code inaendesha node server.js.",
  "The place search could not finish.": "Utafutaji wa maeneo haukukamilika.",
  "The local job board is unavailable.": "Ubao wa kazi wa eneo hili haupatikani.",
  "Could not load job listings.": "Haikuwezekana kupakia matangazo ya kazi.",
  "The job could not be saved.": "Haikuwezekana kuhifadhi tangazo la kazi.",
  "Job opening submitted.": "Tangazo la kazi limewasilishwa.",
  "Choose a star rating first.": "Chagua ukadiriaji wa nyota kwanza.",
  "Thanks. Your review has been posted.": "Asante. Maoni yako yametumwa.",
  "Your display name must be between 1 and 80 characters.": "Jina lako la kuonyesha lazima liwe na herufi 1 hadi 80.",
  "Add the worker or business, work type, a one-to-five star rating, and a short review.": "Weka jina la mfanyakazi au biashara, aina ya kazi, ukadiriaji wa nyota moja hadi tano, na maoni mafupi.",
  "This browser cannot share its location. Search by town or area instead.": "Kivinjari hiki hakiwezi kushiriki eneo lako. Tafuta kwa kutumia jina la mji au eneo.",
  "Your location is ready for nearby search": "Eneo lako liko tayari kwa utafutaji wa karibu",
  "Try location again": "Jaribu kutafuta eneo tena",
  "Location permission was not allowed. You can search by town or area instead.": "Ruhusa ya kutumia eneo haikutolewa. Unaweza kutafuta kwa kutumia jina la mji au eneo.",
  "Your device could not find its location. Try again or search by town.": "Kifaa chako hakikuweza kupata eneo lake. Jaribu tena au tafuta kwa jina la mji.",
  "Location took too long. Try again or search by town.": "Kutafuta eneo kumechukua muda mrefu. Jaribu tena au tafuta kwa jina la mji.",
  "Location is unavailable. Search by town or area instead.": "Eneo halipatikani. Tafuta kwa kutumia jina la mji au eneo.",
  "Finding you…": "Inatafuta eneo lako…",
  "Loading nearby places…": "Inapakia maeneo yaliyo karibu…",
  "Allow location to search around you": "Ruhusu matumizi ya eneo ili kutafuta karibu nawe",
  "No sample places match those filters": "Hakuna maeneo ya mfano yanayolingana na vichujio hivyo",
  "Searching near your location": "Inatafuta karibu na eneo lako",
  "Add a town or area for closer results": "Ongeza mji au eneo ili kupata matokeo yaliyo karibu zaidi",
  "Google Places found no matches for that search.": "Google Places haikupata matokeo yanayolingana na utafutaji huo.",
  "Searching local job listings…": "Inatafuta matangazo ya kazi ya eneo hili…",
  "The local reviews service is not available.": "Huduma ya maoni ya eneo hili haipatikani.",
  "Reviews are member-submitted and not independently verified. Sign in to add a rating.": "Maoni hutolewa na wanachama na hayajathibitishwa kwa njia huru. Ingia ili kutoa ukadiriaji.",
  "Share an honest review about work you received. Member reviews are not independently verified.": "Toa maoni ya kweli kuhusu kazi uliyofanyiwa. Maoni ya wanachama hayajathibitishwa kwa njia huru.",
  "Sign in to review": "Ingia ili kutoa maoni",
  "Continue securely with your Google account.": "Endelea kwa usalama ukitumia akaunti yako ya Google.",
  "Checking your Google account…": "Inathibitisha akaunti yako ya Google…",
  "Google sign-in could not load. Check your internet connection.": "Haikuwezekana kupakia huduma ya kuingia kwa Google. Angalia muunganisho wako wa intaneti.",
  "Google sign-in setup is not available right now.": "Mipangilio ya kuingia kwa Google haipatikani kwa sasa.",
  "That email and password did not match an account.": "Barua pepe na nenosiri hilo havilingani na akaunti yoyote.",
  "An account already uses that email. Sign in instead.": "Akaunti nyingine tayari inatumia barua pepe hiyo. Ingia badala yake.",
  "Enter your name, a valid email, and a password with at least 7 characters.": "Weka jina lako, barua pepe sahihi na nenosiri lenye herufi 7 au zaidi.",
  "Sign in to edit your profile.": "Ingia ili kuhariri wasifu wako.",
  "Choose a PNG, JPG, or WEBP picture smaller than 1.5 MB.": "Chagua picha ya PNG, JPG au WEBP yenye ukubwa chini ya MB 1.5.",
  "The picture could not be read.": "Haikuwezekana kusoma picha hiyo.",
  "Profile updated.": "Wasifu umesasishwa.",
  "Saving your profile…": "Inahifadhi wasifu wako…",
  "Creating your account…": "Inafungua akaunti yako…",
  "Signing in…": "Inaingia…",
  "Posting your review…": "Inatuma maoni yako…",
  "Saving this opening…": "Inahifadhi tangazo hili…",
  "That request could not be completed.": "Haikuwezekana kukamilisha ombi hilo.",
  "Example local garage": "Gereji ya mfano ya eneo hili",
  "Example neighbourhood shop": "Duka la mfano la mtaani",
  "Example home services team": "Kikundi cha mfano cha huduma za nyumbani",
  "Example repair workshop": "Karakana ya mfano ya matengenezo",
  "Motorcycle Mechanic": "Fundi wa pikipiki",
  "Shop Assistant": "Msaidizi wa duka",
  "House Cleaner": "Msafishaji wa nyumba",
  "Electrical Assistant Apprentice": "Mwanafunzi msaidizi wa umeme",
  "Pay to be agreed": "Malipo yatajadiliwa",
  "Example only · replace with a real employer contact": "Mfano pekee · badilisha kwa mawasiliano halisi ya mwajiri",
  "Example listing: service and repair motorcycles. Applicants should have relevant hands-on experience.": "Tangazo la mfano: fanya huduma na ukarabati wa pikipiki. Waombaji wanapaswa kuwa na uzoefu unaofaa wa vitendo.",
  "Example listing: help customers, arrange stock, and keep the shop tidy. Training may be provided.": "Tangazo la mfano: wahudumie wateja, panga bidhaa na hakikisha duka ni safi. Mafunzo yanaweza kutolewa.",
  "Example listing: home cleaning shifts in Nairobi. Agree on duties and pay before accepting work.": "Tangazo la mfano: kazi za zamu za kusafisha nyumba Nairobi. Kubaliana kuhusu majukumu na malipo kabla ya kukubali kazi.",
  "Example listing: assist a qualified electrician and learn through supervised practical work.": "Tangazo la mfano: msaidie fundi umeme aliyehitimu na ujifunze kwa kufanya kazi za vitendo chini ya usimamizi.",
  "Example listing · contact is placeholder": "Tangazo la mfano · mawasiliano si halisi",
  "Employer post": "Tangazo la mwajiri",
};
const englishBySwahili = Object.fromEntries(Object.entries(swahili).map(([english, kiswahili]) => [kiswahili, english]));
let currentLanguage = "en";
const originalStaticText = new WeakMap();
try {
  currentLanguage = localStorage.getItem("pamojaway-language") === "sw" ? "sw" : "en";
} catch {
  // English is used if browser storage is unavailable.
}

function t(english) {
  if (currentLanguage !== "sw") return englishBySwahili[english] || english;
  const distance = english.match(/^(?:(Open today) · )?([\d.]+) km away$/);
  if (distance) return `${distance[1] ? `${t(distance[1])} · ` : ""}${distance[2]} km kutoka hapa`;
  return swahili[english] || english;
}

function applyLanguage() {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.parentElement?.closest(".place-grid, .job-list, .review-list, .profile-summary, #google-button, #results-status, #jobs-status, #reviews-status, #account-title, #account-submit, #open-profile, #mobile-profile")) continue;
    const raw = node.nodeValue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    let english = originalStaticText.get(node);
    if (!english) {
      english = currentLanguage === "sw" ? (englishBySwahili[trimmed] || trimmed) : trimmed;
      originalStaticText.set(node, english);
    }
    const translated = currentLanguage === "sw" ? (swahili[english] || english) : english;
    if (translated === trimmed) continue;
    const leading = raw.match(/^\s*/)?.[0] || "";
    const trailing = raw.match(/\s*$/)?.[0] || "";
    node.nodeValue = `${leading}${translated}${trailing}`;
  }

  const attributes = {
    placeholder: {
      "Search for a place, service or help…": "Tafuta mahali, huduma au msaada…",
      "Job title or keyword, e.g. mechanic": "Jina la kazi au neno muhimu, mfano fundi magari",
      "Town or area, e.g. Nairobi": "Mji au eneo, mfano Nairobi",
      "e.g. Shop assistant": "mfano msaidizi wa duka",
      "Business name": "Jina la biashara",
      "e.g. Kilimani, Nairobi": "mfano Kilimani, Nairobi",
      "e.g. KSh 18,000 per month": "mfano KSh 18,000 kwa mwezi",
      "Email address or phone number": "Barua pepe au nambari ya simu",
      "Responsibilities, requirements, and how to apply": "Majukumu, mahitaji na jinsi ya kutuma ombi",
      "Worker or business name": "Jina la mfanyakazi au biashara",
      "e.g. Plumbing, cleaning": "mfano mabomba, usafi",
      "Share a fair, helpful description of your experience": "Eleza uzoefu wako kwa haki na kwa manufaa",
      "Your name": "Jina lako",
      "you@example.com": "wewe@example.com",
      "Choose your own password": "Chagua nenosiri lako",
      "7 characters or more": "Herufi 7 au zaidi",
      "Enter your password": "Weka nenosiri lako",
      "At least 10 characters": "Herufi 7 au zaidi",
    },
    "aria-label": {
      "Language": "Lugha",
      "Main navigation": "Menyu kuu",
      "Appearance mode": "Mwonekano",
      "Filter places by category": "Chuja maeneo kulingana na aina",
      "Choose a rating from one to five stars": "Chagua ukadiriaji wa nyota moja hadi tano",
      "Close profile": "Funga wasifu",
      "Close job form": "Funga fomu ya kazi",
      "PamojaWay home": "Ukurasa wa mwanzo wa PamojaWay",
      "Mobile navigation": "Menyu ya simu",
      "1 star": "Nyota 1",
      "2 stars": "Nyota 2",
      "3 stars": "Nyota 3",
      "4 stars": "Nyota 4",
      "5 stars": "Nyota 5",
      "Email PamojaWay complaints and feature ideas": "Tuma barua pepe kwa PamojaWay kuhusu malalamiko na mawazo ya vipengele vipya",
    },
  };
  for (const [attribute, dictionary] of Object.entries(attributes)) {
    document.querySelectorAll(`[${attribute}]`).forEach((element) => {
      const value = element.getAttribute(attribute);
      if (dictionary[value]) element.setAttribute(attribute, currentLanguage === "sw" ? dictionary[value] : Object.fromEntries(Object.entries(dictionary).map(([en, sw]) => [sw, en]))[value] || value);
    });
  }
  root.lang = currentLanguage === "sw" ? "sw" : "en";
  document.title = currentLanguage === "sw" ? "PamojaWay — Pamoja, tunashiriki njia" : "PamojaWay — Together, we share a path";
  document.querySelector('meta[name="description"]').content = currentLanguage === "sw"
    ? "Pata huduma za karibu, kazi na msaada wa vitendo kwa kutumia PamojaWay."
    : "Find useful local places, services, work and practical guidance with PamojaWay.";
  const selector = document.querySelector("#language-select");
  if (selector && selector.value !== currentLanguage) selector.value = currentLanguage;
}

applyLanguage();
document.querySelector("#footer-year").textContent = String(new Date().getFullYear());

function setLanguage(language) {
  currentLanguage = language === "sw" ? "sw" : "en";
  try {
    localStorage.setItem("pamojaway-language", currentLanguage);
  } catch {
    // Language selection still applies for this visit.
  }
  applyLanguage();
  if (typeof updatePlaces === "function") updatePlaces();
  if (typeof updateJobs === "function") updateJobs();
  if (typeof refreshReviews === "function") refreshReviews();
  if (typeof setLocationLabel === "function") setLocationLabel(locationLabelKey);
  if (typeof setLocationButtonLabel === "function") setLocationButtonLabel(locationButtonLabelKey);
  if (typeof syncAccountLanguage === "function") syncAccountLanguage();
}

document.querySelector("#language-select").addEventListener("change", (event) => setLanguage(event.target.value));

const themeButtons = document.querySelectorAll("[data-mode]");
const validThemes = ["auto", "light", "dark"];
let savedTheme = null;
try {
  savedTheme = localStorage.getItem("pamojaway-theme");
} catch {
  // The site can still use Auto if browser storage is unavailable.
}

function setTheme(mode) {
  const nextTheme = validThemes.includes(mode) ? mode : "auto";
  root.dataset.theme = nextTheme;
  themeButtons.forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.mode === nextTheme));
  });
  try {
    localStorage.setItem("pamojaway-theme", nextTheme);
  } catch {
    // The appearance setting still works for this visit if storage is unavailable.
  }
}

themeButtons.forEach((button) => {
  button.addEventListener("click", () => setTheme(button.dataset.mode));
});
setTheme(savedTheme || "auto");

const searchForm = document.querySelector("#search-form");
const searchInput = document.querySelector("#search-input");
const placeGrid = document.querySelector("#place-grid");
const categoryButtons = [...document.querySelectorAll(".category-card")];
const clearFilterButton = document.querySelector("#clear-filter");
const resultsStatus = document.querySelector("#results-status");
const emptyState = document.querySelector("#empty-state");
const locationButton = document.querySelector("#location-button");
const locationLabel = document.querySelector("#location-label");
let locationLabelKey = "Area not set";
let locationButtonLabelKey = "Use my location";
function setLocationLabel(message) {
  locationLabelKey = message;
  locationLabel.textContent = t(message);
}
function setLocationButtonLabel(message) {
  locationButtonLabelKey = message;
  locationButton.textContent = t(message);
}
let selectedCategory = "";
let activeRequest;
let userLocation = null;

function createPlaceCard(place) {
  const card = document.createElement("article");
  card.className = "place-card";

  const iconByCategory = {
    Market: "store",
    Supermarket: "shopping-basket",
    Mechanic: "wrench",
    Cleaner: "sparkles",
    Clinic: "stethoscope",
    "Cereal shop": "wheat",
    Church: "church",
    Mosque: "landmark",
    "Government office": "building-2",
    Pharmacy: "pill",
  };
  const symbol = document.createElement("div");
  symbol.className = "place-symbol";
  symbol.setAttribute("aria-hidden", "true");
  const iconEl = document.createElement("i");
  iconEl.dataset.lucide = place.icon || iconByCategory[place.category] || "map-pin";
  symbol.append(iconEl);

  const info = document.createElement("div");
  info.className = "place-info";
  const name = document.createElement("h3");
  name.textContent = place.name;
  const description = document.createElement("p");
  description.textContent = t(place.description);
  const distance = document.createElement("span");
  distance.className = "place-distance";
  distance.textContent = t(place.distance || "Nearby");
  info.append(name, description, distance);

  const arrow = place.googleMapsUri ? document.createElement("a") : document.createElement("span");
  arrow.className = "place-arrow";
  arrow.textContent = place.googleMapsUri ? t("Map ↗") : "↗";
  if (place.googleMapsUri) {
    arrow.href = place.googleMapsUri;
    arrow.target = "_blank";
    arrow.rel = "noreferrer";
    arrow.setAttribute("aria-label", currentLanguage === "sw" ? `Fungua ${place.name} kwenye Google Maps` : `Open ${place.name} in Google Maps`);
  } else {
    arrow.setAttribute("aria-hidden", "true");
  }

  card.append(symbol, info, arrow);
  return card;
}

async function updatePlaces() {
  if (activeRequest) activeRequest.abort();
  activeRequest = new AbortController();
  const query = searchInput.value.trim();
  const parameters = new URLSearchParams();
  if (query) parameters.set("search", query);
  if (selectedCategory) parameters.set("category", selectedCategory);
  if (userLocation) {
    parameters.set("latitude", String(userLocation.latitude));
    parameters.set("longitude", String(userLocation.longitude));
  }

  resultsStatus.textContent = t("Loading nearby places…");
  emptyState.hidden = true;

  try {
    const response = await fetch(`/api/places?${parameters.toString()}`, { signal: activeRequest.signal });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "The places search could not be completed.");
    const places = Array.isArray(result.places) ? result.places : [];
    placeGrid.replaceChildren(...places.map(createPlaceCard));
    refreshIcons();
    emptyState.hidden = places.length > 0;

    if (result.source === "google-places") {
      setLocationLabel(result.hasLocation ? "Searching near your location" : "Add a town or area for closer results");
      if (places.length === 0) {
        resultsStatus.textContent = t("Google Places found no matches for that search.");
        emptyState.querySelector("strong").textContent = t("No nearby matches found.");
        emptyState.querySelector("span").textContent = t("Try another word or a broader search, like church, cereal shop, or government office.");
      } else {
        resultsStatus.textContent = currentLanguage === "sw"
          ? `Matokeo ${places.length} ya Google Places ya moja kwa moja`
          : `${places.length} live Google Places ${places.length === 1 ? "result" : "results"}`;
      }
    } else if (result.needsLocation) {
      resultsStatus.textContent = t("Allow location to search around you");
      emptyState.querySelector("strong").textContent = t("Tap “Use my location” to find places near you.");
      emptyState.querySelector("span").textContent = t("You can also type a town or area in your search.");
      emptyState.hidden = false;
    } else if (places.length === 0) {
      resultsStatus.textContent = t("No sample places match those filters");
      emptyState.querySelector("strong").textContent = t("The local list does not have that place yet.");
      emptyState.querySelector("span").textContent = t("Add your Maps Demo Key to .env for live Google Places search.");
    } else if (!query && !selectedCategory) {
      resultsStatus.textContent = t("Example places from the local database · Live map search is not connected yet");
      emptyState.querySelector("strong").textContent = t("No matches in the sample list yet.");
      emptyState.querySelector("span").textContent = t("Live nearby place search is not connected yet.");
    } else {
      resultsStatus.textContent = currentLanguage === "sw"
        ? `Matokeo ${places.length} ${places.length === 1 ? "ya mfano" : "ya mfano"}`
        : `${places.length} sample ${places.length === 1 ? "result" : "results"}`;
    }
  } catch (error) {
    if (error.name === "AbortError") return;
    console.error(error);
    placeGrid.replaceChildren();
    resultsStatus.textContent = t("The local places service is not available.");
    emptyState.hidden = false;
    emptyState.querySelector("strong").textContent = t(error instanceof TypeError ? "The local server could not be reached." : "The place search could not finish.");
    emptyState.querySelector("span").textContent = t(error instanceof TypeError
      ? "Check that the VS Code terminal is running node server.js."
      : error.message);
  }
}

searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  updatePlaces();
  document.querySelector("#nearby").scrollIntoView({ behavior: "smooth", block: "start" });
});

categoryButtons.forEach((button) => {
  button.addEventListener("click", () => {
    selectedCategory = selectedCategory === button.dataset.category ? "" : button.dataset.category;
    categoryButtons.forEach((choice) => {
      choice.setAttribute("aria-pressed", String(choice.dataset.category === selectedCategory));
    });
    updatePlaces();
    document.querySelector("#nearby").scrollIntoView({ behavior: "smooth", block: "start" });
  });
});

clearFilterButton.addEventListener("click", () => {
  selectedCategory = "";
  searchInput.value = "";
  categoryButtons.forEach((button) => button.setAttribute("aria-pressed", "false"));
  updatePlaces();
});

locationButton.addEventListener("click", () => {
  if (!navigator.geolocation) {
    setLocationLabel("This browser cannot share its location. Search by town or area instead.");
    return;
  }

  locationButton.disabled = true;
  setLocationButtonLabel("Finding you…");
  navigator.geolocation.getCurrentPosition(
    (position) => {
      userLocation = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      };
      setLocationLabel("Your location is ready for nearby search");
      locationButton.disabled = false;
      setLocationButtonLabel("Use my location");
      updatePlaces();
    },
    (error) => {
      const messages = {
        1: "Location permission was not allowed. You can search by town or area instead.",
        2: "Your device could not find its location. Try again or search by town.",
        3: "Location took too long. Try again or search by town.",
      };
      setLocationLabel(messages[error.code] || "Location is unavailable. Search by town or area instead.");
      locationButton.disabled = false;
      setLocationButtonLabel("Try location again");
    },
    { enableHighAccuracy: false, maximumAge: 60000, timeout: 12000 }
  );
});


async function pamojawayReversePlaceName(lat, lon) {
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`, {
      headers: { "Accept": "application/json" }
    });
    if (res.ok) {
      const data = await res.json();
      const addr = data.address || {};
      const localPart = addr.suburb || addr.neighbourhood || addr.quarter || addr.town || addr.city || addr.county || "";
      const broadPart = addr.city || addr.state || addr.county || addr.country || "";
      if (localPart && broadPart && localPart !== broadPart) return `${localPart}, ${broadPart}`;
      if (localPart || broadPart) return localPart || broadPart;
    }
  } catch {}
  return null;
}

async function pamojawayAutoLocateAndSearch() {
  if (!userLocation) {
    const gps = await new Promise((resolve) => {
      if (!navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
        () => resolve(null),
        { enableHighAccuracy: false, maximumAge: 60000, timeout: 6000 }
      );
    });

    if (gps) {
      userLocation = gps;
      const placeLabel = await pamojawayReversePlaceName(gps.latitude, gps.longitude);
      setLocationLabel(placeLabel || "Your location is ready for nearby search");
    } else {
      try {
        const ipRes = await fetch("https://ipwho.is/", { cache: "no-store" });
        if (ipRes.ok) {
          const ipData = await ipRes.json();
          if (ipData && ipData.success !== false && typeof ipData.latitude === "number" && typeof ipData.longitude === "number") {
            userLocation = { latitude: ipData.latitude, longitude: ipData.longitude };
            const ipLabel = [ipData.city, ipData.region || ipData.country].filter(Boolean).join(", ");
            setLocationLabel(ipLabel || "Your location is ready for nearby search");
          }
        }
      } catch {}
    }
  }
  await updatePlaces();
}

refreshIcons();
document.addEventListener("DOMContentLoaded", refreshIcons);
pamojawayAutoLocateAndSearch();

const jobSearchForm = document.querySelector("#job-search-form");
const jobQueryInput = document.querySelector("#job-query");
const jobAreaInput = document.querySelector("#job-area");
const jobTypeSelect = document.querySelector("#job-type");
const jobList = document.querySelector("#job-list");
const jobsStatus = document.querySelector("#jobs-status");
const jobsEmpty = document.querySelector("#jobs-empty");
const jobPostForm = document.querySelector("#job-post-form");
const jobFormFeedback = document.querySelector("#job-form-feedback");

function createJobCard(job) {
  const card = document.createElement("article");
  card.className = "job-card";
  const heading = document.createElement("div");
  heading.className = "job-card-heading";
  const titleGroup = document.createElement("div");
  const title = document.createElement("h3");
  title.textContent = job.sample ? t(job.title) : job.title;
  const employer = document.createElement("p");
  employer.className = "job-employer";
  employer.textContent = job.sample ? t(job.employer) : job.employer;
  titleGroup.append(title, employer);
  const badge = document.createElement("span");
  badge.className = "job-type";
  badge.textContent = t(job.type);
  heading.append(titleGroup, badge);

  const meta = document.createElement("p");
  meta.className = "job-meta";
  meta.textContent = `${job.location}${job.pay ? ` · ${job.sample ? t(job.pay) : job.pay}` : ""}`;
  const description = document.createElement("p");
  description.className = "job-description";
  description.textContent = job.sample ? t(job.description) : job.description;
  const footer = document.createElement("div");
  footer.className = "job-card-footer";
  const label = document.createElement("span");
  label.className = job.sample ? "job-sample-label" : "job-posted-label";
  label.textContent = t(job.sample ? "Example listing · contact is placeholder" : "Recently posted");
  footer.append(label);

  if (!job.sample) {
    const contactLink = document.createElement("a");
    contactLink.className = "text-button";
    contactLink.textContent = t("How to apply ↗");
    contactLink.href = job.contact.includes("@") ? `mailto:${job.contact}` : `tel:${job.contact.replace(/[^+\d]/g, "")}`;
    footer.append(contactLink);
  }
  card.append(heading, meta, description, footer);
  return card;
}

async function updateJobs() {
  if (!activeUser) return;
  jobsStatus.textContent = t("Searching local job listings…");
  jobsEmpty.hidden = true;
  const parameters = new URLSearchParams();
  if (jobQueryInput.value.trim()) parameters.set("search", jobQueryInput.value.trim());
  if (jobAreaInput.value.trim()) parameters.set("location", jobAreaInput.value.trim());
  if (jobTypeSelect.value) parameters.set("type", jobTypeSelect.value);
  try {
    const response = await fetch(`/api/jobs?${parameters.toString()}`);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not load job listings.");
    const jobs = Array.isArray(result.jobs) ? result.jobs : [];
    jobList.replaceChildren(...jobs.map(createJobCard));
    jobsEmpty.hidden = jobs.length > 0;
    const realCount = jobs.filter((job) => !job.sample).length;
    jobsStatus.textContent = currentLanguage === "sw"
      ? `${jobs.length} ${jobs.length === 1 ? "tangazo la kazi" : "matangazo ya kazi"} katika eneo lako · ${realCount} ${realCount === 1 ? "tangazo la mwajiri" : "matangazo ya waajiri"} · matangazo ya mfano yametiwa alama`
      : `${jobs.length} ${jobs.length === 1 ? "listing" : "listings"} in your area · ${realCount} employer ${realCount === 1 ? "post" : "posts"} · examples are marked`;
  } catch (error) {
    jobList.replaceChildren();
    jobsEmpty.hidden = false;
    jobsStatus.textContent = t("The local job board is unavailable.");
    jobsEmpty.querySelector("strong").textContent = t("Could not load job listings.");
    jobsEmpty.querySelector("span").textContent = t(error instanceof TypeError ? "Check that node server.js is running in the VS Code terminal." : error.message);
  }
}

jobSearchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!requireJobAccount()) return;
  updateJobs();
});

document.querySelector("#show-job-form").addEventListener("click", () => {
  if (!requireJobAccount()) return;
  jobPostForm.hidden = false;
  jobPostForm.scrollIntoView({ behavior: "smooth", block: "start" });
  jobPostForm.querySelector("[name=title]").focus();
});
document.querySelector("#hide-job-form").addEventListener("click", () => {
  jobPostForm.hidden = true;
  jobFormFeedback.textContent = "";
});

jobPostForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = jobPostForm.querySelector("button[type=submit]");
  submitButton.disabled = true;
  jobFormFeedback.textContent = t("Saving this opening…");
  const job = Object.fromEntries(new FormData(jobPostForm).entries());
  try {
    const response = await fetch("/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(job),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "The job could not be saved.");
    jobPostForm.reset();
    jobFormFeedback.textContent = t("Job saved in your area. It is not published online.");
    await updateJobs();
  } catch (error) {
    jobFormFeedback.textContent = t(error instanceof TypeError ? "The local server could not be reached. Check that node server.js is running." : error.message);
  } finally {
    submitButton.disabled = false;
  }
});

const accountDialog = document.querySelector("#account-dialog");
const accountTitle = document.querySelector("#account-title");
const accountGuest = document.querySelector("#account-guest");
const accountMember = document.querySelector("#account-member");
const accountForm = document.querySelector("#account-form");
const accountFeedback = document.querySelector("#account-feedback");
const profileForm = document.querySelector("#profile-form");
const profileFeedback = document.querySelector("#profile-feedback");
const reviewForm = document.querySelector("#review-form");
const reviewFeedback = document.querySelector("#review-feedback");
const reviewList = document.querySelector("#review-list");
const reviewsEmpty = document.querySelector("#reviews-empty");
const reviewsStatus = document.querySelector("#reviews-status");
const jobsMemberGate = document.querySelector("#jobs-member-gate");
const jobsMemberContent = document.querySelector("#jobs-member-content");
let accountMode = "login";
let activeUser = null;
let emailVerificationReady = false;
let selectedRating = 0;
let googleNoteKey = "Google sign-in becomes available after the Google web sign-in ID is configured.";

function setGoogleNote(message) {
  googleNoteKey = message;
  document.querySelector("#google-note").textContent = t(message);
}

function syncAccountLanguage() {
  accountTitle.textContent = t(activeUser ? "Your profile" : "Sign in or join");
  document.querySelector("#open-profile").textContent = t(activeUser ? "Profile" : "Sign in");
  document.querySelector("#mobile-profile").innerHTML = `<span aria-hidden="true"><svg class="lucide" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></span>${t(activeUser ? "Profile" : "Sign in")}`;
  refreshIcons();
  document.querySelector("#account-submit").textContent = t(accountMode === "signup" ? "Create account" : "Sign in");
  accountForm.elements.password.placeholder = t(accountMode === "signup" ? "7 characters or more" : "Enter your password");
  const passwordToggle = document.querySelector("#toggle-password");
  passwordToggle.textContent = t(passwordToggle.getAttribute("aria-pressed") === "true" ? "Hide password" : "Show password");
  updateSignupAvailability();
  setGoogleNote(googleNoteKey);
}

function updateSignupAvailability() {
  const signup = accountMode === "signup";
  document.querySelector("#account-submit").disabled = signup && !emailVerificationReady;
  const note = document.querySelector("#signup-email-note");
  note.textContent = t(emailVerificationReady
    ? "We'll email you a confirmation link. You can sign in after you confirm your inbox."
    : "Resend is not set up yet, so email sign-up is paused. Use Google sign-in if it is available.");
}

function setAccountMode(mode) {
  accountMode = mode;
  const signup = mode === "signup";
  document.querySelector("#member-benefits").hidden = !signup;
  document.querySelector("#account-name-label").hidden = !signup;
  document.querySelector("#account-name-label input").required = signup;
  document.querySelector("#password-confirm-label").hidden = !signup;
  accountForm.elements.passwordConfirm.required = signup;
  const passwordInput = accountForm.elements.password;
  passwordInput.minLength = signup ? 7 : 0;
  passwordInput.placeholder = t(signup ? "7 characters or more" : "Enter your password");
  document.querySelector("#password-guidance").hidden = !signup;
  document.querySelector("#signup-email-note").hidden = !signup;
  document.querySelector("#account-submit").textContent = t(signup ? "Create account" : "Sign in");
  document.querySelector("#login-tab").setAttribute("aria-selected", String(!signup));
  document.querySelector("#signup-tab").setAttribute("aria-selected", String(signup));
  accountForm.elements.password.autocomplete = signup ? "new-password" : "current-password";
  accountForm.elements.password.type = "password";
  accountForm.elements.passwordConfirm.type = "password";
  document.querySelector("#toggle-password").textContent = t("Show password");
  document.querySelector("#toggle-password").setAttribute("aria-pressed", "false");
  updateSignupAvailability();
  accountFeedback.textContent = "";
}

const emailInput = document.querySelector("#account-email");
const emailFeedback = document.querySelector("#email-feedback");
emailInput.addEventListener("input", () => {
  emailFeedback.textContent = emailInput.value && !emailInput.validity.valid ? t("Enter an email in a format like name@example.com.") : "";
  emailFeedback.classList.toggle("is-error", Boolean(emailFeedback.textContent));
});
document.querySelector("#toggle-password").addEventListener("click", (event) => {
  const button = event.currentTarget;
  const reveal = accountForm.elements.password.type === "password";
  accountForm.elements.password.type = reveal ? "text" : "password";
  accountForm.elements.passwordConfirm.type = reveal ? "text" : "password";
  button.textContent = t(reveal ? "Hide password" : "Show password");
  button.setAttribute("aria-pressed", String(reveal));
});

function avatarSource(user) {
  if (user.photo) return user.photo;
  const initial = (user.name || "P").trim().charAt(0).toUpperCase() || "P";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" rx="48" fill="#126b50"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" font-family="Arial,sans-serif" font-size="42" fill="white">${initial}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function renderAccount(user) {
  activeUser = user || null;
  accountGuest.hidden = Boolean(activeUser);
  accountMember.hidden = !activeUser;
  accountTitle.textContent = t(activeUser ? "Your profile" : "Sign in or join");
  document.querySelector("#open-profile").textContent = t(activeUser ? "Profile" : "Sign in");
  document.querySelector("#mobile-profile").innerHTML = `<span aria-hidden="true"><svg class="lucide" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></span>${t(activeUser ? "Profile" : "Sign in")}`;
  refreshIcons();
  if (activeUser) {
    document.querySelector("#profile-avatar").src = avatarSource(activeUser);
    document.querySelector("#profile-name").textContent = activeUser.name;
    document.querySelector("#profile-email").textContent = activeUser.email;
    profileForm.elements.name.value = activeUser.name;
    document.querySelector("#profile-photo").value = "";
  }
  reviewForm.hidden = !activeUser;
  document.querySelectorAll(".footer-email, .footer-feedback-link").forEach((link) => { link.hidden = !activeUser; });
  document.querySelector("#footer-contact-signin").hidden = Boolean(activeUser);
  if (activeUser) {
    const contactHref = `mailto:prinzjames009@gmail.com?subject=PamojaWay%20feedback&body=${encodeURIComponent(`PamojaWay account: ${activeUser.email}\n\n`)}`;
    document.querySelectorAll(".footer-email, .footer-feedback-link").forEach((link) => { link.href = contactHref; });
  }
  jobsMemberGate.hidden = Boolean(activeUser);
  jobsMemberContent.hidden = !activeUser;
  if (activeUser) updateJobs();
  refreshReviews();
}

function openAccount() {
  if (!activeUser) setAccountMode("login");
  accountDialog.showModal();
}

function requireJobAccount() {
  if (activeUser) return true;
  openAccount();
  setAccountMode("signup");
  return false;
}

document.querySelector("#jobs-join-button").addEventListener("click", () => {
  openAccount();
  setAccountMode("signup");
});
document.querySelector("#jobs-signin-button").addEventListener("click", () => {
  openAccount();
  setAccountMode("login");
});

document.querySelector("#open-profile").addEventListener("click", openAccount);
document.querySelector("#mobile-profile").addEventListener("click", openAccount);
document.querySelector("#footer-profile").addEventListener("click", openAccount);
document.querySelector("#footer-contact-signin").addEventListener("click", openAccount);
document.querySelector("#close-account").addEventListener("click", () => accountDialog.close());
accountDialog.addEventListener("click", (event) => {
  if (event.target === accountDialog) accountDialog.close();
});
document.querySelector("#login-tab").addEventListener("click", () => setAccountMode("login"));
document.querySelector("#signup-tab").addEventListener("click", () => setAccountMode("signup"));

async function postJson(url, data) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "That request could not be completed.");
  return result;
}

function showResendVerificationAction(email) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "text-button review-sign-in";
  button.textContent = t("Send a fresh verification link");
  button.addEventListener("click", async () => {
    accountFeedback.textContent = t("Sending a verification link…");
    try {
      const result = await postJson("/api/auth/verification/resend", { email });
      accountFeedback.textContent = t(result.message);
    } catch (error) {
      accountFeedback.textContent = t(error.message);
    }
  });
  accountFeedback.append(document.createElement("br"), button);
}

accountForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (accountMode === "signup" && accountForm.elements.password.value !== accountForm.elements.passwordConfirm.value) {
    accountFeedback.textContent = t("The passwords do not match.");
    accountForm.elements.passwordConfirm.focus();
    return;
  }
  const submit = document.querySelector("#account-submit");
  submit.disabled = true;
  accountFeedback.textContent = t(accountMode === "signup" ? "Creating your account…" : "Signing in…");
  const data = Object.fromEntries(new FormData(accountForm).entries());
  try {
    const route = accountMode === "signup" ? "/api/auth/signup" : "/api/auth/login";
    delete data.passwordConfirm;
    const result = await postJson(route, data);
    accountForm.reset();
    if (result.verificationRequired) {
      accountForm.elements.email.value = data.email;
      accountFeedback.textContent = t(result.message);
      showResendVerificationAction(data.email);
      return;
    }
    accountFeedback.textContent = "";
    renderAccount(result.user);
  } catch (error) {
    accountFeedback.textContent = t(error instanceof TypeError ? "The local server could not be reached. Check that node server.js is running." : error.message);
    if (error.message.includes("needs verification")) {
      showResendVerificationAction(data.email);
    } else if (accountMode === "login" && error.message.includes("email and password")) {
      const joinButton = document.createElement("button");
      joinButton.type = "button";
      joinButton.className = "text-button review-sign-in";
      joinButton.textContent = t("Create account");
      joinButton.addEventListener("click", () => setAccountMode("signup"));
      accountFeedback.append(document.createElement("br"), document.createTextNode(`${t("New to PamojaWay?")} `), joinButton);
    }
  } finally {
    submit.disabled = false;
  }
});

document.querySelector("#profile-photo").addEventListener("change", (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!/image\/(png|jpeg|webp)/.test(file.type) || file.size > 1_500_000) {
    profileFeedback.textContent = t("Choose a PNG, JPG, or WEBP picture smaller than 1.5 MB.");
    event.target.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => { document.querySelector("#profile-avatar").src = String(reader.result); };
  reader.readAsDataURL(file);
});

profileForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const file = document.querySelector("#profile-photo").files?.[0];
  profileFeedback.textContent = t("Saving your profile…");
  try {
    const photo = file ? await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("The picture could not be read."));
      reader.readAsDataURL(file);
    }) : activeUser.photo;
    const result = await postJson("/api/auth/profile", { name: profileForm.elements.name.value.trim(), photo });
    renderAccount(result.user);
    profileFeedback.textContent = t("Profile saved.");
  } catch (error) {
    profileFeedback.textContent = t(error instanceof TypeError ? "The local server could not be reached." : error.message);
  }
});

document.querySelector("#sign-out").addEventListener("click", async () => {
  try {
    await postJson("/api/auth/logout", {});
    renderAccount(null);
    setAccountMode("login");
  } catch (error) {
    profileFeedback.textContent = t(error.message);
  }
});

function createReviewCard(review) {
  const card = document.createElement("article");
  card.className = "review-card";
  const top = document.createElement("div");
  top.className = "review-card-top";
  const name = document.createElement("h3");
  name.textContent = review.provider;
  const stars = document.createElement("span");
  stars.className = "review-stars";
  stars.textContent = `${"★".repeat(review.rating)}${"☆".repeat(5 - review.rating)} · ${review.rating}/5`;
  top.append(name, stars);
  const service = document.createElement("p");
  service.className = "job-meta";
  service.textContent = review.service;
  const comment = document.createElement("p");
  comment.className = "job-description";
  comment.textContent = review.comment;
  const author = document.createElement("span");
  author.className = "review-author";
  author.textContent = `${t("Shared by ")}${review.author} · ${t("Member review, not independently verified")}`;
  card.append(top, service, comment, author);
  return card;
}

async function refreshReviews() {
  try {
    const response = await fetch("/api/reviews");
    const result = await response.json();
    if (!response.ok) throw new Error("Reviews are unavailable right now.");
    const reviews = Array.isArray(result.reviews) ? result.reviews : [];
    reviewList.replaceChildren(...reviews.map(createReviewCard));
    reviewsEmpty.hidden = reviews.length > 0;
    reviewsStatus.textContent = t(activeUser
      ? "Share an honest review about work you received. Member reviews are not independently verified."
      : "Reviews are member-submitted and not independently verified. Sign in to add a rating.");
    if (!activeUser) {
      const signIn = document.createElement("button");
      signIn.type = "button";
      signIn.className = "text-button review-sign-in";
      signIn.textContent = t("Sign in to review");
      signIn.addEventListener("click", openAccount);
      reviewsStatus.append(" ", signIn);
    }
  } catch {
    reviewsStatus.textContent = t("The local reviews service is not available.");
    reviewsEmpty.hidden = false;
  }
}

document.querySelectorAll("[data-rating]").forEach((button) => {
  button.addEventListener("click", () => {
    selectedRating = Number(button.dataset.rating);
    document.querySelectorAll("[data-rating]").forEach((star) => {
      const isSelected = Number(star.dataset.rating) <= selectedRating;
      star.setAttribute("aria-pressed", String(Number(star.dataset.rating) === selectedRating));
      star.classList.toggle("is-selected", isSelected);
    });
  });
});

reviewForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!selectedRating) {
    reviewFeedback.textContent = t("Choose a star rating first.");
    return;
  }
  reviewFeedback.textContent = t("Posting your review…");
  const review = Object.fromEntries(new FormData(reviewForm).entries());
  review.rating = selectedRating;
  try {
    await postJson("/api/reviews", review);
    reviewForm.reset();
    selectedRating = 0;
    document.querySelectorAll("[data-rating]").forEach((star) => {
      star.classList.remove("is-selected");
      star.setAttribute("aria-pressed", "false");
    });
    reviewFeedback.textContent = t("Thanks. Your review is saved in your area.");
    await refreshReviews();
  } catch (error) {
    reviewFeedback.textContent = t(error instanceof TypeError ? "The local server could not be reached." : error.message);
  }
});

async function configureGoogleSignIn() {
  try {
    const response = await fetch("/api/auth/config");
    const config = await response.json();
    emailVerificationReady = Boolean(config.emailVerificationConfigured);
    updateSignupAvailability();
    if (!config.googleClientId) return;
    setGoogleNote("Continue securely with your Google account.");
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (!window.google?.accounts?.id) {
        setGoogleNote("Google sign-in could not load. Check your internet connection.");
        return;
      }
      window.google.accounts.id.initialize({
        client_id: config.googleClientId,
        callback: async ({ credential }) => {
          setGoogleNote("Checking your Google account…");
          try {
            const result = await postJson("/api/auth/google", { credential });
            renderAccount(result.user);
          } catch (error) {
            setGoogleNote(error.message);
          }
        },
      });
      window.google.accounts.id.renderButton(document.querySelector("#google-button"), { theme: "outline", size: "large", text: "continue_with", shape: "rectangular", width: 320 });
    };
    script.onerror = () => { setGoogleNote("Google sign-in could not load. Check your internet connection."); };
    document.head.append(script);
  } catch {
    setGoogleNote("Google sign-in setup is not available right now.");
  }
}

(async function initializeAccount() {
  setGoogleNote(googleNoteKey);
  try {
    const response = await fetch("/api/auth/me");
    const result = await response.json();
    renderAccount(result.user);
  } catch {
    renderAccount(null);
  }
  await configureGoogleSignIn();
})();

document.querySelectorAll("[data-help-search]").forEach((button) => {
  button.addEventListener("click", () => {
    searchInput.value = button.dataset.helpSearch;
    selectedCategory = "";
    categoryButtons.forEach((categoryButton) => categoryButton.setAttribute("aria-pressed", "false"));
    searchForm.requestSubmit();
  });
});

document.querySelectorAll("[data-help-jobs]").forEach((button) => {
  button.addEventListener("click", () => {
    if (!requireJobAccount()) return;
    jobQueryInput.value = button.dataset.helpJobs;
    jobAreaInput.value = "";
    jobTypeSelect.value = "";
    updateJobs();
    document.querySelector("#work").scrollIntoView({ behavior: "smooth", block: "start" });
  });
});

document.querySelector("[data-help-post-job]").addEventListener("click", () => {
  document.querySelector("#show-job-form").click();
});

document.querySelector("[data-help-profile]").addEventListener("click", openAccount);
document.querySelector("[data-help-review]").addEventListener("click", () => {
  if (!activeUser) {
    openAccount();
    return;
  }
  document.querySelector("#reviews").scrollIntoView({ behavior: "smooth", block: "start" });
  reviewForm.querySelector("[name=provider]").focus({ preventScroll: true });
});