/* ---------- Katalog der Connectoren (#1715, B4) ----------
   Fester Katalog statt freier Adresse. Jeder Eintrag trägt die Pflichttexte (Zweck, gesendete Daten,
   Nutzungsbedingungen, Datenschutz) und die Angaben für „Prüfen“ (tools/list, ohne Modellaufruf).
   `verfuegbar: false` heißt: Der Dienst lässt sich in dieser Fassung nicht mit einem Token im Browser
   betreiben. OAuth kommt erst mit dem OAuth-Schritt; bis dahin bleibt der Eintrag ausgegraut.
   `cors_tools_list` ist die Vorprüfung aus Q467: true = aus dem Browser erlaubt, false = nicht prüfbar,
   null = noch nicht geprüft. Die Prüfung selbst ändert den Katalog nicht (siehe connectoren-web.js). */
const GW_CONNECTOR_KATALOG = Object.freeze([
  Object.freeze({
    id: "tavily",
    name: "Tavily",
    zweck: "Suche, Seitenabruf, Crawl und Recherche für KI-Agenten.",
    daten: "Suchanfragen, abgerufene Adressen und Seiteninhalte; keine Manuskriptauszüge.",
    bedingungen: "https://tavily.com/terms",
    datenschutz: "https://tavily.com/privacy",
    mcp_url: "https://mcp.tavily.com/mcp/",
    auth: "token",
    auth_art: "header",
    auth_header: "Authorization",
    auth_prefix: "Bearer ",
    verfuegbar: true,
    cors_tools_list: null
  }),
  Object.freeze({
    id: "apify",
    name: "Apify",
    zweck: "Web-Scraping und vorgefertigte Actors für Seiten und Portale.",
    daten: "Auftragsangaben, Zieladressen und abgerufene Inhalte; keine Manuskriptauszüge.",
    bedingungen: "https://apify.com/terms",
    datenschutz: "https://apify.com/privacy-policy",
    mcp_url: "https://mcp.apify.com",
    auth: "token",
    auth_art: "header",
    auth_header: "Authorization",
    auth_prefix: "Bearer ",
    verfuegbar: true,
    cors_tools_list: null
  }),
  Object.freeze({
    id: "elevenlabs",
    name: "ElevenLabs",
    zweck: "Sprachausgabe, Stimmaufnahmen und Transkription.",
    daten: "Texte für die Sprachausgabe und Audiodateien; keine Manuskriptauszüge ohne ausdrücklichen Auftrag.",
    bedingungen: "https://elevenlabs.io/terms-of-use",
    datenschutz: "https://elevenlabs.io/privacy-policy",
    mcp_url: "https://api.elevenlabs.io/v1/mcp",
    auth: "oauth",
    verfuegbar: false,
    grund: "Der gehostete MCP-Server verlangt OAuth; die Anmeldung folgt mit dem OAuth-Schritt.",
    cors_tools_list: null
  }),
  Object.freeze({
    id: "fal",
    name: "fal.ai",
    zweck: "Bilder und Medien aus Modellen erzeugen.",
    daten: "Bildaufträge, Prompts und Eingabebilder; keine Manuskriptauszüge.",
    bedingungen: "https://fal.ai/terms",
    datenschutz: "https://fal.ai/privacy",
    mcp_url: "https://fal.ai/mcp",
    auth: "oauth",
    verfuegbar: false,
    grund: "fal.ai bietet MCP nur mit OAuth; die Anmeldung folgt mit dem OAuth-Schritt.",
    cors_tools_list: null
  })
]);
