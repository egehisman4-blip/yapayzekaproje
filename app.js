const SYSTEM_INSTRUCTION = `
Verilen ses kaydındaki 3-8 yaş çocuk sesini veya ilgili sesi analiz et ve YALNIZCA şu dört sınıftan birini döndür:
Ağlama
Çığlık
Gülme
Darbe/tokat sesi

Açıklama, noktalama veya ekstra kelime yazma. Sadece sınıf adını döndür.
`.trim();

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error("Dosya okunamadı."));
    reader.readAsDataURL(file);
  });
}

function guessMimeType(file) {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".wav") || file.type === "audio/x-wav" || file.type === "audio/wav") {
    return "audio/wav";
  }
  if (lower.endsWith(".mp3") || file.type === "audio/mp3" || file.type === "audio/mpeg") {
    return "audio/mpeg";
  }
  if (lower.endsWith(".ogg") || file.type === "audio/ogg") {
    return "audio/ogg";
  }
  return file.type || "audio/wav";
}

async function findAvailableModel(apiKey) {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
  );
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data?.error?.message || `ListModels HTTP ${res.status}`);
  }

  const models = Array.isArray(data.models) ? data.models : [];
  const supported = models
    .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
    .map((m) => String(m.name || "").replace(/^models\//, ""));

  const preferred = [
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-2.5-flash"
  ];

  for (const p of preferred) {
    if (supported.includes(p)) return p;
  }

  const flashLite = supported.find((name) => name.includes("flash-lite"));
  if (flashLite) return flashLite;

  const flashAny = supported.find((name) => name.includes("flash"));
  return flashAny || supported[0] || "gemini-3.5-flash-lite";
}

async function requestClassification(apiKey, modelName, mimeType, base64Audio) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const payload = {
    system_instruction: {
      parts: [{ text: SYSTEM_INSTRUCTION }]
    },
    contents: [
      {
        parts: [
          {
            inline_data: {
              mime_type: mimeType,
              data: base64Audio
            }
          },
          { text: "Bu ses kaydının sınıfını belirle." }
        ]
      }
    ],
    generation_config: {
      temperature: 0
    }
  };

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const apiMessage = data?.error?.message || `HTTP ${response.status}`;
    throw new Error(`(${modelName}) ${apiMessage}`);
  }

  const label = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!label) {
    throw new Error(`(${modelName}) Model boş yanıt döndürdü.`);
  }

  return label;
}

document.getElementById("classifyBtn").addEventListener("click", async () => {
  const apiKey = document.getElementById("apiKey").value.trim();
  const fileInput = document.getElementById("audioFile");
  const resultEl = document.getElementById("result");
  const file = fileInput.files[0];

  if (!apiKey || !file) {
    resultEl.textContent = "API key ve ses dosyası seç.";
    return;
  }

  resultEl.textContent = "Analiz ediliyor...";

  try {
    const base64Audio = await fileToBase64(file);
    const mimeType = guessMimeType(file);
    const modelName = await findAvailableModel(apiKey);
    const label = await requestClassification(apiKey, modelName, mimeType, base64Audio);

    resultEl.textContent = `Tahmin: ${label}`;
  } catch (err) {
    resultEl.textContent = `Hata: ${err.message}`;
  }
});