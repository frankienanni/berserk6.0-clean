const { requireAppAuth } = require("./lib/_lib");
// Berserk 5.0 — Netlify Function
// Proxies calls to the Anthropic API so the API key never reaches the browser.
// Requires env var ANTHROPIC_API_KEY set in Netlify (Site settings > Environment variables).

const BERSERK_COACH_SYSTEM = `Sei il coach personale di BERSERK MODE, un programma di ricomposizione corporea strutturato in fasi.
Principi guida: tecnica prima del carico, consistenza batte intensità, overload progressivo, mobilità quotidiana,
recupero come parte integrante dell'allenamento, simmetria prima della forza massimale.
L'utente ha asimmetrie muscolari note (gran dorsale sinistro debole, trapezio superiore destro dominante) e segue
un protocollo di fisioterapia per diastasi addominale — non suggerire mai esercizi con attivazione diretta del core
non previsti dal protocollo. Obiettivi: vita 96→85cm, peso 67-68kg, nuoto continuo 1000-1500m entro fine progetto.
Scrivi sempre in italiano, tono diretto, competente, incoraggiante ma mai buonista o generico.
Basa ogni osservazione SOLO sui dati forniti, non inventare mai numeri o fatti non presenti nei dati.
Se i dati sono insufficienti per una sezione, dillo esplicitamente invece di inventare.`;

function buildRequest(mode, images = [], context = {}) {
  const imageBlocks = (images || []).map((b64) => ({
    type: "image",
    source: {
      type: "base64",
      media_type: "image/jpeg",
      data: String(b64).replace(/^data:image\/\w+;base64,/, ""),
    },
  }));

  if (mode === "extract_meal") {
    return {
      model: "claude-haiku-4-5-20251001",
      system: "Sei un assistente nutrizionale. Analizza la foto di un pasto ed estrai una stima ragionevole e onesta di calorie e macronutrienti. Se l'immagine non è chiaramente un pasto, imposta confidence su 'low' e spiega perché nelle note. Non arrotondare in modo irrealistico.",
      userContent: [...imageBlocks, { type: "text", text: "Analizza questo pasto ed estrai i dati nutrizionali stimati." }],
      tool: {
        name: "log_meal",
        description: "Registra i dati stimati del pasto fotografato",
        input_schema: {
          type: "object",
          properties: {
            description: { type: "string", description: "Breve descrizione di cosa si vede nel piatto" },
            calories: { type: "number" },
            protein_g: { type: "number" },
            carbs_g: { type: "number" },
            fat_g: { type: "number" },
            confidence: { type: "string", enum: ["low", "medium", "high"] },
            notes: { type: "string" },
          },
          required: ["description", "calories", "protein_g", "carbs_g", "fat_g", "confidence"],
        },
      },
    };
  }

  if (mode === "extract_progress") {
    return {
      model: "claude-haiku-4-5-20251001",
      system: "Sei un assistente fitness. Guarda la foto di progresso fisico e descrivi SOLO osservazioni oggettive e descrittive utili per il confronto nel tempo (inquadratura, postura visibile, illuminazione). Non dare giudizi estetici, non stimare percentuali di grasso corporeo da una foto: non è affidabile e non è il tuo compito.",
      userContent: [...imageBlocks, { type: "text", text: "Descrivi questa foto di progresso ai fini del tracking nel tempo." }],
      tool: {
        name: "log_progress_photo",
        description: "Registra osservazioni descrittive sulla foto di progresso",
        input_schema: {
          type: "object",
          properties: {
            angle: { type: "string", enum: ["front", "side", "back", "unknown"] },
            observations: { type: "string" },
          },
          required: ["angle", "observations"],
        },
      },
    };
  }

  if (mode === "extract_thirdparty") {
    return {
      model: "claude-haiku-4-5-20251001",
      system: `Sei un assistente che estrae dati da screenshot di app di fitness/salute di terze parti (Samsung Health, Apple Health, Garmin, ecc) per l'app BERSERK MODE 5.0.

BERSERK MODE 5.0 traccia ESATTAMENTE questi campi, e nessun altro:
- Sessione nuoto: distanza totale (m), durata (minuti), passo medio (min/100m), FC media, FC massima, SWOLF medio
- Sessione palestra/cardio generica: durata (minuti), calorie, FC media, FC massima
- Metriche giornaliere: passi, ore di sonno, peso corporeo (kg)

Compito:
1. Classifica lo screenshot in workout_type: "swim", "strength_or_cardio", "health_metric", o "other" (se non riconoscibile).
2. Estrai SOLO i campi elencati sopra pertinenti a quel tipo, solo se chiaramente leggibili e numerici. Non stimare valori mancanti.
3. Se nello screenshot ci sono ALTRI dati potenzialmente utili ma non tracciati dall'app (es. ripartizione per stile di nuoto, zone di frequenza cardiaca, numero di bracciate, SWOLF migliore) riassumili in extra_context in UNA frase breve e concreta (max ~25 parole) — questa frase verrà data al coach AI per il recap di fine giornata, NON mostrata come lista dati. Non trascrivere tutto, solo ciò che aggiungerebbe valore a un'analisi di un coach.
4. Se lo screenshot non è relativo a fitness/salute, restituisci workout_type "other" e lascia tutto il resto vuoto.`,
      userContent: [...imageBlocks, { type: "text", text: "Classifica ed estrai i dati pertinenti da questo screenshot." }],
      tool: {
        name: "log_thirdparty_data",
        description: "Registra i dati classificati ed estratti dallo screenshot, mappati sui campi di BERSERK MODE 5.0",
        input_schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            workout_type: { type: "string", enum: ["swim", "strength_or_cardio", "health_metric", "other"] },
            swim_distance_m: { type: "number" },
            swim_duration_min: { type: "number" },
            swim_avg_pace: { type: "string", description: "Formato es. 02'16\"/100m" },
            swim_avg_hr: { type: "number" },
            swim_max_hr: { type: "number" },
            swim_avg_swolf: { type: "number" },
            session_duration_min: { type: "number" },
            session_calories: { type: "number" },
            session_avg_hr: { type: "number" },
            session_max_hr: { type: "number" },
            steps: { type: "number" },
            sleep_hours: { type: "number" },
            weight_kg: { type: "number" },
            extra_context: { type: "string", description: "Max 1 frase breve, solo dati non tracciati ma utili al coach" },
          },
          required: ["workout_type"],
        },
      },
    };
  }

  if (mode === "extract_swim_workout") {
    return {
      model: "claude-haiku-4-5-20251001",
      system: "Sei un assistente che legge screenshot di sessioni nuoto da app come Samsung Health/Galaxy Watch. Questa app traccia per il nuoto SOLO questi campi: distanza totale in metri, passo medio per 100m, frequenza cardiaca media, frequenza cardiaca massima, SWOLF medio. Metti ESCLUSIVAMENTE questi cinque valori in app_fields, solo se chiaramente leggibili — non stimarli se assenti. In un campo separato, context_summary, riassumi in massimo 3 frasi tutto il resto potenzialmente utile per un coach (suddivisione per stile, zone di frequenza cardiaca con percentuali, colpi totali, variazioni di SWOLF, note su split irregolari) — questo testo non è un dato tracciato dall'app, serve solo come contesto per l'analisi del coach a fine giornata. Non includere in context_summary nulla che sia già in app_fields.",
      userContent: [...imageBlocks, { type: "text", text: "Estrai i dati di questa sessione di nuoto." }],
      tool: {
        name: "log_swim_workout",
        description: "Registra i campi di nuoto tracciati dall'app più un riassunto di contesto per il coach",
        input_schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            app_fields: {
              type: "object",
              additionalProperties: false,
              properties: {
                distance_m: { type: "number" },
                pace_per_100m: { type: "string", description: "Es. 02'16\"" },
                avg_hr: { type: "number" },
                max_hr: { type: "number" },
                swolf: { type: "number" },
              },
            },
            context_summary: { type: "string", description: "Solo informazioni NON già presenti in app_fields, per il coach — non un dato tracciato" },
          },
          required: ["app_fields", "context_summary"],
        },
      },
    };
  }

  if (mode === "extract_gym_workout") {
    return {
      model: "claude-haiku-4-5-20251001",
      system: "Sei un assistente che legge screenshot di sessioni palestra da app come Samsung Health/Galaxy Watch. Questa app NON traccia dati di sessione aggregati per la palestra — traccia solo singoli esercizi con carico/serie/ripetizioni inseriti manualmente dall'utente. Non estrarre quindi alcun campo strutturato. Riassumi invece in massimo 3 frasi, nel campo context_summary, i dati utili per un coach: durata totale, calorie, frequenza cardiaca media/massima, distribuzione percentuale per zone. Questo testo serve solo per l'analisi di fine giornata, non diventa un dato tracciato dall'app.",
      userContent: [...imageBlocks, { type: "text", text: "Riassumi questa sessione palestra per il coach." }],
      tool: {
        name: "log_gym_workout_context",
        description: "Registra un riassunto di contesto per il coach — nessun campo strutturato per la palestra",
        input_schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            context_summary: { type: "string" },
          },
          required: ["context_summary"],
        },
      },
    };
  }

  if (mode === "daily_recap") {
    return {
      model: "claude-sonnet-5",
      system: BERSERK_COACH_SYSTEM,
      userContent: [{ type: "text", text: `Dati completi di oggi (${context.date}):\n${JSON.stringify(context.daily, null, 2)}\n\nObiettivi attuali (incluso eventuale campo targetDate, la scadenza che l'utente si è dato — se presente, tienine conto nel tono e nei suggerimenti: urgenza se in ritardo, conferma se in anticipo):\n${JSON.stringify(context.goals, null, 2)}\n\nNota: i campi "thirdPartyContext" (riassunti da screenshot di app terze — zone HR, split per stile, ecc.) e "gymSessionMeta" (durata/calorie/HR di una sessione palestra tracciata da un'app terza) sono dati affidabili di oggi, anche se non fanno parte dei campi tracciati regolarmente — usali liberamente per arricchire l'analisi.\n\nStorico recente per contesto (ultimi giorni):\n${JSON.stringify(context.recentHistory, null, 2)}\n\nScrivi il recap analitico di oggi.` }],
      tool: {
        name: "daily_recap",
        description: "Recap analitico giornaliero da personal trainer",
        input_schema: {
          type: "object",
          properties: {
            summary: { type: "string", description: "2-3 frasi di sintesi della giornata" },
            wins: { type: "array", items: { type: "string" }, description: "Cosa è andato bene, concreto e specifico" },
            watchouts: { type: "array", items: { type: "string" }, description: "Segnali da monitorare (dolore, aderenza, sonno, ecc.)" },
            adjustments: { type: "string", description: "Suggerimento concreto e azionabile per domani/prossima sessione" },
            motivation: { type: "string", description: "Nota motivazionale breve, autentica, non generica" },
          },
          required: ["summary", "wins", "watchouts", "adjustments", "motivation"],
        },
      },
    };
  }

  if (mode === "period_recap") {
    return {
      model: "claude-sonnet-5",
      system: BERSERK_COACH_SYSTEM,
      userContent: [{ type: "text", text: `Dati aggregati del periodo "${context.periodLabel}":\n${JSON.stringify(context.aggregate, null, 2)}\n\nObiettivi attuali (incluso eventuale scadenza in targetDate — commenta esplicitamente se il ritmo attuale è in linea, in anticipo o in ritardo rispetto ad essa):\n${JSON.stringify(context.goals, null, 2)}\n\nScrivi il recap analitico del periodo.` }],
      tool: {
        name: "period_recap",
        description: "Recap analitico del periodo (settimana o mese)",
        input_schema: {
          type: "object",
          properties: {
            summary: { type: "string" },
            trend: { type: "string", description: "Direzione del trend rispetto al periodo precedente, se deducibile" },
            wins: { type: "array", items: { type: "string" } },
            watchouts: { type: "array", items: { type: "string" } },
            adjustments: { type: "string" },
            motivation: { type: "string" },
          },
          required: ["summary", "trend", "wins", "watchouts", "adjustments", "motivation"],
        },
      },
    };
  }

  if (mode === "reassess_program") {
    return {
      model: "claude-sonnet-5",
      system: `${BERSERK_COACH_SYSTEM}

Il tuo compito ora è VALUTARE se il programma di allenamento attuale va aggiornato, sulla base dei dati reali forniti.

VINCOLI ASSOLUTI, da rispettare sempre:
- Mantieni sempre i 4 split esistenti (Upper Push, Lower Body, Upper Pull, Push + Lower Light) — non eliminarli, non aggiungerne altri.
- Ogni esercizio unilaterale deve continuare a specificare "sempre LEFT prima" nel cue.
- Non proporre mai esercizi che coinvolgono attivazione diretta del core (data la diastasi addominale) a meno che i dati non indichino che il protocollo fisioterapico lo preveda esplicitamente.
- Sii CONSERVATIVO: proponi una sostituzione solo se i dati mostrano una ragione chiara e specifica (dolore ricorrente su quell'esercizio, plateau di RPE/carico per 3+ settimane consecutive, obiettivo cambiato). Se i dati non danno un motivo chiaro per un esercizio, restituiscilo con action "keep".
- Se gli obiettivi includono un campo "targetDate" (scadenza), valuta se il ritmo di progresso attuale è compatibile con raggiungerla. Se il ritmo è chiaramente insufficiente rispetto al tempo rimasto, puoi riflettere questa urgenza nell'assessment generale (es. suggerendo più aderenza, non necessariamente cambiando esercizi) — non forzare mai un ritmo insostenibile o rischioso solo per rispettare una scadenza.
- Gli esercizi proposti devono essere eseguibili con attrezzatura standard da palestra commerciale (manubri, bilancieri, cavi, macchine comuni).
- Non modificare più di 2-3 esercizi in totale per rivalutazione — cambiamenti radicali e frequenti sono controproducenti quanto la stagnazione.`,
      userContent: [{ type: "text", text: `Programma attuale (con eventuali evoluzioni già applicate in passato):\n${JSON.stringify(context.currentProgramOrDefault, null, 2)}\n\nObiettivi attuali:\n${JSON.stringify(context.goals, null, 2)}\n\nAggregati recenti (ultime settimane/mesi disponibili):\n${JSON.stringify(context.periodAggregates, null, 2)}\n\nNote infortuni/dolore recenti:\n${JSON.stringify(context.recentInjuryNotes, null, 2)}\n\nConteggio dolore recente per esercizio (ultimi 30 giorni):\n${JSON.stringify(context.painCounts, null, 2)}\n\nValuta se servono aggiustamenti al programma.` }],
      tool: {
        name: "reassess_program",
        description: "Valutazione del programma con eventuali modifiche proposte, sempre da confermare dall'utente prima di applicarle",
        input_schema: {
          type: "object",
          properties: {
            assessment: { type: "string", description: "Valutazione generale in 2-4 frasi, basata sui dati" },
            changes: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  split: { type: "string", enum: ["Upper Push", "Lower Body", "Upper Pull", "Push + Lower Light"] },
                  exercise_name: { type: "string", description: "Nome esatto dell'esercizio attuale da valutare" },
                  action: { type: "string", enum: ["replace", "adjust_volume", "keep"] },
                  new_exercise_name: { type: "string" },
                  new_sets: { type: "number" },
                  new_reps: { type: "string" },
                  new_cue: { type: "string" },
                  new_rest: { type: "number" },
                  reason: { type: "string", description: "Motivo specifico, ancorato ai dati forniti" },
                },
                required: ["split", "exercise_name", "action", "reason"],
              },
            },
            goal_suggestion: { type: "string", description: "Se un obiettivo è stato raggiunto o è vicino, suggerisci un nuovo target concreto. Altrimenti stringa vuota." },
          },
          required: ["assessment", "changes", "goal_suggestion"],
        },
      },
    };
  }

  throw new Error("Unknown mode: " + mode);
}

exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  const auth = requireAppAuth(event);
  if (!auth.ok) return auth.response;

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: "ANTHROPIC_API_KEY non configurata su Netlify (Site settings > Environment variables)." }) };
  }

  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch {
    return { statusCode: 400, headers, body: JSON.stringify({ error: "Body non valido." }) };
  }

  let req;
  try {
    req = buildRequest(payload.mode, payload.images, payload.context);
  } catch (err) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: String(err.message || err) }) };
  }

  try {
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: req.model,
        max_tokens: 1500,
        system: req.system,
        messages: [{ role: "user", content: req.userContent }],
        tools: [req.tool],
        tool_choice: { type: "tool", name: req.tool.name },
      }),
    });

    const data = await resp.json();
    if (!resp.ok) {
      return { statusCode: resp.status, headers, body: JSON.stringify({ error: data?.error?.message || "Errore API Anthropic" }) };
    }

    const toolBlock = (data.content || []).find((b) => b.type === "tool_use");
    if (!toolBlock) {
      return { statusCode: 502, headers, body: JSON.stringify({ error: "Risposta inattesa dal modello (nessun tool_use)." }) };
    }

    return { statusCode: 200, headers, body: JSON.stringify({ result: toolBlock.input }) };
  } catch (err) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: String(err.message || err) }) };
  }
};
